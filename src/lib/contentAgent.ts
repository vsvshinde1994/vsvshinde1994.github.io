import type {
  EducationItem,
  ExperienceItem,
  PortfolioData,
  ProjectItem,
} from "@/data/portfolio";

export type ProfilePatchFields = Partial<PortfolioData["profile"]>;

export type PortfolioPatchOp =
  | {
      type: "update_profile";
      fields: ProfilePatchFields;
    }
  | {
      type: "add_experience";
      item: ExperienceItem;
      prepend?: boolean;
    }
  | {
      type: "update_experience";
      company: string;
      fields: Partial<ExperienceItem>;
      addHighlight?: string;
      addTag?: string;
    }
  | {
      type: "add_project";
      item: ProjectItem;
      prepend?: boolean;
    }
  | {
      type: "update_project";
      match: string;
      fields: Partial<ProjectItem>;
      addTag?: string;
    }
  | {
      type: "add_skill";
      category: string;
      skills: string[];
      description?: string;
    }
  | {
      type: "update_education";
      fields: Partial<EducationItem>;
    }
  | {
      type: "add_metric";
      item: { value: string; label: string };
    };

export interface PortfolioPatch {
  summary: string;
  operations: PortfolioPatchOp[];
}

export interface ValidationIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
  field: string;
}

export interface ParsedPeriod {
  startYear: number;
  startMonth: number;
  endYear: number;
  endMonth: number;
  isPresent: boolean;
}

export const RUNTIME_DRAFT_STORAGE_KEY = "portfolio-runtime-draft-v1";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function toMonthIndex(year: number, month: number): number {
  return year * 12 + (month - 1);
}

/**
 * Parses common resume date ranges such as:
 * - "06/2021 – Present"
 * - "09/2019 - 06/2021"
 * - "2012 – 2016"
 * - "2020 - Present"
 */
export function parsePeriod(raw: string): ParsedPeriod | null {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  const parts = cleaned.split(/\s*[–—-]\s*/);
  if (parts.length !== 2) return null;

  const parseEndpoint = (
    token: string,
    isEnd: boolean,
  ): { year: number; month: number; isPresent: boolean } | null => {
    const t = token.trim();
    if (/^present$/i.test(t) || /^current$/i.test(t)) {
      const now = new Date();
      return {
        year: now.getFullYear(),
        month: now.getMonth() + 1,
        isPresent: true,
      };
    }

    const mmYyyy = t.match(/^(\d{1,2})\/(\d{4})$/);
    if (mmYyyy) {
      const month = Number(mmYyyy[1]);
      const year = Number(mmYyyy[2]);
      if (month >= 1 && month <= 12 && year >= 1950 && year <= 2100) {
        return { year, month, isPresent: false };
      }
      return null;
    }

    const yyyy = t.match(/^(\d{4})$/);
    if (yyyy) {
      const year = Number(yyyy[1]);
      if (year >= 1950 && year <= 2100) {
        return { year, month: isEnd ? 12 : 1, isPresent: false };
      }
      return null;
    }

    return null;
  };

  const start = parseEndpoint(parts[0], false);
  const end = parseEndpoint(parts[1], true);
  if (!start || !end) return null;

  return {
    startYear: start.year,
    startMonth: start.month,
    endYear: end.year,
    endMonth: end.month,
    isPresent: end.isPresent,
  };
}

/**
 * Deterministic validator that checks for duplicates, date conflicts,
 * malformed periods, and placeholder links before preview or PR creation.
 */
