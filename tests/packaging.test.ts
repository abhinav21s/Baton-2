import { expect, it } from "vitest";
import { readFile, readdir } from "node:fs/promises";
import { unzipSync, strFromU8 } from "fflate";
import { createHash } from "node:crypto";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fixture, cleanup, app } from "./helpers.js";
const exec = promisify(execFile);
it("validates skill/agent ZIP contents, bundled entrypoints and all artifact checksums", async () => {
  const skill = unzipSync(await readFile("dist/baton-v1.0.0-skill.zip"));
  expect(strFromU8(skill["SKILL.md"])).toMatch(/^---\nname: baton/);
  expect(skill).toHaveProperty("references/workflows.md");
  expect(skill).toHaveProperty("assets/HANDOFF.template.md");
  const agent = unzipSync(await readFile("dist/baton-v1.0.0-agent.zip"));
  expect(agent).toHaveProperty("agent.json");
  expect(agent).toHaveProperty("packages/baton-v1.0.0-cli.tgz");
  for (const files of [skill, agent])
    for (const name of Object.keys(files))
      expect(name).not.toMatch(/node_modules|\.git\/|\.env$|\.pem$/);
  const checksums = await readFile("dist/baton-v1.0.0-checksums.txt", "utf8");
  for (const line of checksums.trim().split("\n")) {
    const [hash, file] = line.split("  ");
    expect(
      createHash("sha256")
        .update(await readFile(path.join("dist", file)))
        .digest("hex"),
    ).toBe(hash);
  }
  for (const kind of ["cli", "mcp", "core", "agent"]) {
    const listing = (
      await exec("tar", ["-tzf", `dist/baton-v1.0.0-${kind}.tgz`], {
        windowsHide: true,
      })
    ).stdout;
    expect(listing).toContain("package/dist/index.js");
    expect(listing).toContain("package/LICENSE");
    expect(listing).not.toContain("node_modules/");
  }
});
it("installs generated CLI and MCP npm packages in an isolated directory and executes both", async () => {
  const directory = await fixture({
    "package.json":
      '{"name":"baton-isolated-install","private":true,"type":"module"}',
  });
  const root = await fixture(app);
  try {
    const npmCli = process.env.npm_execpath;
    if (!npmCli) throw new Error("Run tests through npm scripts");
    await exec(
      process.execPath,
      [
        npmCli,
        "install",
        "--prefer-offline",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        "--cache",
        path.resolve(".tmp/npm-cache"),
        path.resolve("dist/baton-v1.0.0-cli.tgz"),
        path.resolve("dist/baton-v1.0.0-mcp.tgz"),
      ],
      {
        cwd: directory,
        timeout: 120000,
        maxBuffer: 2000000,
        windowsHide: true,
      },
    );
    expect(
      await readdir(path.join(directory, "node_modules/@baton-context")),
    ).toContain("cli");
    const installedCli = path.join(
      directory,
      "node_modules/@baton-context/cli/dist/index.js",
    );
    const out = await exec(
      process.execPath,
      [installedCli, "discover", "--root", root],
      { cwd: directory, windowsHide: true },
    );
    expect(JSON.parse(out.stdout).project.name).toBe("controlled-app");
    const client = new Client({
      name: "installed-package-check",
      version: "1.0.0",
    });
    try {
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: [
            path.join(
              directory,
              "node_modules/@baton-context/mcp-server/dist/index.js",
            ),
            "--root",
            root,
          ],
          stderr: "pipe",
        }),
      );
      expect((await client.listTools()).tools).toHaveLength(16);
      const result = await client.callTool({
        name: "get_project_summary",
        arguments: {},
      });
      expect(result.isError).not.toBe(true);
    } finally {
      await client.close();
    }
  } finally {
    await cleanup(root);
    await cleanup(directory);
  }
}, 180000);
