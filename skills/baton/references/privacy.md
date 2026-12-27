# Privacy and limits

Baton's baseline is local and deterministic. It reads bounded text files, skips symlinks and sensitive/generated paths, respects .gitignore/.batonignore and additional excludes, and does not execute repository code. Ignore files are scoped by directory; ignored parents are not traversed. Include patterns select files after discovery and cannot restore excluded files.

Redaction is heuristic and cannot prove all proprietary or sensitive information is absent. Review outputs before sharing. Actual .env files, credentials, private keys, browser stores, package registry credential config and dependency trees are excluded; approved .env.example/sample/template files contribute variable names only. Snapshots store fingerprints and derived metadata, not full source, but still contain proprietary names, paths, imports and documented tasks.

TypeScript compiler AST supports JS/TS static imports and identifiers. Python analysis is partial and uses simple static scanning; multiline, string/comment and dynamic-import ambiguities need review. Other ecosystems are primarily manifest-level. No dependency vulnerability/freshness claims, deployment guarantees or test results are inferred. Git worktrees with gitfiles are deliberately unsupported. Mermaid diagrams cap nodes at 100 and declare omissions.

Compact/balanced/detailed reports omit whole referenced items within measured per-artifact character budgets. Tokens are estimated at four characters each. Reduced scope or output size can omit relevant evidence; disclose that limitation.
