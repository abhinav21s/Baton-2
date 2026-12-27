# Local release verification

Verified on 2026-12-26 using Windows 11 (10.0.26200), Node.js 22.18.0, npm 10.9.3 and Git 2.48.1.windows.1. Release version: 1.0.0. Installed dependency versions are reproducible from package-lock.json. No public repository, marketplace listing, npm publication or hosted service was created.

The final `npm run test:coverage` execution passed **39 tests across six test files** in 89.96 seconds. This includes 22 core tests, seven Git tests, four CLI integration tests, two packaging/install tests, two official-SDK MCP tests and two workflow tests. Test counts represent test cases, not individual assertions.

| Check | Executed result |
| --- | --- |
| `npm ci --cache .tmp/npm-cache --no-audit --no-fund --offline` | Passed clean installation from the populated local cache; 249 packages |
| `npm run lint` | Passed ESLint and Prettier checks |
| `npm run typecheck` | Passed strict TypeScript checking |
| `npm run build` | Passed all four bundles and declaration generation |
| `npm run test` | Executed successfully; final coverage run also includes the expanded core/Git regressions |
| `npm run test:integration` | Passed CLI commands, artifact routing, snapshot refresh/comparison, ZIP/tar contents, checksums and isolated offline CLI/MCP installation |
| `npm run test:mcp` | Passed official SDK stdio initialization, tool discovery, all 16 tools, malformed inputs and bounded failures |
| `npm run test:agent` | Passed all workflow stages and invalid-scope/notes/request failures |
| `npm run test:coverage` | Final complete suite: 39/39 passed, six files passed |
| `npm run benchmark` | Executed three repository structures; incremental/full file and relationship parity passed for all |
| `npm run package:skill` | Generated the skill ZIP with metadata/resources/license |
| `npm run package:mcp` | Generated installable MCP tgz |
| `npm run package:cli` | Generated installable CLI tgz |
| `npm run package:agent` | Generated agent tgz and starter ZIP including CLI archive |
| `npm run package:all` | Regenerated final archives, additional core tgz and SHA-256 checksums |
| `npm run examples` | Generated actual TypeScript/Python context, architecture, conventions, task, onboarding, handoff and PR artifacts; snapshot diff and local-ref release notes |
| Bundled skill-creator `quick_validate.py skills/baton` | Passed after keeping environment requirements in portable metadata/body |

## Coverage interpretation

V8 statement coverage is **74.80% overall**, **91.36% for core**, and **95.65% for the agent**. Overall branch coverage is 70.39%; core branch coverage is 85.69%. CLI and MCP TypeScript source appear as zero in this source-coverage report because interface tests launch separately compiled subprocesses rather than instrumenting those source modules. Their observable behavior is exercised by real integration tests; zero here must not be represented as measured source coverage for those interfaces. The raw summary and HTML report are generated in coverage/; minimized totals are recorded in verification-results.json.

## Concrete behavior checked

- JS/TS syntax-aware imports, manifests/lockfiles, Python partial imports/TOML, workspace membership, manifest-level ecosystems, malformed/empty/unsupported inputs and relative source references.
- Sensitive/generated/binary/ignored file exclusions, sanitized environment example names, synthetic credential/filename/import redaction, traversal and symlink rejection, limits, untrusted repository instructions, no source execution and no fetch calls during baseline analysis.
- Git with no metadata/no commits, history, tags, detached HEAD, staged/unstaged/untracked status, local reference comparisons and declared npm version changes. Configured fsmonitor/hooks/clean/process/diff/textconv commands do not execute; assessed index/source bytes remain unchanged. Metadata includes, worktree-specific config and promisor stores are refused.
- Valid Markdown/JSON and measured profile/budget omissions; task aliases select authentication implementation/import references with reasons. A related test can rank higher when it matches more documented scoring signals; no fixed implementation-first ordering is claimed. Empty task matches are reported explicitly.
- Reported session notes remain separate from observations; test status is unknown for assessed projects. Snapshot schema validation, additions/removals/modifications, scope/dependency/task differences, cache invalidation and full/incremental parity are checked. Imported snapshot text is redacted as well as newly analyzed text.
- Every implemented CLI command runs on controlled fixtures. Both generated CLI and MCP npm packages install in an isolated directory and execute. All 16 MCP tools run through the official SDK client. The complete local workflow returns reviewable artifacts and a stage trace.

The generated examples/outputs/typescript/ARCHITECTURE.mmd was inspected: it contains valid quoted static nodes and the observed src/main.ts → src/auth.ts relationship. PROJECT_CONTEXT and TASK_CONTEXT contain the authentication paths and source-based reasons. CONTEXT_DIFF identifies a controlled main.ts modification. RELEASE_NOTES records two actual synthetic local commit/tag references and the observed package.json 0.1.0 → 0.2.0 change. No production project test results are inferred from these controlled examples.

## Benchmark limits and platform limits

See benchmark-results.json for raw measured timings, environment, heap use, output size and method. The 50-file flat, 250-file layered and 1000-source-file/ten-workspace cases all matched full analysis after one file changed. Refresh still rereads inputs and was not consistently faster than a full changed-state scan. Measurements are single trials without cold-start isolation or controlled system load; snapshot timing measures serialization separately from the shared analysis. No universal performance claim is made.

The local sandbox required escalation for Vite/esbuild ancestor-directory resolution; denied checks were rerun with the required access. Git safety fixtures were moved outside the active workspace to avoid interference from other local Git activity. Tests clean up their temporary repositories. Ubuntu/Windows CI matrices are prepared, but remote GitHub Actions and Linux/macOS execution were not performed in this session. Named desktop clients, marketplace form import/review and npm namespace ownership remain unverified. See limitations.md and marketplaces/README.md.
