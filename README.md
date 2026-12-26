# LayoutMail

**Native Figma Auto-Layout to Outlook MSO/VML-Safe Responsive HTML, MJML & React Email TSX Plugin with Built-In Gmail 102 KB & Dark-Mode Pre-Flight Linter.**

[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](./LICENSE)
[![Figma Plugin API 1.0.0](https://img.shields.io/badge/Figma%20Plugin-Offline%20networkAccess%3A%20none-14b8a6.svg)](./dist/plugin/manifest.json)
[![Node.js >= 24](https://img.shields.io/badge/Node.js-%3E%3D24-38bdf8.svg)](./package.json)
[![Targets](https://img.shields.io/badge/Targets-HTML%20(MSO%2FVML)%20%7C%20MJML%20%7C%20React%20Email-6366f1.svg)](./src/compiler/index.ts)

**[Documentation & Legal Site](https://ngrey9.github.io/layoutmail-figma/)** · **[Privacy Policy](https://ngrey9.github.io/layoutmail-figma/privacy.html)** · **[Terms of Service](https://ngrey9.github.io/layoutmail-figma/terms.html)** · **[Security Policy](./SECURITY.md)** · **[VeriStack Studio](https://ngrey9.github.io/veristack-studio/)**

> **Independent Plugin Notice:** LayoutMail is an independent open-source Figma plugin and TypeScript email compiler maintained by VeriStack Studio (`NGrey9`) and is not affiliated with or endorsed by Figma, Inc.

---

## Why LayoutMail?

Legacy Figma email plugins either force designers to rebuild layouts inside proprietary drag-and-drop block kits or charge steep per-seat subscriptions (`$49/user/month`). **LayoutMail** compiles standard **Figma Auto-Layout (`FRAME`)** directly from one deterministic Intermediate Representation (IR) into three production email targets, completely offline inside Figma (`networkAccess.allowedDomains: ["none"]`):

1. **Native Auto-Layout First (`src/compiler/figma-ast.ts`):** Reads standard `HORIZONTAL` and `VERTICAL` Figma Auto-Layout frames, padding, `itemSpacing`, fills, borders, styled typography segments, hyperlinks, and CTA buttons with zero proprietary component lock-in.
2. **Outlook MSO & VML Bulletproof HTML (`src/compiler/html-compiler.ts`):** Generates nested `role="presentation"` tables, responsive hybrid fluid columns with `<!--[if mso]>` ghost tables, `<v:roundrect>` rounded CTA buttons, `mso-line-height-rule: exactly`, and safe font fallback stacks.
3. **MJML 4 + Typed React Email TSX (`src/compiler/mjml-compiler.ts`, `src/compiler/react-email-compiler.ts`):** Emits clean MJML 4 and valid `@react-email/components` TypeScript/TSX from the exact same Email IR, plus ready-to-import ESP payloads for **Klaviyo**, **Mailchimp**, **Resend**, and **Brevo** (`src/compiler/esp-export.ts`).
4. **Pre-Flight Gmail 102 KB & Dark-Mode Linter (`src/compiler/linter.ts`):** Measures exact UTF-8 HTML byte size (warns at 90 KB, fails above 102,400 bytes), audits Light & Simulated Dark Mode WCAG 2.1 contrast ratios, flags dark transparent PNG logos, checks missing `alt` attributes, preheader length, and unsubscribe links, and calculates a 0–100 Health Score.
5. **100% Offline Figma Community Core (`dist/plugin/`):** Zero external CDN requests, zero `innerHTML`, sandboxed `<iframe sandbox="">` preview (`Desktop 600px`, `Mobile 375px`, `Simulated Dark Mode`), and `networkAccess: { "allowedDomains": ["none"] }`.

---

## Repository Structure

```text
layoutmail-figma/
├── src/
│   ├── compiler/
│   │   ├── ir.ts                   # Figma SceneNode AST & normalized Email Layout IR types
│   │   ├── utils.ts                # HTML/XML/JSX/CSS escaping, XSS URL filter, WCAG 2.1 contrast, UTF-8 byte counter
│   │   ├── figma-ast.ts            # Native Figma Auto-Layout normalizer
│   │   ├── html-compiler.ts        # Outlook MSO/VML-safe responsive HTML compiler
│   │   ├── mjml-compiler.ts        # MJML 4 compiler
│   │   ├── react-email-compiler.ts # @react-email/components TSX compiler with identifier collision guards
│   │   ├── linter.ts               # Pre-Flight Linter (Gmail 102 KB, Dark Mode WCAG, PNG, Alt, Preheader, Score 0–100)
│   │   ├── esp-export.ts           # Klaviyo, Mailchimp, Resend & Brevo export payload builders
│   │   └── index.ts                # Unified compileFigmaToEmail() orchestrator
│   ├── fixtures/samples.ts         # 3 Auto-Layout fixtures (2-Col Promo, Order Receipt, High-Risk Broken)
│   └── cli.ts                      # Local CLI compiler & fixture runner
├── plugin/
│   ├── manifest.json               # Figma Plugin API 1.0.0, editorType: ["figma"], allowedDomains: ["none"]
│   ├── serializer.ts               # SceneNode serializer (handles figma.mixed, styledTextSegments, pluginData)
│   ├── code.ts                     # Figma sandbox main thread (selection & selectionchange listener)
│   └── ui.html / ui.css / ui-app.ts # Zero-CDN, zero-innerHTML plugin UI with sandboxed Live Preview
├── dist/plugin/                    # Ready-to-import Figma Plugin bundle (manifest.json, code.js, ui.html)
├── scripts/
│   ├── build-plugin.mjs            # Deterministic esbuild bundler validating manifest & zero-CDN UI
│   ├── preview-server.mjs          # Local preview server for docs/ and interactive Plugin UI (/plugin)
│   ├── verify-playwright.py        # Optional Chromium Desktop 660px vs Mobile 375px & Plugin UI verifier
│   └── verify-repo.mjs             # Zero-dependency governance, manifest & static docs verification
├── docs/                           # GitHub Pages site (https://ngrey9.github.io/layoutmail-figma/)
│   ├── index.html                  # Overview, feature matrix & honest MIT/Pro/Agency plans
│   ├── privacy.html                # Figma Community-ready Zero-Network Privacy Policy
│   ├── terms.html                  # Figma Community-ready Terms of Service
│   ├── refund.html                 # 14-Day Refund Policy
│   ├── styles.css                  # Zero-CDN responsive stylesheet
│   └── app.js                      # Progressive enhancement (zero innerHTML / inline handlers)
├── test/                           # Vitest suite (compiler, linter, TSX transpile, plugin bundle)
├── .github/workflows/ci.yml        # Cross-platform Node 24 CI (Ubuntu + Windows)
├── SECURITY.md                     # Vulnerability disclosure policy & offline manifest invariants
├── CONTRIBUTING.md                 # Contributor workflow & verification checklist
├── CHANGELOG.md                    # Release history (v1.0.0)
└── LICENSE                         # MIT License
```

---

## Quick Start (Build, Test & Preview Locally)

Requires **Node.js `>= 24.0.0`**.

```bash
git clone https://github.com/NGrey9/layoutmail-figma.git
cd layoutmail-figma
npm ci
```

### Typecheck, Build Plugin Bundle & Run Tests

```bash
# Strict TypeScript check (library, tests & Figma plugin)
npm run typecheck

# Compile library (dist/) and self-contained Figma plugin bundle (dist/plugin/)
npm run build

# Run full Vitest suite (compiler, linter, TypeScript TSX transpilation, plugin bundle)
npm test

# Verify repository governance, manifest invariants & static GitHub Pages docs
npm run verify:repo

# Compile the 3 built-in Auto-Layout demo fixtures via CLI
npm run demo
```

### Local Interactive Browser Preview (No Figma Needed)

```bash
npm run preview
```

Then open:
- **Documentation & Pricing Preview:** `http://127.0.0.1:4173/`
- **Interactive Plugin UI Sandbox (3 built-in Auto-Layout fixtures):** `http://127.0.0.1:4173/plugin`
- **Privacy / Terms / Refund Pages:** `http://127.0.0.1:4173/privacy.html`, `/terms.html`, `/refund.html`

---

## Load Directly in Figma Desktop & Publish to Figma Community (`$0`)

### 1. Import Locally in Figma Desktop
1. Clone this repository (or run `npm run build` after any changes) — the pre-built plugin bundle is ready in `dist/plugin/`:
   - `dist/plugin/manifest.json`
   - `dist/plugin/code.js`
   - `dist/plugin/ui.html` (self-contained, zero external CDN links, zero network calls)
2. Open the **Figma Desktop App**.
3. Go to **Plugins → Development → Import plugin from manifest...** and select `dist/plugin/manifest.json`.
4. Select any **Auto-Layout `FRAME`** on your canvas and run **Plugins → Development → LayoutMail — Native Auto-Layout to Email**.

### 2. Publish on Figma Community (`$0` Listing Fee)
1. In Figma Desktop, navigate to **Plugins → Manage plugins → Development → LayoutMail → Publish**.
2. Keep `networkAccess: { "allowedDomains": ["none"] }` unchanged to preserve Figma's highest privacy posture.
3. Reference the hosted GitHub Pages documentation and legal URLs in your listing:
   - **Support / Documentation URL:** `https://ngrey9.github.io/layoutmail-figma/`
   - **Privacy Policy URL:** `https://ngrey9.github.io/layoutmail-figma/privacy.html`
   - **Terms of Service URL:** `https://ngrey9.github.io/layoutmail-figma/terms.html`

---

## Security & Privacy Guarantees

- **Offline Plugin Sandbox (`networkAccess.allowedDomains: ["none"]`):** Verified by both `scripts/build-plugin.mjs` and automated tests in `test/plugin-bundle.test.ts`.
- **Context-Aware Escaping & XSS Filtering:** HTML, XML/MJML, React JSX, and CSS outputs neutralize script tags, event handlers, CSS breakouts, and dangerous URL protocols (`javascript:`, `vbscript:`, `data:text/html`).
- **Sandboxed Live Preview & Zero `innerHTML`:** Plugin UI forbids `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write` and renders preview emails strictly inside `<iframe id="preview-frame" sandbox="">`.

---

## Transparency: AI-Assisted Development & Verification

In alignment with OpenSSF best practices:

- **Human Accountability:** LayoutMail is architected, reviewed, maintained, and published by **Nguyen Thanh Nhan (`NGrey9`, VeriStack Studio)**.
- **AI-Assisted Engineering:** AI coding assistants were used to accelerate compiler/linter test fixtures, TypeScript scaffolding, and documentation drafting.
- **Deterministic Automated Verification:** Every Outlook MSO/VML, MJML 4, React Email TSX transpilation, WCAG contrast, Gmail 102 KB byte-counting, XSS sanitization, and offline Figma plugin manifest invariant is verified by automated offline tests (`npm run typecheck`, `npm run build`, `npm test`, `npm run verify:repo`) running in CI across Linux and Windows.

---

## MIT Open Core vs. Commercial Solo Pro & Agency Flat Licensing

The complete LayoutMail compiler, Pre-Flight Linter, CLI, and offline Figma plugin core in this repository are open source under the **MIT License**.

| Capability | MIT Open Core (`$0`) | Solo Pro (`$15/mo` or `$99/yr` planned) | Agency Flat (`$39/mo` or `$299/yr` planned) |
| :--- | :--- | :--- | :--- |
| Offline Figma Auto-Layout Plugin (`allowedDomains: ["none"]`) | Included (MIT source & build) | Packaged Community updates + unlimited exports | Unlimited designer seats — zero per-seat surcharge |
| Outlook MSO/VML HTML, MJML 4 & React Email TSX | Included | Included + ESP workflow templates | Included across unlimited client brands |
| Gmail 102 KB & Dark Mode WCAG Pre-Flight Linter | Unlimited | Unlimited | Unlimited + batch CLI support |
| Support & Custom ESP Integration | GitHub Issues (best effort) | Priority email support | Dedicated agency onboarding & custom templates |

Interested in commercial **Solo Pro** / **Agency Flat** licenses, custom Klaviyo/Resend design-system pipelines, or managed agency rollout? Contact VeriStack Studio directly:

- **Contact & Inquiry Form:** [https://ngrey9.github.io/veristack-studio/#contact](https://ngrey9.github.io/veristack-studio/#contact)
- **Direct Email:** [nguyennhanqng123@gmail.com](mailto:nguyennhanqng123@gmail.com)

---

## Maintainer & Links

- **Maintainer:** Nguyen Thanh Nhan (`NGrey9`) — [VeriStack Studio](https://ngrey9.github.io/veristack-studio/)
- **Documentation & Legal Pages:** [https://ngrey9.github.io/layoutmail-figma/](https://ngrey9.github.io/layoutmail-figma/)
- **Source Repository:** [https://github.com/NGrey9/layoutmail-figma](https://github.com/NGrey9/layoutmail-figma)
- **Security Policy:** [SECURITY.md](./SECURITY.md)
- **Contributing Guide:** [CONTRIBUTING.md](./CONTRIBUTING.md)
- **Changelog:** [CHANGELOG.md](./CHANGELOG.md)
- **License:** [MIT](./LICENSE) — Copyright © 2026 Nguyen Thanh Nhan / VeriStack Studio
