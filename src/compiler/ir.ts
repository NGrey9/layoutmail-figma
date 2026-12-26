/**
 * LayoutMail — Figma SceneNode AST Input Types & Normalized Email Layout IR
 */

export interface FigmaColor {
  r: number; // 0..1
  g: number; // 0..1
  b: number; // 0..1
  a?: number; // 0..1
}

export interface FigmaGradientStop {
  position: number;
  color: FigmaColor;
}

export interface FigmaPaint {
  type: 'SOLID' | 'IMAGE' | 'GRADIENT_LINEAR' | 'GRADIENT_RADIAL' | 'GRADIENT_ANGULAR' | 'GRADIENT_DIAMOND';
  visible?: boolean;
  opacity?: number;
  color?: FigmaColor | string;
  imageHash?: string;
  imageSrc?: string;
  scaleMode?: 'FILL' | 'FIT' | 'CROP' | 'TILE';
  gradientStops?: FigmaGradientStop[];
}

export type FigmaLineHeight =
  | { unit: 'PIXELS'; value: number }
  | { unit: 'PERCENT'; value: number }
  | { unit: 'AUTO' }
  | number;

export type FigmaLetterSpacing =
  | { unit: 'PIXELS' | 'PERCENT'; value: number }
  | number;

export type FigmaHyperlink =
  | { type: 'URL' | 'NODE'; value: string }
  | string;

export interface FigmaFontName {
  family: string;
  style?: string;
}

export interface FigmaStyledTextSegment {
  characters: string;
  start?: number;
  end?: number;
  fontFamily?: string;
  fontName?: FigmaFontName;
  fontSize?: number;
  fontWeight?: number;
  textDecoration?: 'NONE' | 'UNDERLINE' | 'STRIKETHROUGH';
  fills?: FigmaPaint[];
  hyperlink?: FigmaHyperlink | null;
}

export type FigmaLayoutMode = 'NONE' | 'HORIZONTAL' | 'VERTICAL';
export type FigmaPrimaryAxisAlign = 'MIN' | 'CENTER' | 'MAX' | 'SPACE_BETWEEN';
export type FigmaCounterAxisAlign = 'MIN' | 'CENTER' | 'MAX' | 'BASELINE';
export type FigmaLayoutSizing = 'FIXED' | 'HUG' | 'FILL';
export type FigmaTextAlign = 'LEFT' | 'CENTER' | 'RIGHT' | 'JUSTIFIED';
export type FigmaTextCase = 'ORIGINAL' | 'UPPER' | 'LOWER' | 'TITLE';

export interface FigmaBaseNode {
  id: string;
  name: string;
  type: string;
  visible?: boolean;
  opacity?: number;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  fills?: FigmaPaint[];
  strokes?: FigmaPaint[];
  strokeWeight?: number;
  cornerRadius?: number;
  topLeftRadius?: number;
  topRightRadius?: number;
  bottomRightRadius?: number;
  bottomLeftRadius?: number;
  layoutSizingHorizontal?: FigmaLayoutSizing;
  layoutSizingVertical?: FigmaLayoutSizing;
  layoutGrow?: number;
  hyperlink?: FigmaHyperlink | null;
  /** Optional plugin metadata attached via Figma pluginData or test fixtures */
  altText?: string;
  imageSrc?: string;
  isTransparentPng?: boolean;
  hasDarkForeground?: boolean;
  role?: 'button' | 'divider' | 'spacer' | 'footer' | 'header' | 'card' | 'badge';
  preheader?: string;
  darkModeSupport?: boolean;
  emailCategory?: 'marketing' | 'transactional';
  lang?: string;
  dir?: 'ltr' | 'rtl';
}

export interface FigmaFrameNode extends FigmaBaseNode {
  type: 'FRAME' | 'COMPONENT' | 'INSTANCE' | 'GROUP' | 'SECTION';
  layoutMode?: FigmaLayoutMode;
  layoutWrap?: 'NO_WRAP' | 'WRAP';
  itemSpacing?: number;
  counterAxisSpacing?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  primaryAxisAlignItems?: FigmaPrimaryAxisAlign;
  counterAxisAlignItems?: FigmaCounterAxisAlign;
  clipsContent?: boolean;
  children?: FigmaNodeInput[];
}

