# Security Policy

## Supported Versions

Security updates are maintained for the active `1.x` release line:

| Version | Supported |
| :--- | :---: |
| `1.0.x` | Yes |
| `< 1.0.0` | No |

## Reporting a Vulnerability

Please **do not** disclose security vulnerabilities publicly in GitHub Issues, Discussions, or Pull Requests before coordinated triage is complete.

Report vulnerabilities privately through either channel:

1. **GitHub Private Vulnerability Reporting (Preferred):**
   [https://github.com/NGrey9/layoutmail-figma/security/advisories/new](https://github.com/NGrey9/layoutmail-figma/security/advisories/new)
2. **Direct Maintainer Security Email:**
   `nguyennhanqng123@gmail.com` (subject prefix: `[LayoutMail Security]`)

Please include:
- Affected component (`src/compiler/`, `plugin/`, `dist/plugin/`, `scripts/`, or `docs/`) and version/commit SHA.
- Minimal Figma AST / fixture reproduction payload and observed vs. expected output.
- Potential security impact (e.g., HTML/MJML/JSX/CSS escaping bypass, URL protocol injection such as `javascript:`/`vbscript:`/`data:text/html`, plugin UI XSS, sandbox escape, or network access manifest violation).

## Response & Remediation SLA

- **Initial Acknowledgement:** Within **48 hours** of receipt.
- **Triage & Severity Classification:** Within **5 business days**, with reproducibility confirmation and target patch milestone.
- **Critical Issues:** Priority patch coordination within **24–72 hours**.
- **Coordinated Disclosure Window:** **90 calendar days** from initial report, or earlier upon mutual agreement once a verified patch and regression test are published.

## Security Architecture & Tested Invariants

LayoutMail enforces the following security invariants verified in `test/`:

- **Zero-Network Figma Plugin Manifest:** Both `plugin/manifest.json` and `dist/plugin/manifest.json` strictly enforce `networkAccess: { "allowedDomains": ["none"] }`. No design content, copy, or telemetry leaves the user's local Figma environment.
- **Strict Compiler Escaping & URL Sanitization (`src/compiler/utils.ts`):** All text, attributes, XML/MJML nodes, React JSX expressions, and CSS font-family/style values are contextually escaped. Unsafe URL schemes (`javascript:`, `vbscript:`, `data:text/html`) are stripped and flagged.
- **Zero-CDN, Zero-`innerHTML` Plugin UI (`plugin/ui-app.ts`, `dist/plugin/ui.html`):** The bundled plugin UI inlines all CSS and JavaScript with zero external CDN requests, zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`, and renders live HTML previews strictly inside `<iframe id="preview-frame" sandbox="">`.
- **Safe React Email Component Naming:** Generated React Email TSX component identifiers are sanitized and guarded against colliding with imported `@react-email/components` primitives, and verified via TypeScript's `transpileModule` in automated tests.
