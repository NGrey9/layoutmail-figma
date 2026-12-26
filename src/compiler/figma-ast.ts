import type {
  CompileOptions,
  EmailAlign,
  EmailBlockNode,
  EmailBorder,
  EmailButtonNode,
  EmailColumnNode,
  EmailContainerNode,
  EmailDividerNode,
  EmailDocumentIR,
  EmailDocumentStats,
  EmailImageNode,
  EmailPadding,
  EmailSectionNode,
  EmailSpacerNode,
  EmailTextNode,
  EmailTextSegment,
  EmailVAlign,
  FigmaBaseNode,
  FigmaFrameNode,
  FigmaHyperlink,
  FigmaImageNode,
  FigmaLineHeight,
  FigmaLetterSpacing,
  FigmaNodeInput,
  FigmaPaint,
  FigmaRectangleNode,
  FigmaTextNode,
} from './ir.js';
import {
  extractSolidFillHex,
  normalizeHexColor,
  relativeLuminance,
  sanitizeUrl,
  zeroPadding,
} from './utils.js';

const DEFAULT_EMAIL_WIDTH = 600;
const DEFAULT_OUTER_BG = '#F4F4F5';
const DEFAULT_CONTENT_BG = '#FFFFFF';
const DEFAULT_TEXT_COLOR = '#111827';

function isFrameLike(node: FigmaNodeInput): node is FigmaFrameNode {
  return (
    node.type === 'FRAME' ||
    node.type === 'COMPONENT' ||
    node.type === 'INSTANCE' ||
    node.type === 'GROUP' ||
    node.type === 'SECTION'
  );
}

function getVisibleChildren(node: FigmaFrameNode): FigmaNodeInput[] {
  return (node.children ?? []).filter((c) => c && c.visible !== false && (c.opacity ?? 1) > 0.01);
}

function extractPadding(node: FigmaFrameNode): EmailPadding {
  return {
    top: Math.max(0, Math.round(node.paddingTop ?? 0)),
    right: Math.max(0, Math.round(node.paddingRight ?? 0)),
    bottom: Math.max(0, Math.round(node.paddingBottom ?? 0)),
    left: Math.max(0, Math.round(node.paddingLeft ?? 0)),
  };
}

function extractCornerRadius(node: FigmaBaseNode): number {
  if (typeof node.cornerRadius === 'number' && Number.isFinite(node.cornerRadius)) {
    return Math.max(0, Math.round(node.cornerRadius));
  }
  const corners = [
    node.topLeftRadius,
    node.topRightRadius,
    node.bottomRightRadius,
    node.bottomLeftRadius,
  ].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (corners.length === 0) return 0;
  return Math.max(0, Math.round(corners.reduce((a, b) => a + b, 0) / corners.length));
}

function extractBorder(node: FigmaBaseNode, parentBgHex: string): EmailBorder | undefined {
  const strokeWeight = Math.max(0, Math.round(node.strokeWeight ?? 0));
  if (strokeWeight <= 0 && (!node.strokes || node.strokes.length === 0)) return undefined;
  const strokeColor = extractSolidFillHex(node.strokes, parentBgHex);
  if (!strokeColor) return undefined;
  return {
    width: Math.max(1, strokeWeight || 1),
    color: strokeColor,
    style: 'solid',
  };
}

function extractImagePaint(fills: FigmaPaint[] | undefined): FigmaPaint | undefined {
  if (!fills) return undefined;
  for (let i = fills.length - 1; i >= 0; i--) {
    const p = fills[i];
    if (p && p.visible !== false && p.type === 'IMAGE') return p;
  }
  return undefined;
}

function extractRawHyperlink(link: FigmaHyperlink | null | undefined): string | undefined {
  if (!link) return undefined;
  if (typeof link === 'string') return link.trim() || undefined;
  if (link.type === 'URL' && link.value) return link.value.trim() || undefined;
  return undefined;
}

function parseFontWeightAndStyle(
  fontWeight: number | undefined,
  fontStyleName: string | undefined
): { weight: number; style: 'normal' | 'italic' } {
  const styleLower = (fontStyleName ?? '').toLowerCase();
  const style: 'normal' | 'italic' = styleLower.includes('italic') || styleLower.includes('oblique')
    ? 'italic'
    : 'normal';

  if (typeof fontWeight === 'number' && Number.isFinite(fontWeight)) {
    return { weight: Math.max(100, Math.min(900, Math.round(fontWeight))), style };
  }
  if (styleLower.includes('black') || styleLower.includes('heavy')) return { weight: 900, style };
  if (styleLower.includes('extrabold') || styleLower.includes('ultrabold')) return { weight: 800, style };
  if (styleLower.includes('semibold') || styleLower.includes('demibold')) return { weight: 600, style };
  if (styleLower.includes('bold')) return { weight: 700, style };
  if (styleLower.includes('medium')) return { weight: 500, style };
  if (styleLower.includes('light')) return { weight: 300, style };
  if (styleLower.includes('thin')) return { weight: 200, style };
  return { weight: 400, style };
}

function parseLineHeightPx(lineHeight: FigmaLineHeight | undefined, fontSize: number): number {
  if (typeof lineHeight === 'number' && Number.isFinite(lineHeight) && lineHeight > 0) {
    return Math.round(lineHeight);
  }
  if (lineHeight && typeof lineHeight === 'object') {
    if (lineHeight.unit === 'PIXELS' && lineHeight.value > 0) {
      return Math.round(lineHeight.value);
    }
    if (lineHeight.unit === 'PERCENT' && lineHeight.value > 0) {
      return Math.round((fontSize * lineHeight.value) / 100);
    }
  }
  return Math.round(fontSize * 1.45);
}

