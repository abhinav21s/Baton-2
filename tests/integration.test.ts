import { afterEach, expect, it } from "vitest";
import { readFile, writeFile, mkdir, symlink, access } from "node:fs/promises";
import path from "node:path";
import { fixture, cleanup, app, cli, initGit, git } from "./helpers.js";
const roots: string[] = [];
async function make(files: Record<string, string> = app) {
  const root = await fixture(files);
  roots.push(root);
  return root;
}
afterEach(async () => {
  for (const root of roots.splice(0)) await cleanup(root);
});
it("runs the CLI through an aliased executable path", async () => {
  const holder = await make({});
  const alias = path.join(holder, "selected-cli");
  await symlink(
    path.resolve("packages/cli"),
    alias,
    process.platform === "win32" ? "junction" : "dir",
  );
  const result = await cli(
    ["--version"],
    process.cwd(),
    path.join(alias, "dist/index.js"),
  );
  expect(result.stdout.trim()).toBe("1.0.0");
});
it("rejects linked output ancestors before creating directories outside the destination", async () => {
  const root = await make();
  const holder = await make({});
  const external = await make({});
  const alias = path.join(holder, "linked-output");
  await symlink(
    external,
    alias,
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(
    cli(["context", "--root", root, "--out", path.join(alias, "reports")]),
  ).rejects.toThrow();
  await expect(access(path.join(external, "reports"))).rejects.toThrow();
});
it.skipIf(process.platform !== "win32")(
  "accepts a differently cased Windows output path",
  async () => {
    const root = await make();
    const output = path.join(await make({}), "MixedCaseReports");
    await mkdir(output);
    await cli([
      "context",
      "--root",
      root,
      "--out",
      output.toUpperCase(),
      "--format",
      "json",
    ]);
    expect(
      JSON.parse(
        await readFile(path.join(output, "PROJECT_CONTEXT.json"), "utf8"),
      ).project,
    ).toBe("controlled-app");
  },
);
it("runs CLI help, version, validation failures and stdout JSON", async () => {
  const root = await make();
  expect((await cli(["--version"])).stdout.trim()).toBe("1.0.0");
  expect((await cli(["--help"])).stdout).toContain("snapshot");
  for (const args of [
    ["context"],
    ["unknown"],
    ["context", "--root", root, "--format", "xml"],
    ["context", "--root", root, "--max-files", "zero"],
    ["task", "--root", root],
    ["compare"],
    ["refresh", "--root", root],
  ])
    await expect(cli(args)).rejects.toThrow();
  const result = JSON.parse((await cli(["discover", "--root", root])).stdout);
  expect(result.project.name).toBe("controlled-app");
});
it("executes every analysis CLI command and writes valid requested artifacts without overwriting", async () => {
  const root = await make();
  const out = path.join(await make({}), "outputs");
  for (const command of [
    "discover",
    "map",
    "architecture",
    "context",
    "task",
    "handoff",
    "changes",
    "onboarding",
    "pr",
    "snapshot",
    "workflow",
  ]) {
    const folder = path.join(out, command);
    await cli([
      command,
      "--root",
      root,
      "--out",
      folder,
      "--format",
      "both",
      ...(command === "task" ? ["--task", "authenticate"] : []),
    ]);
  }
  expect(
    JSON.parse(
      await readFile(path.join(out, "context/PROJECT_CONTEXT.json"), "utf8"),
    ).kind,
  ).toBe("context");
  expect(
    await readFile(path.join(out, "architecture/ARCHITECTURE.mmd"), "utf8"),
  ).toContain("flowchart TD");
  await expect(
    cli([
      "context",
      "--root",
      root,
      "--out",
      path.join(out, "context"),
      "--format",
      "both",
    ]),
  ).rejects.toThrow();
  await cli([
    "context",
    "--root",
    root,
    "--out",
    path.join(out, "context"),
    "--format",
    "both",
    "--force",
  ]);
}, 90000);
it("creates, refreshes and compares snapshots after a controlled modification", async () => {
  const root = await make();
  const output = await make({});
  const before = path.join(output, "before");
  const after = path.join(output, "after");
  await cli(["snapshot", "--root", root, "--out", before]);
  await writeFile(
    path.join(root, "src/auth.ts"),
    "// TODO: verify new flow\nexport const authenticate = () => false;",
  );
  await cli([
    "refresh",
    "--root",
    root,
    "--previous",
    path.join(before, "PROJECT_SNAPSHOT.json"),
    "--out",
    after,
    "--format",
    "both",
  ]);
  const diff = await cli([
    "compare",
    "--before",
    path.join(before, "PROJECT_SNAPSHOT.json"),
    "--after",
    path.join(after, "PROJECT_SNAPSHOT.json"),
  ]);
  expect(diff.stdout).toContain("Modified: src/auth.ts");
  const incremental = JSON.parse(
    await readFile(path.join(after, "PROJECT_SNAPSHOT.json"), "utf8"),
  );
  const full = JSON.parse((await cli(["snapshot", "--root", root])).stdout);
  expect(incremental.files).toEqual(full.files);
  expect(incremental.metrics.filesReused).toBeGreaterThan(0);
});
it("runs the CLI against a Python sample, supplied session notes and local release refs", async () => {
  const python = await make({
    "pyproject.toml":
      '[project]\nname="py-sample"\ndependencies=["fastapi>=0.100"]',
    "app.py": "def main():\n    pass",
  });
  expect((await cli(["onboarding", "--root", python])).stdout).toContain(
    "Python",
  );
  const root = await make();
  await initGit(root);
  await mkdir(path.join(root, "notes"), { recursive: true });
  const notes = path.join(root, "notes/session.json");
  await writeFile(
    notes,
    JSON.stringify({ completed: ["Reported session work"] }),
  );
  expect(
    (await cli(["handoff", "--root", root, "--notes", notes])).stdout,
  ).toContain("Reported session work");
  await git(root, ["add", "."]);
  await git(root, ["commit", "-m", "Document synthetic session"]);
  expect(
    (await cli(["release", "--root", root, "--from", "v0.1.0", "--to", "HEAD"]))
      .stdout,
  ).toContain("notes/session.json");
});