export interface FigmaTextNode extends FigmaBaseNode {
  type: 'TEXT';
  characters: string;
  fontFamily?: string;
  fontName?: FigmaFontName;
  fontSize?: number;
  fontWeight?: number;
  lineHeight?: FigmaLineHeight;
  letterSpacing?: FigmaLetterSpacing;
  textAlignHorizontal?: FigmaTextAlign;
  textDecoration?: 'NONE' | 'UNDERLINE' | 'STRIKETHROUGH';
  textCase?: FigmaTextCase;
  styledTextSegments?: FigmaStyledTextSegment[];
}

export interface FigmaImageNode extends FigmaBaseNode {
  type: 'IMAGE';
  imageSrc?: string;
  imageHash?: string;
  altText?: string;
  naturalWidth?: number;
  naturalHeight?: number;
}

export interface FigmaRectangleNode extends FigmaBaseNode {
  type: 'RECTANGLE' | 'ELLIPSE' | 'VECTOR' | 'LINE';
  /** Optional shorthand for standalone CTA rectangle nodes */
  buttonLabel?: string;
  buttonTextColor?: FigmaColor | string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
}

export type FigmaNodeInput =
  | FigmaFrameNode
  | FigmaTextNode
  | FigmaImageNode
  | FigmaRectangleNode;

/* -------------------------------------------------------------------------- */
/*                       Normalized Email Layout IR                           */
/* -------------------------------------------------------------------------- */

export interface EmailPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface EmailBorder {
  width: number;
  color: string;
  style: 'solid' | 'dashed' | 'dotted';
}

export type EmailAlign = 'left' | 'center' | 'right';
export type EmailVAlign = 'top' | 'middle' | 'bottom';

export interface EmailTextSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  color?: string;
  fontFamily?: string;
  fontSize?: number;
  href?: string;
  originalHref?: string;
  unsafeHrefBlocked?: boolean;
}

export interface EmailTextNode {
  kind: 'text';
  id: string;
  name: string;
  text: string;
  segments?: EmailTextSegment[];
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  lineHeightPx: number;
  letterSpacingPx: number;
  color: string;
  effectiveBackgroundColor: string;
  textAlign: EmailAlign | 'justify';
  textDecoration: 'none' | 'underline' | 'line-through';
  textTransform: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  href?: string;
  originalHref?: string;
  unsafeHrefBlocked?: boolean;
  padding: EmailPadding;
  semanticTag: 'h1' | 'h2' | 'h3' | 'p';
}

export interface EmailButtonNode {
  kind: 'button';
  id: string;
  name: string;
  label: string;
  href: string;
  originalHref?: string;
  unsafeHrefBlocked?: boolean;
  widthPx: number;
  heightPx: number;
  backgroundColor: string;
  effectiveBackgroundColor: string;
  textColor: string;
  border?: EmailBorder;
  borderRadius: number;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  lineHeightPx: number;
  padding: EmailPadding;
  align: EmailAlign;
  fullWidth: boolean;
}

export interface EmailImageNode {
  kind: 'image';
  id: string;
  name: string;
  src: string;
  originalSrc?: string;
  unsafeSrcBlocked?: boolean;
  alt: string;
  widthPx: number;
  heightPx?: number;
  borderRadius: number;
  align: EmailAlign;
  href?: string;
  originalHref?: string;
  unsafeHrefBlocked?: boolean;
  isTransparentPng: boolean;
  hasDarkForeground: boolean;
  effectiveBackgroundColor: string;
  padding: EmailPadding;
}

export interface EmailDividerNode {
  kind: 'divider';
  id: string;
  name: string;
  color: string;
  thickness: number;
  widthPercent: number;
  padding: EmailPadding;
}

export interface EmailSpacerNode {
  kind: 'spacer';
  id: string;
  name: string;
  heightPx: number;
}

