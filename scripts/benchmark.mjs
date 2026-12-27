import { analyze, generateReport } from "../packages/core/dist/index.js";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
await mkdir(".tmp", { recursive: true });
const rows = [];
for (const count of [50, 250, 1000]) {
  const root = await mkdtemp(path.resolve(".tmp/benchmark-"));
  try {
    const structure =
      count === 50
        ? "flat"
        : count === 250
          ? "layered-source"
          : "ten-workspace-monorepo";
    await writeFile(
      path.join(root, "package.json"),
      JSON.stringify({
        name: "synthetic-benchmark",
        private: true,
        ...(count === 1000 ? { workspaces: ["packages/*"] } : {}),
      }),
    );
    const paths = Array.from({ length: count }, (_, i) =>
      count === 50
        ? `module-${i}.ts`
        : count === 250
          ? `src/group-${Math.floor(i / 25)}/module-${i}.ts`
          : `packages/package-${Math.floor(i / 100)}/src/module-${i}.ts`,
    );
    for (let i = 0; i < count; i++) {
      await mkdir(path.dirname(path.join(root, paths[i])), { recursive: true });
      let specifier = i
        ? path.posix
            .relative(path.posix.dirname(paths[i]), paths[i - 1])
            .replace(/\.ts$/, ".js")
        : "";
      if (specifier && !specifier.startsWith(".")) specifier = "./" + specifier;
      await writeFile(
        path.join(root, paths[i]),
        `${i ? `import { value as previous } from '${specifier}';\n` : ""}export const value = ${i ? "previous + 1" : "0"}; // TODO: review synthetic module\n`,
      );
    }
    if (count === 1000)
      for (let i = 0; i < 10; i++)
        await writeFile(
          path.join(root, `packages/package-${i}/package.json`),
          JSON.stringify({
            name: `@benchmark/package-${i}`,
            version: "1.0.0",
            ...(i
              ? {
                  dependencies: {
                    [`@benchmark/package-${i - 1}`]: "workspace:*",
                  },
                }
              : {}),
          }),
        );
    const start = performance.now();
    const full = await analyze(root);
    const fullWall = performance.now() - start;
    const generationStart = performance.now();
    const report = generateReport(full);
    const contextMs = performance.now() - generationStart;
    const snapshotStart = performance.now();
    const snapshotJson = JSON.stringify(full);
    const snapshotMs = performance.now() - snapshotStart;
    await writeFile(
      path.join(root, paths[0]),
      "export const value = 100; // TODO: review changed synthetic module\n",
    );
    const incrementalStart = performance.now();
    const refreshed = await analyze(root, {}, full);
    const incrementalMs = performance.now() - incrementalStart;
    const changedFullStart = performance.now();
    const changedFull = await analyze(root);
    const changedFullMs = performance.now() - changedFullStart;
    if (
      JSON.stringify(refreshed.files) !== JSON.stringify(changedFull.files) ||
      JSON.stringify(refreshed.edges) !== JSON.stringify(changedFull.edges)
    )
      throw new Error("Benchmark parity failed");
    rows.push({
      syntheticSourceFiles: count,
      structure,
      assessedFiles: full.files.length,
      discoveryAndAnalysisMs: fullWall,
      contextGenerationMs: contextMs,
      snapshotSerializationMs: snapshotMs,
      incrementalRefreshMs: incrementalMs,
      changedStateFullAnalysisMs: changedFullMs,
      reused: refreshed.metrics.filesReused,
      parsed: refreshed.metrics.filesParsed,
      contextCharacters: report.size.markdownCharacters,
      snapshotBytes: Buffer.byteLength(snapshotJson),
      heapUsedBytesAfterAnalysis: full.metrics.heapBytes,
      parity: true,
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
const result = {
  generatedAt: new Date().toISOString(),
  environment: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    osRelease: os.release(),
    cpu: os.cpus()[0]?.model,
    totalMemoryBytes: os.totalmem(),
  },
  method:
    "One full analysis and one changed-file refresh per size, all in one Node.js process with no cold-start isolation or repeated trials; filesystem caches, JS warm-up and concurrent system load are uncontrolled. Discovery time includes reading, parsing and Git detection. Snapshot timing measures serialization only; input fingerprints require rereading files. Heap is process heap, not isolated peak memory. No universal speedup claim.",
  results: rows,
};
await writeFile(
  "docs/benchmark-results.json",
  JSON.stringify(result, null, 2) + "\n",
);
console.log(JSON.stringify(result, null, 2));
