# Snapshot format and refresh

The rules fingerprint includes the exact runtime TypeScript, TOML, YAML, ignore and schema-library versions from Baton's installed dependencies. Changing these parser versions invalidates parsing reuse. Workspace relationships require explicit npm/pnpm workspace-glob membership; unrelated nested example manifests do not establish an internal package relationship.

Schema version 1 is validated with exported Zod schemas. Top-level unknown fields and unsupported versions are rejected. Snapshots include engine/rules version, timestamp, project identity/purpose evidence, complete assessment options, per-file relative paths, byte counts, SHA-256 content fingerprints, inferred purpose/confidence, imports, identifier names, extracted findings, technologies, dependencies, documented commands/conventions/tasks, static relationships, restricted Git state, warnings and processing metrics.

They do not include full source text, credential file contents, raw author contact fields or absolute project paths. They still contain proprietary project metadata, documented task snippets and identifier names; review and protect them before sharing. There is no signature or authenticity claim. Import only snapshots you approve for this project; validation checks shape and bounds, not whether another party fabricated its evidence.

CLI storage requires explicit `--out`. Import requires `--before`, `--after` or `--previous` pointing to an approved regular JSON file <=20 MB. MCP receives snapshot objects directly and performs no storage. No background snapshot cache is created.

Comparison detects added/removed/changed fingerprints and reports dependency, architecture, convention, Git, rules and scope differences. New and removed documented task text is listed. Removed TODOs are not automatically completed. A path absent because of scope changes is reported with a warning that it may reflect changed assessment coverage.

Refresh rereads bounded inputs and reuses unchanged per-file parsing only when fingerprints, scope, rules/engine version and relevant configuration agree. Global dependencies and relationships are rebuilt; manifests, lockfiles, ignore/config/instruction changes and removals invalidate parsing reuse conservatively. `--full` disables reuse. The output includes parsed/reused counts. Automated tests and controlled benchmarks compare refreshed file/relationship data with fresh full results. This is parsing reuse, not a claim that filesystem reads are avoided or every refresh is faster.
