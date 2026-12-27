import {
  notesSchema,
  snapshotSchema,
  type Snapshot,
  type Notes,
  type FileRecord,
} from "./types.js";
import { redact, sanitize } from "./privacy.js";

export const reportKinds = [
  "context",
  "task",
  "architecture",
  "conventions",
  "handoff",
  "onboarding",
  "pr",
  "release",
  "changes",
] as const;
export type ReportKind = (typeof reportKinds)[number];
export type Section = { title: string; items: string[] };
export type Report = {
  kind: ReportKind | "diff";
  markdown: string;
  json: Record<string, unknown>;
  size: {
    markdownCharacters: number;
    jsonCharacters: number;
    estimatedTokens: number;
    tokenCounting: "estimate: characters / 4";
  };
  omitted: string[];
};
const item = (text: string) =>
  redact(text)
    .replace(/[\r\n]+/g, " ")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
const finding = (f: { text: string; source: string; kind: string }) =>
  `${item(f.text)} — ${item(f.source)} [${f.kind}]`;

export function rankFiles(
  snapshot: Snapshot,
  task = snapshot.scope.task ?? "",
): { file: FileRecord; score: number; reasons: string[] }[] {
  const expandedTask = task.replace(
    /\b(authentication|authorization|authenticate|authorize)\b/gi,
    "$1 auth",
  );
  const terms = [
    ...new Set(expandedTask.toLowerCase().match(/[a-z0-9_]{3,}/g) ?? []),
  ].filter(
    (term) =>
      ![
        "the",
        "and",
        "for",
        "with",
        "understand",
        "existing",
        "add",
        "work",
        "prepare",
        "modify",
      ].includes(term),
  );
  const scored = snapshot.files.map((file) => {
    let score = 0;
    const reasons: string[] = [];
    for (const term of terms) {
      if (file.path.toLowerCase().includes(term)) {
        score += 8;
        reasons.push(`path matches ${term}`);
      }
      if (file.identifiers.some((id) => id.toLowerCase().includes(term))) {
        score += 4;
        reasons.push(`identifier matches ${term}`);
      }
      if (file.imports.some((id) => id.toLowerCase().includes(term))) {
        score += 3;
        reasons.push(`import matches ${term}`);
      }
      if (file.findings.some((f) => f.text.toLowerCase().includes(term))) {
        score += 2;
        reasons.push(`documented finding matches ${term}`);
      }
    }
    if (!terms.length) {
      if (/entry|manifest|documentation/i.test(file.purpose)) {
        score = 2;
        reasons.push("project orientation");
      } else score = 1;
    }
    return { file, score, reasons };
  });
  const direct = new Set(
    scored.filter((row) => row.score > 0).map((row) => row.file.path),
  );
  if (terms.length)
    for (const row of scored)
      if (
        !direct.has(row.file.path) &&
        snapshot.edges.some(
          (edge) =>
            (edge.to === row.file.path && direct.has(edge.from)) ||
            (edge.from === row.file.path && direct.has(edge.to)),
        )
      ) {
        row.score = 1;
        row.reasons.push(
          "one import relationship from a directly matched file",
        );
      }
  return scored
    .filter((row) => row.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score || a.file.path.localeCompare(b.file.path, "en"),
    );
}