export function validatePortfolio(data: PortfolioData): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  // 1. Experience checks
  const seenRoleKeys = new Set<string>();
  const parsedExperiences: Array<{
    idx: number;
    item: ExperienceItem;
    parsed: ParsedPeriod;
    startIdx: number;
    endIdx: number;
  }> = [];

  data.experience.forEach((item, idx) => {
    const field = `experience[${idx}]`;
    const roleKey = `${item.company.toLowerCase().trim()}::${item.role.toLowerCase().trim()}::${item.period.toLowerCase().trim()}`;
    if (seenRoleKeys.has(roleKey)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_EXPERIENCE",
        message: `Duplicate experience entry: ${item.role} at ${item.company} (${item.period}).`,
        field,
      });
    }
    seenRoleKeys.add(roleKey);

    if (!item.company.trim() || !item.role.trim()) {
      issues.push({
        severity: "error",
        code: "MISSING_EXPERIENCE_FIELD",
        message: `Experience entry #${idx + 1} is missing company or role.`,
        field,
      });
    }

    const parsed = parsePeriod(item.period);
    if (!parsed) {
      issues.push({
        severity: "warning",
        code: "UNPARSEABLE_PERIOD",
        message: `Could not parse date range "${item.period}" for ${item.company}. Use "MM/YYYY – MM/YYYY" or "MM/YYYY – Present".`,
        field: `${field}.period`,
      });
      return;
    }

    const startIdx = toMonthIndex(parsed.startYear, parsed.startMonth);
    const endIdx = toMonthIndex(parsed.endYear, parsed.endMonth);
    if (startIdx > endIdx) {
      issues.push({
        severity: "error",
        code: "INVERTED_DATE_RANGE",
        message: `Start date is after end date for ${item.company} (${item.period}).`,
        field: `${field}.period`,
      });
      return;
    }

    parsedExperiences.push({ idx, item, parsed, startIdx, endIdx });
  });

  // Check overlapping date ranges (ignore touching boundary months like 06/2021 end and 06/2021 start)
  for (let i = 0; i < parsedExperiences.length; i++) {
    for (let j = i + 1; j < parsedExperiences.length; j++) {
      const a = parsedExperiences[i];
      const b = parsedExperiences[j];
      const overlaps = a.startIdx < b.endIdx && b.startIdx < a.endIdx;
      if (overlaps) {
        issues.push({
          severity: "warning",
          code: "OVERLAPPING_EXPERIENCE_DATES",
          message: `Overlapping dates between "${a.item.company}" (${a.item.period}) and "${b.item.company}" (${b.item.period}).`,
          field: `experience[${a.idx}]`,
        });
      }
    }
  }

  // 2. Project checks
  const seenProjectIds = new Set<string>();
  const seenProjectTitles = new Set<string>();
  data.projects.forEach((project, idx) => {
    const field = `projects[${idx}]`;
    const idKey = project.id.toLowerCase().trim();
    const titleKey = project.title.toLowerCase().trim();

    if (!idKey || !titleKey) {
      issues.push({
        severity: "error",
        code: "MISSING_PROJECT_FIELD",
        message: `Project #${idx + 1} is missing an id or title.`,
        field,
      });
    }

    if (seenProjectIds.has(idKey)) {
      issues.push({
        severity: "error",
        code: "DUPLICATE_PROJECT_ID",
        message: `Duplicate project id "${project.id}".`,
        field: `${field}.id`,
      });
    }
    seenProjectIds.add(idKey);

    if (seenProjectTitles.has(titleKey)) {
      issues.push({
        severity: "warning",
        code: "DUPLICATE_PROJECT_TITLE",
        message: `Duplicate project title "${project.title}".`,
        field: `${field}.title`,
      });
    }
    seenProjectTitles.add(titleKey);

    if (
      project.githubUrl &&
      /^https:\/\/github\.com\/[^/]+\/?$/.test(project.githubUrl.trim())
    ) {
      issues.push({
        severity: "warning",
        code: "PLACEHOLDER_REPO_URL",
        message: `Project "${project.title}" links to a GitHub profile root (${project.githubUrl}) instead of a specific repository.`,
        field: `${field}.githubUrl`,
      });
    }
  });

  // 3. Skill duplicate checks
  data.skills.forEach((group, idx) => {
    const seen = new Set<string>();
    group.skills.forEach((skill) => {
      const normalized = skill.toLowerCase().trim();
      if (seen.has(normalized)) {
        issues.push({
          severity: "warning",
          code: "DUPLICATE_SKILL",
          message: `Duplicate skill "${skill}" in category "${group.category}".`,
          field: `skills[${idx}].skills`,
        });
      }
      seen.add(normalized);
    });
  });

  // 4. Education date check
  const eduParsed = parsePeriod(data.education.period);
  if (
    eduParsed &&
    toMonthIndex(eduParsed.startYear, eduParsed.startMonth) >
      toMonthIndex(eduParsed.endYear, eduParsed.endMonth)
  ) {
    issues.push({
      severity: "error",
      code: "INVERTED_EDUCATION_DATES",
      message: `Education start date is after end date (${data.education.period}).`,
      field: "education.period",
    });
  }

  return issues;
}

/**
 * Pure patch applier — returns a cloned PortfolioData object without mutating the input.
 */
