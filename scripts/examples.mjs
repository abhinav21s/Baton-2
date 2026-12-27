import {
  analyze,
  architecture,
  generateReport,
  compareSnapshots,
  gitState,
} from "../packages/core/dist/index.js";
import { runWorkflow } from "../packages/agent/dist/index.js";
import { mkdir, readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const notes = JSON.parse(await readFile("examples/session-notes.json", "utf8"));
for (const [label, root] of [
  ["typescript", "examples/typescript-app"],
  ["python", "examples/python-app"],
]) {
  const out = `examples/outputs/${label}`;
  await mkdir(out, { recursive: true });
  const snapshot = await analyze(root, { task: "understand authentication" });
  for (const [kind, name] of [
    ["context", "PROJECT_CONTEXT"],
    ["architecture", "ARCHITECTURE"],
    ["conventions", "PROJECT_CONVENTIONS"],
    ["handoff", "HANDOFF"],
    ["onboarding", "ONBOARDING"],
    ["task", "TASK_CONTEXT"],
    ["pr", "PR_DESCRIPTION"],
  ]) {
    const report = generateReport(snapshot, kind, notes);
    await writeFile(`${out}/${name}.md`, report.markdown);
    await writeFile(
      `${out}/${name}.json`,
      JSON.stringify(report.json, null, 2) + "\n",
    );
  }
  await writeFile(`${out}/ARCHITECTURE.mmd`, architecture(snapshot).mermaid);
  await writeFile(
    `${out}/ARCHITECTURE.json`,
    JSON.stringify(architecture(snapshot), null, 2) + "\n",
  );
  await writeFile(
    `${out}/PROJECT_SNAPSHOT.json`,
    JSON.stringify(snapshot, null, 2) + "\n",
  );
  const result = await runWorkflow(root, {}, notes);
  await writeFile(
    `${out}/WORKFLOW.json`,
    JSON.stringify(
      { stages: result.stages, reviewRequired: result.reviewRequired },
      null,
      2,
    ) + "\n",
  );
}
await mkdir(".tmp", { recursive: true });
const root = await mkdtemp(path.resolve(".tmp/example-diff-"));
try {
  await writeFile(
    path.join(root, "package.json"),
    '{"name":"controlled-incremental-example","private":true}',
  );
  await writeFile(
    path.join(root, "main.ts"),
    "export const version = 1; // TODO: review",
  );
  const before = await analyze(root);
  await writeFile(
    path.join(root, "main.ts"),
    "export const version = 2; // TODO: review updated behavior",
  );
  const after = await analyze(root, {}, before);
  const full = await analyze(root);
  if (JSON.stringify(after.files) !== JSON.stringify(full.files))
    throw new Error("Incremental example differs from full scan");
  await writeFile(
    "examples/outputs/CONTEXT_DIFF.md",
    compareSnapshots(before, after).markdown,
  );
} finally {
  await rm(root, { recursive: true, force: true });
}
console.log("Generated TypeScript, Python and incremental-diff examples");
const releaseRoot = await mkdtemp(
  path.join(os.tmpdir(), "baton-release-example-"),
);
try {
  const execute = promisify(execFile);
  const git = (args) =>
    execute(
      "git",
      [
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "core.fsmonitor=false",
        "-C",
        releaseRoot,
        ...args,
      ],
      {
        windowsHide: true,
        timeout: 10000,
        env: {
          ...process.env,
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
        },
      },
    );
  await git(["init", "-b", "main"]);
  await git(["config", "user.name", "Synthetic Example"]);
  await git(["config", "user.email", "synthetic@example.invalid"]);
  await writeFile(
    path.join(releaseRoot, "package.json"),
    '{"name":"controlled-release-example","version":"0.1.0"}',
  );
  await git(["add", "."]);
  await git(["commit", "-m", "Initial synthetic release"]);
  await git(["tag", "v0.1.0"]);
  await writeFile(
    path.join(releaseRoot, "package.json"),
    '{"name":"controlled-release-example","version":"0.2.0"}',
  );
  await writeFile(
    path.join(releaseRoot, "feature.ts"),
    "export const illustrativeFeature = true;",
  );
  await git(["add", "."]);
  await git(["commit", "-m", "Add illustrative module"]);
  await git(["tag", "v0.2.0"]);
  const snapshot = await analyze(releaseRoot);
  snapshot.git = await gitState(releaseRoot, "v0.1.0", "v0.2.0");
  const report = generateReport(snapshot, "release");
  await writeFile("examples/outputs/RELEASE_NOTES.md", report.markdown);
  await writeFile(
    "examples/outputs/RELEASE_NOTES.json",
    JSON.stringify(report.json, null, 2) + "\n",
  );
  console.log(
    "Generated release notes from two actual controlled local Git refs",
  );
} finally {
  await rm(releaseRoot, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
}
