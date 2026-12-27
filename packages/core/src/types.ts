import { z } from "zod";
import ts from "typescript";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";

const ownRequire = createRequire(import.meta.url);
function parserVersion(name: string): string {
  let dir = path.dirname(ownRequire.resolve(name));
  for (let level = 0; level < 4; level++) {
    try {
      const metadata = JSON.parse(
        readFileSync(path.join(dir, "package.json"), "utf8"),
      );
      if (metadata.name === name) return String(metadata.version);
    } catch {
      /* Only inspect this program's installed dependency metadata. */
    }
    dir = path.dirname(dir);
  }
  return "unknown";
}

export const VERSION = "1.0.0";
export const RULES = `baton-1-ts${ts.version}-python-static-1-${["smol-toml", "yaml", "ignore", "zod"].map((name) => `${name}${parserVersion(name)}`).join("-")}`;
export const optionsSchema = z
  .object({
    profile: z.enum(["compact", "balanced", "detailed"]).default("balanced"),
    maxDepth: z.number().int().min(0).max(30).default(12),
    maxFiles: z.number().int().min(1).max(20000).default(3000),
    maxFileBytes: z.number().int().min(128).max(2000000).default(200000),
    maxTotalBytes: z.number().int().min(128).max(100000000).default(20000000),
    timeoutMs: z.number().int().min(10).max(120000).default(15000),
    characterBudget: z.number().int().min(512).max(1000000).optional(),
    estimatedTokenBudget: z.number().int().min(128).max(250000).optional(),
    task: z.string().max(4000).optional(),
    include: z.array(z.string().max(500)).max(100).default([]),
    exclude: z.array(z.string().max(500)).max(100).default([]),
  })
  .strict();
export type Options = z.infer<typeof optionsSchema>;
export const findingSchema = z
  .object({
    text: z.string().max(2000),
    source: z.string().max(1000),
    kind: z.enum(["observed", "documented", "inferred"]),
    confidence: z.enum(["high", "medium", "low"]),
  })
  .strict();
export type Finding = z.infer<typeof findingSchema>;
export const relativePathSchema = z
  .string()
  .min(1)
  .max(1000)
  .refine(
    (value) =>
      !/^(?:[A-Za-z]:|[\\/])/.test(value) &&
      !value
        .split(/[\\/]/)
        .some((part) => part === ".." || part === "." || part === ""),
    "Expected a normalized relative path",
  );
export const fileSchema = z
  .object({
    path: relativePathSchema,
    bytes: z.number().nonnegative(),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    purpose: z.string().max(100),
    confidence: z.enum(["high", "medium", "low"]),
    imports: z.array(z.string().max(500)).max(2000),
    identifiers: z.array(z.string().max(500)).max(500),
    findings: z.array(findingSchema).max(500),
  })
  .strict();
export type FileRecord = z.infer<typeof fileSchema>;
export const dependencySchema = z
  .object({
    name: z.string(),
    declared: z.string(),
    resolved: z.string().optional(),
    type: z.enum(["runtime", "development", "workspace"]),
    source: z.string(),
  })
  .strict();
export type Dependency = z.infer<typeof dependencySchema>;
export const edgeSchema = z
  .object({
    from: relativePathSchema,
    to: relativePathSchema,
    kind: z.enum(["observed", "inferred"]),
    evidence: z.string(),
  })
  .strict();
export type Edge = z.infer<typeof edgeSchema>;
export const gitSchema = z
  .object({
    available: z.boolean(),
    branch: z.string().nullable(),
    commit: z.string().nullable(),
    tags: z.array(z.string()),
    commits: z.array(z.object({ hash: z.string(), subject: z.string() })),
    changes: z.array(
      z.object({
        path: z.string(),
        index: z.string(),
        worktree: z.string(),
        category: z.string(),
        classification: z.literal("observed"),
      }),
    ),
    comparison: z
      .array(z.object({ status: z.string(), path: z.string() }))
      .optional(),
    comparisonRefs: z
      .object({
        from: z.string(),
        to: z.string(),
        fromCommit: z.string(),
        toCommit: z.string(),
        versions: z.array(
          z
            .object({
              path: relativePathSchema,
              before: z.string().nullable(),
              after: z.string().nullable(),
            })
            .strict(),
        ),
      })
      .strict()
      .optional(),
    warnings: z.array(z.string()),
  })
  .strict();
export type GitState = z.infer<typeof gitSchema>;
export const snapshotSchema = z
  .object({
    schemaVersion: z.literal(1),
    engineVersion: z.string(),
    rulesVersion: z.string(),
    generatedAt: z.string().datetime(),
    project: z
      .object({ name: z.string(), purpose: z.string(), source: z.string() })
      .strict(),
    scope: optionsSchema,
    files: z.array(fileSchema).max(20000),
    technologies: z.array(
      z
        .object({
          name: z.string(),
          support: z.enum(["deep", "manifest", "partial", "unsupported"]),
          source: z.string(),
        })
        .strict(),
    ),
    dependencies: z.array(dependencySchema),
    commands: z.array(findingSchema),
    conventions: z.array(findingSchema),
    tasks: z.array(findingSchema),
    edges: z.array(edgeSchema),
    git: gitSchema,
    warnings: z.array(z.string()),
    metrics: z
      .object({
        durationMs: z.number(),
        bytesRead: z.number(),
        filesParsed: z.number(),
        filesReused: z.number(),
        heapBytes: z.number(),
      })
      .strict(),
  })
  .strict();
export type Snapshot = z.infer<typeof snapshotSchema>;
export const notesSchema = z
  .object({
    completed: z.array(z.string().max(2000)).max(100).default([]),
    decisions: z.array(z.string().max(2000)).max(100).default([]),
    blockers: z.array(z.string().max(2000)).max(100).default([]),
    pending: z.array(z.string().max(2000)).max(100).default([]),
    notes: z.string().max(10000).default(""),
    motivation: z.string().max(4000).default(""),
  })
  .strict();
export type Notes = z.infer<typeof notesSchema>;
