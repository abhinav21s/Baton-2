import { afterEach, expect, it } from "vitest";
import { writeFile, readFile, access, chmod, symlink } from "node:fs/promises";
import path from "node:path";
import {
  gitState,
  analyze,
  generateReport,
} from "../packages/core/src/index.js";
import { app, cleanup, fixture, git, initGit } from "./helpers.js";
const roots: string[] = [];
async function make() {
  const root = await fixture(app);
  roots.push(root);
  return root;
}
afterEach(async () => {
  for (const root of roots.splice(0)) await cleanup(root);
});
it("handles non-Git and unborn repositories", async () => {
  const root = await make();
  expect((await gitState(root)).available).toBe(false);
  await git(root, ["init", "-b", "main"]);
  const state = await gitState(root);
  expect(state.available).toBe(true);
  expect(state.commit).toBeNull();
  expect(state.warnings).toContain("Repository has no commits");
});
it("canonicalizes an explicitly selected repository root before inspecting metadata", async () => {
  const root = await make();
  await initGit(root);
  const holder = await fixture({});
  roots.push(holder);
  const alias = path.join(holder, "selected-project");
  await symlink(root, alias, process.platform === "win32" ? "junction" : "dir");
  const state = await gitState(alias);
  expect(state.available).toBe(true);
  expect(state.branch).toBe("main");
  expect(state.commit).toBe((await gitState(root)).commit);
});
it("reports staged, unstaged, untracked, history, tags and detached HEAD without author contact", async () => {
  const root = await make();
  await initGit(root);
  await writeFile(path.join(root, "src/auth.ts"), "export const changed = 1;");
  await git(root, ["add", "src/auth.ts"]);
  await writeFile(path.join(root, "src/main.ts"), "export const main = 2;");
  await writeFile(path.join(root, "untracked.md"), "# New");
  await writeFile(path.join(root, ".env"), "SYNTHETIC_SECRET=never-output");
  const state = await gitState(root);
  expect(state.branch).toBe("main");
  expect(state.commit).toMatch(/^[a-f0-9]{40}$/);
  expect(state.tags).toContain("v0.1.0");
  expect(state.commits).toHaveLength(1);
  expect(state.changes.find((c) => c.path === "src/auth.ts")?.index).toBe("M");
  expect(state.changes.find((c) => c.path === "src/main.ts")?.worktree).toBe(
    "M",
  );
  expect(
    state.changes.some((c) => c.path === "untracked.md" && c.index === "?"),
  ).toBe(true);
  expect(state.changes.some((c) => c.path === ".env")).toBe(false);
  expect(JSON.stringify(state)).not.toContain("synthetic@example.invalid");
  await git(root, ["checkout", "--detach"]);
  expect((await gitState(root)).branch).toBeNull();
});
it("compares explicit local refs, drafts release notes and rejects unsafe/missing references", async () => {
  const root = await make();
  await initGit(root);
  await writeFile(path.join(root, "src/new.ts"), "export const added = true;");
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ ...JSON.parse(app["package.json"]), version: "0.2.0" }),
  );
  await git(root, ["add", "."]);
  await git(root, ["commit", "-m", "Add synthetic module"]);
  await git(root, ["tag", "v0.2.0"]);
  const state = await gitState(root, "v0.1.0", "v0.2.0");
  expect(state.comparisonRefs?.versions).toContainEqual({
    path: "package.json",
    before: null,
    after: "0.2.0",
  });
  expect(state.comparison).toContainEqual({ path: "src/new.ts", status: "A" });
  const s = await analyze(root);
  s.git = state;
  const release = generateReport(s, "release");
  expect(release.markdown).toContain("Added: src/new.ts");
  expect(release.markdown).toContain(state.commits[0].hash);
  for (const ref of ["--help", "HEAD;echo", "origin/main", "HEAD~1", "../evil"])
    await expect(gitState(root, ref, "HEAD")).rejects.toThrow();
  await expect(gitState(root, "HEAD")).rejects.toThrow("Both");
});
it("does not invoke repository fsmonitor, hooks, external diff or textconv and leaves files/index unchanged", async () => {
  const root = await make();
  await initGit(root);
  const sentinel = path.join(root, "SHOULD_NOT_EXIST");
  const command = `node -e "require('fs').writeFileSync('SHOULD_NOT_EXIST','bad')"`;
  const hook = path.join(root, ".git/hooks/post-index-change");
  await writeFile(hook, `#!/bin/sh\n${command}\n`);
  await chmod(hook, 0o755);
  await git(root, ["config", "core.fsmonitor", command]);
  await git(root, ["config", "diff.external", command]);
  await git(root, ["config", "diff.synthetic.textconv", command]);
  await git(root, ["config", "filter.synthetic.clean", command]);
  await git(root, ["config", "filter.synthetic.process", command]);
  await git(root, ["config", "filter.synthetic.required", "true"]);
  await writeFile(
    path.join(root, ".gitattributes"),
    "*.ts diff=synthetic filter=synthetic",
  );
  await writeFile(
    path.join(root, "src/auth.ts"),
    "export const changed = true;",
  );
  const indexBefore = await readFile(path.join(root, ".git/index"));
  const sourceBefore = await readFile(path.join(root, "src/auth.ts"));
  await expect(
    access(sentinel),
    "fixture setup must not execute fsmonitor",
  ).rejects.toThrow();
  await gitState(root);
  await expect(
    access(sentinel),
    "status did not execute helper",
  ).rejects.toThrow();
  await gitState(root, "v0.1.0", "HEAD");
  expect(await readFile(path.join(root, ".git/index"))).toEqual(indexBefore);
  expect(await readFile(path.join(root, "src/auth.ts"))).toEqual(sourceBefore);
  await expect(access(sentinel)).rejects.toThrow();
});
it("refuses Git config includes and symlink/alternate metadata instead of reading outside scope", async () => {
  const root = await make();
  await initGit(root);
  await git(root, ["config", "include.path", "../../outside-config"]);
  const state = await gitState(root);
  expect(state.available).toBe(false);
  expect(state.warnings[0]).toContain("unsupported");
});
it.each(["config.worktree", "objects/pack/synthetic.promisor"])(
  "refuses unsupported auxiliary Git metadata %s",
  async (relative) => {
    const root = await make();
    await initGit(root);
    await writeFile(path.join(root, ".git", relative), "");
    const state = await gitState(root);
    expect(state.available).toBe(false);
    expect(state.warnings[0]).toContain("unsupported");
  },
);