function parseLetterSpacingPx(letterSpacing: FigmaLetterSpacing | undefined, fontSize: number): number {
  if (typeof letterSpacing === 'number' && Number.isFinite(letterSpacing)) {
    return Number(letterSpacing.toFixed(2));
  }
  if (letterSpacing && typeof letterSpacing === 'object') {
    if (letterSpacing.unit === 'PIXELS') {
      return Number(letterSpacing.value.toFixed(2));
    }
    if (letterSpacing.unit === 'PERCENT') {
      return Number(((fontSize * letterSpacing.value) / 100).toFixed(2));
    }
  }
  return 0;
}

function mapTextAlign(align: FigmaTextNode['textAlignHorizontal'], fallback: EmailAlign): EmailAlign | 'justify' {
  switch (align) {
    case 'CENTER':
      return 'center';
    case 'RIGHT':
      return 'right';
    case 'JUSTIFIED':
      return 'justify';
    case 'LEFT':
      return 'left';
    default:
      return fallback;
  }
}

function mapHorizontalAlignFromAutoLayout(
  node: FigmaFrameNode,
  fallback: EmailAlign = 'left'
): EmailAlign {
  const axisAlign = node.layoutMode === 'HORIZONTAL' ? node.primaryAxisAlignItems : node.counterAxisAlignItems;
  switch (axisAlign) {
    case 'CENTER':
      return 'center';
    case 'MAX':
      return 'right';
    case 'MIN':
      return 'left';
    default:
      return fallback;
  }
}

function mapVerticalAlignFromAutoLayout(node: FigmaFrameNode): EmailVAlign {
  const axisAlign = node.layoutMode === 'HORIZONTAL' ? node.counterAxisAlignItems : node.primaryAxisAlignItems;
  switch (axisAlign) {
    case 'CENTER':
      return 'middle';
    case 'MAX':
      return 'bottom';
    default:
      return 'top';
  }
}

function mapTextTransform(textCase: FigmaTextNode['textCase']): EmailTextNode['textTransform'] {
  switch (textCase) {
    case 'UPPER':
      return 'uppercase';
    case 'LOWER':
      return 'lowercase';
    case 'TITLE':
      return 'capitalize';
    default:
      return 'none';
  }
}

function mapTextDecoration(dec: FigmaTextNode['textDecoration']): EmailTextNode['textDecoration'] {
  switch (dec) {
    case 'UNDERLINE':
      return 'underline';
    case 'STRIKETHROUGH':
      return 'line-through';
    default:
      return 'none';
  }
}

function detectButtonFrame(node: FigmaFrameNode): {
  isButton: boolean;
  textNode?: FigmaTextNode;
  bgRect?: FigmaRectangleNode;
} {
  const children = getVisibleChildren(node);
  const nameLooksLikeButton = /\b(btn|button|cta)\b/i.test(node.name);
  if (node.role === 'button') {
    const textNode = children.find((c): c is FigmaTextNode => c.type === 'TEXT');
    const bgRect = children.find((c): c is FigmaRectangleNode => c.type === 'RECTANGLE');
    if (textNode) return { isButton: true, textNode, bgRect };
  }

  // Case 1: Auto-Layout button frame with a single TEXT child
  if (children.length === 1 && children[0].type === 'TEXT') {
    const textNode = children[0];
    const hasBg = Boolean(extractSolidFillHex(node.fills, '#FFFFFF'));
    const hasStroke = Boolean(extractSolidFillHex(node.strokes, '#FFFFFF'));
    const hasLink = Boolean(extractRawHyperlink(node.hyperlink) || extractRawHyperlink(textNode.hyperlink));
    const hasButtonShape = (hasBg || hasStroke) && ((node.paddingLeft ?? 0) >= 8 || extractCornerRadius(node) > 0 || nameLooksLikeButton);
    if (hasButtonShape && (hasLink || nameLooksLikeButton)) {
      return { isButton: true, textNode };
    }
  }

  // Case 2: Non-Auto-Layout overlay button (RECTANGLE + TEXT inside FRAME/GROUP)
  if (children.length === 2) {
    const textNode = children.find((c): c is FigmaTextNode => c.type === 'TEXT');
    const bgRect = children.find((c): c is FigmaRectangleNode => c.type === 'RECTANGLE');
    if (textNode && bgRect) {
      const hasLink = Boolean(
        extractRawHyperlink(node.hyperlink) ||
        extractRawHyperlink(textNode.hyperlink) ||
        extractRawHyperlink(bgRect.hyperlink)
      );
      if (hasLink || nameLooksLikeButton || node.role === 'button') {
        return { isButton: true, textNode, bgRect };
      }
    }
  }

  return { isButton: false };
}

function isDividerNode(node: FigmaNodeInput): boolean {
  if (node.role === 'divider') return true;
  if (node.type === 'LINE') return true;
  if (node.type === 'RECTANGLE') {
    const hasImage = Boolean(extractImagePaint(node.fills));
    if (hasImage || node.buttonLabel) return false;
    const h = node.height ?? 0;
    const w = node.width ?? 0;
    return h > 0 && h <= 4 && w >= 40;
  }
  return false;
}

function isSpacerNode(node: FigmaNodeInput): boolean {
  if (node.role === 'spacer') return true;
  const nameSpacer = /\b(spacer|gap|vertical-space)\b/i.test(node.name);
  if (!nameSpacer) return false;
  if (isFrameLike(node)) {
    return getVisibleChildren(node).length === 0 && !extractSolidFillHex(node.fills, '#FFFFFF');
  }
  if (node.type === 'RECTANGLE') {
    return !extractSolidFillHex(node.fills, '#FFFFFF') && !extractImagePaint(node.fills);
  }
  return false;
}

