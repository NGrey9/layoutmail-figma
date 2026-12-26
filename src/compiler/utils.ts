import type { FigmaColor, FigmaPaint, EmailPadding } from './ir.js';

/**
 * Escapes text for safe insertion into HTML body text and HTML attributes.
 */
export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escapes text for safe insertion into XML / MJML attributes & content.
 */
export function escapeXml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Escapes a string safely for inline JSX text (never allows raw {, }, <, > injection).
 */
export function formatJsxText(input: string): string {
  const s = String(input);
  // If string contains JSX-sensitive tokens or leading/trailing spaces/newlines, emit a safe JS string literal expression.
  if (/[{}<>'"\\`\r\n]/.test(s) || /^\s|\s$/.test(s)) {
    return `{${JSON.stringify(s)}}`;
  }
  return s;
}

/**
 * Escapes double-quoted HTML/XML/VML `style="..."` attributes without corrupting single-quoted CSS font names.
 */
export function escapeStyleAttr(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Sanitizes inline CSS property values so untrusted design strings cannot break out of style="...".
 */
export function sanitizeCssValue(value: string): string {
  return String(value)
    .replace(/[\r\n;{}<>'"\\]/g, '')
    .replace(/expression\s*\(/gi, '')
    .replace(/url\s*\(/gi, '')
    .replace(/@import/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/vbscript\s*:/gi, '')
    .trim();
}

export interface SanitizedUrlResult {
  safeUrl: string;
  blocked: boolean;
  original: string;
  reason?: string;
}

const MERGE_TAG_PATTERNS = [
  /^\{\{\s*[a-zA-Z0-9_.\-| ]+\s*\}\}$/,
  /^\{%\s*[a-zA-Z0-9_.\-| ]+\s*%\}$/,
  /^\*\|[A-Z0-9_:]+\|\*$/,
];

/**
 * Validates and sanitizes href / img src URLs against XSS (`javascript:`, `vbscript:`, `data:text/html`, `data:image/svg+xml`).
 */
export function sanitizeUrl(
  rawUrl: string | undefined | null,
  options: { allowDataImage?: boolean; fallback?: string } = {}
): SanitizedUrlResult {
  const fallback = options.fallback ?? '#';
  const original = (rawUrl ?? '').trim();

  if (!original) {
    return { safeUrl: fallback, blocked: false, original: '' };
  }

  // Strip ASCII control characters / invisible whitespace often used in XSS obfuscation
  const normalized = original.replace(/[\u0000-\u001F\u007F]/g, '').trim();

  // Allow safe ESP merge tags like {{ unsubscribe_url }}, {% unsubscribe %}, *|UNSUB|*
  if (MERGE_TAG_PATTERNS.some((re) => re.test(normalized))) {
    return { safeUrl: normalized, blocked: false, original };
  }

  // Reject quotes / angle brackets inside URLs
  if (/[<>"'`]/.test(normalized)) {
    return {
      safeUrl: fallback,
      blocked: true,
      original,
      reason: 'URL contains unsafe HTML/quote characters',
    };
  }

  // Allow fragment anchors like #top
  if (/^#[a-zA-Z0-9_\-:.]*$/.test(normalized)) {
    return { safeUrl: normalized, blocked: false, original };
  }

  const lower = normalized.toLowerCase();

  // Explicitly block dangerous schemes
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:') ||
    lower.startsWith('blob:')
  ) {
    return {
      safeUrl: fallback,
      blocked: true,
      original,
      reason: `Blocked dangerous URL scheme: ${lower.split(':')[0]}:`,
    };
  }

  // Handle data: URLs strictly (raster images only when allowDataImage=true; NEVER svg+xml or html)
  if (lower.startsWith('data:')) {
    if (
      options.allowDataImage &&
      /^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-zA-Z0-9+/=]+$/i.test(normalized)
    ) {
      return { safeUrl: normalized, blocked: false, original };
    }
    return {
      safeUrl: fallback,
      blocked: true,
      original,
      reason: 'Blocked unsafe or non-raster data: URL',
    };
  }

  // Allow https:, http:, mailto:, tel:
  if (
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('tel:')
  ) {
    return { safeUrl: normalized, blocked: false, original };
  }

  return {
    safeUrl: fallback,
    blocked: true,
    original,
    reason: 'Unsupported or malformed URL scheme',
  };
}

/**
 * Exact UTF-8 byte length (required for Gmail's 102,400-byte clipping threshold).
 */
export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export function formatKilobytes(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

/* -------------------------------------------------------------------------- */
/*                       Color & WCAG 2.1 Contrast Math                       */
/* -------------------------------------------------------------------------- */

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => clampByte(v).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function parseHexColor(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return { r, g, b };
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return { r, g, b };
  }
  if (/^[0-9a-fA-F]{8}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return { r, g, b };
  }
  return null;
}

export function normalizeHexColor(input: string | FigmaColor | undefined, fallback = '#000000'): string {
  if (!input) return fallback;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    const parsed = parseHexColor(trimmed);
    if (parsed) return rgbToHex(parsed.r, parsed.g, parsed.b);
    const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
    if (rgbMatch) {
      return rgbToHex(Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3]));
    }
    return fallback;
  }
  // FigmaColor uses 0..1 floats
  const scale = input.r <= 1 && input.g <= 1 && input.b <= 1 ? 255 : 1;
  return rgbToHex(input.r * scale, input.g * scale, input.b * scale);
}

/**
 * Alpha-composites foreground color over opaque background color.
 */
export function compositeHexOverBg(fgHex: string, alpha: number, bgHex: string): string {
  const a = Math.max(0, Math.min(1, alpha));
  if (a >= 0.999) return normalizeHexColor(fgHex);
  const fg = parseHexColor(fgHex) ?? { r: 0, g: 0, b: 0 };
  const bg = parseHexColor(bgHex) ?? { r: 255, g: 255, b: 255 };
  return rgbToHex(
    fg.r * a + bg.r * (1 - a),
    fg.g * a + bg.g * (1 - a),
    fg.b * a + bg.b * (1 - a)
  );
}

/**
 * Extracts the topmost visible SOLID fill color composited over `parentBgHex`.
 */
export function extractSolidFillHex(
  fills: FigmaPaint[] | undefined,
  parentBgHex: string
): string | undefined {
  if (!fills || fills.length === 0) return undefined;
  // Figma paints render bottom-to-top; topmost visible solid wins
  for (let i = fills.length - 1; i >= 0; i--) {
    const paint = fills[i];
    if (!paint || paint.visible === false) continue;
    if (paint.type === 'SOLID' && paint.color) {
      const baseHex = normalizeHexColor(paint.color);
      const colorAlpha = typeof paint.color === 'object' && paint.color.a !== undefined ? paint.color.a : 1;
      const paintOpacity = paint.opacity !== undefined ? paint.opacity : 1;
      const effectiveAlpha = colorAlpha * paintOpacity;
      if (effectiveAlpha <= 0.01) continue;
      return compositeHexOverBg(baseHex, effectiveAlpha, parentBgHex);
    }
    if (paint.type === 'GRADIENT_LINEAR' && paint.gradientStops && paint.gradientStops.length > 0) {
      // Email-safe fallback: use first gradient stop color for Outlook / solid fallback
      const stop = paint.gradientStops[0];
      const baseHex = normalizeHexColor(stop.color);
      const alpha = (stop.color.a ?? 1) * (paint.opacity ?? 1);
      return compositeHexOverBg(baseHex, alpha, parentBgHex);
    }
  }
  return undefined;
}

/**
 * WCAG 2.1 relative luminance (0 = black, 1 = white).
 */
export function relativeLuminance(hex: string): number {
  const parsed = parseHexColor(hex);
  if (!parsed) return 0;
  const toLinear = (channel: number): number => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLinear(parsed.r);
  const g = toLinear(parsed.g);
  const b = toLinear(parsed.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * WCAG 2.1 contrast ratio between two hex colors (1.0 .. 21.0).
 */
export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Simulates email client Dark Mode color inversion (Gmail iOS / Outlook.com / Apple Mail).
 * - Light surfaces (L > 0.65) invert to dark gray (#121212 / #1E1E1E).
 * - Dark surfaces remain dark.
 * - Saturated mid-tone colors (brand navy, dark muted gray) often do NOT fully invert in
 *   partial-inversion clients (Outlook.com / Gmail), causing severe dark-mode contrast drops.
 */
export function simulateDarkModePair(
  fgHex: string,
  bgHex: string,
  hasDarkModeMeta: boolean
): { darkFg: string; darkBg: string } {
  const bgL = relativeLuminance(bgHex);
  const fgL = relativeLuminance(fgHex);
  const bgRgb = parseHexColor(bgHex) ?? { r: 255, g: 255, b: 255 };
  const fgRgb = parseHexColor(fgHex) ?? { r: 0, g: 0, b: 0 };

  const bgSaturation = (Math.max(bgRgb.r, bgRgb.g, bgRgb.b) - Math.min(bgRgb.r, bgRgb.g, bgRgb.b)) / 255;
  const fgSaturation = (Math.max(fgRgb.r, fgRgb.g, fgRgb.b) - Math.min(fgRgb.r, fgRgb.g, fgRgb.b)) / 255;

  // Background inversion
  let darkBg = bgHex;
  if (bgL > 0.72 && bgSaturation < 0.25) {
    darkBg = bgL > 0.92 ? '#121212' : '#1E1E1E';
  } else if (bgL > 0.45 && bgSaturation < 0.2) {
    darkBg = '#2A2A2A';
  }

  // Foreground inversion
  let darkFg = fgHex;
  if (darkBg !== bgHex) {
    // Background was inverted to dark.
    if (hasDarkModeMeta && fgL < 0.12 && fgSaturation < 0.2) {
      // Near-black neutral text reliably inverts to readable light text when color-scheme is declared.
      darkFg = '#E8EAED';
    } else if (hasDarkModeMeta && fgL < 0.25 && fgSaturation < 0.18) {
      // Dark neutral gray inverts partially to light gray
      darkFg = '#C4C7CE';
    } else if (!hasDarkModeMeta && fgL < 0.2) {
      // Without color-scheme meta, Gmail/Outlook partial-inversion often leaves custom inline colors
      // or under-inverts them; model conservative partial shift that reveals contrast risk.
      darkFg = fgSaturation >= 0.15 ? fgHex : '#6E737D';
    } else {
      // Mid-tone/saturated brand text (e.g. #2B3A67 or #6B7280) frequently stays unchanged on dark bg!
      darkFg = fgHex;
    }
  }

  return { darkFg, darkBg };
}

/* -------------------------------------------------------------------------- */
/*                       Web-Safe Font Fallback Mapping                       */
/* -------------------------------------------------------------------------- */

export const WEB_SAFE_FONT_NAMES = new Set([
  'arial',
  'helvetica',
  'helvetica neue',
  'georgia',
  'times new roman',
  'times',
  'courier new',
  'courier',
  'verdana',
  'tahoma',
  'trebuchet ms',
  'lucida sans',
  'lucida grande',
  'palatino',
  'garamond',
  'sans-serif',
  'serif',
  'monospace',
  'system-ui',
  '-apple-system',
  'segoe ui',
]);

const SERIF_HINTS = ['serif', 'georgia', 'garamond', 'playfair', 'merriweather', 'lora', 'times', 'baskerville', 'palatino', 'crimson', 'libre'];
const MONO_HINTS = ['mono', 'code', 'courier', 'consolas', 'menlo', 'inconsolata', 'fira code', 'jetbrains'];

export interface ResolvedFontStack {
  primaryFont: string;
  isWebfont: boolean;
  cssStack: string;
  outlookSafeStack: string;
  category: 'sans-serif' | 'serif' | 'monospace';
}

export function resolveFontStack(rawFamily: string | undefined, disableFallbacks = false): ResolvedFontStack {
  const firstSegment = String(rawFamily ?? 'Arial').split(',')[0]?.trim() ?? '';
  const unwrapped = firstSegment.replace(/^['"]+|['"]+$/g, '');
  const beforeUnsafe = unwrapped.split(/["'\\;<>{}=()]/)[0] ?? '';
  const cleaned =
    sanitizeCssValue(beforeUnsafe)
      .replace(/[^\p{L}\p{N}\s\-_]/gu, '')
      .replace(/\s+/g, ' ')
      .trim() || 'Arial';
  const lower = cleaned.toLowerCase();
  const isWebfont = !WEB_SAFE_FONT_NAMES.has(lower);

  let category: 'sans-serif' | 'serif' | 'monospace' = 'sans-serif';
  if (MONO_HINTS.some((h) => lower.includes(h))) {
    category = 'monospace';
  } else if (SERIF_HINTS.some((h) => lower.includes(h)) && !lower.includes('sans')) {
    category = 'serif';
  }

  const outlookSafeStack =
    category === 'serif'
      ? "Georgia, 'Times New Roman', Times, serif"
      : category === 'monospace'
        ? "'Courier New', Courier, monospace"
        : 'Arial, Helvetica, sans-serif';

  const quotedPrimary = /\s/.test(cleaned) ? `'${cleaned}'` : cleaned;

  if (disableFallbacks) {
    return {
      primaryFont: cleaned,
      isWebfont,
      cssStack: quotedPrimary,
      outlookSafeStack,
      category,
    };
  }

  if (!isWebfont) {
    return {
      primaryFont: cleaned,
      isWebfont: false,
      cssStack:
        category === 'serif'
          ? `${quotedPrimary}, Georgia, 'Times New Roman', Times, serif`
          : category === 'monospace'
            ? `${quotedPrimary}, 'Courier New', Courier, monospace`
            : `${quotedPrimary}, Helvetica, Arial, sans-serif`,
      outlookSafeStack,
      category,
    };
  }

  const fallbackTail =
    category === 'serif'
      ? "Georgia, 'Times New Roman', Times, serif"
      : category === 'monospace'
        ? "'Courier New', Courier, monospace"
        : "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

  return {
    primaryFont: cleaned,
    isWebfont: true,
    cssStack: `${quotedPrimary}, ${fallbackTail}`,
    outlookSafeStack,
    category,
  };
}

/**
 * Checks whether a CSS `font-family` declaration includes at least one web-safe or generic fallback.
 */
export function hasWebSafeFallback(fontFamilyCss: string): boolean {
  const parts = fontFamilyCss
    .split(',')
    .map((p) => p.trim().replace(/^['"]|['"]$/g, '').toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return false;
  return parts.some((name) => WEB_SAFE_FONT_NAMES.has(name));
}

export function formatPaddingCss(p: EmailPadding): string {
  const t = Math.max(0, Math.round(p.top));
  const r = Math.max(0, Math.round(p.right));
  const b = Math.max(0, Math.round(p.bottom));
  const l = Math.max(0, Math.round(p.left));
  if (t === r && r === b && b === l) return `${t}px`;
  if (t === b && l === r) return `${t}px ${r}px`;
  return `${t}px ${r}px ${b}px ${l}px`;
}

export function toPascalCaseIdentifier(input: string, fallback = 'LayoutMailTemplate'): string {
  const words = input
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return fallback;
  const joined = words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join('');
  return /^[0-9]/.test(joined) ? `Email${joined}` : joined;
}

export function zeroPadding(): EmailPadding {
  return { top: 0, right: 0, bottom: 0, left: 0 };
}
