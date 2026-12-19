import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildDemoFixture } from "../src/demo-data.ts";
import { diffOpenApiSpecs } from "../src/diff.ts";
import { formatMarkdownReport, formatTerminalReport } from "../src/format.ts";
import { parseAndNormalizeOpenApi } from "../src/openapi.ts";

describe("formatMarkdownReport and formatTerminalReport", () => {
  it("renders severity badges, summary table, sections, and CTA footer", () => {
    const demo = buildDemoFixture();
    const base = parseAndNormalizeOpenApi(demo.baseYaml, demo.baseLabel);
    const head = parseAndNormalizeOpenApi(demo.headYaml, demo.headLabel);
    const report = diffOpenApiSpecs(base, head, {
      baseLabel: demo.baseLabel,
      headLabel: demo.headLabel,
    });

    const md = formatMarkdownReport(report);
    assert.ok(md.includes("### SpecGuard OpenAPI Diff - `Acme Billing API`"));
    assert.ok(md.includes("🔴 **BREAKING**"));
    assert.ok(md.includes("🟡 **WARNING**"));
    assert.ok(md.includes("🟢 **SAFE**"));
    assert.ok(md.includes("| Category | Count | Status |"));
    assert.ok(md.includes("#### Breaking Changes"));
    assert.ok(md.includes("#### Warnings & Contract Drift Hints"));
    assert.ok(md.includes("#### Safe Additions"));
    assert.ok(md.includes("https://spec.pepmakers.com"));
    assert.equal(md.includes("\u2014"), false);

    const term = formatTerminalReport(report);
    assert.ok(term.includes("[BREAKING]"));
    assert.ok(term.includes("[WARNING]"));
    assert.ok(term.includes("[SAFE]"));
    assert.ok(term.includes("https://spec.pepmakers.com"));
  });

  it("renders clean empty state when specs are identical", () => {
    const specJson = JSON.stringify({
      openapi: "3.1.0",
      info: { title: "Clean API", version: "1.0.0" },
      paths: {
        "/ping": {
          get: { responses: { "200": { description: "pong" } } },
        },
      },
    });
    const base = parseAndNormalizeOpenApi(specJson);
    const head = parseAndNormalizeOpenApi(specJson);
    const report = diffOpenApiSpecs(base, head);

    const md = formatMarkdownReport(report);
    assert.equal(report.summary.total, 0);
    assert.ok(md.includes("No OpenAPI contract changes detected"));
    assert.ok(md.includes("https://spec.pepmakers.com"));
  });
});
