import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const WEB_ROOT = path.resolve(SCRIPT_DIR, "..");
const EXCEPTIONS_PATH = path.join(WEB_ROOT, "source-size-exceptions.json");

const EXTENSIONS = new Set([".js", ".jsx", ".mjs", ".mts", ".ts", ".tsx"]);
const IGNORED_PARTS = new Set([".next", "node_modules", "public", "coverage", ".director-desk-src"]);
const BASE_THRESHOLDS = {
  component: 300,
  hook: 300,
  page: 500,
  library: 500,
  test: 800,
};
const FORBIDDEN_SOURCE_NAME = /(^|[-_.])xyq(?=[-_.]|$)/iu;

function normalizePath(value) {
  return value.replaceAll(path.sep, "/").replaceAll("\\", "/");
}

export function relativeSourcePath(filePath) {
  return normalizePath(path.relative(WEB_ROOT, filePath));
}

export function hasForbiddenSourceName(relativePath) {
  return relativePath.split("/").some((part) => FORBIDDEN_SOURCE_NAME.test(part));
}

export function shouldCheckFile(filePath) {
  const absolutePath = path.resolve(filePath);
  if (!absolutePath.startsWith(`${WEB_ROOT}${path.sep}`)) return false;
  const relativePath = relativeSourcePath(absolutePath);
  if (relativePath === "next-env.d.ts") return false;
  if (!EXTENSIONS.has(path.extname(relativePath))) return false;
  return !relativePath.split("/").some((part) => IGNORED_PARTS.has(part));
}

export function countEffectiveLines(source) {
  let count = 0;
  let inBlockComment = false;

  for (const rawLine of source.split(/\r?\n/u)) {
    let line = rawLine.trim();
    if (!line) continue;

    while (line) {
      if (inBlockComment) {
        const end = line.indexOf("*/");
        if (end === -1) {
          line = "";
          break;
        }
        line = line.slice(end + 2).trim();
        inBlockComment = false;
        continue;
      }
      if (line.startsWith("//")) {
        line = "";
        break;
      }
      if (line.startsWith("/*")) {
        const end = line.indexOf("*/", 2);
        if (end === -1) {
          inBlockComment = true;
          line = "";
          break;
        }
        line = line.slice(end + 2).trim();
        continue;
      }
      if (line.startsWith("*")) {
        line = "";
        break;
      }
      count += 1;
      break;
    }
  }

  return count;
}

function isTestPath(relativePath) {
  return /(^|\/)(?:__tests__\/|.*\.(?:test|spec)\.)/u.test(relativePath);
}

export function classifySource(relativePath) {
  if (isTestPath(relativePath)) return "test";
  const fileName = path.basename(relativePath);
  if (/(^|\/)hooks\//u.test(relativePath) || /^use[-A-Z]/u.test(fileName)) return "hook";
  if (relativePath.startsWith("components/")) return "component";
  if (relativePath.startsWith("app/")) return "page";
  return "library";
}

function readExceptions() {
  const parsed = JSON.parse(fs.readFileSync(EXCEPTIONS_PATH, "utf8"));
  const entries = Array.isArray(parsed) ? parsed : parsed.exceptions;
  if (!Array.isArray(entries)) throw new Error("source-size-exceptions.json must contain an exceptions array");
  return new Map(entries.map((entry) => [normalizePath(entry.file), entry]));
}

export function evaluateFile(relativePath, source, exceptions = readExceptions()) {
  const kind = classifySource(relativePath);
  const baseThreshold = BASE_THRESHOLDS[kind];
  const exception = exceptions.get(relativePath);
  const threshold = exception?.threshold ?? baseThreshold;
  const count = countEffectiveLines(source);
  const errors = [];

  if (exception) {
    if (!Number.isInteger(exception.threshold) || exception.threshold <= baseThreshold) {
      errors.push(`exception threshold must be an integer greater than ${baseThreshold}`);
    }
    if (!exception.reason || !exception.owner || !/^\d{4}-\d{2}-\d{2}$/u.test(exception.expires)) {
      errors.push("exception requires reason, owner and YYYY-MM-DD expires");
    } else if (exception.expires < new Date().toISOString().slice(0, 10)) {
      errors.push(`exception expired on ${exception.expires}`);
    }
    if (count <= baseThreshold) errors.push("exception is no longer needed");
  }
  if (count > threshold) errors.push(`${count} effective lines exceeds ${threshold}`);

  return { relativePath, kind, count, threshold, baseThreshold, exception, errors };
}

function walkSources(directory) {
  const result = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!IGNORED_PARTS.has(entry.name)) result.push(...walkSources(fullPath));
      continue;
    }
    if (entry.isFile() && shouldCheckFile(fullPath)) result.push(fullPath);
  }
  return result;
}

export function checkSourceSizes() {
  const exceptions = readExceptions();
  const files = walkSources(WEB_ROOT);
  const results = files.map((filePath) => evaluateFile(relativeSourcePath(filePath), fs.readFileSync(filePath, "utf8"), exceptions));
  const errors = results.flatMap((result) => result.errors.map((error) => `${result.relativePath}: ${error}`));
  for (const filePath of files) {
    const relativePath = relativeSourcePath(filePath);
    if (hasForbiddenSourceName(relativePath)) {
      errors.push(`${relativePath}: source filename must not contain the legacy xyq name`);
    }
  }
  for (const [filePath, exception] of exceptions) {
    if (!shouldCheckFile(path.join(WEB_ROOT, filePath))) errors.push(`${filePath}: exception targets a non-source file`);
    if (!exception.file || !exception.threshold || !exception.reason || !exception.owner || !exception.expires) errors.push(`${filePath}: incomplete exception`);
  }
  return { results, errors };
}

export const sourceSizeRule = {
  meta: {
    type: "problem",
    docs: { description: "enforce first-party source file size limits" },
    schema: [],
    messages: { oversized: "{{file}} has {{count}} effective lines; maximum is {{threshold}} ({{kind}})" },
  },
  create(context) {
    return {
      "Program:exit"() {
        const fileName = context.getFilename();
        if (!shouldCheckFile(fileName)) return;
        const relativePath = relativeSourcePath(fileName);
        if (hasForbiddenSourceName(relativePath)) {
          context.report({ node: context.sourceCode.ast, message: `${relativePath}: source filename must not contain the legacy xyq name` });
        }
        const result = evaluateFile(relativePath, fs.readFileSync(fileName, "utf8"));
        for (const error of result.errors) {
          context.report({ node: context.sourceCode.ast, message: `${relativePath}: ${error}` });
        }
      },
    };
  },
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { results, errors } = checkSourceSizes();
  for (const result of results.filter((item) => item.count > item.baseThreshold || item.errors.length > 0)) {
    const marker = result.errors.length ? "FAIL" : "EXCEPTION";
    console.log(`${marker} ${result.relativePath}: ${result.count}/${result.threshold} effective lines`);
  }
  if (errors.length) {
    console.error(errors.map((error) => `source-size: ${error}`).join("\n"));
    process.exitCode = 1;
  } else {
    console.log(`source-size: checked ${results.length} source files`);
  }
}
