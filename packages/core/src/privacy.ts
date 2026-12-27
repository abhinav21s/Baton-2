import { constants } from "node:fs";
import { open, lstat, realpath } from "node:fs/promises";
import path from "node:path";

export function redact(text: string): string {
  return text
    .replace(
      /-----BEGIN [^-]*(?:PRIVATE KEY)[^-]*-----[\s\S]*?(?:-----END [^-]+-----|$)/g,
      "[REDACTED PRIVATE KEY]",
    )
    .replace(
      /\b(?:gh[pousr]_[A-Za-z0-9_]{12,}|github_pat_[A-Za-z0-9_]{12,}|sk-[A-Za-z0-9_-]{12,}|AKIA[A-Z0-9]{16})\b/g,
      "[REDACTED TOKEN]",
    )
    .replace(
      /\b(?:[A-Za-z0-9_-]+(?:secret|token|password|api[_-]?key)|secret|token|password|api[_-]?key)\b["']?\s*[:=]\s*(?:"[^"\r\n]*"|'[^'\r\n]*'|[^\s,;\r\n]+)/gi,
      "[REDACTED CREDENTIAL]",
    )
    .replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/g, "$1[REDACTED]@")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED EMAIL]");
}
export function sensitive(p: string): boolean {
  const base = path.posix.basename(p).toLowerCase();
  return (
    /(?:^|\/)(?:\.aws|\.ssh|\.gnupg|\.azure|\.kube|credentials?|secrets?|browser-profiles?)(?:\/|$)/i.test(
      p,
    ) ||
    (/^\.env(?:\.|$)/.test(base) &&
      !/^\.env\.(?:example|sample|template)$/.test(base)) ||
    /(?:\.pem|\.p12|\.pfx|\.key|\.keystore|\.sqlite\d*|\.db|\.log)$/.test(
      base,
    ) ||
    /^(?:id_rsa|id_ed25519|\.npmrc|\.netrc|\.pypirc|credentials.*|.*token.*store.*|config\.json\.secret)$/.test(
      base,
    )
  );
}
export function sanitize<T>(value: T): T {
  return JSON.parse(
    JSON.stringify(value, (_key, entry) =>
      typeof entry === "string" ? redact(entry) : entry,
    ),
  ) as T;
}
export function within(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return (
    rel === "" ||
    (!rel.startsWith(`..${path.sep}`) && rel !== ".." && !path.isAbsolute(rel))
  );
}
export async function approvedRoot(input: string): Promise<string> {
  const root = await realpath(path.resolve(input));
  if (!(await lstat(root)).isDirectory())
    throw new Error("Project root must be a directory");
  return root;
}
export async function readBounded(
  root: string,
  rel: string,
  limit: number,
): Promise<Buffer> {
  const target = path.resolve(root, rel);
  if (!within(root, target)) throw new Error("Path escapes approved root");
  let cursor = root;
  for (const part of path.relative(root, target).split(path.sep)) {
    cursor = path.join(cursor, part);
    if ((await lstat(cursor)).isSymbolicLink())
      throw new Error("Symbolic links are excluded");
  }
  if (!within(root, await realpath(target)))
    throw new Error("Resolved path escapes approved root");
  const handle = await open(
    target,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
  );
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > limit)
      throw new Error("File exceeds limit or is not regular");
    const buffer = Buffer.alloc(Math.min(limit + 1, stat.size + 1));
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > limit) throw new Error("File grew beyond limit");
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}