function isStandaloneImageNode(node: FigmaNodeInput): boolean {
  if (node.type === 'IMAGE') return true;
  if (node.type === 'RECTANGLE' || node.type === 'ELLIPSE') {
    return Boolean(extractImagePaint(node.fills) || node.imageSrc);
  }
  if (isFrameLike(node)) {
    const children = getVisibleChildren(node);
    return children.length === 0 && Boolean(extractImagePaint(node.fills) || node.imageSrc);
  }
  return false;
}

function isStandaloneRectButton(node: FigmaNodeInput): boolean {
  if (node.type !== 'RECTANGLE') return false;
  if (extractImagePaint(node.fills) || node.imageSrc) return false;
  return Boolean(node.buttonLabel || node.role === 'button');
}

interface NormalizationContext {
  detectedFonts: Set<string>;
  warnings: string[];
  stats: EmailDocumentStats;
}

function normalizeTextNode(
  node: FigmaTextNode,
  effectiveBg: string,
  inheritedAlign: EmailAlign,
  ctx: NormalizationContext
): EmailTextNode {
  ctx.stats.totalNodes += 1;
  ctx.stats.textNodesCount += 1;

  const fontFamily = (node.fontName?.family ?? node.fontFamily ?? 'Arial').trim() || 'Arial';
  ctx.detectedFonts.add(fontFamily);

  const fontSize = Math.max(9, Math.round(node.fontSize ?? 16));
  const { weight, style } = parseFontWeightAndStyle(node.fontWeight, node.fontName?.style);
  const lineHeightPx = parseLineHeightPx(node.lineHeight, fontSize);
  const letterSpacingPx = parseLetterSpacingPx(node.letterSpacing, fontSize);
  const color = extractSolidFillHex(node.fills, effectiveBg) ?? DEFAULT_TEXT_COLOR;

  const rawHref = extractRawHyperlink(node.hyperlink);
  let href: string | undefined;
  let originalHref: string | undefined;
  let unsafeHrefBlocked = false;
  if (rawHref) {
    const sanitized = sanitizeUrl(rawHref, { fallback: '#' });
    href = sanitized.safeUrl;
    originalHref = sanitized.original;
    unsafeHrefBlocked = sanitized.blocked;
    ctx.stats.linksCount += 1;
  }

  let segments: EmailTextSegment[] | undefined;
  if (node.styledTextSegments && node.styledTextSegments.length > 0) {
    segments = node.styledTextSegments.map((seg) => {
      const segFont = (seg.fontName?.family ?? seg.fontFamily ?? fontFamily).trim() || fontFamily;
      ctx.detectedFonts.add(segFont);
      const segWS = parseFontWeightAndStyle(seg.fontWeight, seg.fontName?.style);
      const segColor = extractSolidFillHex(seg.fills, effectiveBg);
      const segRawLink = extractRawHyperlink(seg.hyperlink);
      let segHref: string | undefined;
      let segOriginalHref: string | undefined;
      let segBlocked = false;
      if (segRawLink) {
        const s = sanitizeUrl(segRawLink, { fallback: '#' });
        segHref = s.safeUrl;
        segOriginalHref = s.original;
        segBlocked = s.blocked;
        ctx.stats.linksCount += 1;
      }
      return {
        text: seg.characters,
        bold: segWS.weight >= 600,
        italic: segWS.style === 'italic',
        underline: seg.textDecoration === 'UNDERLINE',
        strikethrough: seg.textDecoration === 'STRIKETHROUGH',
        color: segColor,
        fontFamily: segFont !== fontFamily ? segFont : undefined,
        fontSize: seg.fontSize && Math.round(seg.fontSize) !== fontSize ? Math.round(seg.fontSize) : undefined,
        href: segHref,
        originalHref: segOriginalHref,
        unsafeHrefBlocked: segBlocked || undefined,
      };
    });
  }

  let semanticTag: EmailTextNode['semanticTag'] = 'p';
  if (fontSize >= 26 && weight >= 600) semanticTag = 'h1';
  else if (fontSize >= 20 && weight >= 600) semanticTag = 'h2';
  else if (fontSize >= 17 && weight >= 700) semanticTag = 'h3';

  return {
    kind: 'text',
    id: node.id,
    name: node.name,
    text: node.characters ?? '',
    segments,
    fontFamily,
    fontSize,
    fontWeight: weight,
    fontStyle: style,
    lineHeightPx,
    letterSpacingPx,
    color,
    effectiveBackgroundColor: effectiveBg,
    textAlign: mapTextAlign(node.textAlignHorizontal, inheritedAlign),
    textDecoration: mapTextDecoration(node.textDecoration),
    textTransform: mapTextTransform(node.textCase),
    href,
    originalHref,
    unsafeHrefBlocked: unsafeHrefBlocked || undefined,
    padding: zeroPadding(),
    semanticTag,
  };
}

