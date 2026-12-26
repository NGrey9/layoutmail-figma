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
const ALL_DOCS_FILES = [...HTML_FILES, 'styles.css', 'app.js'];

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

test('docs/ HTML pages are balanced, zero-CDN, zero-innerHTML, zero inline handlers, and internally linked', () => {
  const parsed = new Map();
  for (const file of HTML_FILES) {
    const html = fs.readFileSync(path.join(DOCS_DIR, file), 'utf8');
    parsed.set(file, inspectHtmlDocument(html, `docs/${file}`));
    assert.doesNotMatch(html, /\bon[a-z]+\s*=/i, `docs/${file}: inline event handler forbidden`);
    assert.doesNotMatch(html, /<script\b[^>]*\bsrc=["']https?:\/\//i, `docs/${file}: external script CDN forbidden`);
    assert.doesNotMatch(html, /<link\b[^>]*\bhref=["']https?:\/\//i, `docs/${file}: external CSS CDN forbidden`);
  }

  for (const file of ALL_DOCS_FILES) {
    const text = fs.readFileSync(path.join(DOCS_DIR, file), 'utf8');
    assert.doesNotMatch(text, /\binnerHTML\b|\bouterHTML\b|\binsertAdjacentHTML\b|\bdocument\.write\b|\beval\s*\(/i, `docs/${file}: unsafe DOM sink forbidden`);
    assert.doesNotMatch(text, /fonts\.googleapis\.com|unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com/i, `docs/${file}: external CDN forbidden`);
  }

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
  assert.ok(indexHtml.includes('mailto:nguyennhanqng123@gmail.com'));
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
