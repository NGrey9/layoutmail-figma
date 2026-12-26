import type {
  EmailBlockNode,
  EmailButtonNode,
  EmailDocumentIR,
  EmailImageNode,
  EmailTextNode,
  LintIssue,
  LintMetrics,
  LintReport,
} from './ir.js';
import {
  contrastRatio,
  formatKilobytes,
  hasWebSafeFallback,
  relativeLuminance,
  simulateDarkModePair,
  utf8ByteLength,
} from './utils.js';

export const GMAIL_WARNING_BYTES = 90_000; // 90 KB warning threshold
export const GMAIL_CLIPPING_BYTES = 102_400; // 102,400 bytes (100 KiB) Gmail hard clipping ceiling
export const RECOMMENDED_MAX_WIDTH_PX = 600;
export const HARD_MAX_WIDTH_PX = 640;

const UNSUBSCRIBE_REGEX =
  /\b(unsubscribe|opt[\s-]?out|manage\s+preferences|email\s+preferences|notification\s+settings|hủy\s+đăng\s+ký)\b|\{%\s*unsubscribe\s*%\}|\{\{\s*[^}]*unsub[^}]*\}\}|\*\|UNSUB\|\*/i;

interface CollectedNodes {
  texts: EmailTextNode[];
  buttons: EmailButtonNode[];
  images: EmailImageNode[];
  allHrefs: string[];
  unsafeUrlsBlocked: number;
}

function walkBlocks(blocks: EmailBlockNode[], out: CollectedNodes): void {
  for (const block of blocks) {
    switch (block.kind) {
      case 'text':
        out.texts.push(block);
        if (block.href) out.allHrefs.push(block.href);
        if (block.unsafeHrefBlocked) out.unsafeUrlsBlocked += 1;
        if (block.segments) {
          for (const seg of block.segments) {
            if (seg.href) out.allHrefs.push(seg.href);
            if (seg.unsafeHrefBlocked) out.unsafeUrlsBlocked += 1;
          }
        }
        break;
      case 'button':
        out.buttons.push(block);
        if (block.href) out.allHrefs.push(block.href);
        if (block.unsafeHrefBlocked) out.unsafeUrlsBlocked += 1;
        break;
      case 'image':
        out.images.push(block);
        if (block.href) out.allHrefs.push(block.href);
        if (block.unsafeHrefBlocked) out.unsafeUrlsBlocked += 1;
        if (block.unsafeSrcBlocked) out.unsafeUrlsBlocked += 1;
        break;
      case 'container':
        if (block.columns) {
          for (const col of block.columns) {
            walkBlocks(col.children, out);
          }
        }
        walkBlocks(block.children, out);
        break;
      default:
        break;
    }
  }
}

function collectNodes(ir: EmailDocumentIR): CollectedNodes {
  const out: CollectedNodes = {
    texts: [],
    buttons: [],
    images: [],
    allHrefs: [],
    unsafeUrlsBlocked: 0,
  };
  for (const section of ir.sections) {
    for (const col of section.columns) {
      walkBlocks(col.children, out);
    }
  }
  return out;
}

function isLargeText(fontSize: number, fontWeight: number): boolean {
  return fontSize >= 24 || (fontSize >= 19 && fontWeight >= 700);
}

function detectUnsubscribeLink(collected: CollectedNodes, html: string): boolean {
  for (const t of collected.texts) {
    if (UNSUBSCRIBE_REGEX.test(t.text) && (t.href || t.segments?.some((s) => s.href))) {
      return true;
    }
    if (t.href && UNSUBSCRIBE_REGEX.test(t.href)) return true;
    if (t.segments) {
      for (const s of t.segments) {
        if (s.href && (UNSUBSCRIBE_REGEX.test(s.text) || UNSUBSCRIBE_REGEX.test(s.href))) {
          return true;
        }
      }
    }
  }
  for (const b of collected.buttons) {
    if (UNSUBSCRIBE_REGEX.test(b.label) || UNSUBSCRIBE_REGEX.test(b.href)) return true;
  }
  // Fallback check against raw anchor tags in compiled HTML
  const anchorRegex = /<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    if (UNSUBSCRIBE_REGEX.test(match[1]) || UNSUBSCRIBE_REGEX.test(match[2])) {
      return true;
    }
  }
  return false;
}

