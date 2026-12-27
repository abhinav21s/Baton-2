# Baton

Baton is a free, local repository context and developer handoff toolkit. It helps developers resume work, onboard teammates and move useful context between AI coding assistants without giving the analyzer access to private conversations or external accounts.

Version 1.0.0. Node.js 22 or later. MIT licensed. No model, API key, database or hosted service is required. The original brief uses RepoIQ; this implementation consistently uses the requested project name **Baton**. Package names are local release candidates, not claims of npm publication or name ownership.

## Start locally

```sh
npm ci
npm run build
node packages/cli/dist/index.js context --root ./examples/typescript-app --out ./.tmp/context --format both
node packages/cli/dist/index.js handoff --root ./examples/typescript-app --notes ./examples/session-notes.json
node packages/cli/dist/index.js task --root ./examples/typescript-app --task "understand authentication" --profile compact
node packages/cli/dist/index.js workflow --root ./examples/python-app
```

Use `--help` for all options. Output directories must be explicit; existing artifacts require `--force`. Project scripts are recorded as data and never executed by the analyzer. CLI discovery/map output and snapshots are bounded by assessment limits; context reports additionally support character and estimated token budgets.

## Included

- One TypeScript core shared by the CLI, stdio MCP server, portable Agent Skill and deterministic workflow.
- Manifest and framework discovery, purposeful file maps, TypeScript syntax-tree import analysis, static Python imports, workspace dependencies, npm lockfile resolved versions and confidence labels.
- Restricted local Git status/history/reference comparisons; context, conventions, architecture/Mermaid, task, onboarding, handoff, PR and release drafts.
- Validated versioned snapshots, scope-aware comparison, fingerprint-based parsing reuse with conservative configuration invalidation.
- Privacy exclusions, layered ignore files, symlink rejection, redaction and processing/output limits.
- Executed automated tests, example-generation and benchmark scripts, local installable packages and marketplace submission drafts.

## Support

| Ecosystem | Implemented analysis |
| --- | --- |
| JS/TS, Node, React, Next, Express, Vue/Nuxt/Angular dependencies | npm manifests/scripts/lockfile, TypeScript compiler AST for JS/TS imports and identifiers, relative file and workspace edges |
| Python, Flask, Django, FastAPI | Structured pyproject TOML/Poetry and requirements declarations, simple static imports/definitions, TODOs; partial, no Python AST or runtime resolver |
| Go, Rust, PHP/Laravel, Java/Spring Boot | Manifest-level detection; Go/Cargo/Composer direct dependencies, Java framework markers only |
| SQL, Docker, Compose, common monorepo tools | File/declaration evidence; no topology/runtime execution |
| Other ecosystems | Unknown or unsupported; no semantic claims |

See [CLI](docs/cli.md), [installation](docs/installation.md), [architecture](docs/architecture.md), [context format](docs/context-format.md), [privacy](docs/privacy.md), [limitations](docs/limitations.md), [snapshot format](docs/snapshot-format.md) and [measured benchmarks](docs/benchmark-results.json).

## Use with AI agents

Copy `skills/baton` into your client's skill directory or use the generated skill ZIP. [SKILL.md](skills/baton/SKILL.md) includes a manual-review fallback when local tools cannot access your project. A remote Agensi session does not automatically have local filesystem access.

Configure a standard MCP client to launch the built server:

```json
{"mcpServers":{"baton":{"command":"node","args":["/absolute/path/baton/packages/mcp-server/dist/index.js","--root","/absolute/path/approved-project"]}}}
```

The server exposes 16 tools, returns bounded structured data and never writes reports. Interoperability is verified with the official SDK client; no named desktop client is claimed as tested. See [MCP configuration](docs/mcp-configuration.md).

The [agent workflow](docs/agent-workflow.md) runs locally via `workflow` or the reusable `runWorkflow` API. It is a deterministic starter kit, not a hosted agent.

## Snapshots and handoffs

```sh
node packages/cli/dist/index.js snapshot --root ./examples/typescript-app --out ./.tmp/before
node packages/cli/dist/index.js refresh --root ./examples/typescript-app --previous ./.tmp/before/PROJECT_SNAPSHOT.json --out ./.tmp/after --format both
node packages/cli/dist/index.js compare --before ./.tmp/before/PROJECT_SNAPSHOT.json --after ./.tmp/after/PROJECT_SNAPSHOT.json
```

Developer notes label reported completed work, decisions, blockers and pending tasks separately from observations. Test status remains unknown unless checked independently; Baton never invents previous sessions. Representative reports are generated into [examples/outputs](examples/outputs).

## Development and distribution

Run `npm run lint`, `npm run typecheck`, `npm run build`, `npm test`, `npm run test:integration`, `npm run test:mcp`, `npm run test:agent` and `npm run test:coverage`. `npm run examples` regenerates controlled outputs. `npm run benchmark` records the actual environment, timing, heap and output size for synthetic repositories. No performance claims are made from unmeasured scenarios.

`npm run package:all` produces versioned CLI/MCP/core/agent npm archives, skill and agent ZIPs and SHA-256 checksums in `dist`. Individual `package:skill`, `package:cli`, `package:mcp` and `package:agent` scripts are available. [Marketplace notes](marketplaces/README.md) document checked requirements and unresolved listing details; nothing is published or registered automatically.

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [CHANGELOG.md](CHANGELOG.md) and [LICENSE](LICENSE).

Executed release checks and current coverage are recorded in [verification](docs/verification.md). Marketplace submission guidance is also available in [LAUNCHGUIDE.md](LAUNCHGUIDE.md).
