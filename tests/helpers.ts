import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile);
export const tempBase = path.join(os.tmpdir(), "baton-tests");
export async function fixture(files: Record<string, string> = {}) {
  await mkdir(tempBase, { recursive: true });
  const root = await mkdtemp(path.join(tempBase, "fixture-"));
  for (const [file, value] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), value);
  }
  return root;
}
export const app = {
  "package.json": JSON.stringify({
    name: "controlled-app",
    description: "Synthetic authentication sample.",
    scripts: { dev: "node src/main.js", test: "vitest run" },
    dependencies: { react: "^19.0.0", next: "^15.0.0", express: "^5.0.0" },
    devDependencies: { vitest: "^4.0.0" },
  }),
  "package-lock.json": JSON.stringify({
    lockfileVersion: 3,
    packages: { "node_modules/react": { version: "19.0.1" } },
  }),
  "src/main.ts":
    'import { authenticate } from "./auth.js"; export const main = authenticate;',
  "src/auth.ts":
    "export function authenticate() { return true; } // TODO: add session expiration tests",
  "tests/auth.test.ts": 'import { authenticate } from "../src/auth.js";',
  "README.md":
    "# Controlled app\n\nSynthetic fixture used by Baton tests.\n\nRun `npm ci` then `npm run dev`.\n",
  "AGENTS.md": "# Rules\nUse named exports for shared functions.\n",
  ".prettierrc": '{"singleQuote":true}',
};
export async function cleanup(root: string) {
  if (!root.startsWith(tempBase + path.sep))
    throw new Error("Unsafe test cleanup");
  await rm(root, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
}
export async function git(root: string, args: string[]) {
  return (
    await exec("git", ["-C", root, ...args], {
      timeout: 10000,
      windowsHide: true,
      env: {
        ...process.env,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
      },
    })
  ).stdout;
}
export async function initGit(root: string) {
  await git(root, ["init", "-b", "main"]);
  await git(root, ["config", "user.name", "Synthetic Developer"]);
  await git(root, ["config", "user.email", "synthetic@example.invalid"]);
  await git(root, ["add", "."]);
  await git(root, ["commit", "-m", "Initial synthetic fixture"]);
  await git(root, ["tag", "v0.1.0"]);
}
export async function cli(
  args: string[],
  cwd = process.cwd(),
  entry = path.resolve("packages/cli/dist/index.js"),
) {
  return exec(process.execPath, [entry, ...args], {
    cwd,
    timeout: 15000,
    maxBuffer: 2000000,
    windowsHide: true,
  });
}
