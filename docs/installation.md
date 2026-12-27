# Installation

Requirements: Node.js >=22, npm and optional Git on PATH. Git is needed only for local history/status features. The official MCP SDK v1 maintenance line is used with compatible Zod 3; the lockfile records installed versions. Its supported protocol generation is 2025-11-25; no v2-only features are claimed.

From this source directory run `npm ci` and `npm run build`. Execute `node packages/cli/dist/index.js --help`. `npm run package:all` produces local archives; nothing is published.

Install a generated CLI with `npm install -g ./dist/baton-v1.0.0-cli.tgz`. This provides `baton`. Install MCP with `npm install -g ./dist/baton-v1.0.0-mcp.tgz`; this provides `baton-mcp`. These packages bundle shared engine code and declare their actual runtime dependencies. A network connection is needed for dependency installation unless npm's cache is already populated; analysis itself requires no network.

For library use, install `dist/baton-v1.0.0-core.tgz` or `dist/baton-v1.0.0-agent.tgz` into your project. Named package paths refer to the local artifacts and are not claims of publication. Core/agent npm packages include declaration files. The root package-lock.json makes source installation reproducible.

For the skill, unzip the skill archive into a folder named `baton` in your host's supported skill directory, preserving SKILL.md, references and assets. Agensi submission metadata is under marketplaces; its remote environment does not grant access to a local repository. See the skill's manual fallback when local integrations are unavailable.
