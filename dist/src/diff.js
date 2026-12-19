function is2xx(statusCode) {
    return /^2\d\d$/.test(statusCode);
}
function isTypeCompatibleWidening(direction, beforeType, afterType) {
    // In a request, accepting number instead of integer is widening (safe/warning).
    // In a response, returning integer instead of number is narrowing for producer but still valid JSON number.
    if (direction === "request" && beforeType === "integer" && afterType === "number") {
        return true;
    }
    return false;
}
function diffSchemas(changes, endpoint, direction, locationPrefix, base, head) {
    // Type change or narrowing
    if (base.type !== head.type) {
        if (isTypeCompatibleWidening(direction, base.type, head.type)) {
            changes.push({
                severity: "warning",
                rule: "type-widened",
                endpoint,
                location: locationPrefix,
                message: `Type widened from \`${base.type}\` to \`${head.type}\``,
                before: base.type,
                after: head.type,
            });
        }
        else {
            const rule = base.type === "number" && head.type === "integer"
                ? "type-narrowed"
                : "type-changed";
            changes.push({
                severity: "breaking",
                rule,
                endpoint,
                location: locationPrefix,
                message: `Type changed from \`${base.type}\` to \`${head.type}\``,
                before: base.type,
                after: head.type,
            });
        }
    }
    // Nullable narrowing
    if (base.nullable !== head.nullable) {
        const isBreaking = (direction === "request" && base.nullable && !head.nullable) ||
            (direction === "response" && !base.nullable && head.nullable);
        changes.push({
            severity: isBreaking ? "breaking" : "warning",
            rule: isBreaking ? "nullable-narrowed" : "nullable-changed",
            endpoint,
            location: locationPrefix,
            message: isBreaking
                ? `Nullability tightened (\`${base.nullable}\` -> \`${head.nullable}\`)`
                : `Nullability changed (\`${base.nullable}\` -> \`${head.nullable}\`)`,
            before: String(base.nullable),
            after: String(head.nullable),
        });
    }
    // Format changes
    if (base.format !== head.format) {
        if (direction === "request" && !base.format && head.format) {
            changes.push({
                severity: "breaking",
                rule: "format-narrowed",
                endpoint,
                location: locationPrefix,
                message: `Request format constraint added (\`${head.format}\`)`,
                before: "none",
                after: head.format,
            });
        }
        else {
            changes.push({
                severity: "warning",
                rule: "format-changed",
                endpoint,
                location: locationPrefix,
                message: `Format changed from \`${base.format ?? "none"}\` to \`${head.format ?? "none"}\``,
                before: base.format ?? "none",
                after: head.format ?? "none",
            });
        }
    }
    // Enum changes
    const baseEnums = base.enumValues ?? [];
    const headEnums = head.enumValues ?? [];
    if (baseEnums.length > 0 || headEnums.length > 0) {
        const headSet = new Set(headEnums);
        const baseSet = new Set(baseEnums);
        for (const val of baseEnums) {
            if (headEnums.length > 0 && !headSet.has(val)) {
                changes.push({
                    severity: "breaking",
                    rule: "enum-value-removed",
                    endpoint,
                    location: locationPrefix,
                    message: `Removed enum value \`${val}\``,
                    before: val,
                });
            }
        }
        for (const val of headEnums) {
            if (baseEnums.length > 0 && !baseSet.has(val)) {
                changes.push({
                    severity: direction === "request" ? "safe" : "warning",
                    rule: "enum-value-added",
                    endpoint,
                    location: locationPrefix,
                    message: `Added enum value \`${val}\``,
                    after: val,
                });
            }
        }
    }
    // Deprecation
    if (!base.deprecated && head.deprecated) {
        changes.push({
            severity: "warning",
            rule: "field-deprecated",
            endpoint,
            location: locationPrefix,
            message: "Field marked as deprecated",
        });
    }
    // Default value change
    if (base.defaultValue !== undefined &&
        head.defaultValue !== undefined &&
        base.defaultValue !== head.defaultValue) {
        changes.push({
            severity: "warning",
            rule: "default-changed",
            endpoint,
            location: locationPrefix,
            message: `Default value changed from \`${base.defaultValue}\` to \`${head.defaultValue}\``,
            before: base.defaultValue,
            after: head.defaultValue,
        });
    }
    // Description drift hint
    if (base.description &&
        head.description &&
        base.description !== head.description) {
        changes.push({
            severity: "warning",
            rule: "description-drift",
            endpoint,
            location: locationPrefix,
            message: "Field description changed (verify runtime contract alignment)",
            before: base.description,
            after: head.description,
        });
    }
    // Object properties
    const baseReq = new Set(base.required);
    const headReq = new Set(head.required);
    const allProps = Array.from(new Set([...Object.keys(base.properties), ...Object.keys(head.properties)])).sort();
    for (const prop of allProps) {
        const baseProp = base.properties[prop];
        const headProp = head.properties[prop];
        const propPath = `${locationPrefix}.${prop}`;
        if (baseProp && !headProp) {
            if (direction === "response") {
                changes.push({
                    severity: "breaking",
                    rule: "response-field-removed",
                    endpoint,
                    location: propPath,
                    message: `Removed response field \`${prop}\``,
                    before: baseProp.type,
                });
            }
            else {
                changes.push({
                    severity: "warning",
                    rule: "request-field-optional-removed",
                    endpoint,
                    location: propPath,
                    message: `Removed request field \`${prop}\``,
                    before: baseProp.type,
                });
            }
            continue;
        }
        if (!baseProp && headProp) {
            const isNowRequired = headReq.has(prop);
            if (direction === "request" && isNowRequired) {
                changes.push({
                    severity: "breaking",
                    rule: "request-field-required-added",
                    endpoint,
                    location: propPath,
                    message: `Added new required request field \`${prop}\` (\`${headProp.type}\`)`,
                    after: headProp.type,
                });
            }
            else {
                changes.push({
                    severity: "safe",
                    rule: direction === "request"
                        ? "request-field-optional-added"
                        : "response-field-added",
                    endpoint,
                    location: propPath,
                    message: `Added ${direction === "request" ? "optional " : ""}${direction} field \`${prop}\` (\`${headProp.type}\`)`,
                    after: headProp.type,
                });
            }
            continue;
        }
        if (baseProp && headProp) {
            const wasReq = baseReq.has(prop);
            const isReq = headReq.has(prop);
            if (direction === "request" && !wasReq && isReq) {
                changes.push({
                    severity: "breaking",
                    rule: "request-field-became-required",
                    endpoint,
                    location: propPath,
                    message: `Optional request field \`${prop}\` became required`,
                    before: "optional",
                    after: "required",
                });
            }
            else if (direction === "response" && wasReq && !isReq) {
                changes.push({
                    severity: "warning",
                    rule: "response-field-became-optional",
                    endpoint,
                    location: propPath,
                    message: `Required response field \`${prop}\` became optional`,
                    before: "required",
                    after: "optional",
                });
            }
            diffSchemas(changes, endpoint, direction, propPath, baseProp, headProp);
        }
    }
    // Array items
    if (base.items && head.items) {
        diffSchemas(changes, endpoint, direction, `${locationPrefix}[]`, base.items, head.items);
    }
}
function diffParameter(changes, endpoint, base, head) {
    const location = `param.${base.in}.${base.name}`;
    if (!base.required && head.required) {
        changes.push({
            severity: "breaking",
            rule: "request-param-became-required",
            endpoint,
            location,
            message: `Optional ${base.in} parameter \`${base.name}\` became required`,
            before: "optional",
            after: "required",
        });
    }
    if (!base.deprecated && head.deprecated) {
        changes.push({
            severity: "warning",
            rule: "param-deprecated",
            endpoint,
            location,
            message: `Parameter \`${base.name}\` marked as deprecated`,
        });
    }
    if (base.description &&
        head.description &&
        base.description !== head.description) {
        changes.push({
            severity: "warning",
            rule: "description-drift",
            endpoint,
            location,
            message: `Description changed for parameter \`${base.name}\``,
            before: base.description,
            after: head.description,
        });
    }
    diffSchemas(changes, endpoint, "request", location, base.schema, head.schema);
}
function diffOperation(changes, endpoint, base, head) {
    if (!base.deprecated && head.deprecated) {
        changes.push({
            severity: "warning",
            rule: "endpoint-deprecated",
            endpoint,
            location: "operation",
            message: "Endpoint marked as deprecated",
        });
    }
    if (base.description &&
        head.description &&
        base.description !== head.description) {
        changes.push({
            severity: "warning",
            rule: "description-drift",
            endpoint,
            location: "operation.description",
            message: "Endpoint description changed (check contract drift)",
            before: base.description,
            after: head.description,
        });
    }
    // Parameters
    const allParamKeys = Array.from(new Set([...Object.keys(base.parameters), ...Object.keys(head.parameters)])).sort();
    for (const key of allParamKeys) {
        const baseParam = base.parameters[key];
        const headParam = head.parameters[key];
        if (!baseParam && headParam) {
            if (headParam.required) {
                changes.push({
                    severity: "breaking",
                    rule: "request-param-required-added",
                    endpoint,
                    location: `param.${headParam.in}.${headParam.name}`,
                    message: `Added new required ${headParam.in} parameter \`${headParam.name}\``,
                    after: headParam.schema.type,
                });
            }
            else {
                changes.push({
                    severity: "safe",
                    rule: "request-param-optional-added",
                    endpoint,
                    location: `param.${headParam.in}.${headParam.name}`,
                    message: `Added optional ${headParam.in} parameter \`${headParam.name}\``,
                    after: headParam.schema.type,
                });
            }
            continue;
        }
        if (baseParam && !headParam) {
            changes.push({
                severity: baseParam.required ? "breaking" : "warning",
                rule: baseParam.required
                    ? "request-param-removed"
                    : "request-param-optional-removed",
                endpoint,
                location: `param.${baseParam.in}.${baseParam.name}`,
                message: `Removed ${baseParam.required ? "required" : "optional"} ${baseParam.in} parameter \`${baseParam.name}\``,
                before: baseParam.schema.type,
            });
            continue;
        }
        if (baseParam && headParam) {
            diffParameter(changes, endpoint, baseParam, headParam);
        }
    }
    // Request Body
    if (!base.requestBody && head.requestBody) {
        changes.push({
            severity: head.requestBody.required ? "breaking" : "safe",
            rule: head.requestBody.required
                ? "request-body-required-added"
                : "request-body-optional-added",
            endpoint,
            location: "requestBody",
            message: head.requestBody.required
                ? "Added new required request body"
                : "Added optional request body",
        });
    }
    else if (base.requestBody && !head.requestBody) {
        changes.push({
            severity: "warning",
            rule: "request-body-removed",
            endpoint,
            location: "requestBody",
            message: "Removed request body definition",
        });
    }
    else if (base.requestBody && head.requestBody) {
        if (!base.requestBody.required && head.requestBody.required) {
            changes.push({
                severity: "breaking",
                rule: "request-body-became-required",
                endpoint,
                location: "requestBody",
                message: "Optional request body became required",
                before: "optional",
                after: "required",
            });
        }
        const contentTypes = Array.from(new Set([
            ...Object.keys(base.requestBody.content),
            ...Object.keys(head.requestBody.content),
        ])).sort();
        for (const ct of contentTypes) {
            const baseMedia = base.requestBody.content[ct];
            const headMedia = head.requestBody.content[ct];
            if (baseMedia && !headMedia) {
                changes.push({
                    severity: "breaking",
                    rule: "request-content-type-removed",
                    endpoint,
                    location: `requestBody.${ct}`,
                    message: `Removed request content type \`${ct}\``,
                });
            }
            else if (!baseMedia && headMedia) {
                changes.push({
                    severity: "safe",
                    rule: "request-content-type-added",
                    endpoint,
                    location: `requestBody.${ct}`,
                    message: `Added request content type \`${ct}\``,
                });
            }
            else if (baseMedia && headMedia) {
                diffSchemas(changes, endpoint, "request", `requestBody`, baseMedia.schema, headMedia.schema);
            }
        }
    }
    // Responses
    const allStatuses = Array.from(new Set([...Object.keys(base.responses), ...Object.keys(head.responses)])).sort();
    for (const status of allStatuses) {
        const baseResp = base.responses[status];
        const headResp = head.responses[status];
        if (baseResp && !headResp) {
            changes.push({
                severity: is2xx(status) ? "breaking" : "warning",
                rule: is2xx(status) ? "response-2xx-removed" : "response-non2xx-removed",
                endpoint,
                location: `response.${status}`,
                message: `Removed HTTP \`${status}\` response`,
            });
            continue;
        }
        if (!baseResp && headResp) {
            changes.push({
                severity: "warning",
                rule: "response-status-added",
                endpoint,
                location: `response.${status}`,
                message: `Added HTTP \`${status}\` response`,
            });
            continue;
        }
        if (baseResp && headResp) {
            const contentTypes = Array.from(new Set([
                ...Object.keys(baseResp.content),
                ...Object.keys(headResp.content),
            ])).sort();
            for (const ct of contentTypes) {
                const baseMedia = baseResp.content[ct];
                const headMedia = headResp.content[ct];
                if (baseMedia && !headMedia) {
                    changes.push({
                        severity: is2xx(status) ? "breaking" : "warning",
                        rule: "response-content-type-removed",
                        endpoint,
                        location: `response.${status}.${ct}`,
                        message: `Removed response content type \`${ct}\` from HTTP \`${status}\``,
                    });
                }
                else if (!baseMedia && headMedia) {
                    changes.push({
                        severity: "safe",
                        rule: "response-content-type-added",
                        endpoint,
                        location: `response.${status}.${ct}`,
                        message: `Added response content type \`${ct}\` to HTTP \`${status}\``,
                    });
                }
                else if (baseMedia && headMedia) {
                    diffSchemas(changes, endpoint, "response", `response.${status}`, baseMedia.schema, headMedia.schema);
                }
            }
        }
    }
}
const SEVERITY_ORDER = {
    breaking: 0,
    warning: 1,
    safe: 2,
};
export function diffOpenApiSpecs(base, head, options = {}) {
    const changes = [];
    // Server URL drift hint
    const baseServers = base.servers.join(", ");
    const headServers = head.servers.join(", ");
    if (baseServers && headServers && baseServers !== headServers) {
        changes.push({
            severity: "warning",
            rule: "server-url-changed",
            endpoint: "GLOBAL",
            location: "servers",
            message: `Base server URL changed from \`${baseServers}\` to \`${headServers}\``,
            before: baseServers,
            after: headServers,
        });
    }
    const allEndpoints = Array.from(new Set([...Object.keys(base.operations), ...Object.keys(head.operations)])).sort();
    for (const endpoint of allEndpoints) {
        const baseOp = base.operations[endpoint];
        const headOp = head.operations[endpoint];
        if (baseOp && !headOp) {
            changes.push({
                severity: "breaking",
                rule: "endpoint-removed",
                endpoint,
                location: "operation",
                message: `Removed endpoint \`${endpoint}\``,
            });
            continue;
        }
        if (!baseOp && headOp) {
            changes.push({
                severity: "safe",
                rule: "endpoint-added",
                endpoint,
                location: "operation",
                message: `Added new endpoint \`${endpoint}\``,
            });
            continue;
        }
        if (baseOp && headOp) {
            diffOperation(changes, endpoint, baseOp, headOp);
        }
    }
    changes.sort((a, b) => {
        const sev = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
        if (sev !== 0)
            return sev;
        const ep = a.endpoint.localeCompare(b.endpoint);
        if (ep !== 0)
            return ep;
        return a.location.localeCompare(b.location);
    });
    const breaking = changes.filter((c) => c.severity === "breaking").length;
    const warning = changes.filter((c) => c.severity === "warning").length;
    const safe = changes.filter((c) => c.severity === "safe").length;
    const status = breaking > 0 ? "breaking" : warning > 0 ? "warning" : "safe";
    return {
        baseLabel: options.baseLabel ?? `base (${base.version})`,
        headLabel: options.headLabel ?? `head (${head.version})`,
        baseVersion: base.version,
        headVersion: head.version,
        apiTitle: head.title || base.title,
        summary: {
            breaking,
            warning,
            safe,
            total: changes.length,
            status,
        },
        changes,
    };
}
