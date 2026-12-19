import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseYaml } from "../src/yaml.ts";

describe("parseYaml", () => {
  it("parses nested mappings, quoted keys, scalars, and comments", () => {
    const yaml = `
# Leading comment
openapi: "3.1.0"
info:
  title: 'Billing API'
  version: 2.0 # inline comment
  active: true
  draft: false
  empty: null
paths:
  "/v1/orders/{id}":
    get:
      summary: Fetch order by ID
      "$ref": "#/components/schemas/Order"
`;
    const result = parseYaml(yaml) as Record<string, unknown>;
    assert.equal(result.openapi, "3.1.0");
    assert.deepEqual(result.info, {
      title: "Billing API",
      version: 2,
      active: true,
      draft: false,
      empty: null,
    });
    const paths = result.paths as Record<string, Record<string, Record<string, unknown>>>;
    assert.equal(paths["/v1/orders/{id}"].get.summary, "Fetch order by ID");
    assert.equal(paths["/v1/orders/{id}"].get.$ref, "#/components/schemas/Order");
  });

  it("parses block sequences, sequence-of-mappings, and flow collections", () => {
    const yaml = `
required:
- id
- status
parameters:
  - name: status
    in: query
    required: false
    schema: { type: string, enum: [draft, open, "paid"] }
  - name: limit
    in: query
    schema:
      type: integer
      default: 25
`;
    const result = parseYaml(yaml) as Record<string, unknown>;
    assert.deepEqual(result.required, ["id", "status"]);
    const params = result.parameters as Array<Record<string, unknown>>;
    assert.equal(params.length, 2);
    assert.equal(params[0].name, "status");
    assert.deepEqual(params[0].schema, {
      type: "string",
      enum: ["draft", "open", "paid"],
    });
    assert.equal(params[1].name, "limit");
    assert.deepEqual(params[1].schema, {
      type: "integer",
      default: 25,
    });
  });

  it("parses literal and folded block scalars", () => {
    const yaml = `
literal: |-
  line one
  line two
folded: >-
  hello
  world
`;
    const result = parseYaml(yaml) as Record<string, string>;
    assert.equal(result.literal, "line one\nline two");
    assert.equal(result.folded, "hello world");
  });
});
