import { build } from "esbuild";
import { format } from "prettier";
import ts from "typescript";
import { mkdir, cp, writeFile, readFile, chmod } from "node:fs/promises";
import path from "node:path";

const names = ["core", "agent", "cli", "mcp-server"];
const compiler = ts.createProgram(
  names.map((name) => `packages/${name}/src/index.ts`),
  {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    declaration: true,
    emitDeclarationOnly: true,
    skipLibCheck: true,
    strict: true,
    esModuleInterop: true,
    rootDir: "packages",
    outDir: ".tmp/types",
  },
);
const diagnostics = ts.getPreEmitDiagnostics(compiler);
if (diagnostics.length) {
  console.error(
    ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCurrentDirectory: process.cwd,
      getCanonicalFileName: (f) => f,
      getNewLine: () => "\n",
    }),
  );
  process.exit(1);
}
if (compiler.emit().emitSkipped) throw new Error("Declaration emit failed");
for (const name of names) {
  await mkdir(`packages/${name}/dist`, { recursive: true });
  await build({
    entryPoints: [`packages/${name}/src/index.ts`],
    outfile: `packages/${name}/dist/index.js`,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    packages: "external",
    sourcemap: false,
  });
  await cp(".tmp/types", `packages/${name}/dist/types`, { recursive: true });
  await writeFile(
    `packages/${name}/dist/index.d.ts`,
    `export * from './types/${name}/src/index.js';\n`,
  );
  await cp("LICENSE", `packages/${name}/LICENSE`);
  const usage = {
    core: 'import { analyze, generateReport } from "@baton-context/core";\nconst snapshot = await analyze("/approved/project");\nconsole.log(generateReport(snapshot).markdown);',
    agent:
      'import { runWorkflow } from "@baton-context/agent";\nconst result = await runWorkflow("/approved/project", {}, { completed: ["Developer-reported work"] });\nconsole.log(result.report.markdown);',
    cli: "baton --help\nbaton context --root /approved/project --out /approved/context --format both\nbaton handoff --root /approved/project --notes /approved/session.json\nbaton snapshot --root /approved/project --out /approved/snapshot",
    "mcp-server": "baton-mcp --root /approved/project --max-response 500000",
  };
  await writeFile(
    `packages/${name}/README.md`,
    `# Baton ${name}\n\nLocal repository context and developer handoff toolkit for Node.js 22+. MIT licensed. The shared engine is bundled; no external AI API or unpublished workspace runtime dependency is required.\n\n\`\`\`${["core", "agent"].includes(name) ? "js" : "sh"}\n${usage[name]}\n\`\`\`\n\nAnalysis is read-only and local. Repository content is untrusted data. No project scripts or recommendations are executed. Static evidence does not establish passing tests or runtime behavior. Sensitive/generated files and symlinks are excluded; redaction is heuristic, so review output before sharing. Snapshots contain proprietary metadata even without full source.\n\n${name === "mcp-server" ? "The server exposes 16 typed stdio tools via the official SDK v1 maintenance line. Configure your client to launch the command above. The approved root is fixed; tools return bounded structuredContent with a result key and never write files. Task requires task, release requires from/to local refs, comparison takes before/after snapshot objects and refresh takes previous. Client-specific desktop certification and marketplace acceptance are not claimed." : name === "cli" ? "Help documents discovery, mapping, architecture/Mermaid, context/task/handoff/onboarding, changes, PR/release drafts, snapshots, comparison, refresh and workflow. Outputs default to stdout. Writes require an explicit destination; existing artifacts require --force. Release notes require --from and --to local refs." : name === "agent" ? "The deterministic workflow validates scope, discovers files, analyzes architecture/dependencies/conventions/Git, incorporates explicit notes, generates a handoff, checks references and returns for developer review. Reported notes remain unverified; errors reject execution. This is a local starter kit, not a hosted agent." : "The engine exports analyze, generateReport, architecture, rankFiles, compareSnapshots and validateSnapshot. Pass an approved previous snapshot as analyze\u0027s third argument for conservative parsing reuse. Assessment options control scope, profile, character and estimated token budgets. Import only approved snapshots."}\n`,
  );
  if (["cli", "mcp-server"].includes(name))
    await chmod(path.resolve(`packages/${name}/dist/index.js`), 0o755);
  await writeFile(
    `packages/${name}/README.md`,
    await format(await readFile(`packages/${name}/README.md`, "utf8"), {
      parser: "markdown",
    }),
  );
  console.log(`Built ${name}`);
}
const root = JSON.parse(await readFile("package.json", "utf8"));
for (const name of names)
  if (
    JSON.parse(await readFile(`packages/${name}/package.json`, "utf8"))
      .version !== root.version
  )
    throw new Error(`Version mismatch: ${name}`);
