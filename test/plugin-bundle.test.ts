import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serializeFigmaNode, type FigmaLikeNode } from '../plugin/serializer.js';
import { compileFigmaToEmail } from '../src/compiler/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');

describe('LayoutMail Figma Plugin Serializer, Manifest, dist/plugin Bundle & Landing Pages', () => {
  it('serializes Figma SceneNode mocks (including figma.mixed symbols, pluginData & styledTextSegments) into valid compilable AST', () => {
    const MIXED = Symbol('figma.mixed');

    const mockFigmaSelection: FigmaLikeNode = {
      id: '9:1',
      name: 'Klaviyo Welcome Flow',
      type: 'FRAME',
      layoutMode: 'VERTICAL',
      width: 600,
      paddingTop: 24,
      paddingRight: 28,
      paddingBottom: 24,
      paddingLeft: 28,
      itemSpacing: 14,
      fills: [{ type: 'SOLID', visible: true, opacity: 1, color: { r: 1, g: 1, b: 1 } }],
      getPluginData: (key: string) => {
        if (key === 'layoutmail:preheader') {
          return 'Welcome aboard — claim your 15% first-order discount code inside.';
        }
        return '';
      },
      children: [
        {
          id: '9:2',
          name: 'Welcome Title',
          type: 'TEXT',
          characters: 'Welcome to LayoutMail!',
          fontName: { family: 'Inter', style: 'Bold' },
          fontSize: 26,
          fontWeight: MIXED,
          lineHeight: { unit: 'PIXELS', value: 34 },
          fills: [{ type: 'SOLID', visible: true, color: { r: 0.07, g: 0.09, b: 0.15 } }],
        },
        {
          id: '9:3',
          name: 'Hero Banner',
          type: 'RECTANGLE',
          width: 544,
          height: 220,
          cornerRadius: 10,
          fills: [{ type: 'IMAGE', visible: true, imageHash: 'abc123def', scaleMode: 'FILL' }],
          getPluginData: (key: string) =>
            key === 'layoutmail:altText' ? 'LayoutMail Figma Auto-Layout visual preview' : '',
        },
        {
          id: '9:4',
          name: 'CTA Button',
          type: 'FRAME',
          layoutMode: 'HORIZONTAL',
          width: 200,
          height: 46,
          cornerRadius: 8,
          paddingTop: 12,
          paddingRight: 20,
          paddingBottom: 12,
          paddingLeft: 20,
          fills: [{ type: 'SOLID', visible: true, color: { r: 0.06, g: 0.46, b: 0.43 } }],
          hyperlink: { type: 'URL', value: 'https://ngrey9.github.io/layoutmail-figma/welcome' },
          children: [
            {
              id: '9:5',
              name: 'CTA Text',
              type: 'TEXT',
              characters: 'Claim 15% Off',
              fontName: { family: 'Inter', style: 'SemiBold' },
              fontSize: 15,
              fills: [{ type: 'SOLID', visible: true, color: { r: 1, g: 1, b: 1 } }],
            },
          ],
        },
        {
          id: '9:6',
          name: 'Footer Links',
          type: 'TEXT',
          characters: 'Unsubscribe anytime',
          fontName: MIXED,
          fontSize: 12,
          fills: [{ type: 'SOLID', visible: true, color: { r: 0.22, g: 0.25, b: 0.32 } }],
          getStyledTextSegments: () => [
            {
              characters: 'Unsubscribe',
              fontName: { family: 'Inter', style: 'Regular' },
              fontSize: 12,
              textDecoration: 'UNDERLINE',
              hyperlink: { type: 'URL', value: '{{ unsubscribe_url }}' },
            },
            {
              characters: ' anytime',
              fontName: { family: 'Inter', style: 'Regular' },
              fontSize: 12,
            },
          ],
        },
        {
          id: '9:7',
          name: 'Hidden Layer',
          type: 'TEXT',
          visible: false,
          characters: 'HIDDEN_TEXT',
        },
      ],
    };

    const ast = serializeFigmaNode(mockFigmaSelection);
    expect(ast).not.toBeNull();
    const compiled = compileFigmaToEmail(ast!);
    expect(compiled.html).toContain('Welcome to LayoutMail!');
    expect(compiled.html).toContain('<v:roundrect');
    expect(compiled.html).toContain('Claim 15% Off');
    expect(compiled.html).not.toContain('HIDDEN_TEXT');
    expect(compiled.lint.passed).toBe(true);
    expect(compiled.lint.score).toBeGreaterThanOrEqual(90);
  });

  it('validates plugin/manifest.json and built dist/plugin/ bundle integrity (allowedDomains: ["none"], zero CDN, zero innerHTML)', () => {
    const srcManifestPath = resolve(rootDir, 'plugin', 'manifest.json');
    const distManifestPath = resolve(rootDir, 'dist', 'plugin', 'manifest.json');
    const distCodePath = resolve(rootDir, 'dist', 'plugin', 'code.js');
    const distUiPath = resolve(rootDir, 'dist', 'plugin', 'ui.html');

    expect(existsSync(srcManifestPath)).toBe(true);
    expect(existsSync(distManifestPath)).toBe(true);
    expect(existsSync(distCodePath)).toBe(true);
    expect(existsSync(distUiPath)).toBe(true);

    for (const p of [srcManifestPath, distManifestPath]) {
      const manifest = JSON.parse(readFileSync(p, 'utf8'));
      expect(manifest.api).toBe('1.0.0');
      expect(manifest.editorType).toContain('figma');
      expect(manifest.main).toBe('code.js');
      expect(manifest.ui).toBe('ui.html');
      expect(manifest.networkAccess?.allowedDomains).toEqual(['none']);
    }

    const codeJs = readFileSync(distCodePath, 'utf8');
    expect(codeJs.length).toBeGreaterThan(500);
    expect(codeJs).toContain('figma.showUI');
    expect(codeJs).toContain('selectionchange');
    // Verify bundled dist/plugin/code.js parses as valid JavaScript without syntax errors
    expect(() => new Function(codeJs)).not.toThrow();

    const uiHtml = readFileSync(distUiPath, 'utf8');
    expect(uiHtml.length).toBeGreaterThan(5_000);
    // All inline placeholders must be replaced
    expect(uiHtml).not.toContain('__LAYOUTMAIL_UI_CSS__');
    expect(uiHtml).not.toContain('__LAYOUTMAIL_UI_JS__');
    // Zero external CDN script or stylesheet tags
    expect(uiHtml).not.toMatch(/<script\b[^>]*\bsrc=["']https?:\/\//i);
    expect(uiHtml).not.toMatch(/<link\b[^>]*\bhref=["']https?:\/\//i);
    // Zero innerHTML / outerHTML / insertAdjacentHTML / document.write in plugin UI bundle
    expect(uiHtml).not.toMatch(/\.(innerHTML|outerHTML)\s*=/);
    expect(uiHtml).not.toMatch(/insertAdjacentHTML\s*\(/);
    expect(uiHtml).not.toMatch(/document\.write\s*\(/);
    // Live preview iframe must be strictly sandboxed
    expect(uiHtml).toContain('id="preview-frame" sandbox=""');
  });

  it('verifies GitHub Pages site & Figma Community legal docs exist with required pricing and policies', () => {
    const docsDir = resolve(rootDir, 'docs');
    const requiredFiles = ['.nojekyll', 'index.html', 'privacy.html', 'terms.html', 'refund.html', 'styles.css', 'app.js'];
    for (const file of requiredFiles) {
      expect(existsSync(resolve(docsDir, file)), `Missing docs/${file}`).toBe(true);
    }

    const indexHtml = readFileSync(resolve(docsDir, 'index.html'), 'utf8');
    expect(indexHtml).toContain('$0');
    expect(indexHtml).toContain('$15');
    expect(indexHtml).toContain('$39');
    expect(indexHtml).toMatch(/unlimited seats/i);
    expect(indexHtml).toContain('privacy.html');
    expect(indexHtml).toContain('terms.html');
    expect(indexHtml).toContain('refund.html');
    expect(indexHtml).toContain('https://ngrey9.github.io/veristack-studio/#contact');

    const privacyHtml = readFileSync(resolve(docsDir, 'privacy.html'), 'utf8');
    expect(privacyHtml).toContain('allowedDomains: ["none"]');
    expect(privacyHtml).toMatch(/GDPR/i);

    const termsHtml = readFileSync(resolve(docsDir, 'terms.html'), 'utf8');
    expect(termsHtml).toMatch(/Agency Flat/i);
    expect(termsHtml).toMatch(/Merchant of Record/i);

    const refundHtml = readFileSync(resolve(docsDir, 'refund.html'), 'utf8');
    expect(refundHtml).toMatch(/14[\s-]day/i);
    expect(refundHtml).toMatch(/100% refund/i);
  });
});