function normalizeButtonFromFrame(
  frame: FigmaFrameNode,
  textNode: FigmaTextNode,
  bgRect: FigmaRectangleNode | undefined,
  effectiveBg: string,
  parentWidthPx: number,
  inheritedAlign: EmailAlign,
  ctx: NormalizationContext
): EmailButtonNode {
  ctx.stats.totalNodes += 1;
  ctx.stats.buttonsCount += 1;
  ctx.stats.linksCount += 1;

  const fontFamily = (textNode.fontName?.family ?? textNode.fontFamily ?? 'Arial').trim() || 'Arial';
  ctx.detectedFonts.add(fontFamily);

  const fontSize = Math.max(11, Math.round(textNode.fontSize ?? 15));
  const { weight } = parseFontWeightAndStyle(textNode.fontWeight ?? 600, textNode.fontName?.style);
  const lineHeightPx = parseLineHeightPx(textNode.lineHeight, fontSize);

  const visualSource: FigmaBaseNode = bgRect ?? frame;
  const backgroundColor = extractSolidFillHex(visualSource.fills, effectiveBg) ?? '#111827';
  const border = extractBorder(visualSource, effectiveBg);
  const borderRadius = extractCornerRadius(visualSource);
  const textColor = extractSolidFillHex(textNode.fills, backgroundColor) ?? '#FFFFFF';

  const pad = extractPadding(frame);
  const padding: EmailPadding = {
    top: pad.top || 12,
    right: pad.right || 24,
    bottom: pad.bottom || 12,
    left: pad.left || 24,
  };

  const fullWidth = frame.layoutSizingHorizontal === 'FILL' || (frame.width ?? 0) >= parentWidthPx - 4;
  const computedHeight = Math.round(frame.height ?? bgRect?.height ?? padding.top + padding.bottom + lineHeightPx);
  const label = textNode.characters ?? 'Learn More';
  const estimatedTextWidth = Math.round(label.length * fontSize * 0.62) + padding.left + padding.right;
  const widthPx = fullWidth
    ? Math.max(120, Math.round(parentWidthPx))
    : Math.max(100, Math.min(Math.round(parentWidthPx), Math.round(frame.width ?? bgRect?.width ?? estimatedTextWidth)));

  const rawHref =
    extractRawHyperlink(frame.hyperlink) ??
    extractRawHyperlink(textNode.hyperlink) ??
    extractRawHyperlink(bgRect?.hyperlink) ??
    '#';
  const sanitized = sanitizeUrl(rawHref, { fallback: '#' });

  return {
    kind: 'button',
    id: frame.id,
    name: frame.name,
    label,
    href: sanitized.safeUrl,
    originalHref: sanitized.original,
    unsafeHrefBlocked: sanitized.blocked || undefined,
    widthPx,
    heightPx: Math.max(28, computedHeight),
    backgroundColor,
    effectiveBackgroundColor: effectiveBg,
    textColor,
    border,
    borderRadius,
    fontFamily,
    fontSize,
    fontWeight: weight,
    lineHeightPx,
    padding,
    align: inheritedAlign,
    fullWidth,
  };
}

function normalizeRectButton(
  rect: FigmaRectangleNode,
  effectiveBg: string,
  parentWidthPx: number,
  inheritedAlign: EmailAlign,
  ctx: NormalizationContext
): EmailButtonNode {
  ctx.stats.totalNodes += 1;
  ctx.stats.buttonsCount += 1;
  ctx.stats.linksCount += 1;

  const fontFamily = (rect.fontFamily ?? 'Arial').trim() || 'Arial';
  ctx.detectedFonts.add(fontFamily);

  const fontSize = Math.max(11, Math.round(rect.fontSize ?? 15));
  const fontWeight = Math.round(rect.fontWeight ?? 600);
  const lineHeightPx = Math.round(fontSize * 1.25);

  const backgroundColor = extractSolidFillHex(rect.fills, effectiveBg) ?? '#111827';
  const textColor = rect.buttonTextColor
    ? normalizeHexColor(rect.buttonTextColor, '#FFFFFF')
    : relativeLuminance(backgroundColor) > 0.5
      ? '#111827'
      : '#FFFFFF';

  const border = extractBorder(rect, effectiveBg);
  const borderRadius = extractCornerRadius(rect);
  const label = rect.buttonLabel ?? rect.name ?? 'Click Here';
  const fullWidth = rect.layoutSizingHorizontal === 'FILL';
  const widthPx = fullWidth
    ? Math.max(120, Math.round(parentWidthPx))
    : Math.max(110, Math.min(Math.round(parentWidthPx), Math.round(rect.width ?? 200)));
  const heightPx = Math.max(28, Math.round(rect.height ?? 44));

  const padV = Math.max(8, Math.round((heightPx - lineHeightPx) / 2));
  const rawHref = extractRawHyperlink(rect.hyperlink) ?? '#';
  const sanitized = sanitizeUrl(rawHref, { fallback: '#' });

  return {
    kind: 'button',
    id: rect.id,
    name: rect.name,
    label,
    href: sanitized.safeUrl,
    originalHref: sanitized.original,
    unsafeHrefBlocked: sanitized.blocked || undefined,
    widthPx,
    heightPx,
    backgroundColor,
    effectiveBackgroundColor: effectiveBg,
    textColor,
    border,
    borderRadius,
    fontFamily,
    fontSize,
    fontWeight,
    lineHeightPx,
    padding: { top: padV, right: 24, bottom: padV, left: 24 },
    align: inheritedAlign,
    fullWidth,
  };
}

