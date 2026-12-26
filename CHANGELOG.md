# Changelog

All notable changes to **LayoutMail** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-26

### Added
- **Deterministic Figma Auto-Layout Compiler (`src/compiler/`):**
  - Native Auto-Layout normalizer (`figma-ast.ts`) supporting `HORIZONTAL` and `VERTICAL` frames, padding, `itemSpacing`, fills, strokes, typography segments, images, and CTA button detection without proprietary block lock-in.
  - **Outlook MSO/VML-Safe HTML Compiler (`html-compiler.ts`):** Nested `role="presentation"` tables, responsive hybrid fluid + `<!--[if mso]>` ghost columns, `<v:roundrect>` rounded CTA buttons, `mso-line-height-rule: exactly`, and web-safe font stacks.
  - **MJML 4 Compiler (`mjml-compiler.ts`):** Clean MJML markup emitted from the same normalized Email IR.
  - **React Email TSX Compiler (`react-email-compiler.ts`):** Type-safe `@react-email/components` output verified with TypeScript transpilation and component-name collision guards.
  - **Pre-Flight Linter (`linter.ts`):** Exact UTF-8 Gmail 102 KB (`102,400` byte) clipping guard, Light & Simulated Dark Mode WCAG 2.1 contrast auditing, transparent dark PNG detection, missing `alt`/preheader/unsubscribe checks, and 0–100 Health Score.
  - **ESP Export Payloads (`esp-export.ts`):** Ready-to-use JSON/TSX payloads for Klaviyo, Mailchimp, Resend, and Brevo.
- **Zero-Network Figma Community Plugin (`plugin/`, `dist/plugin/`):**
  - `manifest.json` (`api: "1.0.0"`, `editorType: ["figma"]`, `documentAccess: "dynamic-page"`, `networkAccess.allowedDomains: ["none"]`).
  - Real-time `selectionchange` Figma SceneNode serializer (`plugin/serializer.ts`) safely handling `figma.mixed`, styled text segments, and plugin data.
  - Self-contained zero-CDN, zero-`innerHTML` plugin UI (`dist/plugin/ui.html`) with sandboxed live preview (`Desktop 600px`, `Mobile 375px`, `Simulated Dark Mode`), Pre-Flight Linter inspector, and one-click code copy/download.
- **CLI, Local Preview, Governance & GitHub Pages (`src/cli.ts`, `scripts/`, `docs/`, `.github/workflows/ci.yml`):**
  - Built-in CLI demo runner (`npm run demo`) and local preview server (`npm run preview`).
  - MIT license, `SECURITY.md`, `CONTRIBUTING.md`, cross-platform Node 24 CI workflow, zero-CDN GitHub Pages site (`https://ngrey9.github.io/layoutmail-figma/`) with Privacy Policy, Terms of Service, and 14-Day Refund Policy, plus `node --test` repository verification.
