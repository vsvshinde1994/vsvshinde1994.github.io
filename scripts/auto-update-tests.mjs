import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { filterMeasurableSourceFiles } from "./check-coverage.mjs";

const MAX_TEST_FILES = 6;
const MAX_FILE_BYTES = 120_000;
const MAX_DIFF_CHARS = 30_000;
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_FALLBACK_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3-flash-preview",
];
const RETRYABLE_STATUSES = new Set([404, 429, 500, 502, 503, 504]);

/**
 * Strict allowlist: the test agent may ONLY create or edit test files
 * under tests/ or e2e/, never application source, configs, or workflows.
 */
export function isAllowedTestPath(rawPath) {
  const normalized = String(rawPath ?? "").trim().replace(/\\/g, "/");
  if (!normalized || normalized.startsWith("/") || normalized.includes("..")) {
    return false;
  }
  return (
    /^tests\/.+\.test\.(ts|tsx)$/.test(normalized) ||
    /^e2e\/.+\.spec\.ts$/.test(normalized)
  );
}

export function listFilesRecursive(dir) {
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full));
    } else if (entry.isFile()) {
      results.push(full.replace(/\\/g, "/"));
    }
  }
  return results.sort();
}

/**
 * Maps changed src/ files to existing related Vitest and Playwright specs
 * using filename stem matching and import-path inspection.
 */
export function findRelatedTests(changedSourceFiles, availableTestFiles) {
  const related = new Set();

  for (const srcFile of changedSourceFiles) {
    const normalized = srcFile.replace(/\\/g, "/");
    const stem = path.basename(normalized, path.extname(normalized));
    const aliasImport = normalized
      .replace(/^src\//, "@/")
      .replace(/\.(ts|tsx)$/, "");

    for (const testFile of availableTestFiles) {
      if (!isAllowedTestPath(testFile)) continue;
      if (
        stem !== "page" &&
        stem !== "route" &&
        path.basename(testFile).toLowerCase().includes(stem.toLowerCase())
      ) {
        related.add(testFile);
        continue;
      }

      if (existsSync(testFile)) {
        const content = readFileSync(testFile, "utf-8");
        if (content.includes(aliasImport)) {
          related.add(testFile);
          continue;
        }
        if (
          normalized.startsWith("src/app/") &&
          testFile.startsWith("e2e/") &&
          normalized !== "src/app/page.tsx"
        ) {
          const routeSegment = normalized.split("/")[2];
          if (routeSegment && content.includes(`/${routeSegment}/`)) {
            related.add(testFile);
          }
        }
      }
    }
  }

  return Array.from(related).sort();
}

export function isUiOrRouteChange(changedSourceFiles) {
  return changedSourceFiles.some(
    (file) =>
      file.startsWith("src/components/") ||
      (file.startsWith("src/app/") && !file.startsWith("src/app/api/")),
  );
}

function getModelChain() {
  const primary = process.env.GEMINI_TEST_AGENT_MODEL?.trim() || DEFAULT_MODEL;
  const rawFallbacks = process.env.GEMINI_TEST_AGENT_FALLBACK_MODELS?.trim();
  const fallbacks = rawFallbacks
    ? rawFallbacks
        .split(",")
        .map((m) => m.trim())
        .filter(Boolean)
    : DEFAULT_FALLBACK_MODELS;
  return Array.from(new Set([primary, ...fallbacks]));
}

function parseCliArgs(argv) {
  const opts = {
    base: null,
    staged: false,
    dryRun: false,
    verify: true,
    runE2e: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--base" && argv[i + 1]) {
      opts.base = argv[++i];
    } else if (arg.startsWith("--base=")) {
      opts.base = arg.slice("--base=".length);
    } else if (arg === "--staged") {
      opts.staged = true;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--no-verify") {
      opts.verify = false;
    } else if (arg === "--run-e2e") {
      opts.runE2e = true;
    }
  }
  return opts;
}

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf-8",
    maxBuffer: 10 * 1024 * 1024,
  });
}

