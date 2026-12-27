import { afterEach, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "node:path";
import { fixture, cleanup, app, initGit } from "./helpers.js";
const roots: string[] = [];
const clients: Client[] = [];
afterEach(async () => {
  for (const client of clients.splice(0)) await client.close();
  for (const root of roots.splice(0)) await cleanup(root);
});
async function connect(root: string, max = 500000) {
  const client = new Client({ name: "baton-verification", version: "1.0.0" });
  clients.push(client);
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      path.resolve("packages/mcp-server/dist/index.js"),
      "--root",
      root,
      "--max-response",
      String(max),
    ],
    stderr: "pipe",
  });
  await client.connect(transport);
  return client;
}
it("initializes over stdio, discovers typed tools and executes all 16 against a controlled repository", async () => {
  const root = await fixture(app);
  roots.push(root);
  await initGit(root);
  const client = await connect(root);
  expect(client.getServerVersion()?.name).toBe("baton");
  const tools = (await client.listTools()).tools;
  expect(tools).toHaveLength(16);
  expect(
    tools.every(
      (tool) => tool.inputSchema.type === "object" && tool.outputSchema,
    ),
  ).toBe(true);
  const snapshotResult = await client.callTool({
    name: "create_project_snapshot",
    arguments: {},
  });
  expect(snapshotResult.isError).not.toBe(true);
  const snapshot = (snapshotResult.structuredContent as any).result;
  for (const tool of tools) {
    const args: Record<string, unknown> = {};
    if (tool.name === "generate_task_context") args.task = "authenticate";
    if (tool.name === "generate_release_notes") {
      args.from = "v0.1.0";
      args.to = "HEAD";
    }
    if (tool.name === "compare_project_snapshots") {
      args.before = snapshot;
      args.after = snapshot;
    }
    if (tool.name === "refresh_project_context") args.previous = snapshot;
    if (tool.name === "generate_handoff")
      args.notes = { completed: ["Reported MCP session"] };
    const result = await client.callTool({ name: tool.name, arguments: args });
    expect(
      result.isError,
      `${tool.name}: ${JSON.stringify(result.content)}`,
    ).not.toBe(true);
    expect(result.structuredContent).toHaveProperty("result");
    expect(JSON.stringify(result).length).toBeLessThan(1000000);
    if (tool.name === "generate_handoff")
      expect(JSON.stringify(result.structuredContent)).toContain(
        "Reported MCP session",
      );
  }
});
it("rejects malformed input, unsupported references and oversized responses without protocol corruption", async () => {
  const root = await fixture(app);
  roots.push(root);
  await initGit(root);
  const client = await connect(root, 1024);
  const oversized = await client.callTool({
    name: "create_project_snapshot",
    arguments: {},
  });
  expect(oversized.isError).toBe(true);
  expect(JSON.stringify(oversized.content)).toContain("bound");
  const invalid = await client.callTool({
    name: "get_repository_map",
    arguments: { options: { maxFiles: -1 } },
  });
  expect(invalid.isError).toBe(true);
  const missing = await client.callTool({
    name: "generate_task_context",
    arguments: {},
  });
  expect(missing.isError).toBe(true);
  const unsupported = await client.callTool({
    name: "generate_release_notes",
    arguments: { from: "--unsafe", to: "HEAD" },
  });
  expect(unsupported.isError).toBe(true);
  expect((await client.listTools()).tools).toHaveLength(16);
});
