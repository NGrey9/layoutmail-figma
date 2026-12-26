import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT, 'docs');

const HTML_FILES = ['index.html', 'privacy.html', 'terms.html', 'refund.html'];
const ALL_DOCS_FILES = [...HTML_FILES, 'styles.css', 'app.js', 'favicon.svg'];

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

function walkRepoFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') {
      continue;
    }
    if (entry.name === 'dist' && dir === ROOT) {
      const pluginDist = path.join(dir, 'dist', 'plugin');
      if (fs.existsSync(pluginDist)) {
        walkRepoFiles(pluginDist, out);
      }
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkRepoFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function inspectHtmlDocument(html, label) {
  assert.match(html, /^<!DOCTYPE html>/i, `${label}: missing <!DOCTYPE html>`);
  assert.match(html, /<html\b[^>]*\blang="en"/i, `${label}: missing <html lang="en">`);
  assert.match(html, /<meta\b[^>]*charset="UTF-8"/i, `${label}: missing UTF-8 charset`);
  assert.match(html, /<meta\b[^>]*name="viewport"/i, `${label}: missing viewport meta`);
  assert.match(html, /<title>[^<]+<\/title>/i, `${label}: missing <title>`);

  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '<script></script>')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '<style></style>');

  const stack = [];
  const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^<>]*?)?\/?>/g;
  let match;
  while ((match = tagRegex.exec(cleaned)) !== null) {
    const full = match[0];
    const tag = match[1].toLowerCase();
    if (VOID_TAGS.has(tag) || full.endsWith('/>')) continue;
    if (full.startsWith('</')) {
      assert.ok(stack.length > 0, `${label}: unexpected closing tag </${tag}>`);
      const popped = stack.pop();
      assert.equal(popped, tag, `${label}: mismatched </${tag}>, expected </${popped}>`);
    } else {
      stack.push(tag);
    }
  }
  assert.deepEqual(stack, [], `${label}: unclosed tags: ${stack.join(', ')}`);

  const h1Matches = cleaned.match(/<h1\b/gi) || [];
  assert.equal(h1Matches.length, 1, `${label}: expected exactly one <h1>, found ${h1Matches.length}`);

  const ids = new Set();
  const idRegex = /\bid="([^"]+)"/g;
  while ((match = idRegex.exec(cleaned)) !== null) {
    assert.ok(!ids.has(match[1]), `${label}: duplicate id="${match[1]}"`);
    ids.add(match[1]);
  }

  const refs = [];
  const refRegex = /\b(href|src)="([^"]+)"/g;
  while ((match = refRegex.exec(cleaned)) !== null) {
    refs.push({ attr: match[1], value: match[2] });
  }
  return { ids, refs };
}

test('OpenSSF governance, Figma dist/plugin bundle, CI workflow, and GitHub Pages docs exist', () => {
  const required = [
    'LICENSE',
    'README.md',
    'SECURITY.md',
    'CONTRIBUTING.md',
    'CHANGELOG.md',
    '.gitignore',
    '.env.example',
    '.github/workflows/ci.yml',
    'plugin/manifest.json',
    'dist/plugin/manifest.json',
    'dist/plugin/code.js',
    'dist/plugin/ui.html',
    'docs/.nojekyll',
    ...ALL_DOCS_FILES.map((f) => `docs/${f}`),
  ];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing required file: ${rel}`);
  }

  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/plugin/manifest.json'), 'utf8'));
  assert.equal(manifest.api, '1.0.0');
  assert.deepEqual(manifest.networkAccess?.allowedDomains, ['none']);

  const license = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
  assert.match(license, /MIT License/);
  assert.match(license, /2026 Nguyen Thanh Nhan/);

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.match(readme, /AI-Assisted Development/i);
  assert.ok(readme.includes('https://ngrey9.github.io/veristack-studio/#contact'));
  assert.ok(readme.includes('nguyennhanqng123@gmail.com'));
});

test('docs/ HTML pages are balanced, Strict CSP, zero-CDN, zero-innerHTML, zero inline handlers/style=, and internally linked', () => {
  const parsed = new Map();
  for (const file of HTML_FILES) {
    const html = fs.readFileSync(path.join(DOCS_DIR, file), 'utf8');
    parsed.set(file, inspectHtmlDocument(html, `docs/${file}`));
    assert.doesNotMatch(html, /\bon[a-z]+\s*=/i, `docs/${file}: inline event handler forbidden`);
    assert.doesNotMatch(html, /\sstyle\s*=/i, `docs/${file}: inline style= attribute forbidden`);
    assert.doesNotMatch(html, /<script\b[^>]*\bsrc=["']https?:\/\//i, `docs/${file}: external script CDN forbidden`);
    assert.doesNotMatch(html, /<link\b[^>]*\bhref=["']https?:\/\//i, `docs/${file}: external CSS CDN forbidden`);
    assert.match(html, /http-equiv="Content-Security-Policy"/i, `docs/${file}: Strict CSP meta required`);
    assert.match(html, /default-src 'none'/, `docs/${file}: CSP default-src 'none' required`);
    assert.match(html, /script-src 'self'/, `docs/${file}: CSP script-src 'self' required`);
    assert.match(html, /style-src 'self'/, `docs/${file}: CSP style-src 'self' required`);
    assert.match(html, /connect-src 'none'/, `docs/${file}: CSP connect-src 'none' required`);
    assert.match(html, /rel="icon"[^>]+favicon\.svg/i, `docs/${file}: favicon.svg link required`);
  }

  for (const file of ALL_DOCS_FILES) {
    const text = fs.readFileSync(path.join(DOCS_DIR, file), 'utf8');
    assert.doesNotMatch(text, /\binnerHTML\b|\bouterHTML\b|\binsertAdjacentHTML\b|\bdocument\.write\b|\beval\s*\(/i, `docs/${file}: unsafe DOM sink forbidden`);
    assert.doesNotMatch(text, /fonts\.googleapis\.com|unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com/i, `docs/${file}: external CDN forbidden`);
  }

  const appJsText = fs.readFileSync(path.join(DOCS_DIR, 'app.js'), 'utf8');
  assert.doesNotMatch(appJsText, /\sstyle\s*=/i, 'docs/app.js: literal inline style= disallowed');
  assert.doesNotMatch(appJsText, /\bfetch\s*\(/i, 'docs/app.js: fetch() disallowed under connect-src none');

  for (const [file, info] of parsed.entries()) {
    for (const ref of info.refs) {
      if (ref.value.startsWith('http://') || ref.value.startsWith('https://') || ref.value.startsWith('mailto:')) {
        continue;
      }
      if (ref.value.startsWith('#')) {
        const anchor = ref.value.slice(1);
        assert.ok(info.ids.has(anchor), `docs/${file}: broken in-page anchor #${anchor}`);
        continue;
      }
      const [relPath, anchor] = ref.value.split('#');
      const targetPath = path.resolve(DOCS_DIR, relPath);
      assert.ok(targetPath.startsWith(DOCS_DIR), `docs/${file}: link escapes docs/: ${ref.value}`);
      assert.ok(fs.existsSync(targetPath), `docs/${file}: broken local ref ${ref.value}`);
      if (anchor && parsed.has(path.basename(targetPath))) {
        assert.ok(parsed.get(path.basename(targetPath)).ids.has(anchor), `docs/${file}: missing anchor #${anchor} in ${relPath}`);
      }
    }
  }

  const indexHtml = fs.readFileSync(path.join(DOCS_DIR, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('https://ngrey9.github.io/veristack-studio/#contact'));
  assert.ok(indexHtml.includes('https://github.com/NGrey9/layoutmail-figma'));
  assert.ok(indexHtml.includes('mailto:nguyennhanqng123@gmail.com'));
  assert.ok(indexHtml.includes('v1.1.0'));
});

