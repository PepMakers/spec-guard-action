export type Severity = "breaking" | "warning" | "safe";

export type HttpMethod =
  | "get"
  | "post"
  | "put"
  | "patch"
  | "delete"
  | "options"
  | "head"
  | "trace";

export interface NormalizedSchema {
  type: string;
  nullable: boolean;
  format?: string;
  enumValues?: string[];
  deprecated?: boolean;
  description?: string;
  defaultValue?: string;
  properties: Record<string, NormalizedSchema>;
  required: string[];
  items?: NormalizedSchema;
}

export interface NormalizedParameter {
  name: string;
  in: string;
  required: boolean;
  deprecated: boolean;
  description?: string;
  schema: NormalizedSchema;
}

export interface NormalizedMediaBody {
  contentType: string;
  schema: NormalizedSchema;
}

export interface NormalizedRequestBody {
  required: boolean;
  description?: string;
  content: Record<string, NormalizedMediaBody>;
}

export interface NormalizedResponse {
  statusCode: string;
  description?: string;
  content: Record<string, NormalizedMediaBody>;
}

export interface NormalizedOperation {
  method: HttpMethod;
  path: string;
  operationId?: string;
  summary?: string;
  description?: string;
  deprecated: boolean;
  parameters: Record<string, NormalizedParameter>;
  requestBody?: NormalizedRequestBody;
  responses: Record<string, NormalizedResponse>;
}

export interface NormalizedSpec {
  openapi: string;
  title: string;
  version: string;
  servers: string[];
  operations: Record<string, NormalizedOperation>;
}

export interface DiffChange {
  severity: Severity;
  rule: string;
  endpoint: string;
  location: string;
  message: string;
  before?: string;
  after?: string;
}

export interface DiffSummary {
  breaking: number;
  warning: number;
  safe: number;
  total: number;
  status: Severity;
}

export interface DiffReport {
  baseLabel: string;
  headLabel: string;
  baseVersion: string;
  headVersion: string;
  apiTitle: string;
  summary: DiffSummary;
  changes: DiffChange[];
}