function normalizeImageNode(
  node: FigmaNodeInput,
  effectiveBg: string,
  parentWidthPx: number,
  inheritedAlign: EmailAlign,
  ctx: NormalizationContext
): EmailImageNode {
  ctx.stats.totalNodes += 1;
  ctx.stats.imagesCount += 1;

  const imgPaint = extractImagePaint(node.fills);
  const rawSrc =
    (node.type === 'IMAGE' ? (node as FigmaImageNode).imageSrc : undefined) ??
    node.imageSrc ??
    imgPaint?.imageSrc ??
    (imgPaint?.imageHash ? `https://assets.example/figma/${imgPaint.imageHash}.png` : '');

  const sanitizedSrc = sanitizeUrl(rawSrc, { allowDataImage: true, fallback: '' });

  const rawHref = extractRawHyperlink(node.hyperlink);
  let href: string | undefined;
  let originalHref: string | undefined;
  let unsafeHrefBlocked = false;
  if (rawHref) {
    const s = sanitizeUrl(rawHref, { fallback: '#' });
    href = s.safeUrl;
    originalHref = s.original;
    unsafeHrefBlocked = s.blocked;
    ctx.stats.linksCount += 1;
  }

  const widthPx = Math.max(
    16,
    Math.min(Math.round(parentWidthPx), Math.round(node.width ?? parentWidthPx))
  );
  const heightPx = node.height && node.height > 0 ? Math.round(node.height) : undefined;
  const borderRadius = node.type === 'ELLIPSE' ? Math.round(widthPx / 2) : extractCornerRadius(node);

  const srcLower = sanitizedSrc.safeUrl.toLowerCase();
  const isTransparentPng =
    node.isTransparentPng === true ||
    srcLower.endsWith('.png') ||
    srcLower.includes('.png?') ||
    srcLower.startsWith('data:image/png');

  const hasDarkForeground =
    node.hasDarkForeground === true ||
    (isTransparentPng &&
      /\b(dark|black|logo|wordmark|icon)\b/i.test(node.name) &&
      relativeLuminance(effectiveBg) > 0.65);

  return {
    kind: 'image',
    id: node.id,
    name: node.name,
    src: sanitizedSrc.safeUrl,
    originalSrc: sanitizedSrc.original,
    unsafeSrcBlocked: sanitizedSrc.blocked || undefined,
    alt: (node.altText ?? '').trim(),
    widthPx,
    heightPx,
    borderRadius,
    align: inheritedAlign,
    href,
    originalHref,
    unsafeHrefBlocked: unsafeHrefBlocked || undefined,
    isTransparentPng,
    hasDarkForeground,
    effectiveBackgroundColor: effectiveBg,
    padding: zeroPadding(),
  };
}

function normalizeDividerNode(
  node: FigmaNodeInput,
  effectiveBg: string,
  ctx: NormalizationContext
): EmailDividerNode {
  ctx.stats.totalNodes += 1;
  const color =
    extractSolidFillHex(node.fills, effectiveBg) ??
    extractSolidFillHex(node.strokes, effectiveBg) ??
    '#E5E7EB';
  const thickness = Math.max(1, Math.min(8, Math.round(node.height ?? node.strokeWeight ?? 1)));
  return {
    kind: 'divider',
    id: node.id,
    name: node.name,
    color,
    thickness,
    widthPercent: 100,
    padding: { top: 8, right: 0, bottom: 8, left: 0 },
  };
}

function normalizeSpacerNode(node: FigmaNodeInput, ctx: NormalizationContext): EmailSpacerNode {
  ctx.stats.totalNodes += 1;
  return {
    kind: 'spacer',
    id: node.id,
    name: node.name,
    heightPx: Math.max(4, Math.round(node.height ?? 16)),
  };
}

/**
 * Computes exact integer pixel column widths for a HORIZONTAL Auto-Layout container
 * so MSO ghost-table column widths sum cleanly without overflow.
 */
function distributeColumnWidths(
  children: FigmaNodeInput[],
  availableWidthPx: number,
  gapPx: number
): number[] {
  const count = children.length;
  if (count === 0) return [];
  const totalGap = Math.max(0, gapPx) * Math.max(0, count - 1);
  const usableWidth = Math.max(count * 40, Math.round(availableWidthPx - totalGap));

  // Separate fixed-width children from flex/FILL children
  const rawWeights: Array<{ fixed?: number; grow: number }> = children.map((child) => {
    const isFill = child.layoutSizingHorizontal === 'FILL' || (child.layoutGrow ?? 0) > 0;
    if (!isFill && typeof child.width === 'number' && child.width > 0) {
      return { fixed: Math.round(child.width), grow: 0 };
    }
    return { grow: Math.max(1, child.layoutGrow ?? 1) };
  });

  const fixedSum = rawWeights.reduce((sum, item) => sum + (item.fixed ?? 0), 0);
  const growSum = rawWeights.reduce((sum, item) => sum + item.grow, 0);

  let widths: number[];
  if (growSum === 0) {
    // All children have explicit widths — scale proportionally if they exceed or nearly match usableWidth
    if (fixedSum <= 0) {
      widths = children.map(() => Math.floor(usableWidth / count));
    } else if (fixedSum > usableWidth || Math.abs(fixedSum - usableWidth) <= count * 4) {
      widths = rawWeights.map((item) => Math.max(40, Math.floor(((item.fixed ?? 0) / fixedSum) * usableWidth)));
    } else {
      // Scale proportionally to fill row cleanly
      widths = rawWeights.map((item) => Math.max(40, Math.floor(((item.fixed ?? 0) / fixedSum) * usableWidth)));
    }
  } else {
    const remaining = Math.max(growSum * 40, usableWidth - fixedSum);
    widths = rawWeights.map((item) =>
      item.fixed !== undefined
        ? Math.min(usableWidth - 40 * (count - 1), item.fixed)
        : Math.max(40, Math.floor((item.grow / growSum) * remaining))
    );
  }

  // Reconcile rounding remainder on the widest column so total + gaps <= availableWidthPx
  const currentSum = widths.reduce((a, b) => a + b, 0);
  const diff = usableWidth - currentSum;
  if (diff !== 0 && widths.length > 0) {
    widths[widths.length - 1] = Math.max(40, widths[widths.length - 1] + diff);
  }

  return widths;
}

