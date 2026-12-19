import { appendFileSync, readFileSync } from "node:fs";
import { buildDemoFixture } from "./demo-data.js";
import { diffOpenApiSpecs } from "./diff.js";
import { formatMarkdownReport, formatTerminalReport } from "./format.js";
import { readPullRequestNumber, readSpecFromGitRef, upsertPullRequestComment, } from "./github.js";
import { parseAndNormalizeOpenApi } from "./openapi.js";
function getInput(name, fallback = "") {
    const hyphenKey = `INPUT_${name.toUpperCase()}`;
    const underscoreKey = `INPUT_${name.toUpperCase().replace(/-/g, "_")}`;
    return (process.env[hyphenKey]?.trim() ||
        process.env[underscoreKey]?.trim() ||
        fallback);
}
function getBoolInput(name, fallback) {
    const raw = getInput(name, fallback ? "true" : "false").toLowerCase();
    if (raw === "true" || raw === "1" || raw === "yes")
        return true;
    if (raw === "false" || raw === "0" || raw === "no")
        return false;
    return fallback;
}
function setOutput(name, value) {
    const outputPath = process.env.GITHUB_OUTPUT;
    if (!outputPath)
        return;
    appendFileSync(outputPath, `${name}=${String(value)}\n`, "utf8");
}
function appendSummary(markdown) {
    const summaryPath = process.env.GITHUB_STEP_SUMMARY;
    if (!summaryPath)
        return;
    appendFileSync(summaryPath, `${markdown}\n`, "utf8");
}
async function main() {
    const isDemo = process.argv.includes("--demo");
    const printMarkdown = process.argv.includes("--markdown");
    let baseRaw;
    let headRaw;
    let baseLabel;
    let headLabel;
    if (isDemo) {
        const demo = buildDemoFixture();
        baseRaw = demo.baseYaml;
        headRaw = demo.headYaml;
        baseLabel = demo.baseLabel;
        headLabel = demo.headLabel;
    }
    else {
        const headSpecPath = getInput("head-spec", "openapi.yaml");
        const baseSpecPath = getInput("base-spec", "");
        const baseRef = getInput("base-ref", "") ||
            (process.env.GITHUB_BASE_REF ? `origin/${process.env.GITHUB_BASE_REF}` : "");
        headRaw = readFileSync(headSpecPath, "utf8");
        headLabel = headSpecPath;
        if (baseSpecPath) {
            baseRaw = readFileSync(baseSpecPath, "utf8");
            baseLabel = baseSpecPath;
        }
        else if (baseRef) {
            baseRaw = readSpecFromGitRef(baseRef, headSpecPath);
            baseLabel = `${baseRef}:${headSpecPath}`;
        }
        else {
            throw new Error("Either 'base-spec' or 'base-ref' (or GITHUB_BASE_REF in pull_request) must be provided.");
        }
    }
    const baseSpec = parseAndNormalizeOpenApi(baseRaw, baseLabel);
    const headSpec = parseAndNormalizeOpenApi(headRaw, headLabel);
    const report = diffOpenApiSpecs(baseSpec, headSpec, { baseLabel, headLabel });
    const terminalOutput = formatTerminalReport(report);
    const markdownOutput = formatMarkdownReport(report);
    if (printMarkdown) {
        console.log(markdownOutput);
    }
    else if (isDemo) {
        console.log(terminalOutput);
        console.log("\n================ MARKDOWN PR COMMENT ================\n");
        console.log(markdownOutput);
    }
    else {
        console.log(terminalOutput);
    }
    setOutput("status", report.summary.status);
    setOutput("breaking-count", report.summary.breaking);
    setOutput("warning-count", report.summary.warning);
    setOutput("safe-count", report.summary.safe);
    setOutput("has-breaking", report.summary.breaking > 0);
    const postSummary = getBoolInput("post-summary", true);
    if (postSummary) {
        appendSummary(markdownOutput);
    }
    const postComment = getBoolInput("post-comment", false);
    if (!isDemo && postComment) {
        const repo = process.env.GITHUB_REPOSITORY ?? "";
        const prNumber = readPullRequestNumber();
        const token = getInput("github-token", process.env.GITHUB_TOKEN ?? "");
        if (repo && prNumber && token) {
            await upsertPullRequestComment({
                repo,
                prNumber,
                token,
                body: markdownOutput,
            });
        }
    }
    const failOnBreaking = getBoolInput("fail-on-breaking", true);
    if (!isDemo && failOnBreaking && report.summary.breaking > 0) {
        console.error(`::error::SpecGuard detected ${report.summary.breaking} breaking OpenAPI change(s).`);
        process.exitCode = 1;
    }
}
main().catch((err) => {
    console.error("::error::SpecGuard failed:", err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
});
