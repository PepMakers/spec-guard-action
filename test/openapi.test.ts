import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseAndNormalizeOpenApi } from "../src/openapi.ts";

describe("parseAndNormalizeOpenApi", () => {
  it("parses JSON OpenAPI 3.1 spec with $ref, allOf, and nullable array type", () => {
    const jsonSpec = JSON.stringify({
      openapi: "3.1.0",
      info: { title: "Orders API", version: "1.0.0" },
      paths: {
        "/orders/{id}": {
          parameters: [
            { $ref: "#/components/parameters/OrderId" },
          ],
          get: {
            responses: {
              "200": {
                description: "OK",
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/Order" },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        parameters: {
          OrderId: {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "string", format: "uuid" },
          },
        },
        schemas: {
          BaseEntity: {
            type: "object",
            required: ["id"],
            properties: {
              id: { type: "string" },
            },
          },
          Order: {
            allOf: [
              { $ref: "#/components/schemas/BaseEntity" },
              {
                type: "object",
                required: ["total"],
                properties: {
                  total: { type: "integer" },
                  note: { type: ["string", "null"] },
                },
              },
            ],
          },
        },
      },
    });

    const spec = parseAndNormalizeOpenApi(jsonSpec, "orders.json");
    assert.equal(spec.title, "Orders API");
    assert.equal(spec.version, "1.0.0");

    const op = spec.operations["GET /orders/{id}"];
    assert.ok(op);
    assert.equal(op.parameters["path:id"].required, true);
    assert.equal(op.parameters["path:id"].schema.format, "uuid");

    const respSchema = op.responses["200"].content["application/json"].schema;
    assert.deepEqual(respSchema.required, ["id", "total"]);
    assert.equal(respSchema.properties.id.type, "string");
    assert.equal(respSchema.properties.total.type, "integer");
    assert.equal(respSchema.properties.note.type, "string");
    assert.equal(respSchema.properties.note.nullable, true);
  });

  it("handles circular $ref without infinite recursion", () => {
    const yamlSpec = `
openapi: "3.0.3"
info:
  title: Tree API
  version: "1.0.0"
paths:
  "/nodes":
    get:
      responses:
        "200":
          description: Node tree
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Node"
components:
  schemas:
    Node:
      type: object
      properties:
        id:
          type: string
        parent:
          $ref: "#/components/schemas/Node"
`;
    const spec = parseAndNormalizeOpenApi(yamlSpec, "tree.yaml");
    const schema =
      spec.operations["GET /nodes"].responses["200"].content["application/json"].schema;
    assert.equal(schema.properties.id.type, "string");
    assert.equal(schema.properties.parent.type, "object");
  });

  it("rejects non-3.x OpenAPI specs", () => {
    const swagger2 = JSON.stringify({
      swagger: "2.0",
      info: { title: "Legacy", version: "1.0" },
      paths: {},
    });
    assert.throws(
      () => parseAndNormalizeOpenApi(swagger2, "swagger.json"),
      /Expected OpenAPI 3\.x/
    );
  });
});