export interface EmailContainerNode {
  kind: 'container';
  id: string;
  name: string;
  widthPx: number;
  backgroundColor?: string;
  effectiveBackgroundColor: string;
  padding: EmailPadding;
  border?: EmailBorder;
  borderRadius: number;
  itemSpacing: number;
  align: EmailAlign;
  /** Either vertical children or an inner horizontal split (e.g. receipt label/value row) */
  layout: 'vertical' | 'horizontal';
  children: EmailBlockNode[];
  columns?: EmailColumnNode[];
}

export type EmailBlockNode =
  | EmailTextNode
  | EmailButtonNode
  | EmailImageNode
  | EmailDividerNode
  | EmailSpacerNode
  | EmailContainerNode;

export interface EmailColumnNode {
  kind: 'column';
  id: string;
  name: string;
  widthPx: number;
  widthPercent: number;
  verticalAlign: EmailVAlign;
  horizontalAlign: EmailAlign;
  backgroundColor?: string;
  effectiveBackgroundColor: string;
  padding: EmailPadding;
  border?: EmailBorder;
  borderRadius: number;
  itemSpacing: number;
  children: EmailBlockNode[];
}

export interface EmailSectionNode {
  kind: 'section';
  id: string;
  name: string;
  widthPx: number;
  backgroundColor?: string;
  effectiveBackgroundColor: string;
  padding: EmailPadding;
  border?: EmailBorder;
  borderRadius: number;
  align: EmailAlign;
  columnGap: number;
  columns: EmailColumnNode[];
}

export interface EmailDocumentStats {
  totalNodes: number;
  sectionsCount: number;
  columnsCount: number;
  buttonsCount: number;
  imagesCount: number;
  textNodesCount: number;
  linksCount: number;
}

export interface EmailDocumentIR {
  id: string;
  name: string;
  title: string;
  preheader: string;
  lang: string;
  dir: 'ltr' | 'rtl';
  widthPx: number;
  outerBackgroundColor: string;
  contentBackgroundColor: string;
  darkModeSupport: boolean;
  emailCategory: 'marketing' | 'transactional';
  detectedFonts: string[];
  sections: EmailSectionNode[];
  stats: EmailDocumentStats;
  normalizationWarnings: string[];
}

/* -------------------------------------------------------------------------- */
/*                       Linter & Compiler Contracts                          */
/* -------------------------------------------------------------------------- */

export type LintSeverity = 'error' | 'warning' | 'info' | 'pass';
export type LintCategory = 'size' | 'darkMode' | 'accessibility' | 'deliverability' | 'layout' | 'security';

export interface LintIssue {
  ruleId: string;
  severity: LintSeverity;
  category: LintCategory;
  title: string;
  message: string;
  remediation: string;
  nodeId?: string;
  nodeName?: string;
  metric?: Record<string, string | number | boolean>;
}

export interface LintMetrics {
  htmlBytes: number;
  htmlKilobytes: number;
  gmailLimitBytes: number;
  gmailWarningBytes: number;
  gmailUtilizationPercent: number;
  isGmailClipped: boolean;
  hasDarkModeMeta: boolean;
  hasUnsubscribeLink: boolean;
  hasPreheader: boolean;
  canvasWidthPx: number;
  imagesTotal: number;
  imagesMissingAlt: number;
  contrastFailuresLight: number;
  contrastFailuresDark: number;
  transparentDarkPngWarnings: number;
  unfallbackWebfonts: number;
  unsafeUrlsBlocked: number;
}

export interface LintReport {
  score: number; // 0..100
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  passed: boolean; // true when errors === 0
  summary: {
    errors: number;
    warnings: number;
    infos: number;
    passes: number;
  };
  metrics: LintMetrics;
  issues: LintIssue[];
}

export interface CompileOptions {
  title?: string;
  preheader?: string;
  lang?: string;
  dir?: 'ltr' | 'rtl';
  darkModeSupport?: boolean;
  emailCategory?: 'marketing' | 'transactional';
  minifyHtml?: boolean;
  componentName?: string;
  overrideWidthPx?: number;
  /** Disable web-safe fallback injection (used to simulate/test raw webfont lint failures) */
  disableWebfontFallbacks?: boolean;
}

export interface CompileResult {
  ir: EmailDocumentIR;
  html: string;
  htmlBytes: number;
  mjml: string;
  reactEmailTsx: string;
  lint: LintReport;
}
