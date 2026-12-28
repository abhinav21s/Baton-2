import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { lstat, readdir } from "node:fs/promises";
import path from "node:path";
import { approvedRoot, redact, sensitive, readBounded } from "./privacy.js";
import type { GitState } from "./types.js";
const exec = promisify(execFile);
async function safeMetadata(root: string) {
  let count = 0;
  const start = performance.now();
  const walk = async (relative: string): Promise<void> => {
    if (performance.now() - start > 2000)
      throw new Error("Git metadata inspection exceeded time bound");
    for (const entry of await readdir(path.join(root, relative), {
      withFileTypes: true,
    })) {
      if (++count > 20000)
        throw new Error("Git metadata inspection exceeded entry bound");
      if (
        entry.isSymbolicLink() ||
        entry.name === "config.worktree" ||
        entry.name.endsWith(".promisor") ||
        ["commondir", "alternates", "http-alternates"].includes(entry.name)
      )
        throw new Error("Linked/alternate Git metadata is unsupported");
      const rel = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) await walk(rel);
      else if (
        relative === ".git" &&
        /^config(?:\.worktree)?$/.test(entry.name)
      ) {
        const config = (await readBounded(root, rel, 128000)).toString("utf8");
        if (/^\s*\[\s*include(?:if)?\b/im.test(config))
          throw new Error("Git configuration includes are unsupported");
      }
    }
  };
  await walk(".git");
}
export function changeCategory(p: string, status: string): string {
  if (/\.(md|rst|txt)$/.test(p)) return "Documentation";
  if (/(test|spec|__tests__)/i.test(p)) return "Tests";
  if (/(package.*json|lock|requirements|pyproject)/i.test(p))
    return "Dependencies";
  if (/(config|\.ya?ml$|Dockerfile|\.toml$)/i.test(p)) return "Configuration";
  if (status.includes("D")) return "Removed files";
  if (status.includes("A") || status === "??") return "Added files";
  return "Modified files";
}
export async function gitState(
  root: string,
  from?: string,
  to?: string,
): Promise<GitState> {
  const result: GitState = {
    available: false,
    branch: null,
    commit: null,
    tags: [],
    commits: [],
    changes: [],
    warnings: [],
  };
  // Refuse worktree gitfiles and symlinked metadata. Never discover a parent repository.
  try {
    root = await approvedRoot(root);
    if (
      !(await lstat(path.join(root, ".git"))).isDirectory() ||
      (await lstat(path.join(root, ".git"))).isSymbolicLink()
    ) {
      result.warnings.push("Git worktree/gitfile metadata is unsupported");
      return result;
    }
  } catch {
    return result;
  }
  try {
    await safeMetadata(root);
  } catch {
    result.warnings.push(
      "Git metadata contains unsupported includes/links/alternates or exceeds inspection limits",
    );
    if (from || to) throw new Error(result.warnings[0]);
    return result;
  }
  const env: NodeJS.ProcessEnv = {};
  for (const key of ["PATH", "Path", "SystemRoot", "WINDIR", "TEMP", "TMP"])
    if (process.env[key]) env[key] = process.env[key];
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
    GIT_OPTIONAL_LOCKS: "0",
    GIT_NO_LAZY_FETCH: "1",
    GIT_NO_REPLACE_OBJECTS: "1",
    GIT_PAGER: "cat",
  });
  const dynamicOverrides: string[] = [];
  const nullFile = process.platform === "win32" ? "NUL" : "/dev/null";
  const run = async (args: string[]) => {
    const response = await exec(
      "git",
      [
        "--no-pager",
        "--no-replace-objects",
        "-c",
        "core.fsmonitor=false",
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "core.pager=cat",
        "-c",
        "diff.external=",
        "-c",
        "core.quotePath=false",
        "-c",
        `core.attributesFile=${nullFile}`,
        "-c",
        `core.excludesFile=${nullFile}`,
        "-c",
        "core.bare=false",
        "-c",
        "core.untrackedCache=false",
        "-c",
        `diff.orderFile=${nullFile}`,
        ...dynamicOverrides,
        `--git-dir=${path.join(root, ".git")}`,
        `--work-tree=${root}`,
        "-C",
        root,
        ...args,
      ],
      { env, timeout: 5000, maxBuffer: 1000000, windowsHide: true },
    );
    return response.stdout;
  };
  try {
    // Config listing is data-only and runs before any operation that inspects worktree content.
    const localConfig = await run([
      "config",
      "--local",
      "--no-includes",
      "--null",
      "--list",
    ]);
    const names = new Set<string>();
    for (const entry of localConfig.split("\0")) {
      const key = entry.split("\n")[0];
      const match = key.match(
        /^(filter|diff)\.(.*)\.(?:clean|smudge|process|required|command|textconv)$/i,
      );
      if (!match) continue;
      if (!/^[A-Za-z0-9_./-]{1,200}$/.test(match[2]))
        throw new Error("Unsupported Git driver name");
      names.add(`${match[1].toLowerCase()}.${match[2]}`);
    }
    for (const name of names)
      for (const setting of name.startsWith("filter.")
        ? ["clean=", "smudge=", "process=", "required=false"]
        : ["command=", "textconv="])
        dynamicOverrides.push("-c", `${name}.${setting}`);
    await run(["rev-parse", "--git-dir"]);
    result.available = true;
    try {
      result.branch = (
        await run(["symbolic-ref", "--quiet", "--short", "HEAD"])
      ).trim();
    } catch {
      /* detached */
    }
    try {
      result.commit = (await run(["rev-parse", "--verify", "HEAD"])).trim();
    } catch {
      result.warnings.push("Repository has no commits");
    }
    const status = (
      await run([
        "status",
        "--porcelain=v1",
        "-z",
        "--untracked-files=normal",
        "--ignore-submodules=all",
      ])
    ).split("\0");
    for (let i = 0; i < status.length; i++) {
      const row = status[i];
      if (!row) continue;
      const p = row.slice(3);
      const codes = row.slice(0, 2);
      if (/[RC]/.test(codes)) i++;
      if (!sensitive(p))
        result.changes.push({
          path: redact(p),
          index: codes[0],
          worktree: codes[1],
          category: changeCategory(p, codes),
          classification: "observed",
        });
    }
    result.tags = (await run(["tag", "--list"]))
      .split("\n")
      .filter(Boolean)
      .map(redact)
      .slice(0, 100);
    if (result.commit)
      result.commits = (
        await run([
          "log",
          "-15",
          "--no-show-signature",
          "--no-use-mailmap",
          "--format=%H%x00%s",
        ])
      )
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((row) => {
          const [hash, ...subject] = row.split("\0");
          return { hash, subject: redact(subject.join(" ")) };
        });
    if (from || to) {
      if (!from || !to)
        throw new Error("Both from and to local refs are required");
      const resolve = async (ref: string) => {
        if (
          !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/.test(ref) ||
          ref.includes("..")
        )
          throw new Error("Invalid local Git reference");
        if (ref !== "HEAD" && !/^[a-f0-9]{7,40}$/i.test(ref)) {
          const candidates = ref.startsWith("refs/")
            ? [ref]
            : [`refs/heads/${ref}`, `refs/tags/${ref}`];
          let found = false;
          for (const candidate of candidates) {
            if (!/^refs\/(heads|tags)\//.test(candidate)) continue;
            try {
              await run(["show-ref", "--verify", candidate]);
              found = true;
              break;
            } catch {
              /* next */
            }
          }
          if (!found)
            throw new Error(
              "Reference must be a local branch, tag, HEAD or commit",
            );
        }
        return (
          await run([
            "rev-parse",
            "--verify",
            "--end-of-options",
            `${ref}^{commit}`,
          ])
        ).trim();
      };
      const a = await resolve(from);
      const b = await resolve(to);
      const rows = (
        await run([
          "diff",
          "--no-ext-diff",
          "--no-textconv",
          "--no-renames",
          "--name-status",
          "-z",
          a,
          b,
          "--",
        ])
      ).split("\0");
      result.comparison = [];
      for (let i = 0; i + 1 < rows.length; i += 2)
        if (!sensitive(rows[i + 1]))
          result.comparison.push({
            status: rows[i],
            path: redact(rows[i + 1]),
          });
      const versionPaths = [
        ...new Set([
          "package.json",
          ...result.comparison
            .map((change) => change.path)
            .filter(
              (p) =>
                /(?:^|\/)package\.json$/.test(p) &&
                !p.split("/").includes(".."),
            ),
        ]),
      ].slice(0, 20);
      const versionAt = async (
        commit: string,
        file: string,
      ): Promise<string | null> => {
        try {
          const data = JSON.parse(
            await run(["cat-file", "blob", `${commit}:${file}`]),
          );
          return typeof data.version === "string"
            ? redact(data.version).slice(0, 200)
            : null;
        } catch {
          return null;
        }
      };
      const versions = [];
      for (const file of versionPaths) {
        const before = await versionAt(a, file);
        const after = await versionAt(b, file);
        if (before !== after) versions.push({ path: file, before, after });
      }
      result.comparisonRefs = {
        from: redact(from),
        to: redact(to),
        fromCommit: a,
        toCommit: b,
        versions,
      };
      result.commits = (
        await run([
          "log",
          "--max-count=100",
          "--no-show-signature",
          "--no-use-mailmap",
          "--format=%H%x00%s",
          `${a}..${b}`,
        ])
      )
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((row) => {
          const [hash, subject] = row.split("\0");
          return { hash, subject: redact(subject ?? "") };
        });
    }
  } catch (error) {
    if (from || to)
      throw new Error(
        `Local Git comparison failed: ${error && typeof error === "object" && "cmd" in error ? "Git command failed or exceeded local processing limits" : redact((error as Error).message).slice(0, 300)}`,
        { cause: error },
      );
    result.warnings.push(
      "Git analysis unavailable or exceeded a processing limit",
    );
  }
  return result;
}