test('docs/app.js v1.1.0 Email Compiler builds Outlook MSO/VML + Dark Mode HTML for all 3 presets and escapes XSS', async () => {
  const { pathToFileURL } = await import('node:url');
  await import(pathToFileURL(path.join(DOCS_DIR, 'app.js')).href);
  const wb = globalThis.__LAYOUTMAIL_WORKBENCH__;
  assert.ok(wb, 'Expected globalThis.__LAYOUTMAIL_WORKBENCH__ to be exported');
  assert.equal(wb.WORKBENCH_VERSION, '1.1.0');

  for (const presetKey of ['saas-welcome', 'b2b-invoice', 'release-changelog']) {
    const compiled = wb.compileEmail({ presetKey });
    assert.ok(compiled.html.includes('xmlns:v="urn:schemas-microsoft-com:vml"'), `${presetKey}: missing VML namespace`);
    assert.ok(compiled.html.includes('<v:roundrect'), `${presetKey}: missing Outlook VML roundrect CTA`);
    assert.ok(compiled.html.includes('prefers-color-scheme: dark'), `${presetKey}: missing Dark Mode CSS`);
    assert.ok(compiled.html.includes('role="presentation"'), `${presetKey}: missing table presentation role`);
    assert.ok(compiled.htmlBytes > 2000 && compiled.htmlBytes < 102400, `${presetKey}: unexpected byte size ${compiled.htmlBytes}`);
    assert.equal(compiled.healthScore, 100);
    assert.equal(compiled.matrix.length, 4);
  }

  // XSS escaping + javascript: URL blocking
  const xssPayload = '<img src=x ' + 'onerror' + '=window.__xss=1>';
  const badUrl = ['java', 'script:alert(1)'].join('');
  const safeRes = wb.compileEmail({
    presetKey: 'saas-welcome',
    brandName: 'Brand ' + xssPayload,
    headline: 'Title ' + xssPayload,
    body: 'Body ' + xssPayload,
    ctaLabel: 'Click ' + xssPayload,
    ctaUrl: badUrl,
  });
  assert.equal(safeRes.unsafeUrlBlocked, true);
  assert.equal(safeRes.html.includes('<img src=x'), false, 'Raw XSS payload must never appear unescaped in compiled HTML');
  assert.ok(safeRes.html.includes('&lt;img src=x'), 'XSS payload must be HTML-escaped in compiled HTML');
  assert.equal(safeRes.html.toLowerCase().includes(badUrl), false, 'Unsafe javascript: URL must be neutralized');
});

test('Public repo hygiene: zero local paths, placeholders, unowned domains, or fake Polar URLs', () => {
  const forbidden = [
    new RegExp(['Make', 'Moneyv2'].join(''), 'i'),
    new RegExp(['C:\\\\', 'Users'].join(''), 'i'),
    new RegExp(['d:\\\\', 'projects'].join(''), 'i'),
    new RegExp(['tra', 'cks/'].join(''), 'i'),
    new RegExp(['YO', 'UR_'].join('')),
    new RegExp(['layoutmail', '\\.app'].join(''), 'i'),
    new RegExp(['buy\\.polar', '\\.sh'].join(''), 'i'),
    new RegExp(['polar\\.sh/', 'checkout'].join(''), 'i'),
    new RegExp(['sandbox\\.polar', '\\.sh'].join(''), 'i'),
  ];

  const files = walkRepoFiles(ROOT).filter((f) => path.basename(f) !== 'package-lock.json' && f !== __filename);
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    for (const pattern of forbidden) {
      assert.doesNotMatch(content, pattern, `${rel}: matched forbidden hygiene pattern ${pattern}`);
    }
  }
});
