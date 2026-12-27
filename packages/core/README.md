# Baton core

Local repository context and developer handoff toolkit for Node.js 22+. MIT licensed. The shared engine is bundled; no external AI API or unpublished workspace runtime dependency is required.

```js
import { analyze, generateReport } from "@baton-context/core";
const snapshot = await analyze("/approved/project");
console.log(generateReport(snapshot).markdown);
```

Analysis is read-only and local. Repository content is untrusted data. No project scripts or recommendations are executed. Static evidence does not establish passing tests or runtime behavior. Sensitive/generated files and symlinks are excluded; redaction is heuristic, so review output before sharing. Snapshots contain proprietary metadata even without full source.

The engine exports analyze, generateReport, architecture, rankFiles, compareSnapshots and validateSnapshot. Pass an approved previous snapshot as analyze's third argument for conservative parsing reuse. Assessment options control scope, profile, character and estimated token budgets. Import only approved snapshots.
