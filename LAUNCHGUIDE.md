# Baton MCP server

## Product and use cases

Baton creates evidence-based repository context for developers resuming work, onboarding teammates or transferring a handoff between coding assistants. It runs locally, uses a shared deterministic engine and requires no AI model, database or API subscription. Category: Developer Tools. Tags: repository, context, handoff, onboarding, architecture, snapshots, MCP. Version: 1.0.0. Pricing: free. License: MIT.

## Runtime and installation

Node.js 22+ and npm. Git is optional for local history/status features. From the source project run `npm ci` and `npm run build`. Launch `node packages/mcp-server/dist/index.js --root /absolute/approved/project`. Alternatively install the generated `dist/baton-v1.0.0-mcp.tgz` package and use `baton-mcp --root /absolute/approved/project`.

```json
{"mcpServers":{"baton":{"command":"node","args":["/absolute/path/baton/packages/mcp-server/dist/index.js","--root","/absolute/approved/project"]}}}
```

The user must choose the project root explicitly. No environment variables, credentials, paid keys or remote endpoints are required. This is a local stdio server; no hosted service is offered. Package names describe local artifacts, not a claim that an npm namespace is registered.

## Tools and outputs

get_project_summary, get_repository_map, get_project_architecture, get_dependency_summary, get_project_conventions, generate_project_context, generate_task_context, get_git_change_summary, generate_handoff, get_pending_tasks, generate_onboarding, generate_pr_description, generate_release_notes, create_project_snapshot, compare_project_snapshots, refresh_project_context.

Tools take typed scope/profile options; task context requires a task, release notes require two selected local refs, comparison requires two snapshot objects and refresh requires a previous snapshot. Handoff and PR tools accept explicit developer notes. Outputs are bounded text/structured JSON. The configured root is fixed; no tool takes arbitrary paths, URLs, commands or executable code. MCP tools never write artifacts.

## Permissions and limitations

The engine reads bounded regular text files in the approved repository and runs restricted read-only Git operations when safe metadata is available. It excludes credentials, generated files and symlinks, applies ignore rules and redacts common secret patterns. Repository text remains untrusted data. No project scripts, recommendations, source uploads, fetches or external model calls run. Review outputs before sharing; redaction is heuristic and snapshots can contain proprietary metadata.

JS/TS analysis uses the TypeScript compiler AST. Python is partial static analysis; other ecosystems primarily have manifest-level support. Reports distinguish observed, documented, reported, inferred and unknown information. Declared tests are not reported as passing. Git worktree configs, metadata includes/links/alternates and promisor object stores are conservatively refused. See docs/limitations.md and docs/privacy.md.

## Validation and listing status

See docs/verification.md for executed local checks, official SDK-client tool tests and isolated npm-package installation. Client-specific desktop setup and marketplace acceptance are unverified. Repository/owner/contact URLs must be supplied by the owner before submission. No listing, account, upload or publication has been created. This guide is original descriptive metadata; marketplace autofill has not been tested.
