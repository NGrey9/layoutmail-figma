import type {
  FigmaBaseNode,
  FigmaColor,
  FigmaFrameNode,
  FigmaHyperlink,
  FigmaLineHeight,
  FigmaLetterSpacing,
  FigmaNodeInput,
  FigmaPaint,
  FigmaRectangleNode,
  FigmaStyledTextSegment,
  FigmaTextNode,
} from '../src/compiler/ir.js';

/**
 * Minimal structural interface compatible with Figma Plugin API `SceneNode`
 * AND lightweight mocks used in unit tests without requiring the Figma runtime.
 */
export interface FigmaLikeNode {
  id: string;
  name: string;
  type: string;
  visible?: boolean;
  opacity?: number;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  fills?: unknown;
  strokes?: unknown;
  strokeWeight?: unknown;
  cornerRadius?: unknown;
  topLeftRadius?: number;
  topRightRadius?: number;
  bottomRightRadius?: number;
  bottomLeftRadius?: number;
  layoutMode?: 'NONE' | 'HORIZONTAL' | 'VERTICAL';
  layoutWrap?: 'NO_WRAP' | 'WRAP';
  itemSpacing?: number;
  counterAxisSpacing?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  primaryAxisAlignItems?: 'MIN' | 'CENTER' | 'MAX' | 'SPACE_BETWEEN';
  counterAxisAlignItems?: 'MIN' | 'CENTER' | 'MAX' | 'BASELINE';
  layoutSizingHorizontal?: 'FIXED' | 'HUG' | 'FILL';
  layoutSizingVertical?: 'FIXED' | 'HUG' | 'FILL';
  layoutGrow?: number;
  clipsContent?: boolean;
  children?: ReadonlyArray<FigmaLikeNode>;
  characters?: string;
  fontName?: unknown;
  fontSize?: unknown;
  fontWeight?: unknown;
  lineHeight?: unknown;
  letterSpacing?: unknown;
  textAlignHorizontal?: 'LEFT' | 'CENTER' | 'RIGHT' | 'JUSTIFIED';
  textDecoration?: unknown;
  textCase?: unknown;
  hyperlink?: unknown;
  getStyledTextSegments?: (fields: ReadonlyArray<string>) => ReadonlyArray<Record<string, unknown>>;
  getPluginData?: (key: string) => string;
}

export interface SerializeOptions {
  maxDepth?: number;
  maxNodes?: number;
}

function isNonMixedNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function serializeColor(raw: unknown): FigmaColor | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.r === 'number' && typeof obj.g === 'number' && typeof obj.b === 'number') {
    return {
      r: obj.r,
      g: obj.g,
      b: obj.b,
      ...(typeof obj.a === 'number' ? { a: obj.a } : {}),
    };
  }
  return undefined;
}

function serializePaints(raw: unknown): FigmaPaint[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const result: FigmaPaint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (p.visible === false) continue;
    const type = String(p.type ?? '');
    if (type === 'SOLID') {
      const color = serializeColor(p.color);
      if (!color) continue;
      result.push({
        type: 'SOLID',
        visible: true,
        opacity: typeof p.opacity === 'number' ? p.opacity : 1,
        color,
      });
    } else if (type === 'IMAGE') {
      result.push({
        type: 'IMAGE',
        visible: true,
        opacity: typeof p.opacity === 'number' ? p.opacity : 1,
        imageHash: typeof p.imageHash === 'string' ? p.imageHash : undefined,
        imageSrc: typeof p.imageSrc === 'string' ? p.imageSrc : undefined,
        scaleMode:
          p.scaleMode === 'FILL' || p.scaleMode === 'FIT' || p.scaleMode === 'CROP' || p.scaleMode === 'TILE'
            ? p.scaleMode
            : undefined,
      });
    } else if (type === 'GRADIENT_LINEAR' && Array.isArray(p.gradientStops)) {
      const stops = p.gradientStops
        .map((st) => {
          if (!st || typeof st !== 'object') return null;
          const s = st as Record<string, unknown>;
          const c = serializeColor(s.color);
          if (!c) return null;
          return {
            position: typeof s.position === 'number' ? s.position : 0,
            color: c,
          };
        })
        .filter((x): x is { position: number; color: FigmaColor } => x !== null);
      if (stops.length > 0) {
        result.push({
          type: 'GRADIENT_LINEAR',
          visible: true,
          opacity: typeof p.opacity === 'number' ? p.opacity : 1,
          gradientStops: stops,
        });
      }
    }
  }
  return result.length > 0 ? result : undefined;
}

function serializeHyperlink(raw: unknown): FigmaHyperlink | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if ((obj.type === 'URL' || obj.type === 'NODE') && typeof obj.value === 'string') {
      return { type: obj.type, value: obj.value };
    }
  }
  return undefined;
}

