import { describe, it, expect } from 'vitest';
import ts from 'typescript';
import {
  buildEspExportPayload,
  compileFigmaToEmail,
  compileIrToReactEmail,
  normalizeFigmaAstToIR,
  type FigmaFrameNode,
} from '../src/compiler/index.js';
import {
  ECOMMERCE_PROMO_FIXTURE,
  HIGH_RISK_BROKEN_FIXTURE,
  ORDER_RECEIPT_FIXTURE,
} from '../src/fixtures/samples.js';

const HTML_VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

/**
 * Verifies strict LIFO HTML tag balance for standard (non-MSO-conditional) markup.
 */
function assertBalancedHtmlTags(html: string): void {
  // Strip MSO conditional comments, regular comments, doctype, and <style> contents
  const stripped = html
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<!--\[if\s+!mso\]><!-->/gi, '')
    .replace(/<!--<!\[endif\]-->/gi, '')
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');

  const stack: string[] = [];
  const tagRegex = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)(?:\s[^<>]*?)?(\/?)>/g;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(stripped)) !== null) {
    const isClosing = match[1] === '/';
    const tagName = match[2].toLowerCase();
    const isSelfClosing = match[3] === '/' || HTML_VOID_TAGS.has(tagName);

    if (isClosing) {
      const top = stack.pop();
      expect(top, `Unexpected closing </${tagName}> (expected </${top ?? 'none'}>)`).toBe(tagName);
    } else if (!isSelfClosing) {
      stack.push(tagName);
    }
  }

  expect(stack, `Unclosed HTML tags remaining: ${stack.join(', ')}`).toEqual([]);
}

/**
 * Verifies strict XML/MJML tag balance.
 */
function assertBalancedMjmlTags(mjml: string): void {
  // Strip <mj-style> and <mj-raw> raw inner blocks (whose inner meta/css tags are non-MJML)
  const stripped = mjml
    .replace(/<mj-style\b[^>]*>[\s\S]*?<\/mj-style>/gi, '<mj-style></mj-style>')
    .replace(/<mj-raw\b[^>]*>[\s\S]*?<\/mj-raw>/gi, '<mj-raw></mj-raw>');

  const stack: string[] = [];
  const tagRegex = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)(?:\s[^<>]*?)?(\/?)>/g;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(stripped)) !== null) {
    const isClosing = match[1] === '/';
    const tagName = match[2].toLowerCase();
    const isSelfClosing = match[3] === '/' || HTML_VOID_TAGS.has(tagName);

    if (isClosing) {
      const top = stack.pop();
      expect(top, `Unexpected closing </${tagName}> in MJML`).toBe(tagName);
    } else if (!isSelfClosing) {
      stack.push(tagName);
    }
  }

  expect(stack, `Unclosed MJML tags remaining: ${stack.join(', ')}`).toEqual([]);
}

/**
 * Compiles generated React Email TSX with real TypeScript `transpileModule` AND verifies
 * via AST + semantic Program binding analysis that there are ZERO syntax errors and
 * ZERO duplicate identifier collisions (e.g., TS2440 between imports and exported component).
 */
