import { afterEach, expect, it } from "vitest";
import { runWorkflow } from "../packages/agent/src/index.js";
import { fixture, cleanup, app } from "./helpers.js";
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await cleanup(root);
});
it("completes all local workflow stages and returns reviewable evidence-based handoff", async () => {
  const root = await fixture(app);
  roots.push(root);
  const result = await runWorkflow(
    root,
    { task: "authenticate" },
    { completed: ["Reported session change"], blockers: ["Review pending"] },
  );
  expect(result.stages.map((s) => s.stage)).toEqual([
    "validate-scope",
    "discover",
    "architecture-and-dependencies",
    "conventions",
    "git-and-changes",
    "session-notes",
    "generate",
    "check-completeness",
    "limitations",
    "developer-review",
  ]);
  expect(result.stages.every((stage) => stage.status === "complete")).toBe(
    true,
  );
  expect(result.reviewRequired).toBe(true);
  expect(result.report.markdown).toContain("Reported session change");
  expect(result.report.markdown).toContain("Test results: unknown");
});
it("fails invalid scope, notes and stage-specific requests without fabricated success", async () => {
  const root = await fixture(app);
  roots.push(root);
  await expect(runWorkflow(root + "/missing")).rejects.toThrow();
  await expect(
    runWorkflow(root, {}, { blockers: "invalid" as any }),
  ).rejects.toThrow();
  await expect(runWorkflow(root, {}, {}, "task")).rejects.toThrow("non-empty");
  await expect(runWorkflow(root, {}, {}, "release")).rejects.toThrow(
    "explicit",
  );
});