export function architecture(snapshot: Snapshot) {
  const components = snapshot.files
    .filter((file) =>
      /entry|manifest|API|UI|Database|Authentication/i.test(file.purpose),
    )
    .map((file) => ({
      path: file.path,
      purpose: file.purpose,
      confidence: file.confidence,
    }));
  const nodes = [
    ...new Set([
      ...snapshot.edges.flatMap((edge) => [edge.from, edge.to]),
      ...components.map((component) => component.path),
    ]),
  ].slice(0, 100);
  const ids = new Map(nodes.map((node, i) => [node, `n${i}`]));
  const label = (p: string) => p.replace(/["<>[\]{}&\r\n\\]/g, "_");
  const mermaid =
    [
      "flowchart TD",
      ...nodes.map((node) => `  ${ids.get(node)}["${label(node)}"]`),
      ...snapshot.edges
        .filter((edge) => ids.has(edge.from) && ids.has(edge.to))
        .map(
          (edge) =>
            `  ${ids.get(edge.from)} ${edge.kind === "observed" ? "-->" : "-.->"} ${ids.get(edge.to)}`,
        ),
    ].join("\n") + "\n";
  return {
    components,
    relationships: snapshot.edges,
    mermaid,
    diagramOmittedNodes: Math.max(
      0,
      new Set([
        ...snapshot.edges.flatMap((edge) => [edge.from, edge.to]),
        ...components.map((c) => c.path),
      ]).size - nodes.length,
    ),
    limitations:
      "Static file relationships only; diagrams show at most 100 nodes. Dotted edges are inferred.",
  };
}

function bounded(
  kind: Report["kind"],
  snapshot: Snapshot,
  title: string,
  sections: Section[],
): Report {
  const budget = Math.min(
    snapshot.scope.characterBudget ?? Infinity,
    (snapshot.scope.estimatedTokenBudget ?? Infinity) * 4,
    { compact: 6000, balanced: 18000, detailed: 60000 }[snapshot.scope.profile],
  );
  const prefix = `# ${title}\n\nProject: ${item(snapshot.project.name)}\n\n`;
  const omitted: string[] = [];
  const selected: Section[] = [];
  const json = () => ({
    schemaVersion: 1,
    kind,
    project: redact(snapshot.project.name),
    generatedAt: snapshot.generatedAt,
    engineVersion: redact(snapshot.engineVersion),
    sections: selected,
    omissions: omitted.length
      ? [
          "Some content omitted to fit budget; see omission details in Markdown.",
        ]
      : [],
  });
  const render = () =>
    prefix +
    selected
      .map(
        (section) =>
          `## ${section.title}\n\n${section.items.map((line) => `- ${line}`).join("\n")}\n\n`,
      )
      .join("") +
    (omitted.length
      ? `## Size limits\n\nContent omitted or summarized: ${[...new Set(omitted)].join(", ")}.\n`
      : "");
  // Reserve enough room for the omission notice; omit whole items rather than cutting references or JSON.
  for (const section of sections) {
    const chosen: Section = { title: section.title, items: [] };
    selected.push(chosen);
    for (const row of section.items) {
      chosen.items.push(item(row));
      if (
        render().length > budget - 180 ||
        JSON.stringify(json(), null, 2).length > budget - 180
      ) {
        chosen.items.pop();
        if (!omitted.includes(section.title)) omitted.push(section.title);
      }
    }
    if (!chosen.items.length) selected.pop();
  }
  // Very small budgets retain identity and honest omission metadata.
  let markdown = render();
  while (
    (markdown.length > budget ||
      JSON.stringify(json(), null, 2).length > budget) &&
    selected.length
  ) {
    selected.pop();
    markdown = render();
  }
  if (markdown.length > budget)
    markdown = `# ${title}\n\nScope summarized to fit budget. Content omitted; use a larger budget.\n`;
  const data = json();
  // A project name itself can exceed a tiny budget. Keep the JSON valid with explicit shortening.
  if (JSON.stringify(data, null, 2).length > budget) {
    data.project = "[identity omitted to fit budget]";
    data.sections = [];
  }
  return {
    kind,
    markdown,
    json: data,
    size: {
      markdownCharacters: markdown.length,
      jsonCharacters: JSON.stringify(data, null, 2).length,
      estimatedTokens: Math.ceil(markdown.length / 4),
      tokenCounting: "estimate: characters / 4",
    },
    omitted,
  };
}
export function generateReport(
  snapshot: Snapshot,
  kind: ReportKind = "context",
  rawNotes: Partial<Notes> = {},
): Report {
  const notes = notesSchema.parse(rawNotes);
  if (kind === "task" && !snapshot.scope.task?.trim())
    throw new Error("Task context requires a non-empty task");
  if (kind === "release" && !snapshot.git.comparison)
    throw new Error(
      "Release notes require explicit from/to local Git references",
    );
  const ranked = rankFiles(snapshot);
  const overview: Section = {
    title: "Project overview",
    items: [
      snapshot.project.purpose +
        ` — ${snapshot.project.source} [documented when available]`,
      `Scope: relative paths only; depth ${snapshot.scope.maxDepth}, max ${snapshot.scope.maxFiles} files. ${snapshot.files.length} analyzed.`,
      ...(snapshot.scope.task
        ? [
            `Requested task: ${snapshot.scope.task} [reported by developer; preparation only]`,
          ]
        : []),
      `Generated ${snapshot.generatedAt}; Baton ${snapshot.engineVersion}`,
    ],
  };
  const stack: Section = {
    title: "Technology and dependencies",
    items: [
      ...[
        ...new Set(
          snapshot.technologies.map((t) => `${t.name} [${t.support}]`),
        ),
      ].map(
        (name) =>
          `${name} — ${snapshot.technologies.find((t) => name.startsWith(`${t.name} [`))?.source}`,
      ),
      ...snapshot.dependencies.map(
        (d) =>
          `${d.name}: declared ${d.declared}${d.resolved ? `; resolved ${d.resolved}` : "; resolved unknown"} [${d.type}] — ${d.source}`,
      ),
    ],
  };
  const important: Section = {
    title:
      kind === "task"
        ? "Task-relevant files"
        : "Important files and entry points",
    items: ranked.length
      ? ranked.map(
          ({ file, score, reasons }) =>
            `${file.path}: ${file.purpose} [${file.confidence} confidence]${snapshot.scope.task ? `; relevance ${score}: ${reasons.join("; ")}` : ""}`,
        )
      : [
          "No task-relevant file matches established within scope. Adjust task terms or include/exclude patterns; no relevance is assumed.",
        ],
  };
  const arch: Section = {
    title: "Observable architecture",
    items: snapshot.edges.length
      ? snapshot.edges.map(
          (edge) =>
            `${edge.from} → ${edge.to} [${edge.kind}]; ${edge.evidence}`,
        )
      : ["No internal relationships established within this assessment scope."],
  };
  const conventions: Section = {
    title: "Conventions",
    items: snapshot.conventions.length
      ? snapshot.conventions.map(finding)
      : ["No explicit convention evidence identified."],
  };
  const git: Section = {
    title: "Observed Git state and changes",
    items: [
      `Git available: ${snapshot.git.available}; branch: ${snapshot.git.branch ?? "detached or unknown"}; commit: ${snapshot.git.commit ?? "unknown"}`,
      ...(snapshot.git.tags.length
        ? [`Local tags: ${snapshot.git.tags.join(", ")}`]
        : []),
      ...snapshot.git.changes.map(
        (c) =>
          `${c.category}: ${c.path}; staged=${c.index.trim() || "none"}, unstaged=${c.worktree.trim() || "none"} [observed paths/status; functionality unverified]`,
      ),
      ...(snapshot.git.comparison ?? []).map(
        (c) => `${c.status}: ${c.path} [selected local reference comparison]`,
      ),
      ...snapshot.git.commits.map(
        (c) =>
          `${c.hash}: ${c.subject} [commit subject; author intent unverified]`,
      ),
      ...snapshot.git.warnings,
    ],
  };
  const tasks: Section = {
    title: "Documented pending tasks",
    items: snapshot.tasks.length
      ? snapshot.tasks.map(finding)
      : [
          "No explicit tasks found within scope. Absence does not establish completion.",
        ],
  };
  const commands: Section = {
    title: "Setup, configuration and development commands",
    items: snapshot.commands.length
      ? snapshot.commands.map(finding)
      : [
          "Setup prerequisites, installation and commands are undocumented or outside scope.",
        ],
  };
  const testing: Section = {
    title: "Testing and verification",
    items: [
      "Test results: unknown. Baton did not execute repository scripts or tests.",
      ...snapshot.files
        .filter(
          (file) =>
            file.purpose === "Tests" ||
            /(?:vitest|jest|pytest)/.test(file.path),
        )
        .map(
          (file) =>
            `Testing evidence: ${file.path}; configuration/source presence only`,
        ),
    ],
  };
  const reported: Section = {
    title: "Reported by developer",
    items: [
      ...notes.completed.map(
        (text) => `Completed (reported, unverified): ${text}`,
      ),
      ...notes.decisions.map((text) => `Decision (reported): ${text}`),
      ...notes.blockers.map((text) => `Blocker (reported): ${text}`),
      ...notes.pending.map((text) => `Pending (reported): ${text}`),
      ...(notes.notes ? [`Session notes (reported): ${notes.notes}`] : []),
      ...(notes.motivation
        ? [`Motivation (reported): ${notes.motivation}`]
        : []),
      ...(!Object.values(notes).some((value) =>
        typeof value === "string" ? value.length : value.length,
      )
        ? [
            "No session history, completed work, decisions or blockers supplied.",
          ]
        : []),
    ],
  };
  const unknown: Section = {
    title: "Limitations and next verification",
    items: [
      ...snapshot.warnings,
      "Review source references and scope before acting. TODO/FIXME text is not proof of a defect or blocker.",
      "Suggested next step [inferred]: inspect selected entry points, then review documented commands with the developer. No recommendations were executed.",
    ],
  };
  const release: Section = {
    title: "Release changes (draft for developer review)",
    items: [
      ...(snapshot.git.comparisonRefs
        ? [
            `Selected range: ${snapshot.git.comparisonRefs.from} (${snapshot.git.comparisonRefs.fromCommit}) → ${snapshot.git.comparisonRefs.to} (${snapshot.git.comparisonRefs.toCommit})`,
            ...snapshot.git.comparisonRefs.versions.map(
              (version) =>
                `Declared version: ${version.path}, ${version.before ?? "unknown"} → ${version.after ?? "unknown"} [observed JSON manifest data]`,
            ),
          ]
        : []),
      ...(snapshot.git.comparison ?? []).map(
        (c) =>
          `${c.status === "A" ? "Added" : c.status === "D" ? "Removed" : "Changed"}: ${c.path} [local ref comparison]`,
      ),
      ...snapshot.git.commits.map(
        (c) => `${c.hash}: ${c.subject} [unverified commit description]`,
      ),
      "Fixes, deprecations and breaking changes are unclassified without developer confirmation.",
    ],
  };
  const variants: Record<ReportKind, Section[]> = {
    context: [
      overview,
      arch,
      important,
      conventions,
      git,
      stack,
      commands,
      tasks,
      testing,
      unknown,
    ],
    task: [
      overview,
      important,
      arch,
      conventions,
      git,
      tasks,
      testing,
      unknown,
    ],
    architecture: [overview, arch, important, unknown],
    conventions: [overview, conventions, unknown],
    handoff: [
      overview,
      reported,
      git,
      tasks,
      important,
      arch,
      conventions,
      testing,
      unknown,
    ],
    onboarding: [
      overview,
      stack,
      commands,
      important,
      arch,
      conventions,
      testing,
      {
        title: "Suggested reading order [inferred]",
        items: [
          "Start with README and declared manifests; inspect entry points, static imports, configuration, then existing tests.",
        ],
      },
      unknown,
    ],
    pr: [
      {
        title: "PR description draft — developer review required",
        items: [
          `Suggested title: Update ${snapshot.git.changes.length} changed paths`,
          "Motivation and compatibility: unknown unless reported below. No issue numbers inferred.",
        ],
      },
      git,
      reported,
      testing,
      unknown,
    ],
    release: [overview, release, stack, testing, unknown],
    changes: [git, testing, unknown],
  };
  return bounded(
    kind,
    snapshot,
    `Baton ${kind === "pr" ? "pull request draft" : kind === "release" ? "release notes draft" : kind}`,
    variants[kind],
  );
}

export function compareSnapshots(
  beforeInput: unknown,
  afterInput: unknown,
): Report {
  const before = validateSnapshot(beforeInput);
  const after = validateSnapshot(afterInput);
  const old = new Map(before.files.map((file) => [file.path, file]));
  const current = new Map(after.files.map((file) => [file.path, file]));
  const added = after.files.filter((file) => !old.has(file.path));
  const removed = before.files.filter((file) => !current.has(file.path));
  const modified = after.files.filter(
    (file) =>
      old.has(file.path) &&
      old.get(file.path)?.fingerprint !== file.fingerprint,
  );
  const changes = (label: string, a: unknown, b: unknown) =>
    JSON.stringify(a) !== JSON.stringify(b)
      ? `${label} changed; inspect before/after structured snapshots.`
      : `${label} unchanged.`;
  const taskKey = (t: { text: string; source: string }) =>
    `${t.source}: ${t.text}`;
  const oldTasks = new Set(before.tasks.map(taskKey));
  const newTasks = new Set(after.tasks.map(taskKey));
  return bounded("diff", after, "Baton incremental handoff", [
    {
      title: "File changes",
      items: [
        ...added.map((file) => `Added: ${file.path}`),
        ...removed.map((file) => `Removed: ${file.path}`),
        ...modified.map((file) => `Modified: ${file.path}`),
        ...(!added.length && !removed.length && !modified.length
          ? ["No assessed file fingerprint changes."]
          : []),
      ],
    },
    {
      title: "Assessment and analysis changes",
      items: [
        changes("Assessment scope", before.scope, after.scope),
        changes("Analysis rules", before.rulesVersion, after.rulesVersion),
        changes("Dependencies", before.dependencies, after.dependencies),
        changes("Architecture", before.edges, after.edges),
        changes("Conventions", before.conventions, after.conventions),
        changes("Git state", before.git, after.git),
        "Removed paths may reflect scope/ignore changes. Removed tasks are not evidence of completed work.",
      ],
    },
    {
      title: "Documented task changes",
      items: [
        ...[...newTasks]
          .filter((key) => !oldTasks.has(key))
          .map((key) => `Newly documented: ${key}`),
        ...[...oldTasks]
          .filter((key) => !newTasks.has(key))
          .map((key) => `No longer documented within scope: ${key}`),
      ],
    },
  ]);
}
export function validateSnapshot(input: unknown): Snapshot {
  return sanitize(snapshotSchema.parse(input));
}
