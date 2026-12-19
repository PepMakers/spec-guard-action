/**
 * Lightweight zero-dependency YAML 1.2 subset parser tailored for OpenAPI 3.x specs.
 * Supports block mappings, block sequences, flow mappings/sequences, quoted and
 * plain scalars, comments, and literal/folded block scalars.
 */
function stripInlineComment(line) {
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inSingle) {
            if (ch === "'") {
                if (line[i + 1] === "'") {
                    i++;
                }
                else {
                    inSingle = false;
                }
            }
            continue;
        }
        if (inDouble) {
            if (ch === "\\") {
                i++;
            }
            else if (ch === '"') {
                inDouble = false;
            }
            continue;
        }
        if (ch === "'") {
            inSingle = true;
        }
        else if (ch === '"') {
            inDouble = true;
        }
        else if (ch === "#" && (i === 0 || /\s/.test(line[i - 1]))) {
            return line.slice(0, i).trimEnd();
        }
    }
    return line.trimEnd();
}
function unquoteString(token) {
    if (token.startsWith('"') && token.endsWith('"') && token.length >= 2) {
        let out = "";
        for (let i = 1; i < token.length - 1; i++) {
            const ch = token[i];
            if (ch === "\\" && i + 1 < token.length - 1) {
                const next = token[++i];
                if (next === "n")
                    out += "\n";
                else if (next === "r")
                    out += "\r";
                else if (next === "t")
                    out += "\t";
                else if (next === '"')
                    out += '"';
                else if (next === "\\")
                    out += "\\";
                else
                    out += next;
            }
            else {
                out += ch;
            }
        }
        return out;
    }
    if (token.startsWith("'") && token.endsWith("'") && token.length >= 2) {
        return token.slice(1, -1).replace(/''/g, "'");
    }
    return token;
}
function parseScalar(raw) {
    const trimmed = raw.trim();
    if (trimmed === "" || trimmed === "null" || trimmed === "~")
        return null;
    if (trimmed === "true")
        return true;
    if (trimmed === "false")
        return false;
    if ((trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
        (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)) {
        return unquoteString(trimmed);
    }
    if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(trimmed)) {
        const num = Number(trimmed);
        if (!Number.isNaN(num))
            return num;
    }
    return trimmed;
}
function splitTopLevel(input, delimiter) {
    const parts = [];
    let current = "";
    let depthBracket = 0;
    let depthBrace = 0;
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (inSingle) {
            current += ch;
            if (ch === "'") {
                if (input[i + 1] === "'") {
                    current += input[++i];
                }
                else {
                    inSingle = false;
                }
            }
            continue;
        }
        if (inDouble) {
            current += ch;
            if (ch === "\\" && i + 1 < input.length) {
                current += input[++i];
            }
            else if (ch === '"') {
                inDouble = false;
            }
            continue;
        }
        if (ch === "'") {
            inSingle = true;
            current += ch;
        }
        else if (ch === '"') {
            inDouble = true;
            current += ch;
        }
        else if (ch === "[") {
            depthBracket++;
            current += ch;
        }
        else if (ch === "]") {
            depthBracket--;
            current += ch;
        }
        else if (ch === "{") {
            depthBrace++;
            current += ch;
        }
        else if (ch === "}") {
            depthBrace--;
            current += ch;
        }
        else if (ch === delimiter && depthBracket === 0 && depthBrace === 0) {
            parts.push(current);
            current = "";
        }
        else {
            current += ch;
        }
    }
    if (current.trim().length > 0 || parts.length > 0) {
        parts.push(current);
    }
    return parts;
}
function findMappingColon(text) {
    let inSingle = false;
    let inDouble = false;
    let depthBracket = 0;
    let depthBrace = 0;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inSingle) {
            if (ch === "'") {
                if (text[i + 1] === "'")
                    i++;
                else
                    inSingle = false;
            }
            continue;
        }
        if (inDouble) {
            if (ch === "\\")
                i++;
            else if (ch === '"')
                inDouble = false;
            continue;
        }
        if (ch === "'")
            inSingle = true;
        else if (ch === '"')
            inDouble = true;
        else if (ch === "[")
            depthBracket++;
        else if (ch === "]")
            depthBracket--;
        else if (ch === "{")
            depthBrace++;
        else if (ch === "}")
            depthBrace--;
        else if (ch === ":" &&
            depthBracket === 0 &&
            depthBrace === 0 &&
            (i === text.length - 1 || /\s/.test(text[i + 1]))) {
            return i;
        }
    }
    return -1;
}
function parseFlowValue(raw) {
    const trimmed = raw.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
        const inner = trimmed.slice(1, -1).trim();
        if (!inner)
            return [];
        return splitTopLevel(inner, ",")
            .filter((part) => part.trim().length > 0)
            .map((part) => parseFlowValue(part));
    }
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
        const inner = trimmed.slice(1, -1).trim();
        if (!inner)
            return {};
        const obj = {};
        for (const entry of splitTopLevel(inner, ",")) {
            const clean = entry.trim();
            if (!clean)
                continue;
            const colonIdx = findMappingColon(clean);
            if (colonIdx === -1) {
                throw new Error(`Invalid flow mapping entry: "${clean}"`);
            }
            const key = String(parseScalar(clean.slice(0, colonIdx)));
            const valStr = clean.slice(colonIdx + 1).trim();
            obj[key] = valStr ? parseFlowValue(valStr) : null;
        }
        return obj;
    }
    return parseScalar(trimmed);
}
function isBalancedFlow(text) {
    let depthBracket = 0;
    let depthBrace = 0;
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inSingle) {
            if (ch === "'") {
                if (text[i + 1] === "'")
                    i++;
                else
                    inSingle = false;
            }
            continue;
        }
        if (inDouble) {
            if (ch === "\\")
                i++;
            else if (ch === '"')
                inDouble = false;
            continue;
        }
        if (ch === "'")
            inSingle = true;
        else if (ch === '"')
            inDouble = true;
        else if (ch === "[")
            depthBracket++;
        else if (ch === "]")
            depthBracket--;
        else if (ch === "{")
            depthBrace++;
        else if (ch === "}")
            depthBrace--;
    }
    return depthBracket === 0 && depthBrace === 0 && !inSingle && !inDouble;
}
export function parseYaml(input) {
    const rawLines = input.replace(/\r\n/g, "\n").split("\n");
    const lines = rawLines.map((raw, idx) => {
        const match = raw.match(/^( *)/);
        const indent = match ? match[1].length : 0;
        const stripped = stripInlineComment(raw.slice(indent));
        return {
            lineNumber: idx + 1,
            indent,
            raw,
            text: stripped,
        };
    });
    let pos = 0;
    function skipIgnored() {
        while (pos < lines.length) {
            const t = lines[pos].text;
            if (t === "" || t === "---" || t === "...") {
                pos++;
            }
            else {
                break;
            }
        }
    }
    function consumeBlockScalar(parentIndent, indicator) {
        const style = indicator[0]; // | or >
        const chomp = indicator.slice(1); // "", "-", "+"
        const collected = [];
        let blockIndent = null;
        while (pos < lines.length) {
            const raw = lines[pos].raw;
            if (raw.trim() === "") {
                collected.push({ indent: 0, content: "", empty: true });
                pos++;
                continue;
            }
            const indent = lines[pos].indent;
            if (indent <= parentIndent) {
                break;
            }
            if (blockIndent === null) {
                blockIndent = indent;
            }
            collected.push({
                indent,
                content: raw.slice(Math.min(blockIndent, indent)),
                empty: false,
            });
            pos++;
        }
        let trailingEmpty = 0;
        while (collected.length > 0 && collected[collected.length - 1].empty) {
            collected.pop();
            trailingEmpty++;
        }
        let result;
        if (style === "|") {
            result = collected.map((c) => c.content).join("\n");
        }
        else {
            const out = [];
            for (let i = 0; i < collected.length; i++) {
                const cur = collected[i];
                if (cur.empty) {
                    out.push("\n");
                }
                else if (i > 0 && !collected[i - 1].empty) {
                    out.push(" " + cur.content);
                }
                else {
                    out.push(cur.content);
                }
            }
            result = out.join("");
        }
        if (chomp === "+") {
            result += "\n".repeat(trailingEmpty + 1);
        }
        else if (chomp === "-") {
            // strip trailing newline
        }
        else if (result.length > 0) {
            result += "\n";
        }
        return result;
    }
    function consumeFlowValue(initial) {
        let combined = initial;
        while (!isBalancedFlow(combined) && pos < lines.length) {
            combined += " " + lines[pos].text;
            pos++;
        }
        return parseFlowValue(combined);
    }
    function parseInlineOrBlockValue(valText, parentIndent) {
        if (valText === "") {
            skipIgnored();
            if (pos >= lines.length)
                return null;
            const next = lines[pos];
            if (next.indent > parentIndent) {
                return parseNode(next.indent);
            }
            if (next.indent === parentIndent &&
                (next.text === "-" || next.text.startsWith("- "))) {
                return parseSequence(next.indent);
            }
            return null;
        }
        if (/^[|>][+-]?$/.test(valText)) {
            return consumeBlockScalar(parentIndent, valText);
        }
        if (valText.startsWith("[") || valText.startsWith("{")) {
            return consumeFlowValue(valText);
        }
        return parseScalar(valText);
    }
    function parseSequence(seqIndent) {
        const items = [];
        while (pos < lines.length) {
            skipIgnored();
            if (pos >= lines.length)
                break;
            const line = lines[pos];
            if (line.indent < seqIndent)
                break;
            if (line.indent > seqIndent) {
                throw new Error(`Unexpected indentation at line ${line.lineNumber}: "${line.text}"`);
            }
            if (!(line.text === "-" || line.text.startsWith("- "))) {
                break;
            }
            const rest = line.text === "-" ? "" : line.text.slice(2).trimStart();
            const itemIndent = line.indent + 2;
            pos++;
            if (rest === "") {
                skipIgnored();
                if (pos < lines.length && lines[pos].indent > seqIndent) {
                    items.push(parseNode(lines[pos].indent));
                }
                else {
                    items.push(null);
                }
                continue;
            }
            const colonIdx = findMappingColon(rest);
            if (colonIdx !== -1 &&
                !rest.startsWith("{") &&
                !rest.startsWith("[")) {
                const obj = {};
                const key = String(parseScalar(rest.slice(0, colonIdx)));
                const valText = rest.slice(colonIdx + 1).trim();
                obj[key] = parseInlineOrBlockValue(valText, itemIndent);
                while (pos < lines.length) {
                    skipIgnored();
                    if (pos >= lines.length)
                        break;
                    const next = lines[pos];
                    if (next.indent < itemIndent)
                        break;
                    if (next.indent > itemIndent) {
                        throw new Error(`Unexpected indentation in sequence mapping at line ${next.lineNumber}`);
                    }
                    const nextColon = findMappingColon(next.text);
                    if (nextColon === -1)
                        break;
                    const nextKey = String(parseScalar(next.text.slice(0, nextColon)));
                    const nextVal = next.text.slice(nextColon + 1).trim();
                    pos++;
                    obj[nextKey] = parseInlineOrBlockValue(nextVal, itemIndent);
                }
                items.push(obj);
            }
            else {
                items.push(parseInlineOrBlockValue(rest, seqIndent));
            }
        }
        return items;
    }
    function parseMapping(mapIndent) {
        const obj = {};
        while (pos < lines.length) {
            skipIgnored();
            if (pos >= lines.length)
                break;
            const line = lines[pos];
            if (line.indent < mapIndent)
                break;
            if (line.indent > mapIndent) {
                throw new Error(`Unexpected indentation at line ${line.lineNumber}: "${line.text}"`);
            }
            if (line.text === "-" || line.text.startsWith("- ")) {
                break;
            }
            const colonIdx = findMappingColon(line.text);
            if (colonIdx === -1) {
                throw new Error(`Expected mapping key: value at line ${line.lineNumber}: "${line.text}"`);
            }
            const key = String(parseScalar(line.text.slice(0, colonIdx)));
            const valText = line.text.slice(colonIdx + 1).trim();
            pos++;
            obj[key] = parseInlineOrBlockValue(valText, mapIndent);
        }
        return obj;
    }
    function parseNode(expectedIndent) {
        skipIgnored();
        if (pos >= lines.length)
            return null;
        const line = lines[pos];
        if (line.text === "-" || line.text.startsWith("- ")) {
            return parseSequence(expectedIndent);
        }
        if (line.text.startsWith("{") || line.text.startsWith("[")) {
            pos++;
            return consumeFlowValue(line.text);
        }
        if (findMappingColon(line.text) !== -1) {
            return parseMapping(expectedIndent);
        }
        pos++;
        return parseScalar(line.text);
    }
    skipIgnored();
    if (pos >= lines.length)
        return {};
    return parseNode(lines[pos].indent);
}
