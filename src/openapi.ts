import { parseYaml } from "./yaml.ts";
import type {
  HttpMethod,
  NormalizedMediaBody,
  NormalizedOperation,
  NormalizedParameter,
  NormalizedRequestBody,
  NormalizedResponse,
  NormalizedSchema,
  NormalizedSpec,
} from "./types.ts";

const HTTP_METHODS: ReadonlySet<HttpMethod> = new Set([
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "options",
  "head",
  "trace",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseSpecDocument(raw: string, filename = "spec"): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error(`OpenAPI spec "${filename}" is empty.`);
  }

  let parsed: unknown;
  if (trimmed.startsWith("{")) {
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      throw new Error(
        `Failed to parse JSON OpenAPI spec "${filename}": ${err instanceof Error ? err.message : String(err)}`
      );
    }
  } else {
    try {
      parsed = parseYaml(raw);
    } catch (err) {
      throw new Error(
        `Failed to parse YAML OpenAPI spec "${filename}": ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  if (!isRecord(parsed)) {
    throw new Error(`OpenAPI spec "${filename}" must be an object at the root.`);
  }

  const openapiVersion = typeof parsed.openapi === "string" ? parsed.openapi : "";
  if (!openapiVersion.startsWith("3.")) {
    throw new Error(
      `Unsupported OpenAPI version "${openapiVersion || "unknown"}" in "${filename}". Expected OpenAPI 3.x.`
    );
  }

  return parsed;
}

function resolvePointer(root: Record<string, unknown>, ref: string): unknown {
  if (!ref.startsWith("#/")) {
    return undefined;
  }
  const segments = ref
    .slice(2)
    .split("/")
    .map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"));
  let current: unknown = root;
  for (const segment of segments) {
    if (!isRecord(current) || !(segment in current)) {
      return undefined;
    }
    current = current[segment];
  }
  return current;
}

function deref(
  root: Record<string, unknown>,
  node: unknown,
  visited: Set<string> = new Set()
): Record<string, unknown> {
  if (!isRecord(node)) return {};
  if (typeof node.$ref === "string") {
    const ref = node.$ref;
    if (visited.has(ref)) {
      return { type: "object" };
    }
    const target = resolvePointer(root, ref);
    if (!isRecord(target)) {
      return {};
    }
    const nextVisited = new Set(visited);
    nextVisited.add(ref);
    const resolved = deref(root, target, nextVisited);
    const merged: Record<string, unknown> = { ...resolved };
    for (const [k, v] of Object.entries(node)) {
      if (k !== "$ref") {
        merged[k] = v;
      }
    }
    return merged;
  }
  return node;
}

function normalizeSchema(
  root: Record<string, unknown>,
  rawSchema: unknown,
  visited: Set<string> = new Set()
): NormalizedSchema {
  if (!isRecord(rawSchema)) {
    return { type: "any", nullable: false, properties: {}, required: [] };
  }

  const nextVisited = new Set(visited);
  if (typeof rawSchema.$ref === "string") {
    if (nextVisited.has(rawSchema.$ref)) {
      return { type: "object", nullable: false, properties: {}, required: [] };
    }
    nextVisited.add(rawSchema.$ref);
  }

  const resolved = deref(root, rawSchema, visited);

  const mergedProps: Record<string, NormalizedSchema> = {};
  const requiredSet = new Set<string>();

  if (Array.isArray(resolved.allOf)) {
    for (const sub of resolved.allOf) {
      const subNorm = normalizeSchema(root, sub, nextVisited);
      for (const [propName, propSchema] of Object.entries(subNorm.properties)) {
        mergedProps[propName] = propSchema;
      }
      for (const req of subNorm.required) {
        requiredSet.add(req);
      }
    }
  }

  if (isRecord(resolved.properties)) {
    for (const [propName, propSchema] of Object.entries(resolved.properties)) {
      mergedProps[propName] = normalizeSchema(root, propSchema, nextVisited);
    }
  }

  if (Array.isArray(resolved.required)) {
    for (const req of resolved.required) {
      if (typeof req === "string") requiredSet.add(req);
    }
  }

  let type = "any";
  let nullable = resolved.nullable === true;

  if (typeof resolved.type === "string") {
    type = resolved.type;
  } else if (Array.isArray(resolved.type)) {
    const types = resolved.type.filter((t): t is string => typeof t === "string");
    if (types.includes("null")) {
      nullable = true;
    }
    const nonNull = types.filter((t) => t !== "null");
    type = nonNull.length === 1 ? nonNull[0] : nonNull.sort().join("|") || "any";
  } else if (Object.keys(mergedProps).length > 0) {
    type = "object";
  } else if (resolved.items !== undefined) {
    type = "array";
  }

  const schema: NormalizedSchema = {
    type,
    nullable,
    properties: mergedProps,
    required: Array.from(requiredSet).sort(),
  };

  if (typeof resolved.format === "string") {
    schema.format = resolved.format;
  }
  if (Array.isArray(resolved.enum)) {
    schema.enumValues = resolved.enum.map((v) => String(v));
  }
  if (resolved.deprecated === true) {
    schema.deprecated = true;
  }
  if (typeof resolved.description === "string" && resolved.description.trim()) {
    schema.description = resolved.description.trim();
  }
  if (resolved.default !== undefined && resolved.default !== null) {
    schema.defaultValue = String(resolved.default);
  }
  if (resolved.items !== undefined) {
    schema.items = normalizeSchema(root, resolved.items, nextVisited);
  }

  return schema;
}

function normalizeParameters(
  root: Record<string, unknown>,
  pathParams: unknown,
  opParams: unknown
): Record<string, NormalizedParameter> {
  const result: Record<string, NormalizedParameter> = {};
  const combined: unknown[] = [];
  if (Array.isArray(pathParams)) combined.push(...pathParams);
  if (Array.isArray(opParams)) combined.push(...opParams);

  for (const item of combined) {
    const resolved = deref(root, item);
    const name = typeof resolved.name === "string" ? resolved.name : "";
    const location = typeof resolved.in === "string" ? resolved.in : "";
    if (!name || !location) continue;
    const key = `${location}:${name}`;
    result[key] = {
      name,
      in: location,
      required: location === "path" ? true : resolved.required === true,
      deprecated: resolved.deprecated === true,
      description:
        typeof resolved.description === "string" && resolved.description.trim()
          ? resolved.description.trim()
          : undefined,
      schema: normalizeSchema(root, resolved.schema),
    };
  }
  return result;
}

function normalizeContent(
  root: Record<string, unknown>,
  rawContent: unknown
): Record<string, NormalizedMediaBody> {
  const content: Record<string, NormalizedMediaBody> = {};
  if (!isRecord(rawContent)) return content;

  for (const [contentType, mediaObj] of Object.entries(rawContent)) {
    const resolved = deref(root, mediaObj);
    content[contentType] = {
      contentType,
      schema: normalizeSchema(root, resolved.schema),
    };
  }
  return content;
}

function normalizeRequestBody(
  root: Record<string, unknown>,
  rawBody: unknown
): NormalizedRequestBody | undefined {
  if (!isRecord(rawBody)) return undefined;
  const resolved = deref(root, rawBody);
  return {
    required: resolved.required === true,
    description:
      typeof resolved.description === "string" && resolved.description.trim()
        ? resolved.description.trim()
        : undefined,
    content: normalizeContent(root, resolved.content),
  };
}

function normalizeResponses(
  root: Record<string, unknown>,
  rawResponses: unknown
): Record<string, NormalizedResponse> {
  const responses: Record<string, NormalizedResponse> = {};
  if (!isRecord(rawResponses)) return responses;

  for (const [statusCode, respObj] of Object.entries(rawResponses)) {
    const resolved = deref(root, respObj);
    responses[String(statusCode)] = {
      statusCode: String(statusCode),
      description:
        typeof resolved.description === "string" && resolved.description.trim()
          ? resolved.description.trim()
          : undefined,
      content: normalizeContent(root, resolved.content),
    };
  }
  return responses;
}

export function parseAndNormalizeOpenApi(raw: string, filename = "spec"): NormalizedSpec {
  const doc = parseSpecDocument(raw, filename);
  const info = isRecord(doc.info) ? doc.info : {};
  const servers: string[] = [];
  if (Array.isArray(doc.servers)) {
    for (const s of doc.servers) {
      if (isRecord(s) && typeof s.url === "string") {
        servers.push(s.url);
      }
    }
  }

  const operations: Record<string, NormalizedOperation> = {};
  if (isRecord(doc.paths)) {
    for (const [pathKey, pathItemRaw] of Object.entries(doc.paths)) {
      const pathItem = deref(doc, pathItemRaw);
      const pathParams = pathItem.parameters;
      for (const [methodKey, opRaw] of Object.entries(pathItem)) {
        const lower = methodKey.toLowerCase() as HttpMethod;
        if (!HTTP_METHODS.has(lower)) continue;
        const op = deref(doc, opRaw);
        const opKey = `${lower.toUpperCase()} ${pathKey}`;
        operations[opKey] = {
          method: lower,
          path: pathKey,
          operationId:
            typeof op.operationId === "string" ? op.operationId : undefined,
          summary:
            typeof op.summary === "string" && op.summary.trim()
              ? op.summary.trim()
              : undefined,
          description:
            typeof op.description === "string" && op.description.trim()
              ? op.description.trim()
              : undefined,
          deprecated: op.deprecated === true,
          parameters: normalizeParameters(doc, pathParams, op.parameters),
          requestBody: normalizeRequestBody(doc, op.requestBody),
          responses: normalizeResponses(doc, op.responses),
        };
      }
    }
  }

  return {
    openapi: String(doc.openapi),
    title: typeof info.title === "string" ? info.title : "OpenAPI Specification",
    version: typeof info.version === "string" ? info.version : "0.0.0",
    servers,
    operations,
  };
}
