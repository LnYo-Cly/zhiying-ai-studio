import { readFileSync } from "node:fs";
import { existsSync } from "node:fs";

const branch = process.env.PR_BRANCH ?? "";
const title = process.env.PR_TITLE ?? "";
const branchPattern = /^(feature|hotfix)\/\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const titlePattern = /^(feat|fix|docs|chore)(\([a-z0-9-]+\))?: .{1,72}$/;
const requiredTemplateSections = [
  "## 概要",
  "## 改动内容",
  "## 任务与范围",
  "## 版本影响",
  "## 验证",
  "## 审查证据",
  "## 残余风险",
  "## 关联材料",
];

const failures = [];

if (branch && branch !== "master" && !branchPattern.test(branch)) {
  failures.push(`Branch '${branch}' must match feature/YYYY-MM-DD-purpose or hotfix/YYYY-MM-DD-purpose.`);
}

if (title && !titlePattern.test(title)) {
  failures.push("PR title must use feat:, fix:, docs:, or chore: with a short summary.");
}

const templatePath = ".github/pull_request_template.md";
if (!existsSync(templatePath)) {
  failures.push(`Missing ${templatePath}.`);
} else {
  const template = readFileSync(templatePath, "utf8");
  for (const section of requiredTemplateSections) {
    if (!template.includes(section)) failures.push(`PR template is missing '${section}'.`);
  }
}

if (failures.length > 0) {
  console.error("Governance checks failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("Governance checks passed.");
