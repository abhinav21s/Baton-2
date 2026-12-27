# Architecture

```mermaid
flowchart TD
  CLI[CLI] --> Core[Shared core]
  MCP[MCP stdio server] --> Core
  Agent[Local handoff workflow] --> Core
  Skill[Portable skill] --> CLI
  Skill --> MCP
  Core --> Discovery[Bounded file discovery]
  Core --> Parsers[TS compiler AST / structured manifests]
  Core --> Git[Restricted local Git metadata]
  Core --> Reports[Evidence / compression / snapshots]
```

`packages/core` owns scope validation, privacy, discovery, parsing, dependency relationships, Git, snapshots, relevance and reports. CLI and MCP contain interface validation and artifact routing only. `packages/agent` orchestrates the same engine and performs completeness checks. Bundling includes this one shared source into independent npm packages; there are no unpublished workspace runtime dependencies.

Discovery traverses sorted directories sequentially (concurrency one), reads bounded regular text files and respects nested ignore rules. TypeScript's compiler API extracts imports, exports, static require/dynamic-import calls and identifiers. Python scanning is partial. Structured JSON/TOML/YAML parsers inspect supported manifests without executing configuration files. Findings have observed/documented/inferred categories, confidence and relative references.

Snapshots cache minimized per-file parse results keyed by raw-file SHA-256 fingerprints. A refresh still rereads files to verify fingerprints. Rules, engine version, scope, manifest/lock/ignore and relevant configuration changes invalidate reuse conservatively; all global manifest, Git and relationship analysis is rebuilt. Configuration removal also invalidates reuse. No disk cache is written implicitly.

Git is invoked through fixed execFile argument lists, isolated environment, bounded buffers/timeouts and disabled external diffs, textconv, fsmonitor and hooks. Only local root .git directories are considered. The core never installs dependencies, runs tests or writes assessed project files. Explicit CLI output writing is implemented outside the engine; MCP returns data only.
