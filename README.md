# SpecGuard - OpenAPI Breaking Change & Drift Guard

A lightweight, zero-dependency, read-only GitHub Action that compares OpenAPI 3.x specs (JSON or YAML) on every pull request, classifies changes into **Breaking**, **Warning / Drift**, and **Safe**, and writes a structured report straight into **GitHub Job Summary** (or optionally as a sticky PR comment).

Built as a clean, drop-in replacement for archived `useoptic/optic-action`.

- **Zero runtime dependencies** - compiled single-package Node 20/22 Action with no `npm install` step
- **Read-only by default** (`contents: read`) - writes directly to `GITHUB_STEP_SUMMARY` with optional sticky PR comments
- **Full OpenAPI 3.0 & 3.1 support** - parses both YAML and JSON, resolves internal `$ref` and `allOf` schemas
- **Clear severity tiers** - catches removed endpoints, removed response fields, new required request params/fields, type narrowing, removed enum values, deprecations, and contract drift hints

Want multi-repo code-to-spec drift detection, Slack alerts, and an auto-generated public API Changelog for a flat `$39-$99/mo` per org (zero per-seat tax)?
-> **Join the Early Pilot at [spec.pepmakers.com](https://spec.pepmakers.com)**

---

## Quick Start (Read-Only Job Summary)

Create `.github/workflows/spec-guard.yml` in your repository:

```yaml
name: OpenAPI Breaking Change Guard

on:
  pull_request:
    paths:
      - "openapi.yaml"

permissions:
  contents: read

jobs:
  spec-guard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: PepMakers/spec-guard-action@v1
        with:
          head-spec: openapi.yaml
          fail-on-breaking: "true"
```

To also post a sticky comment on pull requests, grant `pull-requests: write` and set `post-comment: "true"`.

---

## Example PR Comment & Job Summary Output

![SpecGuard GitHub PR Comment Preview](./assets/pr-comment-preview.png)

> ### SpecGuard OpenAPI Diff - `Acme Billing API`
>
> 🔴 **Breaking API changes detected** (8 breaking, 4 warning, 6 safe)
>
> Compared `origin/main:openapi.yaml` (v1.4.0) -> `openapi.yaml` (v1.5.0)
>
> | Category | Count | Status |
> |---|---:|---|
> | 🔴 Breaking Changes | **8** | Action required before merge |
> | 🟡 Warnings & Drift Hints | **4** | Review recommended |
> | 🟢 Safe Additions | **6** | Backward compatible |

---

## Classification Rules

| Severity | Examples Detected |
|---|---|
| 🔴 **BREAKING** | Removed endpoint or HTTP method, removed response field, new required param or request field, optional param/field became required, type change or narrowing (`number` -> `integer`), removed enum value, removed 2xx response, tightened nullability |
| 🟡 **WARNING** | Deprecated endpoint/param/field, optional field or default value changed, new response status added (`429`), description or base server URL drift hint |
| 🟢 **SAFE** | New endpoint or HTTP method, new optional query/header parameter, new optional request field, new response field |

---

## Inputs

| Input | Default | Description |
|---|---|---|
| `base-spec` | `""` | Path to base OpenAPI 3.x file (JSON or YAML). Optional when `base-ref` is used |
| `head-spec` | `openapi.yaml` | Path to head (current) OpenAPI 3.x file (JSON or YAML) |
| `base-ref` | `""` | Git ref to read base spec from when `base-spec` is omitted (auto-detects `origin/<base_ref>` on PRs) |
| `fail-on-breaking` | `true` | Fail the workflow step when breaking changes are detected |
| `post-summary` | `true` | Write Markdown report to `GITHUB_STEP_SUMMARY` |
| `post-comment` | `false` | Post or update a sticky PR comment (requires `pull-requests: write`) |
| `github-token` | `${{ github.token }}` | Token used only when `post-comment` is `true` |

## Outputs

| Output | Description |
|---|---|
| `status` | Overall status: `breaking`, `warning`, or `safe` |
| `breaking-count` | Number of detected breaking changes |
| `warning-count` | Number of detected warnings and drift hints |
| `safe-count` | Number of detected safe additions |
| `has-breaking` | Whether breaking changes were detected (`true` / `false`) |

---

## Local Demo & Tests

Run the built-in Acme Billing API demo fixture locally (no GitHub token or `npm install` needed):

```bash
node dist/src/index.js --demo
```

Run the unit test suite (`node:test`):

```bash
npm run build
npm test
```

---

## Need Multi-Repo Drift Detection & Auto API Changelog?

This Action is free for single-repo OpenAPI PR checks. For teams shipping multiple APIs, **SpecGuard** ([spec.pepmakers.com](https://spec.pepmakers.com)) adds:

- Code-to-spec drift detection across Express, FastAPI, Go, and OpenAPI repos
- Real-time Slack alerts when breaking changes hit staging or main
- Auto-generated, branded public API Changelog with email subscribers
- Flat monthly pricing per org (`$39-$99/mo`, unlimited seats)

Questions or feedback? Reach out at `hello@pepmakers.com`.

## License

MIT - built by [PepMakers](https://spec.pepmakers.com).
