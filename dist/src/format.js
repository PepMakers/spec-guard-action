function severityBadge(severity) {
    if (severity === "breaking")
        return "🔴 **BREAKING**";
    if (severity === "warning")
        return "🟡 **WARNING**";
    return "🟢 **SAFE**";
}
function statusHeadline(report) {
    const { breaking, warning, safe } = report.summary;
    if (breaking > 0) {
        return `🔴 **Breaking API changes detected** (${breaking} breaking, ${warning} warning, ${safe} safe)`;
    }
    if (warning > 0) {
        return `🟡 **API contract warnings detected** (${warning} warning, ${safe} safe)`;
    }
    if (safe > 0) {
        return `🟢 **Safe API additions only** (${safe} safe)`;
    }
    return "🟢 **No OpenAPI contract changes detected**";
}
function escapeCell(value) {
    return value.replace(/\|/g, "\\|").replace(/\n/g, " ");
}
function renderSection(title, items) {
    if (items.length === 0)
        return "";
    const rows = items.map((c) => `| ${severityBadge(c.severity)} | \`${escapeCell(c.endpoint)}\` | \`${escapeCell(c.location)}\` | ${escapeCell(c.message)} | \`${escapeCell(c.rule)}\` |`);
    return [
        `#### ${title} (${items.length})`,
        "",
        "| Severity | Endpoint | Location | Change | Rule |",
        "|---|---|---|---|---|",
        ...rows,
        "",
    ].join("\n");
}
export function formatMarkdownReport(report) {
    const breaking = report.changes.filter((c) => c.severity === "breaking");
    const warning = report.changes.filter((c) => c.severity === "warning");
    const safe = report.changes.filter((c) => c.severity === "safe");
    const lines = [
        `### SpecGuard OpenAPI Diff - \`${report.apiTitle}\``,
        "",
        statusHeadline(report),
        "",
        `Compared \`${report.baseLabel}\` (` +
            `v${report.baseVersion}` +
            `) -> \`${report.headLabel}\` (` +
            `v${report.headVersion}` +
            `)`,
        "",
        "| Category | Count | Status |",
        "|---|---:|---|",
        `| 🔴 Breaking Changes | **${report.summary.breaking}** | ${report.summary.breaking > 0 ? "Action required before merge" : "None"} |`,
        `| 🟡 Warnings & Drift Hints | **${report.summary.warning}** | ${report.summary.warning > 0 ? "Review recommended" : "None"} |`,
        `| 🟢 Safe Additions | **${report.summary.safe}** | ${report.summary.safe > 0 ? "Backward compatible" : "None"} |`,
        "",
    ];
    if (report.changes.length === 0) {
        lines.push("No breaking changes, contract drift warnings, or schema additions found.", "");
    }
    else {
        if (breaking.length > 0) {
            lines.push(renderSection("Breaking Changes", breaking));
        }
        if (warning.length > 0) {
            lines.push(renderSection("Warnings & Contract Drift Hints", warning));
        }
        if (safe.length > 0) {
            lines.push(renderSection("Safe Additions", safe));
        }
    }
    lines.push("---", "Powered by [SpecGuard](https://spec.pepmakers.com) - catch API breaking changes, code-to-spec drift, and publish an auto-generated API Changelog for a flat `$39-$99/mo` per org. Learn more at https://spec.pepmakers.com");
    return lines.join("\n");
}
export function formatTerminalReport(report) {
    const lines = [
        `SpecGuard OpenAPI Diff - ${report.apiTitle}`,
        `Base: ${report.baseLabel} (v${report.baseVersion}) -> Head: ${report.headLabel} (v${report.headVersion})`,
        `Summary: ${report.summary.breaking} breaking, ${report.summary.warning} warning, ${report.summary.safe} safe`,
        "",
    ];
    if (report.changes.length === 0) {
        lines.push("No OpenAPI contract changes detected.");
    }
    else {
        for (const c of report.changes) {
            const tag = c.severity === "breaking"
                ? "[BREAKING]"
                : c.severity === "warning"
                    ? "[WARNING] "
                    : "[SAFE]    ";
            lines.push(`${tag} ${c.endpoint} (${c.location}): ${c.message.replace(/`/g, "")} [${c.rule}]`);
        }
    }
    lines.push("", "SpecGuard Pro: multi-repo drift detection, Slack alerts & auto API Changelog -> https://spec.pepmakers.com");
    return lines.join("\n");
}
