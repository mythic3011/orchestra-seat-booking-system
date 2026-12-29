import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL, URL } from "node:url";
import { parse } from "espree";

const functionTypes = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);
const loopTypes = new Set(["ForStatement", "ForInStatement", "ForOfStatement", "WhileStatement", "DoWhileStatement"]);
const branchTypes = new Set(["IfStatement", "ConditionalExpression", "CatchClause", ...loopTypes]);
const hash = (text) => createHash("sha256").update(text).digest("hex");
const children = (node) => Object.entries(node).flatMap(([key, value]) => {
  if (key === "loc" || key === "range") { return []; }
  return (Array.isArray(value) ? value : [value]).filter((child) => child && typeof child.type === "string");
});

const canonicalBody = (node) => JSON.stringify(node, (key, value) => {
  if (["loc", "range", "start", "end", "raw"].includes(key)) { return undefined; }
  return typeof value === "bigint" ? value.toString() : value;
});

export function analyzeSource(source, filename) {
  const record = { path: filename, sha256: hash(source), lines: source.split("\n").length, functions: [] };
  let ast;
  try {
    ast = parse(source, { ecmaVersion: "latest", sourceType: filename.endsWith(".cjs") ? "script" : "module",
      ecmaFeatures: { jsx: true }, loc: true });
  } catch (error) {
    record.parseError = { line: error.lineNumber, column: error.column };
    return record;
  }
  const visit = (node, parent) => {
    if (functionTypes.has(node.type)) {
      let branches = 1;
      let nodes = 0;
      let maxLoopDepth = 0;
      const score = (part, depth) => {
        if (part !== node && functionTypes.has(part.type)) { return; }
        nodes++;
        if (branchTypes.has(part.type) || part.type === "LogicalExpression" ||
            (part.type === "SwitchCase" && part.test)) { branches++; }
        const nextDepth = depth + Number(loopTypes.has(part.type));
        maxLoopDepth = Math.max(maxLoopDepth, nextDepth);
        for (const child of children(part)) { score(child, nextDepth); }
      };
      score(node, 0);
      const name = node.id?.name || parent?.id?.name || parent?.key?.name || parent?.key?.value || "<anonymous>";
      record.functions.push({ name, line: node.loc.start.line, lines: node.loc.end.line - node.loc.start.line + 1,
        branches, nodes, maxLoopDepth, bodyHash: hash(canonicalBody(node.body)) });
    }
    for (const child of children(node)) { visit(child, node); }
  };
  visit(ast, null);
  return record;
}

export function groupDuplicateBodies(records) {
  const groups = new Map();
  for (const record of records) {
    for (const fn of record.functions) {
      if (fn.nodes < 30 || fn.lines < 5) { continue; }
      const group = groups.get(fn.bodyHash) || [];
      group.push({ path: record.path, name: fn.name, line: fn.line });
      groups.set(fn.bodyHash, group);
    }
  }
  return [...groups.values()].filter((group) => group.length > 1);
}

function run() {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
  // Tracked source includes ignored tracked tests. Untracked ignored files and dependencies are excluded.
  const paths = [...new Set(git("ls-files", "--cached", "--others", "--exclude-standard", "-z")
    .split("\0").filter((path) => /\.(?:js|cjs|mjs|jsx)$/.test(path)))].sort();
  const files = paths.map((path) => analyzeSource(readFileSync(resolve(root, path), "utf8"), path));
  const duplicates = groupDuplicateBodies(files);
  const functions = files.flatMap((file) => file.functions.map((fn) => ({ path: file.path, ...fn })));
  const hotspots = functions.filter((fn) => fn.branches >= 20 || fn.maxLoopDepth >= 3)
    .sort((a, b) => b.branches - a.branches || b.lines - a.lines);
  const failures = files.filter((file) => file.parseError);
  const inventory = files.map(({ functions, ...record }) => ({ ...record, functionCount: functions.length,
    maxBranchScore: functions.reduce((max, fn) => Math.max(max, fn.branches), 0),
    maxLoopDepth: functions.reduce((max, fn) => Math.max(max, fn.maxLoopDepth), 0) }));
  const result = { head: git("rev-parse", "HEAD").trim(), sourceState: "working tree", files: inventory,
    duplicateBodies: duplicates, hotspots,
    limits: "Structural parsing only. Branch score includes decisions, logical operators, loops and catch clauses, excluding nested functions. It is not an asymptotic complexity proof or semantic review. Exact AST body hashes preserve identifiers and literals; small bodies are excluded. HTML, CSS, SQL, shell, dependencies and ignored untracked files are outside this inventory." };
  writeFileSync(resolve(root, "docs/SOURCE_STRUCTURE_AUDIT.json"), `${JSON.stringify(result, null, 2)}\n`);
  const rows = hotspots.slice(0, 30).map((fn) => `| ${fn.path}:${fn.line} | ${fn.name} | ${fn.branches} | ${fn.maxLoopDepth} |`);
  const duplicateRows = duplicates.slice(0, 20).map((group) => `- ${group.map((fn) => `${fn.path}:${fn.line} (${fn.name})`).join("; ")}`);
  writeFileSync(resolve(root, "docs/SOURCE_STRUCTURE_AUDIT.md"), [
    "# Source structure audit", "", "Run from the repository root:", "", "```sh",
    "rtk proxy node backend/scripts/audit-source-structure.mjs", "```", "",
    `Snapshot: working tree based on \`${result.head}\`. File hashes in [the inventory](SOURCE_STRUCTURE_AUDIT.json) identify the actual source scanned.`, "",
    `Parsed ${files.length - failures.length}/${files.length} JavaScript/JSX/CJS/MJS files; ${functions.length} functions; ${duplicates.length} duplicate-body groups above the size threshold.`, "",
    result.limits, "", "## Candidates requiring direct source review", "",
    "| Source | Function | Branch score | Nested loops |", "| --- | --- | ---: | ---: |", ...rows, "",
    "## Exact body duplication candidates", "", ...duplicateRows, "",
    "## Parse failures", "", ...(failures.length ? failures.map((file) => `- ${file.path}:${file.parseError.line}`) : ["None."]), "",
    "Per-file semantic review remains unproven by this artifact. Findings and runtime qualification belong in the dated review follow-up report.", "",
  ].join("\n"));
  console.log(`Parsed ${files.length - failures.length}/${files.length} files; ${functions.length} functions; ${duplicates.length} duplicate groups; ${hotspots.length} complexity candidates.`);
  if (failures.length) { process.exitCode = 1; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) { run(); }