function getDiffContext(opts) {
  if (opts.base) {
    const files = git([
      "diff",
      "--name-only",
      "--diff-filter=ACMR",
      `${opts.base}...HEAD`,
    ])
      .split("\n")
      .filter(Boolean);
    const diff = git(["diff", `${opts.base}...HEAD`, "--", "src/"]);
    return { label: `${opts.base}...HEAD`, files, diff };
  }

  if (opts.staged) {
    const files = git([
      "diff",
      "--cached",
      "--name-only",
      "--diff-filter=ACMR",
    ])
      .split("\n")
      .filter(Boolean);
    const diff = git(["diff", "--cached", "--", "src/"]);
    return { label: "staged changes", files, diff };
  }

  const stagedFiles = git([
    "diff",
    "--cached",
    "--name-only",
    "--diff-filter=ACMR",
  ])
    .split("\n")
    .filter(Boolean);
  if (stagedFiles.length > 0) {
    const diff = git(["diff", "--cached", "--", "src/"]);
    return { label: "staged changes", files: stagedFiles, diff };
  }

  const files = git(["diff", "--name-only", "--diff-filter=ACMR", "HEAD"])
    .split("\n")
    .filter(Boolean);
  const diff = git(["diff", "HEAD", "--", "src/"]);
  return { label: "working tree vs HEAD", files, diff };
}

function appendStepSummary(markdown) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;
  try {
    appendFileSync(summaryPath, `${markdown}\n`, "utf-8");
  } catch {
    // Non-fatal outside GitHub Actions
  }
}