function normalizeBlocks(
  nodes: FigmaNodeInput[],
  effectiveBg: string,
  availableWidthPx: number,
  inheritedAlign: EmailAlign,
  ctx: NormalizationContext
): EmailBlockNode[] {
  const blocks: EmailBlockNode[] = [];

  for (const child of nodes) {
    if (!child || child.visible === false || (child.opacity ?? 1) <= 0.01) continue;

    if (isSpacerNode(child)) {
      blocks.push(normalizeSpacerNode(child, ctx));
      continue;
    }

    if (isDividerNode(child)) {
      blocks.push(normalizeDividerNode(child, effectiveBg, ctx));
      continue;
    }

    if (isStandaloneImageNode(child)) {
      blocks.push(normalizeImageNode(child, effectiveBg, availableWidthPx, inheritedAlign, ctx));
      continue;
    }

    if (child.type === 'RECTANGLE' && isStandaloneRectButton(child)) {
      blocks.push(normalizeRectButton(child, effectiveBg, availableWidthPx, inheritedAlign, ctx));
      continue;
    }

    if (child.type === 'TEXT') {
      blocks.push(normalizeTextNode(child, effectiveBg, inheritedAlign, ctx));
      continue;
    }

    if (isFrameLike(child)) {
      const btnDetect = detectButtonFrame(child);
      if (btnDetect.isButton && btnDetect.textNode) {
        blocks.push(
          normalizeButtonFromFrame(
            child,
            btnDetect.textNode,
            btnDetect.bgRect,
            effectiveBg,
            availableWidthPx,
            inheritedAlign,
            ctx
          )
        );
        continue;
      }

      const visibleChildren = getVisibleChildren(child);
      if (visibleChildren.length === 0) continue;

      ctx.stats.totalNodes += 1;
      const ownBg = extractSolidFillHex(child.fills, effectiveBg);
      const nextBg = ownBg ?? effectiveBg;
      const pad = extractPadding(child);
      const border = extractBorder(child, effectiveBg);
      const borderRadius = extractCornerRadius(child);
      const childAlign = mapHorizontalAlignFromAutoLayout(child, inheritedAlign);
      const itemSpacing = Math.max(0, Math.round(child.itemSpacing ?? 0));
      const innerWidth = Math.max(
        80,
        Math.round(Math.min(availableWidthPx, child.width ?? availableWidthPx) - pad.left - pad.right)
      );

      if (child.layoutMode === 'HORIZONTAL' && visibleChildren.length >= 2) {
        const colWidths = distributeColumnWidths(visibleChildren, innerWidth, itemSpacing);
        const totalColWidth = Math.max(1, colWidths.reduce((a, b) => a + b, 0));
        const vAlign = mapVerticalAlignFromAutoLayout(child);
        const columns: EmailColumnNode[] = visibleChildren.map((colNode, idx) =>
          normalizeColumnNode(
            colNode,
            colWidths[idx],
            Number(((colWidths[idx] / totalColWidth) * 100).toFixed(2)),
            nextBg,
            vAlign,
            child.primaryAxisAlignItems === 'SPACE_BETWEEN' && idx === visibleChildren.length - 1
              ? 'right'
              : idx === 0
                ? 'left'
                : childAlign,
            ctx
          )
        );
        const container: EmailContainerNode = {
          kind: 'container',
          id: child.id,
          name: child.name,
          widthPx: Math.round(Math.min(availableWidthPx, child.width ?? availableWidthPx)),
          backgroundColor: ownBg,
          effectiveBackgroundColor: nextBg,
          padding: pad,
          border,
          borderRadius,
          itemSpacing,
          align: childAlign,
          layout: 'horizontal',
          children: [],
          columns,
        };
        blocks.push(container);
      } else {
        const childBlocks = normalizeBlocks(visibleChildren, nextBg, innerWidth, childAlign, ctx);
        const hasVisualCard = Boolean(
          ownBg || border || borderRadius > 0 || pad.top || pad.right || pad.bottom || pad.left
        );
        if (!hasVisualCard && itemSpacing === 0) {
          blocks.push(...childBlocks);
        } else {
          const container: EmailContainerNode = {
            kind: 'container',
            id: child.id,
            name: child.name,
            widthPx: Math.round(Math.min(availableWidthPx, child.width ?? availableWidthPx)),
            backgroundColor: ownBg,
            effectiveBackgroundColor: nextBg,
            padding: pad,
            border,
            borderRadius,
            itemSpacing,
            align: childAlign,
            layout: 'vertical',
            children: childBlocks,
          };
          blocks.push(container);
        }
      }
      continue;
    }

    // Fallback for plain visual rectangle with solid color -> treat as spacer/color bar
    if (child.type === 'RECTANGLE') {
      blocks.push(normalizeSpacerNode(child, ctx));
    }
  }

  return blocks;
}

function normalizeColumnNode(
  node: FigmaNodeInput,
  widthPx: number,
  widthPercent: number,
  parentEffectiveBg: string,
  inheritedVAlign: EmailVAlign,
  inheritedHAlign: EmailAlign,
  ctx: NormalizationContext
): EmailColumnNode {
  ctx.stats.columnsCount += 1;

  if (isFrameLike(node)) {
    const btnDetect = detectButtonFrame(node);
    if (!btnDetect.isButton) {
      ctx.stats.totalNodes += 1;
      const ownBg = extractSolidFillHex(node.fills, parentEffectiveBg);
      const nextBg = ownBg ?? parentEffectiveBg;
      const pad = extractPadding(node);
      const border = extractBorder(node, parentEffectiveBg);
      const borderRadius = extractCornerRadius(node);
      const itemSpacing = Math.max(0, Math.round(node.itemSpacing ?? 0));
      const hAlign = mapHorizontalAlignFromAutoLayout(node, inheritedHAlign);
      const vAlign = node.layoutMode === 'VERTICAL' ? mapVerticalAlignFromAutoLayout(node) : inheritedVAlign;
      const innerWidth = Math.max(40, widthPx - pad.left - pad.right);
      const children = normalizeBlocks(getVisibleChildren(node), nextBg, innerWidth, hAlign, ctx);

      return {
        kind: 'column',
        id: node.id,
        name: node.name,
        widthPx,
        widthPercent,
        verticalAlign: vAlign,
        horizontalAlign: hAlign,
        backgroundColor: ownBg,
        effectiveBackgroundColor: nextBg,
        padding: pad,
        border,
        borderRadius,
        itemSpacing,
        children,
      };
    }
  }

  // Primitive or button child inside a HORIZONTAL row becomes a 1-item column
  const children = normalizeBlocks([node], parentEffectiveBg, widthPx, inheritedHAlign, ctx);
  return {
    kind: 'column',
    id: `${node.id}:col`,
    name: node.name,
    widthPx,
    widthPercent,
    verticalAlign: inheritedVAlign,
    horizontalAlign: inheritedHAlign,
    effectiveBackgroundColor: parentEffectiveBg,
    padding: zeroPadding(),
    borderRadius: 0,
    itemSpacing: 0,
    children,
  };
}

