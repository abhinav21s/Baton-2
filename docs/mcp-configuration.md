# MCP configuration

Build first. Launch `node /absolute/path/baton/packages/mcp-server/dist/index.js --root /absolute/path/approved-project`. Installed package equivalent: `baton-mcp --root /absolute/path/approved-project`. The root is fixed for the server lifetime; tools have no arbitrary path, URL, shell or code argument. Stdout is reserved for SDK stdio protocol messages, stderr for startup diagnostics.

Example standard client configuration (client-specific installation/UI has not been tested):

```json
{"mcpServers":{"baton":{"command":"node","args":["/absolute/path/baton/packages/mcp-server/dist/index.js","--root","/absolute/path/approved-project","--max-response","500000"]}}}
```

Use escaped Windows paths in JSON, e.g. `C:\\projects\\baton\\packages\\mcp-server\\dist\\index.js`. The approved root may be outside Baton's source tree, provided the host process has authorized access.

Tools: get_project_summary, get_repository_map, get_project_architecture, get_dependency_summary, get_project_conventions, generate_project_context, generate_task_context, get_git_change_summary, generate_handoff, get_pending_tasks, generate_onboarding, generate_pr_description, generate_release_notes, create_project_snapshot, compare_project_snapshots, refresh_project_context.

Most take optional `options` matching the core scope/profile schema. Task requires `task`; release requires `from` and `to`; changes optionally accepts both refs. Handoff/PR accept `notes`. Compare requires validated `before`/`after` snapshot objects, refresh requires `previous` and optional `full`. Snapshots are objects, never arbitrary file paths. Structured responses have a `result` key; failures return isError with bounded diagnostics. Reports include Markdown, structured JSON, measured size and omissions. No tool silently writes files.

Input data is capped at 2 million serialized characters after SDK/schema parsing. Results are capped at 500000 serialized characters by default; `--max-response` accepts 1024..1000000. Text and structuredContent represent the same result, so wire traffic includes both. Reduce maxFiles, scope and profile after a bound error. Validation is not a defense against an untrusted transport process flooding stdio; the host should supervise local processes.

Official SDK client tests verify initialization, discovery, all 16 tools, input validation, result bounds and installation from the generated npm archive. The server uses SDK v1's supported stdio protocol; no desktop client-specific compatibility is implied.
