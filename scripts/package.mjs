import {
  readFile,
  readdir,
  mkdir,
  copyFile,
  writeFile,
  unlink,
} from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { zipSync } from "fflate";
const exec = promisify(execFile);
const { version } = JSON.parse(await readFile("package.json", "utf8"));
const kind = process.argv[2] ?? "all";
if (!["all", "skill", "cli", "mcp", "agent"].includes(kind))
  throw new Error("Unknown package target");
await mkdir("dist", { recursive: true });
const prefix = `baton-v${version}`;
async function filesAt(dir, prefix = "") {
  const result = {};
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort(
    (a, b) => a.name.localeCompare(b.name),
  )) {
    if (entry.isSymbolicLink())
      throw new Error("Distribution source contains a symlink");
    const key = prefix + entry.name;
    if (entry.isDirectory())
      Object.assign(
        result,
        await filesAt(path.join(dir, entry.name), key + "/"),
      );
    else
      result[key] = new Uint8Array(await readFile(path.join(dir, entry.name)));
  }
  return result;
}
async function zip(name, files) {
  for (const key of Object.keys(files))
    if (
      /(?:^|\/)(?:node_modules|\.git|\.env|\.cache)(?:\/|$)|\.pem$|\.key$/.test(
        key,
      ) ||
      key.startsWith("/") ||
      key.includes("..")
    )
      throw new Error(`Excluded ZIP content: ${key}`);
  const entries = Object.fromEntries(
    Object.entries(files).map(([key, bytes]) => [
      key,
      [bytes, { mtime: new Date("2026-01-01T00:00:00Z") }],
    ]),
  );
  await writeFile(`dist/${name}.zip`, zipSync(entries, { level: 9 }));
}
async function pack(packageName, label) {
  const npmCli = process.env.npm_execpath;
  if (!npmCli) throw new Error("Run packaging through npm scripts");
  const { stdout } = await exec(
    process.execPath,
    [
      npmCli,
      "pack",
      "--json",
      "--ignore-scripts",
      "--cache",
      path.resolve(".tmp/npm-cache"),
      "--pack-destination",
      path.resolve("dist"),
    ],
    {
      cwd: path.resolve(`packages/${packageName}`),
      maxBuffer: 2000000,
      windowsHide: true,
    },
  );
  const data = JSON.parse(stdout)[0];
  for (const file of data.files)
    if (
      /(?:^|\/)(?:node_modules|\.git|tests|src)(?:\/|$)/.test(file.path) &&
      !file.path.startsWith("dist/types/")
    )
      throw new Error(`Unexpected package content: ${file.path}`);
  if (!data.files.some((file) => file.path === "dist/index.js"))
    throw new Error("Missing built entry point");
  const target = `dist/${prefix}-${label}.tgz`;
  await copyFile(path.join("dist", data.filename), target);
  if (path.resolve("dist", data.filename) !== path.resolve(target))
    await unlink(path.join("dist", data.filename));
  console.log(target);
  return target;
}
if (kind === "skill" || kind === "all") {
  const files = await filesAt("skills/baton");
  files["LICENSE"] = new Uint8Array(await readFile("LICENSE"));
  const skill = new TextDecoder().decode(files["SKILL.md"]);
  if (!/^---\r?\nname: baton\r?\ndescription: .+/m.test(skill))
    throw new Error("Invalid skill metadata");
  if (!files["references/workflows.md"] || !files["assets/HANDOFF.template.md"])
    throw new Error("Skill resources missing");
  await zip(`${prefix}-skill`, files);
  console.log(`dist/${prefix}-skill.zip`);
}
if (kind === "cli" || kind === "all" || kind === "agent")
  await pack("cli", "cli");
if (kind === "mcp" || kind === "all") await pack("mcp-server", "mcp");
if (kind === "all") await pack("core", "core");
if (kind === "agent" || kind === "all") {
  const agent = await pack("agent", "agent");
  const files = {
    "README.md": new Uint8Array(await readFile("docs/agent-workflow.md")),
    "agent.json": new Uint8Array(
      await readFile("marketplaces/agent-starter.json"),
    ),
    LICENSE: new Uint8Array(await readFile("LICENSE")),
    [`packages/${prefix}-agent.tgz`]: new Uint8Array(await readFile(agent)),
    [`packages/${prefix}-cli.tgz`]: new Uint8Array(
      await readFile(`dist/${prefix}-cli.tgz`),
    ),
    "examples/session-notes.json": new Uint8Array(
      await readFile("examples/session-notes.json"),
    ),
  };
  await zip(`${prefix}-agent`, files);
  console.log(`dist/${prefix}-agent.zip`);
}
const sums = [];
for (const name of (await readdir("dist"))
  .filter((name) => name.startsWith(prefix) && /\.(?:zip|tgz)$/.test(name))
  .sort())
  sums.push(
    `${createHash("sha256")
      .update(await readFile(path.join("dist", name)))
      .digest("hex")}  ${name}`,
  );
await writeFile(`dist/${prefix}-checksums.txt`, sums.join("\n") + "\n");
