# Contributing to LayoutMail

Thank you for contributing to LayoutMail — the open-source Native Figma Auto-Layout to Outlook-safe HTML, MJML & React Email compiler and Figma Community plugin.

## Prerequisites

- **Node.js `>= 24.0.0`**
- **npm** (bundled with Node.js)
- **Git**

## Engineering Principles

1. **Strict Offline Core (`networkAccess: ["none"]`):** Do not add network requests, external CDNs, analytics, or telemetry to `plugin/` or `dist/plugin/`.
2. **Deterministic, Escape-Safe Compilation:** Changes to `src/compiler/` (AST normalizer, HTML/MSO/VML, MJML, React Email TSX, Linter, ESP payloads) must maintain strict escaping against HTML/XML/JSX/CSS/URL injection and include unit/regression tests in `test/`.
3. **Keep `dist/plugin/` Reproducible & In Sync:** Whenever files under `plugin/` or `src/compiler/` change, run `npm run build` and include the regenerated `dist/plugin/{manifest.json,code.js,ui.html}` bundle so Figma Desktop users can import straight from `dist/plugin/manifest.json`.
4. **Zero Slop & Zero Local Paths:** Never commit secrets, `.env` files, hardcoded local filesystem paths, unowned placeholder domains, or external CDN links in `docs/` or `plugin/`.
5. **AI-Assisted Contributions:** AI-assisted code is welcome provided the contributor has personally reviewed every line, verified all tests and plugin builds locally, and disclosed material AI assistance in the pull request description.

## Local Verification Workflow

Run the complete verification suite before opening a pull request:

```bash
npm ci
npm run typecheck
npm run build
npm test
npm run verify:repo
```

Optional Chromium rendering check (if Python + Playwright are installed locally):

```bash
python scripts/verify-playwright.py
```

## Pull Request Process

1. Fork `https://github.com/NGrey9/layoutmail-figma` and create a focused branch from `main`.
2. Keep pull requests scoped to a single concern with clear commit messages.
3. Ensure GitHub Actions CI passes on both `ubuntu-latest` and `windows-latest`.
4. Update `README.md`, `docs/`, or `CHANGELOG.md` for user-visible compiler, linter, or plugin changes.

## Licensing

By contributing to LayoutMail, you agree that your contributions will be licensed under the [MIT License](./LICENSE).

## Security Issues

Please follow [SECURITY.md](./SECURITY.md) for private security disclosures rather than opening public issues.