function assertValidReactEmailTsx(tsx: string): void {
  const result = ts.transpileModule(tsx, {
    fileName: 'GeneratedEmail.tsx',
    reportDiagnostics: true,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      strict: true,
    },
  });

  const syntaxErrors = (result.diagnostics ?? []).map((d) =>
    ts.flattenDiagnosticMessageText(d.messageText, '\n')
  );
  expect(syntaxErrors, `React Email TSX transpile diagnostics:\n${syntaxErrors.join('\n')}`).toEqual([]);
  expect(result.outputText.length).toBeGreaterThan(100);

  // AST check: collect every imported identifier and verify no exported declaration collides with it
  const sourceFile = ts.createSourceFile('GeneratedEmail.tsx', tsx, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const importedIds = new Set<string>();
  const declaredTopLevelIds: string[] = [];

  for (const stmt of sourceFile.statements) {
    if (ts.isImportDeclaration(stmt) && stmt.importClause) {
      if (stmt.importClause.name) {
        importedIds.add(stmt.importClause.name.text);
      }
      const bindings = stmt.importClause.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings)) {
        importedIds.add(bindings.name.text);
      } else if (bindings && ts.isNamedImports(bindings)) {
        for (const el of bindings.elements) {
          importedIds.add(el.name.text);
        }
      }
    } else if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      declaredTopLevelIds.push(stmt.name.text);
    } else if (ts.isInterfaceDeclaration(stmt)) {
      declaredTopLevelIds.push(stmt.name.text);
    }
  }

  for (const id of declaredTopLevelIds) {
    expect(importedIds.has(id), `Top-level declaration "${id}" collides with imported symbol (TS2440)`).toBe(false);
  }

  // Real TypeScript semantic check against virtual @react-email/components + react declarations
  const virtualFiles: Record<string, string> = {
    'GeneratedEmail.tsx': tsx,
    'ambient.d.ts': `
      declare module 'react' {
        export interface ReactElement {}
        export type ReactNode = any;
        export namespace JSX {
          interface IntrinsicElements { [elemName: string]: any; }
        }
      }
      declare module '@react-email/components' {
        export const Body: any;
        export const Button: any;
        export const Column: any;
        export const Container: any;
        export const Head: any;
        export const Heading: any;
        export const Hr: any;
        export const Html: any;
        export const Img: any;
        export const Link: any;
        export const Preview: any;
        export const Row: any;
        export const Section: any;
        export const Text: any;
      }
    `,
  };
  const compilerOptions: ts.CompilerOptions = {
    jsx: ts.JsxEmit.React,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    noLib: true,
    skipLibCheck: true,
  };
  const host: ts.CompilerHost = {
    getSourceFile: (fileName, languageVersion) =>
      virtualFiles[fileName] !== undefined
        ? ts.createSourceFile(fileName, virtualFiles[fileName], languageVersion, true)
        : undefined,
    writeFile: () => {},
    getCurrentDirectory: () => '',
    getDirectories: () => [],
    fileExists: (fileName) => virtualFiles[fileName] !== undefined,
    readFile: (fileName) => virtualFiles[fileName],
    getCanonicalFileName: (fileName) => fileName,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    getDefaultLibFileName: () => 'lib.d.ts',
  };
  const program = ts.createProgram(['ambient.d.ts', 'GeneratedEmail.tsx'], compilerOptions, host);
  const semanticDupErrors = program
    .getSemanticDiagnostics(program.getSourceFile('GeneratedEmail.tsx'))
    .filter((d) => d.code === 2440 || d.code === 2300 || d.code === 2451)
    .map((d) => `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`);
  expect(semanticDupErrors, `Duplicate identifier diagnostics:\n${semanticDupErrors.join('\n')}`).toEqual([]);
}

