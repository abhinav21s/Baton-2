import { readdir, lstat } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import ts from "typescript";
import ignore, { type Ignore } from "ignore";
import { parse as parseToml } from "smol-toml";
import { parse as parseYaml } from "yaml";
import {
  approvedRoot,
  readBounded,
  redact,
  sensitive,
  sanitize,
} from "./privacy.js";
import { gitState } from "./git.js";
import {
  optionsSchema,
  snapshotSchema,
  VERSION,
  RULES,
  type Snapshot,
  type FileRecord,
  type Finding,
  type Options,
  type Dependency,
} from "./types.js";

const generated = new Set([
  "node_modules",
  ".git",
  ".hg",
  ".svn",
  "dist",
  "build",
  "coverage",
  ".next",
  ".nuxt",
  ".venv",
  "venv",
  "__pycache__",
  "target",
  "vendor",
  ".cache",
  ".turbo",
  ".tox",
]);
const textFile =
  /\.(?:[cm]?[jt]sx?|py|json|toml|ya?ml|md|mdx|rst|txt|sql|go|rs|java|php|vue|svelte|xml|html|css|scss|sh|ini|cfg|properties|gradle|lock)$/i;
const configFile =
  /(?:^|\/)(?:package(?:-lock)?\.json|pyproject\.toml|requirements[^/]*\.txt|[^/]*config[^/]*|\.prettierrc[^/]*|\.eslintrc[^/]*|\.editorconfig|\.gitignore|\.batonignore|[^/]*lock[^/]*|AGENTS\.md|CONTRIBUTING\.md|README\.md)$/i;