export function applyPortfolioPatch(
  current: PortfolioData,
  patch: PortfolioPatch,
): PortfolioData {
  const next: PortfolioData = structuredClone(current);

  for (const op of patch.operations) {
    switch (op.type) {
      case "update_profile": {
        next.profile = { ...next.profile, ...op.fields };
        break;
      }
      case "add_experience": {
        if (op.prepend !== false) {
          next.experience.unshift(op.item);
        } else {
          next.experience.push(op.item);
        }
        break;
      }
      case "update_experience": {
        const idx = next.experience.findIndex((item) =>
          item.company.toLowerCase().includes(op.company.toLowerCase().trim()),
        );
        if (idx === -1) break;
        const target = { ...next.experience[idx], ...op.fields };
        if (op.addHighlight) {
          target.highlights = [...target.highlights, op.addHighlight];
        }
        if (op.addTag && !target.tags.includes(op.addTag)) {
          target.tags = [...target.tags, op.addTag];
        }
        next.experience[idx] = target;
        break;
      }
      case "add_project": {
        const project: ProjectItem = {
          ...op.item,
          id: op.item.id?.trim() || slugify(op.item.title) || "new-project",
        };
        if (op.prepend !== false) {
          next.projects.unshift(project);
        } else {
          next.projects.push(project);
        }
        break;
      }
      case "update_project": {
        const matchKey = op.match.toLowerCase().trim();
        const idx = next.projects.findIndex(
          (item) =>
            item.id.toLowerCase() === matchKey ||
            item.title.toLowerCase().includes(matchKey),
        );
        if (idx === -1) break;
        const target = { ...next.projects[idx], ...op.fields };
        if (op.addTag && !target.tags.includes(op.addTag)) {
          target.tags = [...target.tags, op.addTag];
        }
        next.projects[idx] = target;
        break;
      }
      case "add_skill": {
        const idx = next.skills.findIndex((group) =>
          group.category.toLowerCase().includes(op.category.toLowerCase().trim()),
        );
        if (idx >= 0) {
          const updated = [...next.skills[idx].skills];
          for (const skill of op.skills) {
            const clean = skill.trim();
            if (clean && !updated.includes(clean)) {
              updated.push(clean);
            }
          }
          next.skills[idx] = { ...next.skills[idx], skills: updated };
        } else {
          next.skills.push({
            category: op.category.trim(),
            description: op.description?.trim() || "Added via Content Agent",
            skills: op.skills.map((s) => s.trim()).filter(Boolean),
          });
        }
        break;
      }
      case "update_education": {
        next.education = { ...next.education, ...op.fields };
        break;
      }
      case "add_metric": {
        next.metrics.push(op.item);
        break;
      }
    }
  }

  return next;
}

/**
 * Lightweight deterministic fallback parser so simple plain-English updates
 * work immediately in local live preview even before GEMINI_API_KEY is configured.
 */
