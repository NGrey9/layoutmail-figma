import { describe, it, expect } from 'vitest';
import {
  compileFigmaToEmail,
  contrastRatio,
  GMAIL_CLIPPING_BYTES,
  GMAIL_WARNING_BYTES,
  normalizeFigmaAstToIR,
  runPreFlightLinter,
  utf8ByteLength,
  type FigmaFrameNode,
} from '../src/compiler/index.js';
import {
  ECOMMERCE_PROMO_FIXTURE,
  HIGH_RISK_BROKEN_FIXTURE,
  ORDER_RECEIPT_FIXTURE,
} from '../src/fixtures/samples.js';

describe('LayoutMail Pre-Flight Linter — Gmail 102KB, WCAG Dark Mode, Accessibility & Health Score', () => {
  it('scores clean fixtures high (Grade A, passed=true) and High-Risk Broken Email low (Grade F, passed=false)', () => {
    const promo = compileFigmaToEmail(ECOMMERCE_PROMO_FIXTURE);
    const receipt = compileFigmaToEmail(ORDER_RECEIPT_FIXTURE);
    const broken = compileFigmaToEmail(HIGH_RISK_BROKEN_FIXTURE);

    expect(promo.lint.passed).toBe(true);
    expect(promo.lint.score).toBeGreaterThanOrEqual(90);
    expect(promo.lint.grade).toBe('A');
    expect(promo.lint.metrics.isGmailClipped).toBe(false);
    expect(promo.lint.metrics.hasDarkModeMeta).toBe(true);
    expect(promo.lint.metrics.hasUnsubscribeLink).toBe(true);
    expect(promo.lint.metrics.hasPreheader).toBe(true);
    expect(promo.lint.metrics.imagesMissingAlt).toBe(0);

    expect(receipt.lint.passed).toBe(true);
    expect(receipt.lint.score).toBeGreaterThanOrEqual(90);
    expect(receipt.lint.grade).toBe('A');

    expect(broken.lint.passed).toBe(false);
    expect(broken.lint.score).toBeLessThanOrEqual(35);
    expect(broken.lint.grade).toBe('F');
    expect(broken.lint.metrics.isGmailClipped).toBe(true);
    expect(broken.lint.metrics.htmlBytes).toBeGreaterThanOrEqual(GMAIL_CLIPPING_BYTES);
    expect(broken.lint.metrics.hasDarkModeMeta).toBe(false);
    expect(broken.lint.metrics.hasUnsubscribeLink).toBe(false);
    expect(broken.lint.metrics.hasPreheader).toBe(false);
    expect(broken.lint.metrics.imagesMissingAlt).toBe(2);
    expect(broken.lint.metrics.contrastFailuresLight).toBeGreaterThanOrEqual(1);
    expect(broken.lint.metrics.contrastFailuresDark).toBeGreaterThanOrEqual(1);
    expect(broken.lint.metrics.transparentDarkPngWarnings).toBeGreaterThanOrEqual(1);
    expect(broken.lint.metrics.canvasWidthPx).toBe(720);
    expect(broken.lint.metrics.unsafeUrlsBlocked).toBeGreaterThanOrEqual(1);

    const ruleIds = new Set(broken.lint.issues.map((i) => i.ruleId));
    expect(ruleIds.has('gmail-clipping-exceeded')).toBe(true);
    expect(ruleIds.has('dark-mode-meta-missing')).toBe(true);
    expect(ruleIds.has('wcag-contrast-light')).toBe(true);
    expect(ruleIds.has('wcag-contrast-dark')).toBe(true);
    expect(ruleIds.has('dark-mode-transparent-png')).toBe(true);
    expect(ruleIds.has('image-missing-alt')).toBe(true);
    expect(ruleIds.has('missing-unsubscribe')).toBe(true);
    expect(ruleIds.has('missing-preheader')).toBe(true);
    expect(ruleIds.has('email-width-exceeded')).toBe(true);
    expect(ruleIds.has('mobile-tap-target-small')).toBe(true);
    expect(ruleIds.has('unsafe-url-blocked')).toBe(true);
  });

  it('enforces exact UTF-8 byte thresholds for Gmail 90 KB warning and 102,400-byte error (including multi-byte Unicode)', () => {
    const ir = normalizeFigmaAstToIR(ECOMMERCE_PROMO_FIXTURE);
    const header = '<!DOCTYPE html><html><head><meta name="color-scheme" content="light dark" /></head><body>';
    const footer = '</body></html>';
    const overhead = utf8ByteLength(header) + utf8ByteLength(footer);

    // 1. Multi-byte UTF-8 check: "ế" is 3 bytes in UTF-8 even though .length === 1
    expect(utf8ByteLength('ế')).toBe(3);

    // 2. Strictly under warning threshold (89,999 bytes) -> pass
    const underWarn = header + 'a'.repeat(GMAIL_WARNING_BYTES - 1 - overhead) + footer;
    expect(utf8ByteLength(underWarn)).toBe(GMAIL_WARNING_BYTES - 1);
    const lintPass = runPreFlightLinter(ir, underWarn);
    expect(lintPass.issues.some((i) => i.ruleId === 'gmail-clipping-pass')).toBe(true);
    expect(lintPass.metrics.isGmailClipped).toBe(false);

    // 3. Exactly at warning threshold (90,000 bytes) -> warning, not error
    const atWarn = header + 'a'.repeat(GMAIL_WARNING_BYTES - overhead) + footer;
    expect(utf8ByteLength(atWarn)).toBe(GMAIL_WARNING_BYTES);
    const lintWarn = runPreFlightLinter(ir, atWarn);
    expect(lintWarn.issues.some((i) => i.ruleId === 'gmail-clipping-warning')).toBe(true);
    expect(lintWarn.metrics.isGmailClipped).toBe(false);

    // 4. Exactly 1 byte below hard clipping ceiling (102,399 bytes) -> still warning
    const justBelowLimit = header + 'a'.repeat(GMAIL_CLIPPING_BYTES - 1 - overhead) + footer;
    expect(utf8ByteLength(justBelowLimit)).toBe(102_399);
    const lintBelow = runPreFlightLinter(ir, justBelowLimit);
    expect(lintBelow.issues.some((i) => i.ruleId === 'gmail-clipping-warning')).toBe(true);
    expect(lintBelow.metrics.isGmailClipped).toBe(false);

    // 5. Exactly 102,400 UTF-8 bytes using multi-byte Vietnamese text -> ERROR!
    const targetPayloadBytes = GMAIL_CLIPPING_BYTES - overhead;
    const vietChunkCount = Math.floor(targetPayloadBytes / 3);
    const remainder = targetPayloadBytes - vietChunkCount * 3;
    const exactLimitHtml = header + 'ế'.repeat(vietChunkCount) + 'x'.repeat(remainder) + footer;
    expect(utf8ByteLength(exactLimitHtml)).toBe(102_400);
    // Verify string character count is much smaller than 102,400 — proving real UTF-8 byte counting!
    expect(exactLimitHtml.length).toBeLessThan(40_000);

    const lintErr = runPreFlightLinter(ir, exactLimitHtml);
    expect(lintErr.issues.some((i) => i.ruleId === 'gmail-clipping-exceeded' && i.severity === 'error')).toBe(true);
    expect(lintErr.metrics.isGmailClipped).toBe(true);
  });

  it('computes accurate WCAG 2.1 contrast ratios and detects webfonts without web-safe fallbacks', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21.0, 1);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1.0, 2);
    expect(contrastRatio('#B8B8B8', '#FFFFFF')).toBeLessThan(2.2);
    expect(contrastRatio('#111827', '#FFFFFF')).toBeGreaterThan(15.0);

    // Compile with disableWebfontFallbacks=true to prove Linter catches raw webfonts without fallback
    const noFallbackResult = compileFigmaToEmail(ECOMMERCE_PROMO_FIXTURE, {
      disableWebfontFallbacks: true,
    });
    expect(noFallbackResult.lint.metrics.unfallbackWebfonts).toBeGreaterThan(0);
    expect(
      noFallbackResult.lint.issues.some((i) => i.ruleId === 'webfont-missing-fallback' && i.severity === 'error')
    ).toBe(true);

    // Default compilation automatically attaches web-safe fallbacks -> passes check
    const safeResult = compileFigmaToEmail(ECOMMERCE_PROMO_FIXTURE);
    expect(safeResult.lint.metrics.unfallbackWebfonts).toBe(0);
    expect(safeResult.lint.issues.some((i) => i.ruleId === 'webfont-fallback-pass')).toBe(true);
  });

  it('flags 620px canvas as warning and 650px canvas as error', () => {
    const baseFrame: FigmaFrameNode = {
      id: 'w:1',
      name: 'Width Test',
      type: 'FRAME',
      layoutMode: 'VERTICAL',
      width: 620,
      preheader: 'Clean email preheader text meeting the recommended length window.',
      darkModeSupport: true,
      emailCategory: 'transactional',
      fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }],
      children: [
        {
          id: 'w:2',
          name: 'Body',
          type: 'TEXT',
          characters: 'Hello from LayoutMail.',
          fontSize: 16,
          fills: [{ type: 'SOLID', color: { r: 0.07, g: 0.09, b: 0.15 } }],
        },
      ],
    };

    const res620 = compileFigmaToEmail(baseFrame);
    expect(res620.lint.issues.some((i) => i.ruleId === 'email-width-wide' && i.severity === 'warning')).toBe(true);

    const res650 = compileFigmaToEmail({ ...baseFrame, width: 650 });
    expect(res650.lint.issues.some((i) => i.ruleId === 'email-width-exceeded' && i.severity === 'error')).toBe(true);
  });
});