function normalizeSectionFromFrame(
  frame: FigmaFrameNode,
  contentWidthPx: number,
  parentEffectiveBg: string,
  inheritedAlign: EmailAlign,
  ctx: NormalizationContext
): EmailSectionNode {
  ctx.stats.sectionsCount += 1;
  ctx.stats.totalNodes += 1;

  const ownBg = extractSolidFillHex(frame.fills, parentEffectiveBg);
  const effectiveBg = ownBg ?? parentEffectiveBg;
  const pad = extractPadding(frame);
  const border = extractBorder(frame, parentEffectiveBg);
  const borderRadius = extractCornerRadius(frame);
  const align = mapHorizontalAlignFromAutoLayout(frame, inheritedAlign);
  const itemSpacing = Math.max(0, Math.round(frame.itemSpacing ?? 0));
  const sectionWidthPx = Math.round(contentWidthPx);
  const innerWidthPx = Math.max(120, sectionWidthPx - pad.left - pad.right);

  const btnDetect = detectButtonFrame(frame);
  if (btnDetect.isButton && btnDetect.textNode) {
    const btn = normalizeButtonFromFrame(
      frame,
      btnDetect.textNode,
      btnDetect.bgRect,
      parentEffectiveBg,
      innerWidthPx,
      align,
      ctx
    );
    ctx.stats.columnsCount += 1;
    return {
      kind: 'section',
      id: `${frame.id}:section`,
      name: frame.name,
      widthPx: sectionWidthPx,
      effectiveBackgroundColor: parentEffectiveBg,
      padding: { top: 8, right: 24, bottom: 8, left: 24 },
      borderRadius: 0,
      align,
      columnGap: 0,
      columns: [
        {
          kind: 'column',
          id: `${frame.id}:col`,
          name: frame.name,
          widthPx: Math.max(120, sectionWidthPx - 48),
          widthPercent: 100,
          verticalAlign: 'top',
          horizontalAlign: align,
          effectiveBackgroundColor: parentEffectiveBg,
          padding: zeroPadding(),
          borderRadius: 0,
          itemSpacing: 0,
          children: [btn],
        },
      ],
    };
  }

  const visibleChildren = getVisibleChildren(frame);

  // Multi-column HORIZONTAL Auto-Layout section
  if (frame.layoutMode === 'HORIZONTAL' && visibleChildren.length >= 2) {
    const colWidths = distributeColumnWidths(visibleChildren, innerWidthPx, itemSpacing);
    const totalColW = Math.max(1, colWidths.reduce((a, b) => a + b, 0));
    const vAlign = mapVerticalAlignFromAutoLayout(frame);
    const columns: EmailColumnNode[] = visibleChildren.map((child, idx) =>
      normalizeColumnNode(
        child,
        colWidths[idx],
        Number(((colWidths[idx] / totalColW) * 100).toFixed(2)),
        effectiveBg,
        vAlign,
        frame.primaryAxisAlignItems === 'SPACE_BETWEEN' && idx === visibleChildren.length - 1
          ? 'right'
          : align,
        ctx
      )
    );

    return {
      kind: 'section',
      id: frame.id,
      name: frame.name,
      widthPx: sectionWidthPx,
      backgroundColor: ownBg,
      effectiveBackgroundColor: effectiveBg,
      padding: pad,
      border,
      borderRadius,
      align,
      columnGap: itemSpacing,
      columns,
    };
  }

  // Single-column VERTICAL section
  ctx.stats.columnsCount += 1;
  const blocks = normalizeBlocks(visibleChildren, effectiveBg, innerWidthPx, align, ctx);
  return {
    kind: 'section',
    id: frame.id,
    name: frame.name,
    widthPx: sectionWidthPx,
    backgroundColor: ownBg,
    effectiveBackgroundColor: effectiveBg,
    padding: pad,
    border,
    borderRadius,
    align,
    columnGap: 0,
    columns: [
      {
        kind: 'column',
        id: `${frame.id}:col-0`,
        name: frame.name,
        widthPx: innerWidthPx,
        widthPercent: 100,
        verticalAlign: mapVerticalAlignFromAutoLayout(frame),
        horizontalAlign: align,
        effectiveBackgroundColor: effectiveBg,
        padding: zeroPadding(),
        borderRadius: 0,
        itemSpacing,
        children: blocks,
      },
    ],
  };
}

/**
 * Normalizes a Figma SceneNode tree (Auto-Layout FRAME / COMPONENT / TEXT / IMAGE / RECTANGLE)
 * into a deterministic, email-client-ready `EmailDocumentIR`.
 */