function serializeLineHeight(raw: unknown): FigmaLineHeight | undefined {
  if (isNonMixedNumber(raw)) return raw;
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (obj.unit === 'AUTO') return { unit: 'AUTO' };
    if ((obj.unit === 'PIXELS' || obj.unit === 'PERCENT') && typeof obj.value === 'number') {
      return { unit: obj.unit, value: obj.value };
    }
  }
  return undefined;
}

function serializeLetterSpacing(raw: unknown): FigmaLetterSpacing | undefined {
  if (isNonMixedNumber(raw)) return raw;
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if ((obj.unit === 'PIXELS' || obj.unit === 'PERCENT') && typeof obj.value === 'number') {
      return { unit: obj.unit, value: obj.value };
    }
  }
  return undefined;
}

function readPluginMeta(node: FigmaLikeNode, key: string): string | undefined {
  if (typeof node.getPluginData !== 'function') return undefined;
  try {
    const v = node.getPluginData(`layoutmail:${key}`);
    return v && v.trim() ? v.trim() : undefined;
  } catch {
    return undefined;
  }
}

function serializeTextSegments(node: FigmaLikeNode): FigmaStyledTextSegment[] | undefined {
  if (typeof node.getStyledTextSegments !== 'function') return undefined;
  try {
    const rawSegments = node.getStyledTextSegments([
      'fontName',
      'fontSize',
      'fontWeight',
      'textDecoration',
      'fills',
      'hyperlink',
    ]);
    if (!Array.isArray(rawSegments) || rawSegments.length <= 1) return undefined;
    return rawSegments.map((seg) => {
      const fontNameObj =
        seg.fontName && typeof seg.fontName === 'object'
          ? (seg.fontName as Record<string, unknown>)
          : undefined;
      return {
        characters: String(seg.characters ?? ''),
        start: typeof seg.start === 'number' ? seg.start : undefined,
        end: typeof seg.end === 'number' ? seg.end : undefined,
        fontName:
          fontNameObj && typeof fontNameObj.family === 'string'
            ? { family: fontNameObj.family, style: typeof fontNameObj.style === 'string' ? fontNameObj.style : undefined }
            : undefined,
        fontSize: isNonMixedNumber(seg.fontSize) ? seg.fontSize : undefined,
        fontWeight: isNonMixedNumber(seg.fontWeight) ? seg.fontWeight : undefined,
        textDecoration:
          seg.textDecoration === 'UNDERLINE' || seg.textDecoration === 'STRIKETHROUGH' || seg.textDecoration === 'NONE'
            ? seg.textDecoration
            : undefined,
        fills: serializePaints(seg.fills),
        hyperlink: serializeHyperlink(seg.hyperlink) ?? null,
      };
    });
  } catch {
    return undefined;
  }
}

/**
 * Serializes a Figma SceneNode tree into a clean, JSON-transferable `FigmaNodeInput` AST.
 */