async function callGeminiJson(systemPrompt, userPrompt) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not set. Add it to your environment (or GitHub Actions Secrets).",
    );
  }

  const models = getModelChain();
  const failures = [];

  for (const model of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    let response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(60_000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
          },
        }),
      });
    } catch (err) {
      failures.push(`${model}: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      if (RETRYABLE_STATUSES.has(response.status)) {
        failures.push(`${model}: HTTP ${response.status}`);
        continue;
      }
      throw new Error(
        `Gemini API request failed (${response.status}, ${model}): ${errText.slice(0, 240)}`,
      );
    }

    const payload = await response.json();
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      failures.push(`${model}: empty response`);
      continue;
    }

    try {
      return { parsed: JSON.parse(rawText), model };
    } catch {
      failures.push(`${model}: invalid JSON`);
      continue;
    }
  }

  throw new Error(
    `All Gemini models failed (${failures.join("; ")}). Check GEMINI_API_KEY and model availability.`,
  );
}

function validateAndApplyFiles(files) {
  if (!Array.isArray(files)) {
    throw new Error("Gemini response did not include a files array.");
  }

  const applied = [];
  for (const entry of files.slice(0, MAX_TEST_FILES)) {
    if (!entry || typeof entry !== "object") continue;
    const targetPath = String(entry.path ?? "").trim().replace(/\\/g, "/");
    const content = typeof entry.content === "string" ? entry.content : "";

    if (!isAllowedTestPath(targetPath)) {
      throw new Error(`Blocked disallowed test path: ${targetPath}`);
    }
    if (!content.trim()) {
      throw new Error(`Generated empty content for ${targetPath}`);
    }
    if (Buffer.byteLength(content, "utf-8") > MAX_FILE_BYTES) {
      throw new Error(`Generated file exceeds ${MAX_FILE_BYTES} bytes: ${targetPath}`);
    }

    mkdirSync(path.dirname(targetPath), { recursive: true });
    writeFileSync(targetPath, content.endsWith("\n") ? content : `${content}\n`, "utf-8");
    applied.push(targetPath);
  }

  return applied;
}

function runVerification(changedSourceFiles, runE2e) {
  const checks = [
    {
      name: "Vitest + 100% coverage on changed src files",
      cmd: "node",
      args: ["scripts/check-coverage.mjs", "--files", changedSourceFiles.join(",")],
    },
    { name: "Typecheck", cmd: "npm", args: ["run", "typecheck"] },
    { name: "Lint", cmd: "npm", args: ["run", "lint"] },
  ];

  if (runE2e && isUiOrRouteChange(changedSourceFiles)) {
    checks.push(
      { name: "Production build", cmd: "npm", args: ["run", "build"] },
      { name: "Playwright E2E", cmd: "npm", args: ["run", "test:e2e"] },
    );
  }

  for (const check of checks) {
    console.log(`\n==> Running ${check.name}...`);
    const res = spawnSync(check.cmd, check.args, {
      encoding: "utf-8",
      shell: process.platform === "win32",
      maxBuffer: 10 * 1024 * 1024,
    });
    if (res.stdout) process.stdout.write(res.stdout);
    if (res.stderr) process.stderr.write(res.stderr);
    if ((res.status ?? 1) !== 0) {
      const combined = `${res.stdout ?? ""}\n${res.stderr ?? ""}`.slice(-8000);
      return { ok: false, failedCheck: check.name, output: combined };
    }
  }

  return { ok: true, failedCheck: null, output: "" };
}

const SYSTEM_PROMPT = `You are an expert Test Maintenance Agent for a Next.js 16 + React 19 + TypeScript portfolio repository.
Stack:
- Unit / component / hook / API route tests: Vitest 5 + React Testing Library 16 + @testing-library/user-event + @testing-library/jest-dom/vitest under tests/**/*.test.{ts,tsx}
- E2E & accessibility tests: Playwright 1.66 + @axe-core/playwright under e2e/**/*.spec.ts
- Node-only tests (crypto, API routes) must start with: // @vitest-environment node
- Path alias @/* maps to ./src/*.
- Target: 100% statement, branch, function, and line coverage for every changed src/ file.

Rules:
- ONLY create or update files under tests/**/*.test.{ts,tsx} or e2e/**/*.spec.ts.
- NEVER modify src/, configs, workflows, or package.json.
- Return COMPLETE file contents (not diffs or snippets) for every updated/new test file (max ${MAX_TEST_FILES} files).
- Do NOT write trivial/weak assertions just to silence failures. Test real behavior and edge cases; if the source diff looks genuinely buggy, still test the intended contract cleanly and note the concern in "summary".
- Keep ESLint and TypeScript strict-mode clean (no unused vars, no any).

Return ONLY valid JSON:
{
  "summary": "Concise summary of test updates and any concerns spotted",
  "files": [
    { "path": "tests/path/to/file.test.ts", "content": "<full file contents>" }
  ]
}`;

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const { label, files: rawFiles, diff } = getDiffContext(opts);
  const changedSourceFiles = filterMeasurableSourceFiles(rawFiles).filter((f) =>
    existsSync(f),
  );

  if (changedSourceFiles.length === 0) {
    console.log(`No changed src/**/*.{ts,tsx} files found in ${label}. Nothing to update.`);
    appendStepSummary("## Auto Test Agent\nNo changed `src/**/*.{ts,tsx}` files detected.");
    return;
  }

  const allTests = [
    ...listFilesRecursive("tests"),
    ...listFilesRecursive("e2e"),
  ].filter(isAllowedTestPath);
  const relatedTests = findRelatedTests(changedSourceFiles, allTests);

  console.log(`Diff scope: ${label}`);
  console.log("Changed source files:");
  for (const file of changedSourceFiles) console.log(`  - ${file}`);
  console.log("Mapped existing test files:");
  if (relatedTests.length === 0) {
    console.log("  (none yet — agent will propose new test files)");
  } else {
    for (const file of relatedTests) console.log(`  - ${file}`);
  }

  if (opts.dryRun) {
    console.log("\nDry run complete — no API calls made and no files modified.");
    return;
  }

  const sourceContext = changedSourceFiles
    .slice(0, 8)
    .map(
      (file) =>
        `=== SOURCE: ${file} ===\n${readFileSync(file, "utf-8")}\n=== END SOURCE ===`,
    )
    .join("\n\n");

  const testContext = relatedTests
    .slice(0, MAX_TEST_FILES)
    .map(
      (file) =>
        `=== EXISTING TEST: ${file} ===\n${readFileSync(file, "utf-8")}\n=== END TEST ===`,
    )
    .join("\n\n");

  const truncatedDiff =
    diff.length > MAX_DIFF_CHARS
      ? `${diff.slice(0, MAX_DIFF_CHARS)}\n... (diff truncated)`
      : diff;

  const userPrompt = [
    `Changed source files (${label}):\n${changedSourceFiles.join("\n")}`,
    `Git diff:\n${truncatedDiff}`,
    sourceContext,
    testContext || "(No existing related test files found — create clean new test file(s) under tests/ mirroring src/ structure.)",
    "Update or create tests so every changed source file is thoroughly tested and reaches 100% statement, branch, function, and line coverage.",
  ].join("\n\n");

  const first = await callGeminiJson(SYSTEM_PROMPT, userPrompt);
  let appliedFiles = validateAndApplyFiles(first.parsed?.files);
  let summary = String(first.parsed?.summary ?? "Updated tests for code changes.");
  let usedModel = first.model;

  console.log(`\nModel: ${usedModel}`);
  console.log(`Summary: ${summary}`);
  console.log(`Updated test files (${appliedFiles.length}):`);
  for (const file of appliedFiles) console.log(`  - ${file}`);

  if (!opts.verify) {
    return;
  }

  let verification = runVerification(changedSourceFiles, opts.runE2e);

  if (!verification.ok) {
    console.log(
      `\nVerification failed at "${verification.failedCheck}". Attempting one automated repair pass...`,
    );
    const updatedTestContext = appliedFiles
      .filter((f) => existsSync(f))
      .map(
        (file) =>
          `=== CURRENT TEST: ${file} ===\n${readFileSync(file, "utf-8")}\n=== END TEST ===`,
      )
      .join("\n\n");

    const repairPrompt = [
      `The previous test update failed during "${verification.failedCheck}".`,
      `Failure output:\n${verification.output}`,
      `Changed source files:\n${changedSourceFiles.join("\n")}`,
      sourceContext,
      updatedTestContext,
      "Fix the test files so all tests, 100% coverage on the changed source files, typecheck, and lint pass without weakening meaningful assertions.",
    ].join("\n\n");

    const repair = await callGeminiJson(SYSTEM_PROMPT, repairPrompt);
    const repairedFiles = validateAndApplyFiles(repair.parsed?.files);
    appliedFiles = Array.from(new Set([...appliedFiles, ...repairedFiles]));
    summary = `${summary}\nRepair pass: ${String(repair.parsed?.summary ?? "Adjusted tests after verification failure.")}`;
    usedModel = `${usedModel} -> ${repair.model}`;

    verification = runVerification(changedSourceFiles, opts.runE2e);
  }

  appendStepSummary(
    [
      "## Auto Test Agent",
      `- **Model(s):** \`${usedModel}\``,
      `- **Status:** ${verification.ok ? "Passed (100% coverage on changed files)" : `Failed at ${verification.failedCheck}`}`,
      `- **Files updated:** ${appliedFiles.length ? appliedFiles.map((f) => `\`${f}\``).join(", ") : "none"}`,
      `- **Summary:** ${summary}`,
    ].join("\n"),
  );

  if (!verification.ok) {
    throw new Error(
      `Verification still failed at "${verification.failedCheck}" after repair pass. Please review manually.`,
    );
  }

  console.log("\nAll test updates verified cleanly with 100% coverage on changed files.");
}

const isMainModule =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  main().catch((err) => {
    console.error(`\n[auto-update-tests] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