describe('LayoutMail Core Compiler — Figma Auto-Layout AST → HTML / MJML / React Email', () => {
  it('compiles Sample 1 (Multi-Column E-Commerce Promo Newsletter) with MSO ghost tables, VML roundrect, balanced HTML, valid MJML & valid TSX', () => {
    const res = compileFigmaToEmail(ECOMMERCE_PROMO_FIXTURE);

    // IR verification
    expect(res.ir.widthPx).toBe(600);
    expect(res.ir.sections.length).toBe(5);
    const productGrid = res.ir.sections.find((s) => s.name === 'Featured 2-Col Product Grid');
    expect(productGrid).toBeDefined();
    expect(productGrid?.columns.length).toBe(2);
    expect(res.ir.stats.buttonsCount).toBe(3);
    expect(res.ir.stats.imagesCount).toBe(3);

    // Outlook MSO/VML-safe HTML verification
    expect(res.html).toContain('<!DOCTYPE html>');
    expect(res.html).toContain('xmlns:v="urn:schemas-microsoft-com:vml"');
    expect(res.html).toContain('xmlns:o="urn:schemas-microsoft-com:office:office"');
    expect(res.html).toContain('<!--[if mso]>');
    expect(res.html).toContain('<![endif]-->');
    expect(res.html).toContain('<v:roundrect');
    expect(res.html).toContain('<w:anchorlock/>');
    expect(res.html).toContain('mso-line-height-rule:exactly');
    expect(res.html).toContain('role="presentation"');
    expect(res.html).toContain('cellpadding="0"');
    expect(res.html).toContain('cellspacing="0"');
    expect(res.html).toContain('Helvetica, Arial, sans-serif');
    expect(res.html).toContain('<meta name="color-scheme" content="light dark" />');
    expect(res.html).toContain('class="lm-col"');
    assertBalancedHtmlTags(res.html);

    // MJML verification
    expect(res.mjml).toContain('<mjml');
    expect(res.mjml).toContain('<mj-body');
    expect(res.mjml).toContain('<mj-section');
    expect(res.mjml).toContain('<mj-column');
    expect(res.mjml).toContain('<mj-button');
    expect(res.mjml).toContain('<mj-image');
    assertBalancedMjmlTags(res.mjml);

    // React Email TSX verification (real TypeScript transpileModule)
    expect(res.reactEmailTsx).toContain("from '@react-email/components'");
    expect(res.reactEmailTsx).toContain('<Row>');
    expect(res.reactEmailTsx).toContain('<Column');
    expect(res.reactEmailTsx).toContain('<Button');
    assertValidReactEmailTsx(res.reactEmailTsx);
  });

  it('compiles Sample 2 (Transactional Order Receipt) including nested horizontal rows & standalone RECTANGLE CTA button', () => {
    const res = compileFigmaToEmail(ORDER_RECEIPT_FIXTURE);

    expect(res.ir.emailCategory).toBe('transactional');
    expect(res.ir.stats.buttonsCount).toBe(1);
    expect(res.html).toContain('<v:roundrect');
    expect(res.html).toContain('Track Your Order');
    expect(res.html).toContain('$266.00');
    expect(res.html).toContain('Courier New');
    expect(res.html).toContain('mso-line-height-rule:exactly');
    assertBalancedHtmlTags(res.html);

    expect(res.mjml).toContain('<mj-table');
    expect(res.mjml).toContain('Track Your Order');
    assertBalancedMjmlTags(res.mjml);

    expect(res.reactEmailTsx).toContain('OrderReceiptLm84920');
    expect(res.reactEmailTsx).toContain('Track Your Order');
    assertValidReactEmailTsx(res.reactEmailTsx);
  });

  it('compiles Sample 3 (High-Risk Broken Email) while escaping 100% of XSS payloads across HTML, MJML, and React Email TSX', () => {
    const res = compileFigmaToEmail(HIGH_RISK_BROKEN_FIXTURE);

    // Must exceed Gmail 102,400 bytes organically
    expect(res.htmlBytes).toBeGreaterThanOrEqual(102_400);

    // HTML XSS neutralization checks
    expect(res.html).not.toContain('<script>');
    expect(res.html).not.toContain('<img src=x onerror=alert(1)>');
    expect(res.html).not.toContain('javascript:alert');
    expect(res.html).toContain('&lt;script&gt;evil()&lt;/script&gt;');
    expect(res.html).toContain('&lt;b&gt;50%&lt;/b&gt;');
    assertBalancedHtmlTags(res.html);

    // MJML XSS neutralization checks
    expect(res.mjml).not.toContain('<script>');
    expect(res.mjml).not.toContain('javascript:alert');
    assertBalancedMjmlTags(res.mjml);

    // React Email TSX must still compile cleanly despite quotes, <script>, and {deal} braces!
    expect(res.reactEmailTsx).not.toContain('javascript:alert');
    assertValidReactEmailTsx(res.reactEmailTsx);
  });

  it('handles hidden nodes, non-auto-layout RECTANGLE+TEXT overlay buttons, and multiple root frames cleanly', () => {
    const multiSelection: FigmaFrameNode[] = [
      {
        id: 'm:1',
        name: 'Top Card',
        type: 'FRAME',
        layoutMode: 'VERTICAL',
        width: 600,
        paddingTop: 16,
        paddingRight: 24,
        paddingBottom: 16,
        paddingLeft: 24,
        children: [
          {
            id: 'm:hidden',
            name: 'Hidden Draft Layer',
            type: 'TEXT',
            visible: false,
            characters: 'SECRET_SHOULD_NOT_RENDER',
          },
          {
            id: 'm:overlay-btn',
            name: 'Primary CTA',
            type: 'FRAME',
            layoutMode: 'NONE',
            width: 210,
            height: 48,
            hyperlink: 'https://ngrey9.github.io/layoutmail-figma/start',
            children: [
              {
                id: 'm:overlay-bg',
                name: 'BG Rect',
                type: 'RECTANGLE',
                width: 210,
                height: 48,
                cornerRadius: 12,
                fills: [{ type: 'SOLID', color: { r: 0.06, g: 0.46, b: 0.43 } }],
              },
              {
                id: 'm:overlay-lbl',
                name: 'Label',
                type: 'TEXT',
                characters: 'Start Free Trial',
                fontSize: 16,
                fontWeight: 700,
                fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }],
              },
            ],
          },
        ],
      },
    ];

    const ir = normalizeFigmaAstToIR(multiSelection);
    expect(ir.stats.buttonsCount).toBe(1);
    const res = compileFigmaToEmail(multiSelection);
    expect(res.html).not.toContain('SECRET_SHOULD_NOT_RENDER');
    expect(res.html).toContain('<v:roundrect');
    expect(res.html).toContain('arcsize="25%"'); // 12 / 48 = 25%
    expect(res.html).toContain('Start Free Trial');
    assertBalancedHtmlTags(res.html);

    const tsx = compileIrToReactEmail(ir);
    assertValidReactEmailTsx(tsx);
  });

  it('produces valid ESP export payloads for Klaviyo, Mailchimp, Resend, and Brevo', () => {
    const res = compileFigmaToEmail(ECOMMERCE_PROMO_FIXTURE);

    const klaviyo = buildEspExportPayload(res, 'klaviyo');
    const klaviyoJson = JSON.parse(klaviyo.payload);
    expect(klaviyoJson.data.type).toBe('template');
    expect(klaviyoJson.data.attributes.html).toContain('<v:roundrect');

    const mailchimp = buildEspExportPayload(res, 'mailchimp');
    const mailchimpJson = JSON.parse(mailchimp.payload);
    expect(mailchimpJson.html).toContain('<!DOCTYPE html>');

    const brevo = buildEspExportPayload(res, 'brevo');
    const brevoJson = JSON.parse(brevo.payload);
    expect(brevoJson.htmlContent).toContain('<!DOCTYPE html>');

    const resend = buildEspExportPayload(res, 'resend');
    expect(resend.filename.endsWith('.resend.tsx')).toBe(true);
    assertValidReactEmailTsx(resend.payload);
  });

  it('supports HTML minification while preserving MSO conditional comments, VML roundrect, and balanced tags', () => {
    const standard = compileFigmaToEmail(ECOMMERCE_PROMO_FIXTURE, { minifyHtml: false });
    const minified = compileFigmaToEmail(ECOMMERCE_PROMO_FIXTURE, { minifyHtml: true });

    expect(minified.htmlBytes).toBeLessThan(standard.htmlBytes);
    expect(minified.html).toContain('<!--[if mso]>');
    expect(minified.html).toContain('<v:roundrect');
    expect(minified.html).toContain('<![endif]-->');
    assertBalancedHtmlTags(minified.html);

    // Even minified, the High-Risk Broken fixture must still trip Gmail's 102,400-byte guard
    const brokenMin = compileFigmaToEmail(HIGH_RISK_BROKEN_FIXTURE, { minifyHtml: true });
    expect(brokenMin.htmlBytes).toBeGreaterThanOrEqual(102_400);
    expect(brokenMin.lint.metrics.isGmailClipped).toBe(true);
  });

  it('neutralizes attribute breakout / XSS payloads injected via fontFamily across HTML, VML, MJML, and React Email TSX', () => {
    const xssFontFrame: FigmaFrameNode = {
      id: 'xss:font-root',
      name: 'Font XSS Regression',
      type: 'FRAME',
      layoutMode: 'VERTICAL',
      width: 600,
      preheader: 'Security regression test for untrusted fontFamily payloads.',
      darkModeSupport: true,
      emailCategory: 'transactional',
      fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }],
      children: [
        {
          id: 'xss:section',
          name: 'Malicious Font Section',
          type: 'FRAME',
          layoutMode: 'VERTICAL',
          width: 600,
          itemSpacing: 12,
          paddingTop: 16,
          paddingRight: 20,
          paddingBottom: 16,
          paddingLeft: 20,
          children: [
            {
              id: 'xss:h1',
              name: 'Heading Injection',
              type: 'TEXT',
              characters: 'Safe Heading Text',
              fontName: { family: 'Inter" onmouseover="alert(1)" data-x="', style: 'Bold' },
              fontSize: 28,
              fontWeight: 700,
              fills: [{ type: 'SOLID', color: { r: 0.07, g: 0.09, b: 0.15 } }],
            },
            {
              id: 'xss:segments',
              name: 'Segment Font Injection',
              type: 'TEXT',
              characters: 'Click Link and Span',
              fontName: { family: 'url(javascript:alert(4))', style: 'Regular' },
              fontSize: 15,
              fills: [{ type: 'SOLID', color: { r: 0.07, g: 0.09, b: 0.15 } }],
              styledTextSegments: [
                {
                  characters: 'Click Link',
                  fontName: { family: 'Arial" onclick="alert(2)" y="', style: 'Bold' },
                  hyperlink: { type: 'URL', value: 'https://ngrey9.github.io/layoutmail-figma/docs' },
                },
                {
                  characters: ' and Span',
                  fontName: { family: 'Georgia" onload="alert(5)" @import "evil.css', style: 'Italic' },
                },
              ],
            },
            {
              id: 'xss:btn-frame',
              name: 'Button Injection',
              type: 'FRAME',
              role: 'button',
              layoutMode: 'HORIZONTAL',
              width: 220,
              height: 46,
              cornerRadius: 8,
              fills: [{ type: 'SOLID', color: { r: 0.06, g: 0.46, b: 0.43 } }],
              hyperlink: { type: 'URL', value: 'https://ngrey9.github.io/layoutmail-figma/cta' },
              children: [
                {
                  id: 'xss:btn-text',
                  name: 'CTA Label',
                  type: 'TEXT',
                  characters: 'Safe Button',
                  fontName: { family: 'Roboto" onfocus="alert(3)" z="', style: 'Bold' },
                  fontSize: 15,
                  fontWeight: 700,
                  fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }],
                },
              ],
            },
            // Nested card to also test MJML <mj-table> inline HTML path
            {
              id: 'xss:nested-card',
              name: 'Nested Card',
              type: 'FRAME',
              layoutMode: 'VERTICAL',
              width: 560,
              paddingTop: 12,
              paddingRight: 12,
              paddingBottom: 12,
              paddingLeft: 12,
              fills: [{ type: 'SOLID', color: { r: 0.98, g: 0.98, b: 0.99 } }],
              children: [
                {
                  id: 'xss:nested-text',
                  name: 'Nested Text',
                  type: 'TEXT',
                  characters: 'Nested safe text',
                  fontName: { family: 'Inter" onmouseover="alert(6)"', style: 'Regular' },
                  fontSize: 14,
                  fills: [{ type: 'SOLID', color: { r: 0.07, g: 0.09, b: 0.15 } }],
                },
              ],
            },
          ],
        },
      ],
    };

    const res = compileFigmaToEmail(xssFontFrame);
    for (const output of [res.html, res.mjml, res.reactEmailTsx]) {
      expect(output).not.toMatch(/onmouseover\s*=/i);
      expect(output).not.toMatch(/onclick\s*=/i);
      expect(output).not.toMatch(/onfocus\s*=/i);
      expect(output).not.toMatch(/onload\s*=/i);
      expect(output).not.toContain('alert(');
      expect(output).not.toMatch(/url\s*\(/i);
      expect(output).not.toMatch(/@import/i);
    }

    expect(res.html).toContain('<v:roundrect');
    assertBalancedHtmlTags(res.html);
    assertBalancedMjmlTags(res.mjml);
    assertValidReactEmailTsx(res.reactEmailTsx);
  });

  it('prevents React Email TSX component name collisions & infinite recursion when root Figma frame uses reserved names', () => {
    const collidingNames = [
      'Container',
      'Section',
      'Button',
      'Html',
      'Body',
      'Head',
      'Preview',
      'Row',
      'Column',
      'Heading',
      'Text',
      'Img',
      'Hr',
      'Link',
      'React',
    ];

    for (const frameName of collidingNames) {
      const frame: FigmaFrameNode = {
        id: `col:${frameName}`,
        name: frameName,
        type: 'FRAME',
        layoutMode: 'VERTICAL',
        width: 600,
        preheader: 'Valid preheader preview text for component collision regression test.',
        darkModeSupport: true,
        emailCategory: 'transactional',
        fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }],
        children: [
          {
            id: `col:${frameName}:row`,
            name: 'Two Col Row',
            type: 'FRAME',
            layoutMode: 'HORIZONTAL',
            width: 600,
            children: [
              {
                id: `col:${frameName}:txt`,
                name: 'Heading',
                type: 'TEXT',
                characters: 'Collision Guard',
                fontSize: 22,
                fontWeight: 700,
                hyperlink: 'https://ngrey9.github.io/layoutmail-figma',
                fills: [{ type: 'SOLID', color: { r: 0.07, g: 0.09, b: 0.15 } }],
              },
              {
                id: `col:${frameName}:btn`,
                name: 'CTA Button',
                type: 'RECTANGLE',
                role: 'button',
                width: 180,
                height: 44,
                cornerRadius: 6,
                buttonLabel: 'Open',
                hyperlink: 'https://ngrey9.github.io/layoutmail-figma/open',
                fills: [{ type: 'SOLID', color: { r: 0.07, g: 0.09, b: 0.15 } }],
              },
            ],
          },
        ],
      };

      const { reactEmailTsx } = compileFigmaToEmail(frame);
      const expectedName = `${frameName}Email`;
      expect(reactEmailTsx).toContain(`export function ${expectedName}(`);
      expect(reactEmailTsx).toContain(`export default ${expectedName};`);
      // Must never self-render recursively
      expect(reactEmailTsx).not.toContain(`<${expectedName}`);
      assertValidReactEmailTsx(reactEmailTsx);
    }
  });
});
