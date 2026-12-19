export interface DemoFixture {
  baseLabel: string;
  headLabel: string;
  baseYaml: string;
  headYaml: string;
}

export function buildDemoFixture(): DemoFixture {
  const baseYaml = `openapi: "3.1.0"
info:
  title: "Acme Billing API"
  version: "1.4.0"
servers:
  - url: "https://api.acme-billing.dev/v1"
paths:
  "/v1/invoices":
    get:
      operationId: listInvoices
      summary: List invoices
      description: Returns paginated invoices for the active workspace.
      parameters:
        - name: status
          in: query
          required: false
          schema:
            type: string
            enum: [draft, open, paid, void]
        - name: limit
          in: query
          required: false
          schema:
            type: integer
            default: 25
      responses:
        "200":
          description: Invoice list
          content:
            application/json:
              schema:
                type: object
                required: [data, has_more]
                properties:
                  data:
                    type: array
                    items:
                      $ref: "#/components/schemas/Invoice"
                  has_more:
                    type: boolean
    post:
      operationId: createInvoice
      summary: Create invoice
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [customer_id, amount_cents]
              properties:
                customer_id:
                  type: string
                amount_cents:
                  type: number
                currency:
                  type: string
                  default: USD
      responses:
        "201":
          description: Created invoice
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Invoice"
  "/v1/customers/{id}":
    get:
      operationId: getCustomer
      summary: Retrieve a customer
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
      responses:
        "200":
          description: Customer object
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Customer"
  "/v1/legacy/tokens":
    delete:
      operationId: revokeLegacyToken
      summary: Revoke legacy API token
      responses:
        "204":
          description: Token revoked
components:
  schemas:
    Invoice:
      type: object
      required: [id, amount_cents, status, legacy_code]
      properties:
        id:
          type: string
        amount_cents:
          type: integer
        status:
          type: string
          enum: [draft, open, paid, void]
        legacy_code:
          type: string
          description: Legacy ERP reconciliation code.
    Customer:
      type: object
      required: [id, email]
      properties:
        id:
          type: string
        email:
          type: string
          format: email
`;

  const headYaml = `openapi: "3.1.0"
info:
  title: "Acme Billing API"
  version: "1.5.0"
servers:
  - url: "https://api.acme-billing.dev/v1"
paths:
  "/v1/invoices":
    get:
      operationId: listInvoices
      summary: List invoices
      description: Returns paginated invoices scoped to the authenticated organization.
      parameters:
        - name: status
          in: query
          required: false
          schema:
            type: string
            enum: [draft, open, paid]
        - name: limit
          in: query
          required: false
          schema:
            type: integer
            default: 50
        - name: cursor
          in: query
          required: false
          schema:
            type: string
      responses:
        "200":
          description: Invoice list
          content:
            application/json:
              schema:
                type: object
                required: [data, has_more]
                properties:
                  data:
                    type: array
                    items:
                      $ref: "#/components/schemas/Invoice"
                  has_more:
                    type: boolean
                  next_cursor:
                    type: string
        "429":
          description: Rate limit exceeded
    post:
      operationId: createInvoice
      summary: Create invoice
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [customer_id, amount_cents, idempotency_key]
              properties:
                customer_id:
                  type: string
                amount_cents:
                  type: integer
                currency:
                  type: string
                  default: USD
                idempotency_key:
                  type: string
                memo:
                  type: string
      responses:
        "201":
          description: Created invoice
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Invoice"
  "/v1/customers/{id}":
    get:
      operationId: getCustomer
      summary: Retrieve a customer
      deprecated: true
      parameters:
        - name: id
          in: path
          required: true
          schema:
            type: string
      responses:
        "200":
          description: Customer object
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/Customer"
  "/v1/webhooks/endpoints":
    post:
      operationId: createWebhookEndpoint
      summary: Register webhook endpoint
      responses:
        "201":
          description: Webhook registered
components:
  schemas:
    Invoice:
      type: object
      required: [id, amount_cents, status]
      properties:
        id:
          type: string
        amount_cents:
          type: integer
        status:
          type: string
          enum: [draft, open, paid]
        tax_cents:
          type: integer
    Customer:
      type: object
      required: [id, email]
      properties:
        id:
          type: string
        email:
          type: string
          format: email
`;

  return {
    baseLabel: "origin/main:openapi.yaml",
    headLabel: "openapi.yaml",
    baseYaml,
    headYaml,
  };
}
