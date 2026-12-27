# Local agent starter kit

This is a reusable deterministic workflow, not a hosted agent or autonomous code-writing service. No external AI model is integrated; optional interpretation can be performed separately by the user's authorized host, with any external sharing explicitly approved there.

From the source tree run `npm ci`, `npm run build`, then `node packages/cli/dist/index.js workflow --root ./examples/typescript-app --notes ./examples/session-notes.json --format both --out ./.tmp/handoff`. The engine accepts an explicit local root and optional task and developer notes. Notes are labeled reported rather than independently verified.

The agent ZIP includes the installable CLI and agent npm archives, this guide, session-note example and `agent.json`. Extract it, install `packages/baton-v1.0.0-cli.tgz` using npm, then run `baton workflow --root /approved/project --notes examples/session-notes.json`. The reusable library can be installed from the included agent tgz and imported:

```js
import { runWorkflow } from '@baton-context/agent';
const result = await runWorkflow('/approved/project', { task: 'understand authentication' }, { completed: ['Developer-reported session work'] });
console.log(result.report.markdown);
```

Stages validate scope, discover files/technologies, analyze architecture/dependencies, collect conventions, review Git, incorporate explicit notes, generate artifacts, verify references, disclose limitations, and return results for developer review. Each completed stage has a trace entry. Errors reject execution instead of returning fabricated success; they do not trigger modifications or recommendations.

The workflow uses the shared core directly and returns a snapshot and report. The CLI workflow writes only explicitly requested destination artifacts. The agent does not retrieve private conversations, contact accounts, fetch Git refs or execute project commands. AI Agent Store metadata is a local starter-kit description; its listing form is not a verified machine-readable import specification.
