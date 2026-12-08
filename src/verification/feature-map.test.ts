import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { MCP_TOOLS } from "@/domain/mcp-handler";

const PROJECT_ROOT = process.cwd();
const FEATURE_MAP_PATH = join(PROJECT_ROOT, "FEATURE_MAP.md");
const GEMINI_MD_PATH = join(PROJECT_ROOT, "GEMINI.md");
const ALLOWED_MARKDOWN_FILES = new Set([
  "Design.md",
  "FEATURE_MAP.md",
  "GEMINI.md",
]);

function listFilesRecursively(dirPath: string): string[] {
  const entries = readdirSync(dirPath, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const fullPath = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursively(fullPath));
    } else if (entry.isFile()) {
      results.push(relative(PROJECT_ROOT, fullPath).replace(/\\/g, "/"));
    }
  }
  return results;
}

function collectTsComments(filePath: string, sourceText: string): string[] {
  const scriptKind = filePath.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(
    filePath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );
  const seen = new Set<string>();
  const comments: string[] = [];

  function recordRange(range: ts.CommentRange) {
    const key = `${range.pos}:${range.end}`;
    if (!seen.has(key)) {
      seen.add(key);
      comments.push(sourceText.slice(range.pos, range.end));
    }
  }

  function visit(node: ts.Node) {
    const leading = ts.getLeadingCommentRanges(sourceText, node.pos);
    if (leading) {
      leading.forEach(recordRange);
    }
    const trailing = ts.getTrailingCommentRanges(sourceText, node.end);
    if (trailing) {
      trailing.forEach(recordRange);
    }
    for (const child of node.getChildren(sourceFile)) {
      visit(child);
    }
  }

  visit(sourceFile);
  return comments;
}

function listProjectMarkdownFiles(): string[] {
  const ignoredDirs = new Set([
    ".astro",
    ".git",
    ".netlify",
    "dist",
    "node_modules",
  ]);
  const found: string[] = [];

  function walk(dirPath: string) {
    for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!ignoredDirs.has(entry.name)) {
          walk(join(dirPath, entry.name));
        }
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        found.push(
          relative(PROJECT_ROOT, join(dirPath, entry.name)).replace(/\\/g, "/"),
        );
      }
    }
  }

  walk(PROJECT_ROOT);
  return found;
}

function extractReferencedPaths(markdown: string): string[] {
  const matches = markdown.matchAll(/`([^`\n]+)`/g);
  const paths = new Set<string>();
  const pathPattern =
    /^(?:src\/|public\/|\.github\/|Design\.md$|astro\.config\.mjs$|netlify\.toml$|vitest\.config\.ts$)/;

  for (const match of matches) {
    const candidate = match[1].trim();
    if (pathPattern.test(candidate) && !candidate.includes("*")) {
      paths.add(candidate);
    }
  }
  return [...paths];
}

describe("Formal Verification: Feature Map & GEMINI.md Sync Contract", () => {
  it("keeps GEMINI.md aligned with the mandatory FEATURE_MAP.md update rule", () => {
    expect(existsSync(FEATURE_MAP_PATH)).toBe(true);
    expect(existsSync(GEMINI_MD_PATH)).toBe(true);

    const geminiDoc = readFileSync(GEMINI_MD_PATH, "utf8");
    expect(geminiDoc).toContain("FEATURE_MAP.md");
    expect(geminiDoc).toContain("npm run verify");
  });

  it("references only existing project files in FEATURE_MAP.md", () => {
    const featureMap = readFileSync(FEATURE_MAP_PATH, "utf8");
    const referencedPaths = extractReferencedPaths(featureMap);
    expect(referencedPaths.length).toBeGreaterThan(0);

    for (const relPath of referencedPaths) {
      expect(
        existsSync(join(PROJECT_ROOT, relPath)),
        `Referenced path missing on disk: ${relPath}`,
      ).toBe(true);
    }
  });

  it("documents every route, component, layout, stylesheet, and domain module", () => {
    const featureMap = readFileSync(FEATURE_MAP_PATH, "utf8");
    const trackedDirs = [
      "src/pages",
      "src/components",
      "src/domain",
      "src/layouts",
      "src/styles",
    ];

    for (const dir of trackedDirs) {
      const files = listFilesRecursively(join(PROJECT_ROOT, dir));
      for (const file of files) {
        expect(
          featureMap,
          `Source file missing from FEATURE_MAP.md: ${file}`,
        ).toContain(`\`${file}\``);
      }
    }
  });

  it("documents every exported MCP tool in FEATURE_MAP.md", () => {
    const featureMap = readFileSync(FEATURE_MAP_PATH, "utf8");
    for (const tool of MCP_TOOLS) {
      expect(
        featureMap,
        `MCP tool missing from FEATURE_MAP.md: ${tool.name}`,
      ).toContain(`\`${tool.name}\``);
    }
  });

  it("bans code comments across all source files in src/", () => {
    const sourceFiles = listFilesRecursively(join(PROJECT_ROOT, "src"));
    for (const relPath of sourceFiles) {
      const content = readFileSync(join(PROJECT_ROOT, relPath), "utf8");
      if (relPath.endsWith(".ts") || relPath.endsWith(".tsx")) {
        const comments = collectTsComments(relPath, content);
        expect(
          comments,
          `Unexpected comment(s) in ${relPath}: ${comments.join(" | ")}`,
        ).toEqual([]);
      } else if (relPath.endsWith(".css")) {
        expect(
          content.match(/\/\*[\s\S]*?\*\//g) ?? [],
          `Unexpected CSS comment(s) in ${relPath}`,
        ).toEqual([]);
      } else if (relPath.endsWith(".astro")) {
        expect(
          content.match(/<!--[\s\S]*?-->/g) ?? [],
          `Unexpected HTML comment(s) in ${relPath}`,
        ).toEqual([]);
      }
    }
  });

  it("allows only approved Markdown documentation files", () => {
    const markdownFiles = listProjectMarkdownFiles();
    const unauthorized = markdownFiles.filter(
      (file) => !ALLOWED_MARKDOWN_FILES.has(file),
    );
    expect(
      unauthorized,
      `Unauthorized Markdown file(s): ${unauthorized.join(", ")}`,
    ).toEqual([]);
  });
});