export function serializeFigmaNode(
  node: FigmaLikeNode,
  options: SerializeOptions = {}
): FigmaNodeInput | null {
  const maxDepth = options.maxDepth ?? 14;
  const maxNodes = options.maxNodes ?? 600;
  let visited = 0;

  const walk = (curr: FigmaLikeNode, depth: number): FigmaNodeInput | null => {
    if (!curr || curr.visible === false || depth > maxDepth || visited >= maxNodes) {
      return null;
    }
    visited += 1;

    const altText = readPluginMeta(curr, 'altText');
    const imageSrc = readPluginMeta(curr, 'imageSrc');
    const preheader = readPluginMeta(curr, 'preheader');
    const roleMeta = readPluginMeta(curr, 'role');
    const categoryMeta = readPluginMeta(curr, 'emailCategory');
    const darkMeta = readPluginMeta(curr, 'darkModeSupport');

    const roleValue: FigmaBaseNode['role'] =
      roleMeta === 'button' ||
      roleMeta === 'divider' ||
      roleMeta === 'spacer' ||
      roleMeta === 'footer' ||
      roleMeta === 'header' ||
      roleMeta === 'card' ||
      roleMeta === 'badge'
        ? roleMeta
        : undefined;

    const emailCategoryValue: FigmaBaseNode['emailCategory'] =
      categoryMeta === 'marketing' || categoryMeta === 'transactional' ? categoryMeta : undefined;

    const base = {
      id: curr.id,
      name: curr.name,
      visible: true,
      opacity: typeof curr.opacity === 'number' ? curr.opacity : 1,
      width: isNonMixedNumber(curr.width) ? Math.round(curr.width) : undefined,
      height: isNonMixedNumber(curr.height) ? Math.round(curr.height) : undefined,
      fills: serializePaints(curr.fills),
      strokes: serializePaints(curr.strokes),
      strokeWeight: isNonMixedNumber(curr.strokeWeight) ? curr.strokeWeight : undefined,
      cornerRadius: isNonMixedNumber(curr.cornerRadius) ? curr.cornerRadius : undefined,
      topLeftRadius: isNonMixedNumber(curr.topLeftRadius) ? curr.topLeftRadius : undefined,
      topRightRadius: isNonMixedNumber(curr.topRightRadius) ? curr.topRightRadius : undefined,
      bottomRightRadius: isNonMixedNumber(curr.bottomRightRadius) ? curr.bottomRightRadius : undefined,
      bottomLeftRadius: isNonMixedNumber(curr.bottomLeftRadius) ? curr.bottomLeftRadius : undefined,
      layoutSizingHorizontal: curr.layoutSizingHorizontal,
      layoutSizingVertical: curr.layoutSizingVertical,
      layoutGrow: isNonMixedNumber(curr.layoutGrow) ? curr.layoutGrow : undefined,
      hyperlink: serializeHyperlink(curr.hyperlink) ?? null,
      altText,
      imageSrc,
      preheader,
      role: roleValue,
      emailCategory: emailCategoryValue,
      darkModeSupport: darkMeta === 'false' ? false : darkMeta === 'true' ? true : undefined,
    };

    if (curr.type === 'TEXT') {
      const fnObj =
        curr.fontName && typeof curr.fontName === 'object'
          ? (curr.fontName as Record<string, unknown>)
          : undefined;
      const textNode: FigmaTextNode = {
        ...base,
        type: 'TEXT',
        characters: String(curr.characters ?? ''),
        fontName:
          fnObj && typeof fnObj.family === 'string'
            ? { family: fnObj.family, style: typeof fnObj.style === 'string' ? fnObj.style : undefined }
            : undefined,
        fontSize: isNonMixedNumber(curr.fontSize) ? curr.fontSize : undefined,
        fontWeight: isNonMixedNumber(curr.fontWeight) ? curr.fontWeight : undefined,
        lineHeight: serializeLineHeight(curr.lineHeight),
        letterSpacing: serializeLetterSpacing(curr.letterSpacing),
        textAlignHorizontal: curr.textAlignHorizontal,
        textDecoration:
          curr.textDecoration === 'UNDERLINE' ||
          curr.textDecoration === 'STRIKETHROUGH' ||
          curr.textDecoration === 'NONE'
            ? curr.textDecoration
            : undefined,
        textCase:
          curr.textCase === 'UPPER' ||
          curr.textCase === 'LOWER' ||
          curr.textCase === 'TITLE' ||
          curr.textCase === 'ORIGINAL'
            ? curr.textCase
            : undefined,
        styledTextSegments: serializeTextSegments(curr),
      };
      return textNode;
    }

    if (
      curr.type === 'FRAME' ||
      curr.type === 'COMPONENT' ||
      curr.type === 'INSTANCE' ||
      curr.type === 'GROUP' ||
      curr.type === 'SECTION'
    ) {
      const children = Array.isArray(curr.children)
        ? curr.children
            .map((child) => walk(child, depth + 1))
            .filter((x): x is FigmaNodeInput => x !== null)
        : [];
      const frameNode: FigmaFrameNode = {
        ...base,
        type: curr.type,
        layoutMode: curr.layoutMode ?? 'NONE',
        layoutWrap: curr.layoutWrap,
        itemSpacing: isNonMixedNumber(curr.itemSpacing) ? curr.itemSpacing : 0,
        counterAxisSpacing: isNonMixedNumber(curr.counterAxisSpacing) ? curr.counterAxisSpacing : undefined,
        paddingTop: isNonMixedNumber(curr.paddingTop) ? curr.paddingTop : 0,
        paddingRight: isNonMixedNumber(curr.paddingRight) ? curr.paddingRight : 0,
        paddingBottom: isNonMixedNumber(curr.paddingBottom) ? curr.paddingBottom : 0,
        paddingLeft: isNonMixedNumber(curr.paddingLeft) ? curr.paddingLeft : 0,
        primaryAxisAlignItems: curr.primaryAxisAlignItems,
        counterAxisAlignItems: curr.counterAxisAlignItems,
        clipsContent: curr.clipsContent,
        children,
      };
      return frameNode;
    }

    if (
      curr.type === 'RECTANGLE' ||
      curr.type === 'ELLIPSE' ||
      curr.type === 'VECTOR' ||
      curr.type === 'LINE'
    ) {
      const rectNode: FigmaRectangleNode = {
        ...base,
        type: curr.type,
      };
      return rectNode;
    }

    return null;
  };

  return walk(node, 0);
}