function findUnfallbackFontFamiliesInHtml(html: string): string[] {
  const missing = new Set<string>();
  const fontRegex = /font-family\s*:\s*([^;"<}]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = fontRegex.exec(html)) !== null) {
    const declaration = match[1].replace(/!important/gi, '').trim();
    if (!declaration) continue;
    if (/^(inherit|initial|unset|revert)$/i.test(declaration)) continue;
    if (!hasWebSafeFallback(declaration)) {
      missing.add(declaration);
    }
  }
  return Array.from(missing);
}

/**
 * Runs LayoutMail's Pre-Flight Email Linter covering:
 * 1. Gmail 102 KB (102,400-byte UTF-8) Clipping Guard
 * 2. Dark Mode Meta & WCAG 2.1 Light/Dark Contrast + Transparent Dark PNG Audit
 * 3. Image `alt` Accessibility & HTTPS Src Checks
 * 4. Unsubscribe Link & Preheader Deliverability Compliance
 * 5. Webfont Fallback Verification
 * 6. Canvas Width (600–640px) & Mobile Tap Target Audit
 * 7. Deliverability Health Score (0–100)
 */
export function runPreFlightLinter(ir: EmailDocumentIR, html: string): LintReport {
  const issues: LintIssue[] = [];
  const collected = collectNodes(ir);

  let deduction = 0;

  // -------------------------------------------------------------------------
  // 1. Gmail 102 KB Clipping Guard (exact UTF-8 byte length)
  // -------------------------------------------------------------------------
  const htmlBytes = utf8ByteLength(html);
  const htmlKilobytes = Number((htmlBytes / 1024).toFixed(2));
  const gmailUtilizationPercent = Number(((htmlBytes / GMAIL_CLIPPING_BYTES) * 100).toFixed(1));
  const isGmailClipped = htmlBytes >= GMAIL_CLIPPING_BYTES;

  if (isGmailClipped) {
    deduction += 30;
    issues.push({
      ruleId: 'gmail-clipping-exceeded',
      severity: 'error',
      category: 'size',
      title: 'Gmail 102 KB Clipping Limit Exceeded',
      message: `Compiled HTML is ${htmlBytes.toLocaleString('en-US')} bytes (${formatKilobytes(htmlBytes)}), exceeding Gmail's ${GMAIL_CLIPPING_BYTES.toLocaleString('en-US')}-byte clipping limit by ${(htmlBytes - GMAIL_CLIPPING_BYTES).toLocaleString('en-US')} bytes.`,
      remediation:
        'Enable HTML minification, consolidate repeated sections, reduce nested Auto-Layout wrappers, or remove inline base64 images so HTML stays strictly below 102,400 bytes.',
      metric: { htmlBytes, limitBytes: GMAIL_CLIPPING_BYTES, overflowBytes: htmlBytes - GMAIL_CLIPPING_BYTES },
    });
  } else if (htmlBytes >= GMAIL_WARNING_BYTES) {
    deduction += 12;
    issues.push({
      ruleId: 'gmail-clipping-warning',
      severity: 'warning',
      category: 'size',
      title: 'Approaching Gmail 102 KB Clipping Limit',
      message: `Compiled HTML is ${htmlBytes.toLocaleString('en-US')} bytes (${formatKilobytes(htmlBytes)}, ${gmailUtilizationPercent}% of Gmail's limit). ESP tracking pixels and UTM rewriting may push it past 102,400 bytes.`,
      remediation:
        'Leave at least 12 KB of headroom for ESP click-tracking links and personalization tags by simplifying redundant layout frames.',
      metric: { htmlBytes, warningBytes: GMAIL_WARNING_BYTES, limitBytes: GMAIL_CLIPPING_BYTES },
    });
  } else {
    issues.push({
      ruleId: 'gmail-clipping-pass',
      severity: 'pass',
      category: 'size',
      title: 'Gmail 102 KB Clipping Guard Passed',
      message: `Compiled HTML is ${htmlBytes.toLocaleString('en-US')} bytes (${formatKilobytes(htmlBytes)} — ${gmailUtilizationPercent}% of 102,400-byte limit).`,
      remediation: 'No action needed.',
      metric: { htmlBytes, limitBytes: GMAIL_CLIPPING_BYTES },
    });
  }

  // -------------------------------------------------------------------------
  // 2. Dark Mode Meta, WCAG Contrast (Light + Simulated Dark) & Transparent PNGs
  // -------------------------------------------------------------------------
  const hasDarkModeMeta =
    /<meta\s+[^>]*name=["']color-scheme["'][^>]*content=["'][^"']*dark[^"']*["'][^>]*>/i.test(html) ||
    /<meta\s+[^>]*content=["'][^"']*dark[^"']*["'][^>]*name=["']color-scheme["'][^>]*>/i.test(html);

  if (!hasDarkModeMeta) {
    deduction += 8;
    issues.push({
      ruleId: 'dark-mode-meta-missing',
      severity: 'warning',
      category: 'darkMode',
      title: 'Missing Dark Mode color-scheme Meta Tag',
      message:
        'HTML is missing <meta name="color-scheme" content="light dark">. Apple Mail, iOS Mail, and Outlook may apply unpredictable forced color inversion.',
      remediation:
        'Enable Dark Mode Support in LayoutMail export settings to inject color-scheme meta tags and prefers-color-scheme CSS.',
    });
  } else {
    issues.push({
      ruleId: 'dark-mode-meta-pass',
      severity: 'pass',
      category: 'darkMode',
      title: 'Dark Mode color-scheme Meta Declared',
      message: 'Document declares light/dark color-scheme metadata and dark-mode CSS hooks.',
      remediation: 'No action needed.',
    });
  }

  let contrastFailuresLight = 0;
  let contrastFailuresDark = 0;
  let lightContrastDeduction = 0;
  let darkContrastDeduction = 0;

  const auditContrastPair = (params: {
    nodeId: string;
    nodeName: string;
    fg: string;
    bg: string;
    fontSize: number;
    fontWeight: number;
    isButton: boolean;
  }) => {
    const large = isLargeText(params.fontSize, params.fontWeight);
    const minRatio = large ? 3.0 : 4.5;
    const ratioLight = contrastRatio(params.fg, params.bg);

    if (ratioLight < minRatio) {
      contrastFailuresLight += 1;
      const step = contrastFailuresLight === 1 ? 10 : 3;
      const add = Math.min(20 - lightContrastDeduction, step);
      lightContrastDeduction += add;
      deduction += add;

      issues.push({
        ruleId: 'wcag-contrast-light',
        severity: ratioLight < 3.0 ? 'error' : 'warning',
        category: 'accessibility',
        title: `Low Light-Mode Contrast (${ratioLight.toFixed(2)}:1)`,
        message: `"${params.nodeName}" has contrast ${ratioLight.toFixed(2)}:1 (${params.fg} on ${params.bg}), below WCAG AA ${minRatio}:1.`,
        remediation: `Darken text color or lighten background color on "${params.nodeName}" to reach at least ${minRatio}:1 contrast.`,
        nodeId: params.nodeId,
        nodeName: params.nodeName,
        metric: {
          ratio: Number(ratioLight.toFixed(2)),
          required: minRatio,
          foreground: params.fg,
          background: params.bg,
        },
      });
    }

    // Simulated Dark Mode check (buttons with non-white brand fill generally keep contrast; check text on invertible backgrounds)
    const { darkFg, darkBg } = simulateDarkModePair(params.fg, params.bg, hasDarkModeMeta);
    const ratioDark = contrastRatio(darkFg, darkBg);
    if (darkBg !== params.bg && ratioDark < minRatio) {
      contrastFailuresDark += 1;
      const step = contrastFailuresDark === 1 ? 8 : 2;
      const add = Math.min(15 - darkContrastDeduction, step);
      darkContrastDeduction += add;
      deduction += add;

      issues.push({
        ruleId: 'wcag-contrast-dark',
        severity: ratioDark < 2.5 ? 'error' : 'warning',
        category: 'darkMode',
        title: `Dark-Mode Inversion Contrast Risk (${ratioDark.toFixed(2)}:1)`,
        message: `"${params.nodeName}" drops to ${ratioDark.toFixed(2)}:1 in simulated Dark Mode (${darkFg} on ${darkBg}; original ${params.fg} on ${params.bg}).`,
        remediation:
          'Avoid low-luminance saturated brand colors on white surfaces without dark-mode overrides, and declare color-scheme meta tags.',
        nodeId: params.nodeId,
        nodeName: params.nodeName,
        metric: {
          ratioDark: Number(ratioDark.toFixed(2)),
          required: minRatio,
          simulatedFg: darkFg,
          simulatedBg: darkBg,
        },
      });
    }
  };

  for (const t of collected.texts) {
    if (!t.text.trim()) continue;
    auditContrastPair({
      nodeId: t.id,
      nodeName: t.name,
      fg: t.color,
      bg: t.effectiveBackgroundColor,
      fontSize: t.fontSize,
      fontWeight: t.fontWeight,
      isButton: false,
    });
  }

  for (const b of collected.buttons) {
    auditContrastPair({
      nodeId: b.id,
      nodeName: b.name,
      fg: b.textColor,
      bg: b.backgroundColor,
      fontSize: b.fontSize,
      fontWeight: b.fontWeight,
      isButton: true,
    });
  }

  // Transparent dark PNG logo check
  let transparentDarkPngWarnings = 0;
  let pngDeduction = 0;
  for (const img of collected.images) {
    if (img.isTransparentPng && img.hasDarkForeground && relativeLuminance(img.effectiveBackgroundColor) > 0.6) {
      transparentDarkPngWarnings += 1;
      const add = Math.min(12 - pngDeduction, 6);
      pngDeduction += add;
      deduction += add;

      issues.push({
        ruleId: 'dark-mode-transparent-png',
        severity: 'warning',
        category: 'darkMode',
        title: 'Dark Transparent PNG May Vanish in Dark Mode',
        message: `Image "${img.name}" is a transparent PNG with dark foreground over a light surface (${img.effectiveBackgroundColor}). When Gmail/Apple Mail inverts the canvas to dark, dark pixels become unreadable.`,
        remediation:
          'Add a subtle white stroke/glow around the logo, place it inside a fixed-fill badge container, or export a dark-mode-safe PNG.',
        nodeId: img.id,
        nodeName: img.name,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 3. Image Alt Text & Src Checks
  // -------------------------------------------------------------------------
  let imagesMissingAlt = 0;
  let altDeduction = 0;
  for (const img of collected.images) {
    if (!img.alt || img.alt.trim().length === 0) {
      imagesMissingAlt += 1;
      const step = imagesMissingAlt === 1 ? 8 : 2;
      const add = Math.min(15 - altDeduction, step);
      altDeduction += add;
      deduction += add;

      issues.push({
        ruleId: 'image-missing-alt',
        severity: img.widthPx >= 32 ? 'error' : 'warning',
        category: 'accessibility',
        title: 'Image Missing Alt Text',
        message: `Image "${img.name}" (${img.widthPx}px wide) has an empty alt attribute. Screen readers and blocked-image email clients will show blank boxes.`,
        remediation: `Provide concise descriptive altText on layer "${img.name}" in Figma or LayoutMail inspector.`,
        nodeId: img.id,
        nodeName: img.name,
      });
    }

    if (!img.src) {
      deduction += 5;
      issues.push({
        ruleId: 'image-missing-src',
        severity: 'error',
        category: 'deliverability',
        title: 'Image Missing Source URL',
        message: `Image "${img.name}" has no valid HTTPS image source URL.`,
        remediation: 'Host the image on an HTTPS CDN (e.g., Shopify/Klaviyo/Cloudflare R2) and attach its URL.',
        nodeId: img.id,
        nodeName: img.name,
      });
    } else if (img.src.toLowerCase().startsWith('http://')) {
      deduction += 3;
      issues.push({
        ruleId: 'image-insecure-http',
        severity: 'warning',
        category: 'security',
        title: 'Non-HTTPS Image URL',
        message: `Image "${img.name}" uses plain http:// (${img.src}), which modern webmail clients block as mixed content.`,
        remediation: 'Switch image URL to https://.',
        nodeId: img.id,
        nodeName: img.name,
      });
    }
  }

  if (collected.images.length > 0 && imagesMissingAlt === 0) {
    issues.push({
      ruleId: 'image-alt-pass',
      severity: 'pass',
      category: 'accessibility',
      title: 'All Images Have Alt Text',
      message: `All ${collected.images.length} images include descriptive alt text.`,
      remediation: 'No action needed.',
    });
  }

  // -------------------------------------------------------------------------
  // 4. Unsubscribe Link & Preheader Compliance
  // -------------------------------------------------------------------------
  const hasUnsubscribeLink = detectUnsubscribeLink(collected, html);
  if (!hasUnsubscribeLink) {
    if (ir.emailCategory === 'marketing') {
      deduction += 15;
      issues.push({
        ruleId: 'missing-unsubscribe',
        severity: 'error',
        category: 'deliverability',
        title: 'Missing Unsubscribe Link',
        message:
          'No unsubscribe or email preferences link was detected. Gmail/Yahoo bulk sender rules, CAN-SPAM, and GDPR require a clear opt-out link in promotional emails.',
        remediation:
          'Add an "Unsubscribe" link in the footer (e.g., {{ unsubscribe_url }} or {% unsubscribe %} for Klaviyo).',
      });
    } else {
      issues.push({
        ruleId: 'missing-unsubscribe-transactional',
        severity: 'info',
        category: 'deliverability',
        title: 'No Unsubscribe Link (Transactional Email)',
        message:
          'Transactional receipts do not strictly require an unsubscribe link, though a notification preferences link is good UX.',
        remediation: 'Optional: link to account notification settings in footer.',
      });
    }
  } else {
    issues.push({
      ruleId: 'unsubscribe-pass',
      severity: 'pass',
      category: 'deliverability',
      title: 'Unsubscribe / Preferences Link Detected',
      message: 'A compliant unsubscribe or preferences link is present in the email.',
      remediation: 'No action needed.',
    });
  }

  const hasPreheader = ir.preheader.trim().length > 0;
  if (!hasPreheader) {
    deduction += 6;
    issues.push({
      ruleId: 'missing-preheader',
      severity: 'warning',
      category: 'deliverability',
      title: 'Missing Hidden Preheader Text',
      message:
        'No preheader text is configured. Inbox previews will pull raw header/alt text instead of a compelling summary.',
      remediation: 'Add a 40–110 character preheader in LayoutMail export settings.',
    });
  } else if (ir.preheader.trim().length < 30 || ir.preheader.trim().length > 140) {
    issues.push({
      ruleId: 'preheader-length-info',
      severity: 'info',
      category: 'deliverability',
      title: 'Preheader Length Outside Ideal Window',
      message: `Preheader is ${ir.preheader.trim().length} characters (recommended 40–130 characters for mobile inbox previews).`,
      remediation: 'Adjust preheader length to 40–130 characters.',
      metric: { length: ir.preheader.trim().length },
    });
  } else {
    issues.push({
      ruleId: 'preheader-pass',
      severity: 'pass',
      category: 'deliverability',
      title: 'Preheader Text Configured',
      message: `Preheader (${ir.preheader.trim().length} chars) is hidden with zero-width padding so inbox previews stay clean.`,
      remediation: 'No action needed.',
    });
  }

  // -------------------------------------------------------------------------
  // 5. Webfont Fallback Verification
  // -------------------------------------------------------------------------
  const unfallbackFonts = findUnfallbackFontFamiliesInHtml(html);
  if (unfallbackFonts.length > 0) {
    deduction += 8;
    issues.push({
      ruleId: 'webfont-missing-fallback',
      severity: 'error',
      category: 'layout',
      title: 'Webfont Missing Web-Safe Fallback Stack',
      message: `Detected font-family declaration(s) without a web-safe fallback: ${unfallbackFonts.join(' | ')}. Outlook Desktop will fall back to Times New Roman.`,
      remediation:
        'Append a web-safe fallback stack (e.g., Arial, Helvetica, sans-serif or Georgia, serif) to every font-family declaration.',
      metric: { count: unfallbackFonts.length },
    });
  } else {
    issues.push({
      ruleId: 'webfont-fallback-pass',
      severity: 'pass',
      category: 'layout',
      title: 'Web-Safe Font Fallbacks Present',
      message: 'Every font-family declaration includes a valid web-safe fallback stack for Outlook & Gmail.',
      remediation: 'No action needed.',
    });
  }

  // -------------------------------------------------------------------------
  // 6. Canvas Width (600–640px) & Mobile Tap Targets
  // -------------------------------------------------------------------------
  if (ir.widthPx > HARD_MAX_WIDTH_PX) {
    deduction += 10;
    issues.push({
      ruleId: 'email-width-exceeded',
      severity: 'error',
      category: 'layout',
      title: `Email Canvas Width Too Wide (${ir.widthPx}px)`,
      message: `Root Figma frame width is ${ir.widthPx}px, exceeding the 600–640px safe email viewport ceiling. Desktop webmail panes and Outlook will clip or force horizontal scrolling.`,
      remediation: 'Resize the root Figma Auto-Layout frame to 600px (maximum 640px).',
      metric: { widthPx: ir.widthPx, recommendedMaxPx: RECOMMENDED_MAX_WIDTH_PX, hardMaxPx: HARD_MAX_WIDTH_PX },
    });
  } else if (ir.widthPx > RECOMMENDED_MAX_WIDTH_PX) {
    deduction += 4;
    issues.push({
      ruleId: 'email-width-wide',
      severity: 'warning',
      category: 'layout',
      title: `Canvas Width Above 600px Standard (${ir.widthPx}px)`,
      message: `Root frame width is ${ir.widthPx}px. While acceptable up to 640px, 600px yields the widest compatibility across legacy Outlook reading panes.`,
      remediation: 'Consider setting root frame width to 600px.',
      metric: { widthPx: ir.widthPx },
    });
  } else {
    issues.push({
      ruleId: 'email-width-pass',
      severity: 'pass',
      category: 'layout',
      title: `Email Width Optimal (${ir.widthPx}px)`,
      message: `Canvas width (${ir.widthPx}px) fits cleanly within standard desktop and mobile email viewports.`,
      remediation: 'No action needed.',
    });
  }

  let smallTapButtons = 0;
  for (const btn of collected.buttons) {
    if (btn.heightPx < 40) {
      smallTapButtons += 1;
      if (smallTapButtons <= 2) deduction += 4;
      issues.push({
        ruleId: 'mobile-tap-target-small',
        severity: 'warning',
        category: 'accessibility',
        title: `CTA Button Tap Target Small (${btn.heightPx}px)`,
        message: `Button "${btn.name}" is ${btn.heightPx}px tall, below the recommended 40–44px mobile touch target.`,
        remediation: 'Increase vertical padding on the button frame in Figma so total height is at least 44px.',
        nodeId: btn.id,
        nodeName: btn.name,
        metric: { heightPx: btn.heightPx },
      });
    }
  }

  // -------------------------------------------------------------------------
  // 7. Security: Unsafe URLs Sanitized
  // -------------------------------------------------------------------------
  if (collected.unsafeUrlsBlocked > 0) {
    deduction += 10;
    issues.push({
      ruleId: 'unsafe-url-blocked',
      severity: 'error',
      category: 'security',
      title: `Blocked ${collected.unsafeUrlsBlocked} Unsafe URL(s)`,
      message: `LayoutMail neutralized ${collected.unsafeUrlsBlocked} dangerous or malformed URL(s) (e.g., javascript:, data:text/html, or quote injection) to prevent XSS.`,
      remediation: 'Replace neutralized links in Figma with valid https://, mailto:, or ESP merge tags.',
      metric: { blockedCount: collected.unsafeUrlsBlocked },
    });
  }

  // -------------------------------------------------------------------------
  // 8. Final Score (0–100) & Summary
  // -------------------------------------------------------------------------
  const score = Math.max(0, Math.min(100, Math.round(100 - deduction)));
  const grade: LintReport['grade'] =
    score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 45 ? 'D' : 'F';

  const summary = {
    errors: issues.filter((i) => i.severity === 'error').length,
    warnings: issues.filter((i) => i.severity === 'warning').length,
    infos: issues.filter((i) => i.severity === 'info').length,
    passes: issues.filter((i) => i.severity === 'pass').length,
  };

  const metrics: LintMetrics = {
    htmlBytes,
    htmlKilobytes,
    gmailLimitBytes: GMAIL_CLIPPING_BYTES,
    gmailWarningBytes: GMAIL_WARNING_BYTES,
    gmailUtilizationPercent,
    isGmailClipped,
    hasDarkModeMeta,
    hasUnsubscribeLink,
    hasPreheader,
    canvasWidthPx: ir.widthPx,
    imagesTotal: collected.images.length,
    imagesMissingAlt,
    contrastFailuresLight,
    contrastFailuresDark,
    transparentDarkPngWarnings,
    unfallbackWebfonts: unfallbackFonts.length,
    unsafeUrlsBlocked: collected.unsafeUrlsBlocked,
  };

  return {
    score,
    grade,
    passed: summary.errors === 0,
    summary,
    metrics,
    issues,
  };
}