export function normalizeFigmaAstToIR(
  input: FigmaNodeInput | FigmaNodeInput[],
  options: CompileOptions = {}
): EmailDocumentIR {
  const ctx: NormalizationContext = {
    detectedFonts: new Set<string>(),
    warnings: [],
    stats: {
      totalNodes: 0,
      sectionsCount: 0,
      columnsCount: 0,
      buttonsCount: 0,
      imagesCount: 0,
      textNodesCount: 0,
      linksCount: 0,
    },
  };

  let root: FigmaFrameNode;
  if (Array.isArray(input)) {
    const firstWidth = input.find((n) => typeof n.width === 'number' && n.width > 0)?.width ?? DEFAULT_EMAIL_WIDTH;
    root = {
      id: 'layoutmail-root',
      name: options.title ?? 'LayoutMail Email',
      type: 'FRAME',
      layoutMode: 'VERTICAL',
      width: firstWidth,
      fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }],
      children: input,
    };
  } else if (isFrameLike(input)) {
    root = input;
  } else {
    root = {
      id: 'layoutmail-root',
      name: input.name || 'LayoutMail Email',
      type: 'FRAME',
      layoutMode: 'VERTICAL',
      width: input.width ?? DEFAULT_EMAIL_WIDTH,
      fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }],
      children: [input],
    };
  }

  const widthPx = Math.max(
    280,
    Math.round(options.overrideWidthPx ?? root.width ?? DEFAULT_EMAIL_WIDTH)
  );
  const contentBackgroundColor = extractSolidFillHex(root.fills, DEFAULT_CONTENT_BG) ?? DEFAULT_CONTENT_BG;
  const outerBackgroundColor =
    contentBackgroundColor.toUpperCase() === '#FFFFFF' ? DEFAULT_OUTER_BG : DEFAULT_OUTER_BG;

  const rootPad = extractPadding(root);
  const rootAlign = mapHorizontalAlignFromAutoLayout(root, 'left');
  const rootSpacing = Math.max(0, Math.round(root.itemSpacing ?? 0));
  const visibleRootChildren = getVisibleChildren(root);

  const sections: EmailSectionNode[] = [];

  if (visibleRootChildren.length === 0) {
    ctx.warnings.push('Root Figma frame has no visible child nodes.');
  } else if (root.layoutMode === 'HORIZONTAL' && visibleRootChildren.length >= 2) {
    // Root itself is a horizontal multi-column frame
    sections.push(normalizeSectionFromFrame(root, widthPx, contentBackgroundColor, rootAlign, ctx));
  } else {
    const innerWidth = Math.max(160, widthPx - rootPad.left - rootPad.right);
    for (let i = 0; i < visibleRootChildren.length; i++) {
      const child = visibleRootChildren[i];
      const isLast = i === visibleRootChildren.length - 1;
      const topExtra = i === 0 ? rootPad.top : 0;
      const bottomExtra = isLast ? rootPad.bottom : rootSpacing;

      if (isFrameLike(child) && !isStandaloneImageNode(child) && !detectButtonFrame(child).isButton && !isSpacerNode(child)) {
        const sec = normalizeSectionFromFrame(child, innerWidth, contentBackgroundColor, rootAlign, ctx);
        // Merge root horizontal padding if root had padding around sections
        if (rootPad.left > 0 || rootPad.right > 0) {
          sec.widthPx = widthPx;
          sec.padding = {
            top: sec.padding.top + topExtra,
            right: sec.padding.right + rootPad.right,
            bottom: sec.padding.bottom + bottomExtra,
            left: sec.padding.left + rootPad.left,
          };
        } else if (topExtra > 0 || bottomExtra > 0) {
          sec.padding = {
            ...sec.padding,
            top: sec.padding.top + topExtra,
            bottom: sec.padding.bottom + bottomExtra,
          };
        }
        sections.push(sec);
      } else {
        // Primitive or button directly inside root frame -> wrap in a clean 1-col section
        ctx.stats.sectionsCount += 1;
        ctx.stats.columnsCount += 1;
        const blocks = normalizeBlocks([child], contentBackgroundColor, innerWidth, rootAlign, ctx);
        sections.push({
          kind: 'section',
          id: `${child.id}:section`,
          name: child.name,
          widthPx,
          effectiveBackgroundColor: contentBackgroundColor,
          padding: {
            top: topExtra,
            right: rootPad.right,
            bottom: bottomExtra,
            left: rootPad.left,
          },
          borderRadius: 0,
          align: rootAlign,
          columnGap: 0,
          columns: [
            {
              kind: 'column',
              id: `${child.id}:col`,
              name: child.name,
              widthPx: innerWidth,
              widthPercent: 100,
              verticalAlign: 'top',
              horizontalAlign: rootAlign,
              effectiveBackgroundColor: contentBackgroundColor,
              padding: zeroPadding(),
              borderRadius: 0,
              itemSpacing: 0,
              children: blocks,
            },
          ],
        });
      }
    }
  }

  const title = (options.title ?? root.name ?? 'LayoutMail Email').trim() || 'LayoutMail Email';
  const preheader = (options.preheader ?? root.preheader ?? '').trim();
  const darkModeSupport = options.darkModeSupport ?? root.darkModeSupport ?? true;
  const emailCategory = options.emailCategory ?? root.emailCategory ?? 'marketing';
  const lang = options.lang ?? root.lang ?? 'en';
  const dir = options.dir ?? root.dir ?? 'ltr';

  return {
    id: root.id,
    name: root.name,
    title,
    preheader,
    lang,
    dir,
    widthPx,
    outerBackgroundColor,
    contentBackgroundColor,
    darkModeSupport,
    emailCategory,
    detectedFonts: Array.from(ctx.detectedFonts),
    sections,
    stats: ctx.stats,
    normalizationWarnings: ctx.warnings,
  };
}
