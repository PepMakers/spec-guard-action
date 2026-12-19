import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildDemoFixture } from "../src/demo-data.ts";
import { diffOpenApiSpecs } from "../src/diff.ts";
import { parseAndNormalizeOpenApi } from "../src/openapi.ts";

function makeSpec(paths: Record<string, unknown>, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    openapi: "3.1.0",
    info: { title: "Test API", version: "1.0.0" },
    paths,
    ...extra,
  });
}

describe("diffOpenApiSpecs", () => {
  it("detects BREAKING changes accurately", () => {
    const base = parseAndNormalizeOpenApi(
      makeSpec({
        "/users": {
          get: {
            parameters: [
              {
                name: "role",
                in: "query",
                required: false,
                schema: { type: "string", enum: ["admin", "member", "guest"] },
              },
            ],
            responses: {
              "200": {
                description: "OK",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        id: { type: "string" },
                        legacy_flag: { type: "boolean" },
                      },
                    },
                  },
                },
              },
              "201": { description: "Created" },
            },
          },
          post: {
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["email"],
                    properties: {
                      email: { type: "string" },
                      amount: { type: "number" },
                    },
                  },
                },
              },
            },
            responses: { "201": { description: "Created" } },
          },
        },
        "/legacy": {
          delete: { responses: { "204": { description: "No content" } } },
        },
      })
    );

    const head = parseAndNormalizeOpenApi(
      makeSpec({
        "/users": {
          get: {
            parameters: [
              {
                name: "role",
                in: "query",
                required: true,
                schema: { type: "string", enum: ["admin", "member"] },
              },
              {
                name: "org_id",
                in: "header",
                required: true,
                schema: { type: "string" },
              },
            ],
            responses: {
              "200": {
                description: "OK",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        id: { type: "integer" },
                      },
                    },
                  },
                },
              },
            },
          },
          post: {
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["email", "tenant_id"],
                    properties: {
                      email: { type: "string" },
                      amount: { type: "integer" },
                      tenant_id: { type: "string" },
                    },
                  },
                },
              },
            },
            responses: { "201": { description: "Created" } },
          },
        },
      })
    );

    const report = diffOpenApiSpecs(base, head);
    const breakingRules = report.changes
      .filter((c) => c.severity === "breaking")
      .map((c) => c.rule);

    assert.equal(report.summary.status, "breaking");
    assert.ok(breakingRules.includes("endpoint-removed"));
    assert.ok(breakingRules.includes("response-field-removed"));
    assert.ok(breakingRules.includes("response-2xx-removed"));
    assert.ok(breakingRules.includes("request-param-became-required"));
    assert.ok(breakingRules.includes("request-param-required-added"));
    assert.ok(breakingRules.includes("enum-value-removed"));
    assert.ok(breakingRules.includes("type-changed"));
    assert.ok(breakingRules.includes("type-narrowed"));
    assert.ok(breakingRules.includes("request-field-required-added"));
  });

  it("detects WARNING changes and drift hints", () => {
    const base = parseAndNormalizeOpenApi(
      makeSpec(
        {
          "/items": {
            get: {
              description: "Returns all items.",
              parameters: [
                {
                  name: "limit",
                  in: "query",
                  required: false,
                  schema: { type: "integer", default: 20 },
                },
              ],
              responses: {
                "200": {
                  description: "OK",
                  content: {
                    "application/json": {
                      schema: {
                        type: "object",
                        properties: {
                          code: { type: "string" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        { servers: [{ url: "https://api.v1.example.com" }] }
      )
    );

    const head = parseAndNormalizeOpenApi(
      makeSpec(
        {
          "/items": {
            get: {
              deprecated: true,
              description: "Returns active items only.",
              parameters: [
                {
                  name: "limit",
                  in: "query",
                  required: false,
                  schema: { type: "integer", default: 50 },
                },
              ],
              responses: {
                "200": {
                  description: "OK",
                  content: {
                    "application/json": {
                      schema: {
                        type: "object",
                        properties: {
                          code: { type: "string", deprecated: true },
                        },
                      },
                    },
                  },
                },
                "429": { description: "Too many requests" },
              },
            },
          },
        },
        { servers: [{ url: "https://api.v2.example.com" }] }
      )
    );

    const report = diffOpenApiSpecs(base, head);
    const warningRules = report.changes
      .filter((c) => c.severity === "warning")
      .map((c) => c.rule);

    assert.equal(report.summary.breaking, 0);
    assert.equal(report.summary.status, "warning");
    assert.ok(warningRules.includes("endpoint-deprecated"));
    assert.ok(warningRules.includes("field-deprecated"));
    assert.ok(warningRules.includes("default-changed"));
    assert.ok(warningRules.includes("response-status-added"));
    assert.ok(warningRules.includes("description-drift"));
    assert.ok(warningRules.includes("server-url-changed"));
  });

  it("detects SAFE additions without false positives", () => {
    const base = parseAndNormalizeOpenApi(
      makeSpec({
        "/items": {
          post: {
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["name"],
                    properties: {
                      name: { type: "string" },
                    },
                  },
                },
              },
            },
            responses: {
              "201": {
                description: "Created",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        id: { type: "string" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      })
    );

    const head = parseAndNormalizeOpenApi(
      makeSpec({
        "/items": {
          post: {
            parameters: [
              {
                name: "dry_run",
                in: "query",
                required: false,
                schema: { type: "boolean" },
              },
            ],
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["name"],
                    properties: {
                      name: { type: "string" },
                      tags: { type: "array", items: { type: "string" } },
                    },
                  },
                },
              },
            },
            responses: {
              "201": {
                description: "Created",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      properties: {
                        id: { type: "string" },
                        created_at: { type: "string" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        "/health": {
          get: { responses: { "200": { description: "Healthy" } } },
        },
      })
    );

    const report = diffOpenApiSpecs(base, head);
    const safeRules = report.changes
      .filter((c) => c.severity === "safe")
      .map((c) => c.rule);

    assert.equal(report.summary.breaking, 0);
    assert.equal(report.summary.warning, 0);
    assert.equal(report.summary.status, "safe");
    assert.ok(safeRules.includes("endpoint-added"));
    assert.ok(safeRules.includes("request-param-optional-added"));
    assert.ok(safeRules.includes("request-field-optional-added"));
    assert.ok(safeRules.includes("response-field-added"));
  });

  it("produces realistic breaking, warning, and safe changes for demo fixture", () => {
    const demo = buildDemoFixture();
    const base = parseAndNormalizeOpenApi(demo.baseYaml, demo.baseLabel);
    const head = parseAndNormalizeOpenApi(demo.headYaml, demo.headLabel);
    const report = diffOpenApiSpecs(base, head, {
      baseLabel: demo.baseLabel,
      headLabel: demo.headLabel,
    });

    assert.ok(report.summary.breaking >= 5);
    assert.ok(report.summary.warning >= 3);
    assert.ok(report.summary.safe >= 4);
    assert.equal(report.summary.status, "breaking");
  });
});
