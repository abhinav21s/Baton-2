# Security reporting

Do not include real credentials or proprietary repository data in public reports. Provide a minimized synthetic reproduction, affected version, expected boundary and observed behavior. The project has no configured public security contact yet; use the future repository owner's private reporting channel once established.

The primary boundary is local read-only repository analysis. Sensitive exclusions, redaction, symlink checks, processing limits and restricted Git commands reduce accidental exposure; they do not provide a hostile multi-tenant sandbox or guarantee perfect secret removal. See docs/privacy.md and docs/limitations.md. Review generated files before sharing. No arbitrary shell/URL/code-execution tool is exposed by MCP.