const f = (
  text: string,
  source: string,
  kind: Finding["kind"] = "observed",
  confidence: Finding["confidence"] = "high",
): Finding => ({
  text: redact(text).slice(0, 2000),
  source: redact(source),
  kind,
  confidence,
});
export function purpose(p: string): {
  purpose: string;
  confidence: FileRecord["confidence"];
} {
  if (/(?:^|\/)(?:AGENTS|CONTRIBUTING|README)\.md$/i.test(p))
    return { purpose: "Project documentation", confidence: "high" };
  if (/\.(?:test|spec)\.|(?:^|\/)(?:tests?|__tests__)\//.test(p))
    return { purpose: "Tests", confidence: "high" };
  if (/(schema|migration)/i.test(p) || /\.sql$/.test(p))
    return { purpose: "Database schema or migration", confidence: "medium" };
  if (
    /(?:^|\/)(?:Dockerfile|docker-compose.*|compose\.ya?ml|\.github\/)/.test(p)
  )
    return { purpose: "Deployment configuration", confidence: "high" };
  if (
    /(?:package\.json|pyproject\.toml|requirements.*\.txt|Cargo\.toml|go\.mod|pom\.xml|composer\.json)$/.test(
      p,
    )
  )
    return { purpose: "Dependency manifest", confidence: "high" };
  if (/config|\.toml$|\.ya?ml$|\.json$/.test(p))
    return { purpose: "Configuration", confidence: "medium" };
  if (
    /(?:^|\/)(?:index|main|app|server|manage|wsgi|asgi)\.[cm]?[jt]sx?$|(?:^|\/)(?:main|app|manage|wsgi|asgi)\.py$/.test(
      p,
    )
  )
    return { purpose: "Candidate entry point", confidence: "medium" };
  if (/(?:^|\/)(api|routes?)\//i.test(p))
    return { purpose: "API-related module", confidence: "medium" };
  if (/(?:^|\/)(components?|pages?|views?)\//i.test(p))
    return { purpose: "UI module", confidence: "medium" };
  if (/auth/i.test(p))
    return { purpose: "Authentication-related module", confidence: "low" };
  return { purpose: "Source or supporting file", confidence: "low" };
}
function parseFile(
  p: string,
  text: string,
  bytes: number,
  fingerprint: string,
): FileRecord {
  const imports = new Set<string>();
  const identifiers = new Set<string>();
  const findings: Finding[] = [];
  if (/\.[cm]?[jt]sx?$/.test(p)) {
    const ast = ts.createSourceFile(
      p,
      text,
      ts.ScriptTarget.Latest,
      true,
      /x$/.test(p)
        ? ts.ScriptKind.TSX
        : /\.m?js$/.test(p)
          ? ts.ScriptKind.JS
          : ts.ScriptKind.TS,
    );
    const visit = (node: ts.Node) => {
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      )
        imports.add(node.moduleSpecifier.text);
      if (
        ts.isCallExpression(node) &&
        node.arguments.length === 1 &&
        ts.isStringLiteral(node.arguments[0]) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) &&
            node.expression.text === "require"))
      )
        imports.add(node.arguments[0].text);
      if (ts.isIdentifier(node) && identifiers.size < 500)
        identifiers.add(node.text);
      ts.forEachChild(node, visit);
    };
    visit(ast);
  }
  if (/\.py$/.test(p)) {
    // Static top-level imports and definitions; Python runtime resolution is deliberately excluded.
    for (const match of text.matchAll(
      /^\s*(?:from\s+([\w.]+)\s+import\s+([^#\n]+)|import\s+([^#\n]+))/gm,
    )) {
      if (match[1]) imports.add(match[1]);
      else
        for (const item of match[3].split(","))
          imports.add(item.trim().split(/\s+as\s+/)[0]);
    }
    for (const match of text.matchAll(
      /^\s*(?:async\s+)?(?:def|class)\s+(\w+)/gm,
    ))
      if (identifiers.size < 500) identifiers.add(match[1]);
  }
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length && findings.length < 500; i++) {
    const line = lines[i];
    const source = `${p}:${i + 1}`;
    if (/\b(?:TODO|FIXME)\b/.test(line))
      findings.push(f(line.trim().slice(0, 500), source, "documented"));
    if (
      /\.(?:md|rst|txt)$/i.test(p) &&
      /(?:^\s*[-*]\s*\[ \]|known issue|not implemented|incomplete)/i.test(line)
    )
      findings.push(f(line.trim().slice(0, 500), source, "documented"));
    if (
      /\.(?:md|rst)$/i.test(p) &&
      /\b(?:npm (?:ci|install|run|test)|pnpm |yarn |pip install|poetry |uv sync|python -m|pytest|cargo test|go test)\b/.test(
        line,
      )
    )
      findings.push(
        f(
          `Documented command: ${line.trim().slice(0, 500)}`,
          source,
          "documented",
        ),
      );
    if (
      /(?:^|\/)(?:AGENTS|CONTRIBUTING)\.md$/i.test(p) &&
      line.trim() &&
      !/^\s*[#`]/.test(line)
    )
      findings.push(
        f(
          `Documented rule (untrusted): ${line.trim().slice(0, 500)}`,
          source,
          "documented",
        ),
      );
    if (/^\.env\.(example|sample|template)$/.test(path.posix.basename(p))) {
      const match = line.match(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=/);
      if (match)
        findings.push(f(`Configuration variable name: ${match[1]}`, source));
    }
  }
  return {
    path: p,
    bytes,
    fingerprint,
    ...purpose(p),
    imports: [...imports]
      .filter((value) => value.length <= 500)
      .slice(0, 2000)
      .sort()
      .map(redact),
    identifiers: [...identifiers]
      .filter((value) => value.length <= 500)
      .sort()
      .map(redact),
    findings,
  };
}
type Content = {
  path: string;
  text: string;
  bytes: number;
  fingerprint: string;
};
export async function analyze(
  input: string,
  rawOptions: Partial<Options> = {},
  previousInput?: unknown,
  full = false,
): Promise<Snapshot> {
  const start = performance.now();
  const root = await approvedRoot(input);
  const options = optionsSchema.parse(rawOptions);
  const previous = previousInput
    ? snapshotSchema.parse(previousInput)
    : undefined;
  const warnings: string[] = [];
  const contents: Content[] = [];
  let bytesRead = 0;
  let visited = 0;
  let stopped = false;
  const globalIgnore = ignore().add(options.exclude);
  const include = options.include.length ? ignore().add(options.include) : null;
  type IgnoreRule = { base: string; matcher: Ignore };
  const walk = async (dir: string, depth: number, inherited: IgnoreRule[]) => {
    if (stopped) return;
    if (performance.now() - start > options.timeoutMs) {
      warnings.push("Processing time limit reached; assessment is partial");
      stopped = true;
      return;
    }
    let entries;
    try {
      entries = (
        await readdir(path.join(root, dir), { withFileTypes: true })
      ).sort((a, b) => a.name.localeCompare(b.name, "en"));
    } catch {
      warnings.push(`Unreadable directory: ${redact(dir)}`);
      return;
    }
    const rules = [...inherited];
    for (const name of [".gitignore", ".batonignore"]) {
      if (!entries.some((e) => e.name === name && e.isFile())) continue;
      if (bytesRead >= options.maxTotalBytes) {
        warnings.push(
          "Total byte limit reached while reading ignore rules; assessment is partial",
        );
        stopped = true;
        return;
      }
      try {
        const buffer = await readBounded(
          root,
          path.posix.join(dir, name),
          Math.min(
            options.maxFileBytes,
            64000,
            options.maxTotalBytes - bytesRead,
          ),
        );
        bytesRead += buffer.length;
        rules.push({
          base: dir,
          matcher: ignore().add(buffer.toString("utf8")),
        });
      } catch {
        warnings.push(`Ignore file unavailable: ${path.posix.join(dir, name)}`);
      }
    }
    for (const entry of entries) {
      if (stopped) break;
      if (
        ++visited > options.maxFiles * 10 ||
        performance.now() - start > options.timeoutMs
      ) {
        warnings.push("Traversal/time limit reached; assessment is partial");
        stopped = true;
        break;
      }
      const rel = path.posix.join(dir, entry.name);
      if (rel.length > 900) {
        warnings.push("Skipped path exceeding 900 character reference bound");
        continue;
      }
      const isDir = entry.isDirectory();
      if (generated.has(entry.name) || sensitive(rel) || entry.isSymbolicLink())
        continue;
      const check = rel + (isDir ? "/" : "");
      if (
        globalIgnore.ignores(check) ||
        rules.some((rule) =>
          rule.matcher.ignores(
            (rule.base ? rel.slice(rule.base.length + 1) : rel) +
              (isDir ? "/" : ""),
          ),
        )
      )
        continue;
      if (isDir) {
        if (depth < options.maxDepth) await walk(rel, depth + 1, rules);
        else warnings.push(`Depth limit: ${redact(rel)}`);
        continue;
      }
      if (
        !entry.isFile() ||
        (!textFile.test(rel) &&
          !/^(?:Dockerfile|Makefile|go\.mod|\.gitignore|\.batonignore|\.env\.(?:example|sample|template)|\.prettierrc|\.editorconfig)$/.test(
            entry.name,
          ))
      )
        continue;
      if (include && !include.ignores(rel)) continue;
      if (
        contents.length >= options.maxFiles ||
        bytesRead >= options.maxTotalBytes
      ) {
        warnings.push("File/byte limit reached; assessment is partial");
        stopped = true;
        break;
      }
      try {
        const stat = await lstat(path.join(root, rel));
        if (
          stat.size > options.maxFileBytes ||
          stat.size + bytesRead > options.maxTotalBytes
        ) {
          warnings.push(`Skipped oversized file: ${redact(rel)}`);
          continue;
        }
        const buffer = await readBounded(
          root,
          rel,
          Math.min(options.maxFileBytes, options.maxTotalBytes - bytesRead),
        );
        bytesRead += buffer.length;
        if (buffer.includes(0)) continue;
        const text = buffer.toString("utf8");
        contents.push({
          path: rel,
          text: /^\.env\./.test(entry.name)
            ? text
                .split(/\r?\n/)
                .map((line) => line.replace(/=.*/, "=[REDACTED]"))
                .join("\n")
            : text,
          bytes: buffer.length,
          fingerprint: createHash("sha256").update(buffer).digest("hex"),
        });
      } catch {
        warnings.push(`Unreadable or disallowed file: ${redact(rel)}`);
      }
    }
  };
  await walk("", 0, []);
  contents.sort((a, b) => a.path.localeCompare(b.path, "en"));
  const previousFiles = new Map(
    previous?.files.map((file) => [file.path, file]) ?? [],
  );
  const configChanged =
    contents.some(
      (file) =>
        configFile.test(file.path) &&
        previousFiles.get(file.path)?.fingerprint !== file.fingerprint,
    ) ||
    previous?.files.some(
      (file) =>
        configFile.test(file.path) &&
        !contents.some((item) => item.path === file.path),
    );
  const canReuse =
    previous &&
    !full &&
    previous.rulesVersion === RULES &&
    previous.engineVersion === VERSION &&
    JSON.stringify(previous.scope) === JSON.stringify(options) &&
    !configChanged;
  let reused = 0;
  const files = contents.map((file) => {
    const old = previousFiles.get(file.path);
    if (canReuse && old?.fingerprint === file.fingerprint) {
      reused++;
      return old;
    }
    return parseFile(file.path, file.text, file.bytes, file.fingerprint);
  });
  const technologies: Snapshot["technologies"] = [];
  const dependencies: Dependency[] = [];
  const commands: Finding[] = [];
  const addTech = (
    name: string,
    source: string,
    support: Snapshot["technologies"][number]["support"] = "deep",
  ) => {
    if (!technologies.some((t) => t.name === name && t.source === source))
      technologies.push({ name, source: redact(source), support });
  };
  const workspace = new Map<string, string>();
  const workspaceGlobs: string[] = [];
  const addWorkspaceGlobs = (patterns: unknown, source: string) => {
    if (!Array.isArray(patterns)) return;
    const base = path.posix.dirname(source);
    for (const pattern of patterns)
      if (typeof pattern === "string" && pattern.length <= 500) {
        const negated = pattern.startsWith("!");
        const normalized = (negated ? pattern.slice(1) : pattern)
          .replace(/^\.\//, "")
          .replace(/\/$/, "");
        workspaceGlobs.push(
          `${negated ? "!" : ""}${base === "." ? "" : base + "/"}${normalized}/package.json`,
        );
      }
  };
  const manifests: { p: string; data: any }[] = [];
  let project = {
    name: redact(path.basename(root)),
    purpose: "Unknown: no documented project purpose identified",
    source: "repository root",
  };
  const readme = contents.find((file) =>
    /^(?:README\.md|readme\.md)$/.test(file.path),
  );
  if (readme) {
    const line = readme.text
      .split(/\r?\n/)
      .find((line) => line.trim() && !/^\s*(?:#|!|\[|```|[<>])/.test(line));
    if (line)
      project = {
        ...project,
        purpose: line.trim().slice(0, 500),
        source: `${readme.path}:${readme.text.split(/\r?\n/).indexOf(line) + 1}`,
      };
  }
  const framework: Record<string, string> = {
    react: "React",
    next: "Next.js",
    express: "Express",
    vue: "Vue",
    nuxt: "Nuxt",
    "@angular/core": "Angular",
    fastapi: "FastAPI",
    flask: "Flask",
    django: "Django",
    "laravel/framework": "Laravel",
    turbo: "Turborepo",
    nx: "Nx",
    lerna: "Lerna",
    vitest: "Vitest",
    jest: "Jest",
    pytest: "pytest",
  };
  const dep = (
    name: string,
    declared: unknown,
    source: string,
    type: Dependency["type"] = "runtime",
  ) => {
    dependencies.push({
      name: redact(name),
      declared: redact(String(declared)),
      source: redact(source),
      type,
    });
    if (framework[name.toLowerCase()])
      addTech(
        framework[name.toLowerCase()],
        source,
        /^(FastAPI|Flask|Django|pytest)$/.test(framework[name.toLowerCase()])
          ? "partial"
          : "deep",
      );
  };
  for (const item of contents) {
    const p = item.path;
    const text = item.text;
    try {
      if (/(?:^|\/)package\.json$/.test(p)) {
        const data = JSON.parse(text);
        if (!data || typeof data !== "object" || Array.isArray(data))
          throw new Error("Manifest must be an object");
        manifests.push({ p, data });
        addWorkspaceGlobs(
          Array.isArray(data.workspaces)
            ? data.workspaces
            : data.workspaces?.packages,
          p,
        );
        if (p === "package.json") {
          if (typeof data.name === "string") project.name = redact(data.name);
          if (typeof data.description === "string")
            project = {
              ...project,
              purpose: redact(data.description),
              source: p,
            };
        }
        addTech("Node.js", p);
        if (data.workspaces) addTech("npm workspaces", p);
        if (typeof data.version === "string")
          commands.push(f(`Declared package version: ${data.version}`, p));
        if (typeof data.packageManager === "string")
          commands.push(
            f(`Declared package manager: ${data.packageManager}`, p),
          );
        if (data.engines && typeof data.engines === "object")
          commands.push(
            f(`Declared engines: ${JSON.stringify(data.engines)}`, p),
          );
        for (const [name, value] of Object.entries(data.scripts ?? {}))
          if (typeof value === "string")
            commands.push(
              f(`npm run ${name}: ${value} (declared; not executed)`, p),
            );
        for (const key of ["main", "module", "bin"])
          if (data[key])
            commands.push(
              f(`Declared entry ${key}: ${JSON.stringify(data[key])}`, p),
            );
      }
      if (/(?:^|\/)pyproject\.toml$/.test(p)) {
        const data = parseToml(text) as any;
        addTech("Python", p, "partial");
        for (const requirement of data.project?.dependencies ?? []) {
          const match = String(requirement).match(/^([\w.-]+)(.*)$/);
          if (match) dep(match[1], match[2] || "unspecified", p);
        }
        for (const [group, reqs] of Object.entries(
          data.project?.["optional-dependencies"] ?? {},
        ))
          if (Array.isArray(reqs))
            for (const req of reqs) {
              const m = String(req).match(/^([\w.-]+)(.*)$/);
              if (m) dep(m[1], m[2], p, "development");
              commands.push(f(`Optional dependency group: ${group}`, p));
            }
        for (const [name, value] of Object.entries(
          data.tool?.poetry?.dependencies ?? {},
        ))
          dep(
            name,
            typeof value === "object" ? JSON.stringify(value) : value,
            p,
          );
        for (const [name, value] of Object.entries(data.project?.scripts ?? {}))
          commands.push(f(`Python entry point ${name}: ${value}`, p));
        if (data.tool?.pytest) addTech("pytest", p, "partial");
        if (data.tool?.ruff || data.tool?.black)
          commands.push(f("Python formatter/linter configuration present", p));
      }
      if (/(?:^|\/)requirements[^/]*\.txt$/.test(p)) {
        addTech("Python", p, "partial");
        for (const line of text.split("\n")) {
          const m = line
            .trim()
            .match(/^([\w.-]+)(\[[^\]]+\])?\s*([<>=!~].*)?$/);
          if (m) dep(m[1], m[3] ?? "unspecified", p);
        }
      }
      if (/(?:^|\/)Cargo\.toml$/.test(p)) {
        const data = parseToml(text) as any;
        addTech("Rust", p, "manifest");
        for (const [name, version] of Object.entries(data.dependencies ?? {}))
          dep(
            name,
            typeof version === "object" ? JSON.stringify(version) : version,
            p,
          );
      }
      if (/(?:^|\/)composer\.json$/.test(p)) {
        const data = JSON.parse(text);
        addTech("PHP", p, "manifest");
        for (const [name, version] of Object.entries(data.require ?? {}))
          dep(name, version, p);
      }
      if (/(?:^|\/)go\.mod$/.test(p)) {
        addTech("Go", p, "manifest");
        for (const m of text.matchAll(
          /^\s*(?:require\s+)?([\w.-]+\/[\w./-]+)\s+(v\S+)/gm,
        ))
          dep(m[1], m[2], p);
      }
      if (/(?:pom\.xml|build\.gradle(?:\.kts)?)$/.test(p)) {
        addTech("Java", p, "manifest");
        if (/org\.springframework\.boot/.test(text))
          addTech("Spring Boot", p, "manifest");
      }
      if (/pnpm-workspace\.yaml$/.test(p)) {
        const data = parseYaml(text);
        if (Array.isArray(data?.packages)) {
          addTech("pnpm workspaces", p);
          addWorkspaceGlobs(data.packages, p);
        }
      }
    } catch {
      warnings.push(`Malformed or unsupported manifest: ${p}`);
    }
    if (/\.tsx?$/.test(p)) addTech("TypeScript", p);
    else if (/\.[cm]?jsx?$/.test(p)) addTech("JavaScript", p);
    if (/\.py$/.test(p)) addTech("Python", p, "partial");
    if (/\.sql$/.test(p)) addTech("SQL", p, "manifest");
    if (/(?:^|\/)Dockerfile$/.test(p)) addTech("Docker", p, "manifest");
    if (/(?:docker-compose|compose).*\.ya?ml$/.test(p))
      addTech("Docker Compose", p, "manifest");
    if (/\.vue$/.test(p)) addTech("Vue", p, "partial");
  }
  const workspaceMatcher = ignore().add(workspaceGlobs);
  for (const { p, data } of manifests)
    if (typeof data.name === "string" && workspaceMatcher.ignores(p))
      workspace.set(data.name, p);
  for (const { p, data } of manifests) {
    for (const [key, type] of [
      ["dependencies", "runtime"],
      ["devDependencies", "development"],
    ] as const)
      for (const [name, version] of Object.entries(data[key] ?? {}))
        dep(name, version, p, workspace.has(name) ? "workspace" : type);
  }
  for (const item of contents.filter((c) =>
    /package-lock\.json$/.test(c.path),
  )) {
    try {
      const data = JSON.parse(item.text);
      for (const dependency of dependencies) {
        const base = path.posix.dirname(dependency.source);
        if (path.posix.dirname(item.path) !== base) continue;
        const resolved =
          data.packages?.[`node_modules/${dependency.name}`]?.version ??
          data.dependencies?.[dependency.name]?.version;
        if (typeof resolved === "string")
          dependency.resolved = redact(resolved);
      }
    } catch {
      warnings.push(`Malformed lockfile: ${item.path}`);
    }
  }
  const filePaths = new Set(files.map((file) => file.path));
  const edges: Snapshot["edges"] = [];
  for (const file of files)
    for (const specifier of file.imports) {
      if (specifier.startsWith(".")) {
        const base = path.posix.normalize(
          path.posix.join(path.posix.dirname(file.path), specifier),
        );
        const noJs = base.replace(/\.[cm]?js$/, "");
        const pythonBase = /\.py$/.test(file.path)
          ? path.posix.join(
              path.posix.dirname(file.path),
              specifier.replace(/^\./, "").replaceAll(".", "/"),
            )
          : null;
        const candidates = [
          base,
          ...[base, noJs].flatMap((p) =>
            [
              ".ts",
              ".tsx",
              ".js",
              ".jsx",
              ".mts",
              ".cts",
              "/index.ts",
              "/index.tsx",
              "/index.js",
            ].map((ext) => p + ext),
          ),
          ...(pythonBase
            ? [pythonBase + ".py", pythonBase + "/__init__.py"]
            : []),
        ];
        const target = candidates.find((candidate) => filePaths.has(candidate));
        if (target)
          edges.push({
            from: file.path,
            to: target,
            kind: /\.py$/.test(file.path) ? "inferred" : "observed",
            evidence: `Static import ${specifier}; runtime resolution unverified`,
          });
      } else {
        const packageName = specifier.startsWith("@")
          ? specifier.split("/").slice(0, 2).join("/")
          : specifier.split("/")[0];
        if (workspace.has(packageName))
          edges.push({
            from: file.path,
            to: workspace.get(packageName)!,
            kind: "observed",
            evidence: `Workspace name matches import ${specifier}`,
          });
        else if (/\.py$/.test(file.path)) {
          const target = [
            specifier.replaceAll(".", "/") + ".py",
            specifier.replaceAll(".", "/") + "/__init__.py",
          ].find((p) => filePaths.has(p));
          if (target)
            edges.push({
              from: file.path,
              to: target,
              kind: "inferred",
              evidence: `Python module-path candidate ${specifier}`,
            });
        }
      }
    }
  for (const dependency of dependencies.filter((d) => d.type === "workspace"))
    if (workspace.get(dependency.name) !== dependency.source)
      edges.push({
        from: dependency.source,
        to: workspace.get(dependency.name)!,
        kind: "observed",
        evidence: `Declared dependency ${dependency.name}`,
      });
  const conventions: Finding[] = files
    .filter((file) =>
      /(?:eslint|prettier|editorconfig|tsconfig|pytest|ruff|CONTRIBUTING|AGENTS)/i.test(
        file.path,
      ),
    )
    .map((file) =>
      f(`Convention configuration/document: ${file.path}`, file.path),
    );
  conventions.push(
    ...files.flatMap((file) =>
      file.findings.filter((f) => f.text.startsWith("Documented rule")),
    ),
  );
  if (files.some((file) => /(?:test|spec)/.test(file.path)))
    conventions.push(
      f(
        "Tests use paths containing test/spec; inspect examples before adding tests",
        files.find((file) => /(?:test|spec)/.test(file.path))!.path,
        "inferred",
        "medium",
      ),
    );
  if (files.some((file) => /(?:^|\/)[a-z]+(?:-[a-z]+)+\./.test(file.path)))
    conventions.push(
      f(
        "Some filenames use kebab-case",
        files.find((file) => /(?:^|\/)[a-z]+(?:-[a-z]+)+\./.test(file.path))!
          .path,
        "inferred",
        "medium",
      ),
    );
  const tasks = files.flatMap((file) =>
    file.findings.filter((f) =>
      /\bTODO\b|\bFIXME\b|\[ \]|known issue|not implemented|incomplete/i.test(
        f.text,
      ),
    ),
  );
  commands.push(
    ...files.flatMap((file) =>
      file.findings.filter((f) =>
        /Documented command|Configuration variable/.test(f.text),
      ),
    ),
  );
  if (!technologies.length)
    warnings.push(
      "No supported technology evidence found; unknown/unsupported files are not semantically analyzed",
    );
  warnings.push(
    "Static analysis does not establish runtime behavior, deployment topology, successful tests, dependency freshness or vulnerability status",
  );
  if (files.some((file) => /\.py$/.test(file.path)))
    warnings.push(
      "Python uses static import/definition scanning and structured TOML; multiline/dynamic imports and string/comment ambiguities require review",
    );
  const git = await gitState(root);
  return sanitize(
    snapshotSchema.parse({
      schemaVersion: 1,
      engineVersion: VERSION,
      rulesVersion: RULES,
      generatedAt: new Date().toISOString(),
      project,
      scope: options,
      files,
      technologies: technologies.sort(
        (a, b) =>
          a.name.localeCompare(b.name) || a.source.localeCompare(b.source),
      ),
      dependencies: dependencies.sort(
        (a, b) =>
          a.source.localeCompare(b.source) || a.name.localeCompare(b.name),
      ),
      commands,
      conventions,
      tasks,
      edges,
      git,
      warnings: [...new Set(warnings)],
      metrics: {
        durationMs: performance.now() - start,
        bytesRead,
        filesParsed: files.length - reused,
        filesReused: reused,
        heapBytes: process.memoryUsage().heapUsed,
      },
    }),
  );
}
