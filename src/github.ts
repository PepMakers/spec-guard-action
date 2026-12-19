import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const COMMENT_MARKER = "<!" + "-- spec-guard-comment --" + ">";

export function readSpecFromGitRef(gitRef: string, specPath: string): string {
  const normalizedPath = specPath.replace(/^\.\//, "");
  try {
    return execFileSync("git", ["show", `${gitRef}:${normalizedPath}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    throw new Error(
      `Failed to read "${normalizedPath}" from git ref "${gitRef}": ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

export function readPullRequestNumber(): number | undefined {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath) return undefined;
  try {
    const raw = readFileSync(eventPath, "utf8");
    const payload = JSON.parse(raw) as { pull_request?: { number?: number } };
    return payload.pull_request?.number;
  } catch {
    return undefined;
  }
}

export async function upsertPullRequestComment(options: {
  repo: string;
  prNumber: number;
  token: string;
  body: string;
}): Promise<void> {
  const { repo, prNumber, token, body } = options;
  const apiBase = process.env.GITHUB_API_URL || "https://api.github.com";
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "User-Agent": "PepMakers-SpecGuard-Action/1.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };

  const fullBody = `${COMMENT_MARKER}\n${body}`;

  const listUrl = `${apiBase}/repos/${repo}/issues/${prNumber}/comments?per_page=100`;
  const listRes = await fetch(listUrl, { headers });
  if (!listRes.ok) {
    throw new Error(
      `Failed to list PR comments (HTTP ${listRes.status}): ${await listRes.text()}`
    );
  }

  const comments = (await listRes.json()) as Array<{
    id: number;
    body?: string;
  }>;
  const existing = comments.find((c) => c.body?.includes(COMMENT_MARKER));

  if (existing) {
    const patchUrl = `${apiBase}/repos/${repo}/issues/comments/${existing.id}`;
    const patchRes = await fetch(patchUrl, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ body: fullBody }),
    });
    if (!patchRes.ok) {
      throw new Error(
        `Failed to update PR comment (HTTP ${patchRes.status}): ${await patchRes.text()}`
      );
    }
    return;
  }

  const createUrl = `${apiBase}/repos/${repo}/issues/${prNumber}/comments`;
  const createRes = await fetch(createUrl, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ body: fullBody }),
  });
  if (!createRes.ok) {
    throw new Error(
      `Failed to create PR comment (HTTP ${createRes.status}): ${await createRes.text()}`
    );
  }
}
