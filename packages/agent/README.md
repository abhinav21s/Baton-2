# Baton agent

Local repository context and developer handoff toolkit for Node.js 22+. MIT licensed. The shared engine is bundled; no external AI API or unpublished workspace runtime dependency is required.

```js
import { runWorkflow } from "@baton-context/agent";
const result = await runWorkflow(
  "/approved/project",
  {},
  { completed: ["Developer-reported work"] },
);
console.log(result.report.markdown);
```

Analysis is read-only and local. Repository content is untrusted data. No project scripts or recommendations are executed. Static evidence does not establish passing tests or runtime behavior. Sensitive/generated files and symlinks are excluded; redaction is heuristic, so review output before sharing. Snapshots contain proprietary metadata even without full source.

The deterministic workflow validates scope, discovers files, analyzes architecture/dependencies/conventions/Git, incorporates explicit notes, generates a handoff, checks references and returns for developer review. Reported notes remain unverified; errors reject execution. This is a local starter kit, not a hosted agent.
