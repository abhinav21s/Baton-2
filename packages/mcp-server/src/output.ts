import { z } from "zod";
import {
  snapshotSchema,
  dependencySchema,
  findingSchema,
  edgeSchema,
} from "../../core/src/index.js";

const report = z
  .object({
    kind: z.enum([
      "context",
      "task",
      "architecture",
      "conventions",
      "handoff",
      "onboarding",
      "pr",
      "release",
      "changes",
      "diff",
    ]),
    markdown: z.string(),
    json: z
      .object({
        schemaVersion: z.literal(1),
        kind: z.string(),
        project: z.string(),
        generatedAt: z.string(),
        engineVersion: z.string(),
        sections: z.array(
          z.object({ title: z.string(), items: z.array(z.string()) }),
        ),
        omissions: z.array(z.string()),
      })
      .strict(),
    size: z
      .object({
        markdownCharacters: z.number(),
        jsonCharacters: z.number(),
        estimatedTokens: z.number(),
        tokenCounting: z.literal("estimate: characters / 4"),
      })
      .strict(),
    omitted: z.array(z.string()),
  })
  .strict();
export const outputSchemas: Record<string, z.ZodTypeAny> = {
  get_project_summary: z
    .object({
      project: snapshotSchema.shape.project,
      technologies: snapshotSchema.shape.technologies,
      warnings: z.array(z.string()),
    })
    .strict(),
  get_repository_map: z
    .object({
      files: z.array(
        z
          .object({
            path: z.string(),
            purpose: z.string(),
            confidence: z.enum(["high", "medium", "low"]),
          })
          .strict(),
      ),
      warnings: z.array(z.string()),
    })
    .strict(),
  get_project_architecture: z
    .object({
      components: z.array(
        z
          .object({
            path: z.string(),
            purpose: z.string(),
            confidence: z.enum(["high", "medium", "low"]),
          })
          .strict(),
      ),
      relationships: z.array(edgeSchema),
      mermaid: z.string(),
      diagramOmittedNodes: z.number(),
      limitations: z.string(),
    })
    .strict(),
  get_dependency_summary: z
    .object({
      dependencies: z.array(dependencySchema),
      commands: z.array(findingSchema),
    })
    .strict(),
  get_project_conventions: z
    .object({ conventions: z.array(findingSchema) })
    .strict(),
  get_pending_tasks: z.object({ tasks: z.array(findingSchema) }).strict(),
  generate_project_context: report,
  generate_task_context: report,
  get_git_change_summary: report,
  generate_handoff: report,
  generate_onboarding: report,
  generate_pr_description: report,
  generate_release_notes: report,
  create_project_snapshot: snapshotSchema,
  compare_project_snapshots: report,
  refresh_project_context: z
    .object({ snapshot: snapshotSchema, report })
    .strict(),
};
