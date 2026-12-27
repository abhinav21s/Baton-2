# Contributing

Use Node.js 22+ and `npm ci`. Modify shared analysis in packages/core, keeping CLI/MCP/agent adapters thin. Add synthetic regression tests for demonstrated defects; never check in actual credentials or personal repository data. Mark evidence, inference and unknowns explicitly. New ecosystem support must document parsing depth and failure cases.

Run lint, typecheck, build, unit/Git, MCP and agent tests. Run package:all before test:integration, which verifies generated archives and isolated installation. Package installation prefers cached dependencies and can fetch missing registry metadata; npm ci alone does not populate every metadata entry needed for a new installation. Run test:coverage, examples and benchmark for release validation. Generated benchmark data must record the environment and method. The root package-lock.json is committed as source for reproducible installation.

Run `npm run format` before committing formatting changes. The repository enforces LF line endings through .gitattributes and .prettierrc.json so Windows and Linux checkouts use the same formatting. CI caches npm data under .tmp/npm-cache; missing dependency metadata can be downloaded during package-install verification.

Formatting is Prettier. CI uses npm ci and all required scripts, then preserves local release artifacts. Do not publish packages, marketplaces, source or releases without owner authorization. Version changes must align root/workspace metadata, skill and marketplace drafts.
