#!/usr/bin/env node
import { parseArgs } from "node:util";
import { mkdir, lstat, open, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import {
  analyze,
  architecture,
  compareSnapshots,
  generateReport,
  gitState,
  isDirectEntry,
  notesSchema,
  optionsSchema,
  redact,
  validateSnapshot,
  VERSION,
  type ReportKind,
} from "../../core/src/index.js";
import { runWorkflow } from "../../agent/src/index.js";

export const help = `Baton ${VERSION} — local project context and handoff engine
Usage: baton <command> --root <approved-directory> [options]
Commands: discover, map, architecture, context, task, handoff, changes,
          onboarding, pr, release, snapshot, compare, refresh, workflow
Options:
  --root PATH                 Explicit project root (required for analysis)
  --out DIRECTORY             Write requested artifacts; otherwise stdout
  --format md|json|both        Output format (default md; snapshots always JSON)
  --profile compact|balanced|detailed
  --budget NUMBER             Character budget per context artifact (>=512)
  --tokens NUMBER             Estimated token budget (characters / 4)
  --task TEXT                 Task relevance query; required for task
  --include GLOB              Include matching files (repeatable)
  --exclude GLOB              Additional ignore pattern (repeatable)
  --max-depth N --max-files N --max-file-bytes N --max-total-bytes N --timeout-ms N
  --notes PATH                JSON developer notes (completed, decisions, blockers,
                              pending arrays; notes and motivation strings)
  --from REF --to REF          Explicit local refs for release/change comparison
  --before PATH --after PATH   Snapshots for compare
  --previous PATH             Approved snapshot for refresh
  --full                      Disable analysis cache reuse
  --force                     Authorize replacing existing requested artifacts
  --help --version
No repository commands or recommendations are executed. Nothing is published.
`;
async function loadJson(input: string) {
  const p = path.resolve(input);
  const stat = await lstat(p);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 20000000)
    throw new Error("JSON input must be a regular file of at most 20 MB");
  return JSON.parse(await readFile(p, "utf8"));
}
async function outputDirectory(input: string): Promise<string> {
  const absolute = path.resolve(input);
  const filesystemRoot = path.parse(absolute).root;
  let cursor = filesystemRoot;
  for (const part of path
    .relative(filesystemRoot, absolute)
    .split(path.sep)
    .filter(Boolean)) {
    cursor = path.join(cursor, part);
    try {
      const stat = await lstat(cursor);
      if (stat.isSymbolicLink())
        throw new Error("Output directory must not contain symlinks");
      if (!stat.isDirectory())
        throw new Error("Output path contains a non-directory component");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      await mkdir(cursor);
    }
  }
  return realpath(absolute);
}
export async function main(args = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      root: { type: "string" },
      out: { type: "string" },
      format: { type: "string", default: "md" },
      profile: { type: "string" },
      budget: { type: "string" },
      tokens: { type: "string" },
      task: { type: "string" },
      notes: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      before: { type: "string" },
      after: { type: "string" },
      previous: { type: "string" },
      include: { type: "string", multiple: true },
      exclude: { type: "string", multiple: true },
      "max-depth": { type: "string" },
      "max-files": { type: "string" },
      "max-file-bytes": { type: "string" },
      "max-total-bytes": { type: "string" },
      "timeout-ms": { type: "string" },
      full: { type: "boolean" },
      force: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });
  if (values.version) {
    process.stdout.write(VERSION + "\n");
    return;
  }
  if (values.help || !positionals.length) {
    process.stdout.write(help);
    return;
  }
  if (positionals.length !== 1)
    throw new Error("Expected one command; use --help");
  const command = positionals[0];
  if (
    ![
      "discover",
      "map",
      "architecture",
      "context",
      "task",
      "handoff",
      "changes",
      "onboarding",
      "pr",
      "release",
      "snapshot",
      "compare",
      "refresh",
      "workflow",
    ].includes(command)
  )
    throw new Error(`Unknown command: ${command}`);
  if (!["md", "json", "both"].includes(values.format!))
    throw new Error("Format must be md, json or both");
  const number = (v?: string) => (v === undefined ? undefined : Number(v));
  const options = optionsSchema.parse(
    Object.fromEntries(
      Object.entries({
        profile: values.profile,
        characterBudget: number(values.budget),
        estimatedTokenBudget: number(values.tokens),
        task: values.task,
        include: values.include,
        exclude: values.exclude,
        maxDepth: number(values["max-depth"]),
        maxFiles: number(values["max-files"]),
        maxFileBytes: number(values["max-file-bytes"]),
        maxTotalBytes: number(values["max-total-bytes"]),
        timeoutMs: number(values["timeout-ms"]),
      }).filter(([, v]) => v !== undefined),
    ),
  );
  const notes = values.notes
    ? notesSchema.parse(await loadJson(values.notes))
    : {};
  const artifacts = new Map<string, string>();
  const put = (name: string, value: unknown, markdown?: string) => {
    if (values.format !== "md" || !markdown)
      artifacts.set(`${name}.json`, JSON.stringify(value, null, 2) + "\n");
    if (values.format !== "json" && markdown)
      artifacts.set(`${name}.md`, markdown);
  };
  if (command === "compare") {
    if (!values.before || !values.after)
      throw new Error("Compare requires --before and --after snapshot paths");
    const report = compareSnapshots(
      await loadJson(values.before),
      await loadJson(values.after),
    );
    put("CONTEXT_DIFF", report.json, report.markdown);
  } else {
    if (!values.root)
      throw new Error("An explicitly approved --root directory is required");
    if (command === "workflow") {
      const result = await runWorkflow(values.root, options, notes);
      put("HANDOFF", result.report.json, result.report.markdown);
      put("WORKFLOW", {
        stages: result.stages,
        reviewRequired: result.reviewRequired,
      });
    } else {
      if (command === "refresh" && !values.previous)
        throw new Error("Refresh requires --previous snapshot path");
      const previous = values.previous
        ? validateSnapshot(await loadJson(values.previous))
        : undefined;
      const snapshot = await analyze(
        values.root,
        options,
        previous,
        values.full,
      );
      if (values.from || values.to)
        snapshot.git = await gitState(
          await realpath(values.root),
          values.from,
          values.to,
        );
      if (command === "snapshot")
        artifacts.set(
          "PROJECT_SNAPSHOT.json",
          JSON.stringify(snapshot, null, 2) + "\n",
        );
      else if (command === "discover")
        put("PROJECT_DISCOVERY", {
          project: snapshot.project,
          technologies: snapshot.technologies,
          dependencies: snapshot.dependencies,
          commands: snapshot.commands,
          warnings: snapshot.warnings,
        });
      else if (command === "map")
        put(
          "REPOSITORY_MAP",
          {
            files: snapshot.files.map(({ path, purpose, confidence }) => ({
              path,
              purpose,
              confidence,
            })),
            warnings: snapshot.warnings,
          },
          "# Baton repository map\n\n" +
            snapshot.files
              .map(
                (file) =>
                  `- ${file.path}: ${file.purpose} [${file.confidence}]`,
              )
              .join("\n") +
            "\n",
        );
      else {
        const kind =
          command === "refresh" ? "context" : (command as ReportKind);
        const report = generateReport(snapshot, kind, notes);
        const names: Record<string, string> = {
          context: "PROJECT_CONTEXT",
          refresh: "PROJECT_CONTEXT",
          task: "TASK_CONTEXT",
          architecture: "ARCHITECTURE",
          handoff: "HANDOFF",
          changes: "GIT_CHANGES",
          onboarding: "ONBOARDING",
          pr: "PR_DESCRIPTION",
          release: "RELEASE_NOTES",
        };
        put(names[command], report.json, report.markdown);
        if (command === "architecture") {
          const arch = architecture(snapshot);
          artifacts.set("ARCHITECTURE.mmd", arch.mermaid);
          if (values.format !== "md")
            artifacts.set(
              "ARCHITECTURE.json",
              JSON.stringify(arch, null, 2) + "\n",
            );
        }
        if (command === "context") {
          const conventions = generateReport(snapshot, "conventions");
          if (values.format !== "json")
            artifacts.set("PROJECT_CONVENTIONS.md", conventions.markdown);
        }
        if (command === "refresh")
          artifacts.set(
            "PROJECT_SNAPSHOT.json",
            JSON.stringify(snapshot, null, 2) + "\n",
          );
      }
    }
  }
  if (values.out) {
    const out = await outputDirectory(values.out);
    for (const name of artifacts.keys()) {
      try {
        const stat = await lstat(path.join(out, name));
        if (stat.isSymbolicLink() || !stat.isFile() || !values.force)
          throw new Error(
            `Refusing to overwrite ${name}; --force explicitly authorizes replacement`,
          );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
    for (const [name, content] of artifacts) {
      const handle = await open(
        path.join(out, name),
        values.force ? "w" : "wx",
      );
      try {
        await handle.writeFile(content);
      } finally {
        await handle.close();
      }
    }
    process.stdout.write(`Generated ${artifacts.size} artifact(s) in ${out}\n`);
  } else {
    for (const [name, content] of artifacts)
      process.stdout.write(
        artifacts.size > 1 ? `\n--- ${name} ---\n${content}` : content,
      );
  }
}
if (isDirectEntry(import.meta.url))
  main().catch((error) => {
    process.stderr.write(
      `Baton: ${redact(error instanceof Error ? error.message : "Unknown error").slice(0, 2000)}\n`,
    );
    process.exitCode = 1;
  });
