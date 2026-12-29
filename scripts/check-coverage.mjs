import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const EXCLUDED_SRC_FILES = new Set(["src/app/layout.tsx"]);

/**
 * Filters a list of repository-relative paths down to measurable TypeScript source files.
 */
export function filterMeasurableSourceFiles(files) {
  return Array.from(
    new Set(
      files
        .map((file) => file.trim().replace(/\\/g, "/"))
        .filter(
          (file) =>
            /^src\/.+\.(ts|tsx)$/.test(file) &&
            !file.endsWith(".d.ts") &&
            !EXCLUDED_SRC_FILES.has(file),
        ),
    ),
  ).sort();
}

export function getStagedFiles() {
  const output = execFileSync(
    "git",
    ["diff", "--cached", "--name-only", "--diff-filter=ACMR"],
    { encoding: "utf-8" },
  );
  return output
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function buildVitestCoverageArgs(targetFiles) {
  const args = [
    "vitest",
    "run",
    "--coverage",
    "--coverage.thresholds.lines=100",
    "--coverage.thresholds.statements=100",
    "--coverage.thresholds.functions=100",
    "--coverage.thresholds.branches=100",
  ];
  for (const file of targetFiles) {
    args.push(`--coverage.include=${file}`);
  }
  return args;
}

function parseCliArgs(argv) {
  const opts = {
    all: process.env.STRICT_GLOBAL_COVERAGE === "1",
    files: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--all") {
      opts.all = true;
    } else if (arg === "--files" && argv[i + 1]) {
      opts.files = argv[++i]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg.startsWith("--files=")) {
      opts.files = arg
        .slice("--files=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return opts;
}

function runCommand(cmd, args) {
  const result = spawnSync(cmd, args, {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  return result.status ?? 1;
}

function main() {
  const opts = parseCliArgs(process.argv.slice(2));

  if (opts.all) {
    console.log("Enforcing 100% repo-wide coverage across src/**/*.{ts,tsx}...");
    process.exit(runCommand("npx", buildVitestCoverageArgs([])));
  }

  const rawFiles = opts.files ?? getStagedFiles();
  const targetFiles = filterMeasurableSourceFiles(rawFiles).filter((file) =>
    existsSync(file),
  );

  if (targetFiles.length === 0) {
    console.log(
      "No staged src/**/*.{ts,tsx} files to measure; running unit tests...",
    );
    process.exit(runCommand("npm", ["test"]));
  }

  console.log(
    `Enforcing 100% coverage (statements, branches, functions, lines) on:\n${targetFiles
      .map((f) => `  - ${f}`)
      .join("\n")}`,
  );
  process.exit(runCommand("npx", buildVitestCoverageArgs(targetFiles)));
}

const isMainModule =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  main();
}
