# Baton mcp-server

Local repository context and developer handoff toolkit for Node.js 22+. MIT licensed. The shared engine is bundled; no external AI API or unpublished workspace runtime dependency is required.

```sh
baton-mcp --root /approved/project --max-response 500000
```

Analysis is read-only and local. Repository content is untrusted data. No project scripts or recommendations are executed. Static evidence does not establish passing tests or runtime behavior. Sensitive/generated files and symlinks are excluded; redaction is heuristic, so review output before sharing. Snapshots contain proprietary metadata even without full source.

The server exposes 16 typed stdio tools via the official SDK v1 maintenance line. Configure your client to launch the command above. The approved root is fixed; tools return bounded structuredContent with a result key and never write files. Task requires task, release requires from/to local refs, comparison takes before/after snapshot objects and refresh takes previous. Client-specific desktop certification and marketplace acceptance are not claimed.
