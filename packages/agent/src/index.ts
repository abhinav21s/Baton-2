import {
  analyze,
  generateReport,
  notesSchema,
  type Options,
  type Notes,
  type ReportKind,
} from "../../core/src/index.js";
export async function runWorkflow(
  root: string,
  options: Partial<Options> = {},
  notes: Partial<Notes> = {},
  kind: ReportKind = "handoff",
) {
  const stages: { stage: string; status: "complete"; detail: string }[] = [];
  const add = (stage: string, detail: string) =>
    stages.push({ stage, status: "complete", detail });
  const validatedNotes = notesSchema.parse(notes);
  const snapshot = await analyze(root, options);
  add("validate-scope", "Explicit local root validated; symlinks excluded");
  add(
    "discover",
    `${snapshot.files.length} files; ${new Set(snapshot.technologies.map((t) => t.name)).size} technologies`,
  );
  add(
    "architecture-and-dependencies",
    `${snapshot.edges.length} static relationships; ${snapshot.dependencies.length} declarations`,
  );
  add("conventions", `${snapshot.conventions.length} evidence records`);
  add(
    "git-and-changes",
    snapshot.git.available
      ? `${snapshot.git.changes.length} changed paths`
      : "Git unavailable; reported as unknown",
  );
  add(
    "session-notes",
    "Explicit developer notes validated and labeled; no private conversation access",
  );
  const report = generateReport(snapshot, kind, validatedNotes);
  add("generate", `${report.size.markdownCharacters} Markdown characters`);
  const paths = new Set(snapshot.files.map((file) => file.path));
  if (
    snapshot.edges.some((edge) => !paths.has(edge.from) || !paths.has(edge.to))
  )
    throw new Error("Completeness check failed: missing architecture source");
  add(
    "check-completeness",
    "All architecture endpoints refer to assessed files; omissions declared",
  );
  add(
    "limitations",
    `${snapshot.warnings.length} limitations reported; testing status unknown`,
  );
  add(
    "developer-review",
    "Portable artifacts returned; no repository modifications or recommendations executed",
  );
  return { stages, report, snapshot, reviewRequired: true };
}