export function parseLocalInstruction(
  instruction: string,
  current: PortfolioData,
): PortfolioPatch | null {
  const text = instruction.trim();
  if (!text) return null;

  // Pattern: "Update my headline to ..."
  const headlineMatch = text.match(
    /^(?:update|change|set)\s+(?:my\s+)?headline\s+to\s+["']?(.+?)["']?$/i,
  );
  if (headlineMatch) {
    return {
      summary: `Update profile headline to "${headlineMatch[1].trim()}"`,
      operations: [
        { type: "update_profile", fields: { headline: headlineMatch[1].trim() } },
      ],
    };
  }

  // Pattern: "Update my subheadline to ..."
  const subheadlineMatch = text.match(
    /^(?:update|change|set)\s+(?:my\s+)?subheadline\s+to\s+["']?(.+?)["']?$/i,
  );
  if (subheadlineMatch) {
    return {
      summary: `Update profile subheadline to "${subheadlineMatch[1].trim()}"`,
      operations: [
        {
          type: "update_profile",
          fields: { subheadline: subheadlineMatch[1].trim() },
        },
      ],
    };
  }

  // Pattern: "Update my availability to ..."
  const availabilityMatch = text.match(
    /^(?:update|change|set)\s+(?:my\s+)?availability\s+to\s+["']?(.+?)["']?$/i,
  );
  if (availabilityMatch) {
    return {
      summary: `Update availability label to "${availabilityMatch[1].trim()}"`,
      operations: [
        {
          type: "update_profile",
          fields: { availabilityLabel: availabilityMatch[1].trim() },
        },
      ],
    };
  }

  // Pattern: "Update my <company> role to ..."
  const roleMatch = text.match(
    /^(?:update|change|set)\s+(?:my\s+)?([A-Za-z0-9 &.-]+?)\s+(?:role|title)\s+to\s+["']?(.+?)["']?$/i,
  );
  if (roleMatch) {
    const companyQuery = roleMatch[1].trim();
    const newRole = roleMatch[2].trim();
    const existing = current.experience.find((e) =>
      e.company.toLowerCase().includes(companyQuery.toLowerCase()),
    );
    if (existing) {
      return {
        summary: `Update ${existing.company} role from "${existing.role}" to "${newRole}"`,
        operations: [
          {
            type: "update_experience",
            company: existing.company,
            fields: { role: newRole },
          },
        ],
      };
    }
  }

  // Pattern: "Add skill <skill> to <category>"
  const skillMatch = text.match(
    /^add\s+skill[s]?\s+["']?(.+?)["']?\s+to\s+["']?(.+?)["']?$/i,
  );
  if (skillMatch) {
    const skills = skillMatch[1]
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const category = skillMatch[2].trim();
    return {
      summary: `Add skill(s) ${skills.join(", ")} to "${category}"`,
      operations: [{ type: "add_skill", category, skills }],
    };
  }

  // Pattern: "Add project <title>: <description>"
  const projectMatch = text.match(
    /^add\s+project\s+["']?([^:]+?)["']?\s*:\s*(.+)$/i,
  );
  if (projectMatch) {
    const title = projectMatch[1].trim();
    const description = projectMatch[2].trim();
    return {
      summary: `Add project "${title}"`,
      operations: [
        {
          type: "add_project",
          item: {
            id: slugify(title),
            title,
            subtitle: "Added via Content Agent",
            problem: description,
            architecture: "Update architecture details before merging PR.",
            outcome: "Update measurable outcome before merging PR.",
            tags: ["TypeScript"],
            status: "Draft",
          },
          prepend: true,
        },
      ],
    };
  }

  // Pattern: "Add highlight to <company>: <bullet>"
  const highlightMatch = text.match(
    /^add\s+highlight\s+(?:to|for)\s+([A-Za-z0-9 &.-]+?)\s*:\s*(.+)$/i,
  );
  if (highlightMatch) {
    const companyQuery = highlightMatch[1].trim();
    const bullet = highlightMatch[2].trim();
    const existing = current.experience.find((e) =>
      e.company.toLowerCase().includes(companyQuery.toLowerCase()),
    );
    if (existing) {
      return {
        summary: `Add highlight bullet to ${existing.company}`,
        operations: [
          {
            type: "update_experience",
            company: existing.company,
            fields: {},
            addHighlight: bullet,
          },
        ],
      };
    }
  }

  return null;
}

/**
 * Runtime guard for patches returned by an LLM or HTTP request body.
 */
export function isValidPortfolioPatch(value: unknown): value is PortfolioPatch {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.summary !== "string" || !Array.isArray(candidate.operations)) {
    return false;
  }
  const allowedTypes = new Set([
    "update_profile",
    "add_experience",
    "update_experience",
    "add_project",
    "update_project",
    "add_skill",
    "update_education",
    "add_metric",
  ]);
  return candidate.operations.every((op) => {
    if (!op || typeof op !== "object") return false;
    const type = (op as Record<string, unknown>).type;
    return typeof type === "string" && allowedTypes.has(type);
  });
}

/**
 * Generates clean TypeScript source for `src/data/portfolio.ts`.
 */
export function renderPortfolioTs(data: PortfolioData): string {
  return `export interface PortfolioLink {
  label: string;
  href: string;
  external?: boolean;
  download?: boolean;
}

export interface ExperienceItem {
  company: string;
  role: string;
  period: string;
  location: string;
  summary?: string;
  highlights: string[];
  tags: string[];
}

export interface ProjectItem {
  id: string;
  title: string;
  subtitle: string;
  problem: string;
  architecture: string;
  outcome: string;
  tags: string[];
  githubUrl?: string;
  liveUrl?: string;
  status?: string;
}

export interface SkillGroup {
  category: string;
  description: string;
  skills: string[];
}

export interface EducationItem {
  degree: string;
  institution: string;
  period: string;
  location: string;
}

export interface PortfolioData {
  profile: {
    name: string;
    shortLocation: string;
    availabilityLabel: string;
    eyebrow: string;
    headline: string;
    subheadline: string;
    valueProp: string;
    email: string;
    phoneDisplay: string;
    phoneHref: string;
    resumeUrl: string;
    githubUrl: string;
    linkedinUrl: string;
    siteTitle: string;
    siteDescription: string;
    targetRoles: string;
  };
  metrics: {
    value: string;
    label: string;
  }[];
  experience: ExperienceItem[];
  education: EducationItem;
  projects: ProjectItem[];
  skills: SkillGroup[];
  footerNote: string;
}

/**
 * Single source of truth for all portfolio content.
 * Updated via the Site Content & CV Sync Agent — review PR diffs before merging.
 */
export const portfolio: PortfolioData = ${JSON.stringify(data, null, 2)};
`;
}

export function getAgentApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_AGENT_API_URL?.trim();
  return configured ? configured.replace(/\/+$/, "") : "";
}

export interface DiffLine {
  kind: "ctx" | "add" | "del" | "gap";
  text: string;
}

export interface CompactDiffResult {
  lines: DiffLine[];
  added: number;
  removed: number;
  truncated: boolean;
}

/**
 * Computes a compact unified diff for reviewing proposed code edits in the Agent UI.
 * Trims shared prefix/suffix first so large files with small edits diff instantaneously.
 */
export function computeCompactLineDiff(
  original: string,
  updated: string,
  contextLines = 2,
): CompactDiffResult {
  const oldLines = original ? original.replace(/\r\n/g, "\n").split("\n") : [];
  const newLines = updated ? updated.replace(/\r\n/g, "\n").split("\n") : [];

  let start = 0;
  while (
    start < oldLines.length &&
    start < newLines.length &&
    oldLines[start] === newLines[start]
  ) {
    start++;
  }

  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (
    oldEnd > start &&
    newEnd > start &&
    oldLines[oldEnd - 1] === newLines[newEnd - 1]
  ) {
    oldEnd--;
    newEnd--;
  }

  const midOld = oldLines.slice(start, oldEnd);
  const midNew = newLines.slice(start, newEnd);

  if (midOld.length === 0 && midNew.length === 0) {
    return { lines: [], added: 0, removed: 0, truncated: false };
  }

  // Fallback for very large changed regions so rendering stays responsive
  if (midOld.length * midNew.length > 160_000) {
    return {
      lines: [
        ...midOld.slice(0, 60).map((text) => ({ kind: "del" as const, text })),
        ...midNew.slice(0, 60).map((text) => ({ kind: "add" as const, text })),
      ],
      added: midNew.length,
      removed: midOld.length,
      truncated: midOld.length > 60 || midNew.length > 60,
    };
  }

  const rows = midOld.length;
  const cols = midNew.length;
  const dp: number[][] = Array.from({ length: rows + 1 }, () =>
    new Array<number>(cols + 1).fill(0),
  );
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = cols - 1; j >= 0; j--) {
      dp[i][j] =
        midOld[i] === midNew[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const midDiff: DiffLine[] = [];
  let added = 0;
  let removed = 0;
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (midOld[i] === midNew[j]) {
      midDiff.push({ kind: "ctx", text: midOld[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      midDiff.push({ kind: "del", text: midOld[i] });
      removed++;
      i++;
    } else {
      midDiff.push({ kind: "add", text: midNew[j] });
      added++;
      j++;
    }
  }
  while (i < rows) {
    midDiff.push({ kind: "del", text: midOld[i++] });
    removed++;
  }
  while (j < cols) {
    midDiff.push({ kind: "add", text: midNew[j++] });
    added++;
  }

  const prefixCtx = oldLines
    .slice(Math.max(0, start - contextLines), start)
    .map((text) => ({ kind: "ctx" as const, text }));
  const suffixCtx = oldLines
    .slice(oldEnd, Math.min(oldLines.length, oldEnd + contextLines))
    .map((text) => ({ kind: "ctx" as const, text }));

  const combined = [...prefixCtx, ...midDiff, ...suffixCtx];
  const keep = new Array<boolean>(combined.length).fill(false);
  for (let idx = 0; idx < combined.length; idx++) {
    if (combined[idx].kind !== "ctx") {
      for (
        let k = Math.max(0, idx - contextLines);
        k <= Math.min(combined.length - 1, idx + contextLines);
        k++
      ) {
        keep[k] = true;
      }
    }
  }

  const lines: DiffLine[] = [];
  let inGap = false;
  for (let idx = 0; idx < combined.length; idx++) {
    if (keep[idx]) {
      lines.push(combined[idx]);
      inGap = false;
    } else if (!inGap && lines.length > 0) {
      lines.push({ kind: "gap", text: "…" });
      inGap = true;
    }
  }

  return { lines, added, removed, truncated: false };
}
