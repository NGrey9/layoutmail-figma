import type {
  CompileOptions,
  EmailBlockNode,
  EmailButtonNode,
  EmailColumnNode,
  EmailContainerNode,
  EmailDividerNode,
  EmailDocumentIR,
  EmailImageNode,
  EmailSectionNode,
  EmailSpacerNode,
  EmailTextNode,
} from './ir.js';
import {
  formatJsxText,
  formatPaddingCss,
  resolveFontStack,
  sanitizeCssValue,
  toPascalCaseIdentifier,
} from './utils.js';

type ReactEmailComponentName =
  | 'Html'
  | 'Head'
  | 'Preview'
  | 'Body'
  | 'Container'
  | 'Section'
  | 'Row'
  | 'Column'
  | 'Heading'
  | 'Text'
  | 'Button'
  | 'Img'
  | 'Hr'
  | 'Link';

interface RenderCtx {
  used: Set<ReactEmailComponentName>;
  disableWebfontFallbacks: boolean;
}

function styleObjLiteral(props: Record<string, string | number | undefined>): string {
  const entries = Object.entries(props).filter(([, v]) => v !== undefined && v !== '');
  if (entries.length === 0) return '{}';
  const body = entries.map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ');
  return `{ ${body} }`;
}

function renderJsxTextChildren(node: EmailTextNode, ctx: RenderCtx): string {
  if (node.segments && node.segments.length > 0) {
    return node.segments
      .map((seg) => {
        const textExpr = formatJsxText(seg.text);
        const segStyle: Record<string, string | number | undefined> = {};
        if (seg.color) segStyle.color = sanitizeCssValue(seg.color);
        if (seg.bold) segStyle.fontWeight = 700;
        if (seg.italic) segStyle.fontStyle = 'italic';
        if (seg.underline && seg.strikethrough) segStyle.textDecoration = 'underline line-through';
        else if (seg.underline) segStyle.textDecoration = 'underline';
        else if (seg.strikethrough) segStyle.textDecoration = 'line-through';
        if (seg.fontSize) segStyle.fontSize = `${seg.fontSize}px`;
        if (seg.fontFamily) {
          segStyle.fontFamily = resolveFontStack(seg.fontFamily, ctx.disableWebfontFallbacks).cssStack;
        }
        if (seg.href) {
          ctx.used.add('Link');
          if (!segStyle.color) segStyle.color = sanitizeCssValue(node.color);
          return `<Link href={${JSON.stringify(seg.href)}} style={${styleObjLiteral(segStyle)}}>${textExpr}</Link>`;
        }
        if (Object.keys(segStyle).length > 0) {
          return `<span style={${styleObjLiteral(segStyle)}}>${textExpr}</span>`;
        }
        return textExpr;
      })
      .join('');
  }

  const textExpr = formatJsxText(node.text);
  if (node.href) {
    ctx.used.add('Link');
    return `<Link href={${JSON.stringify(node.href)}} style={${styleObjLiteral({
      color: sanitizeCssValue(node.color),
      textDecoration: node.textDecoration === 'none' ? 'underline' : node.textDecoration,
    })}}>${textExpr}</Link>`;
  }
  return textExpr;
}

function renderTsxText(node: EmailTextNode, indent: string, marginBottom: number, ctx: RenderCtx): string {
  const font = resolveFontStack(node.fontFamily, ctx.disableWebfontFallbacks);
  const style: Record<string, string | number | undefined> = {
    margin: marginBottom > 0 ? `0 0 ${marginBottom}px 0` : '0',
    fontFamily: font.cssStack,
    fontSize: `${node.fontSize}px`,
    fontWeight: node.fontWeight,
    fontStyle: node.fontStyle !== 'normal' ? node.fontStyle : undefined,
    lineHeight: `${node.lineHeightPx}px`,
    letterSpacing: node.letterSpacingPx !== 0 ? `${node.letterSpacingPx}px` : undefined,
    color: sanitizeCssValue(node.color),
    textAlign: node.textAlign,
    textDecoration: node.textDecoration !== 'none' ? node.textDecoration : undefined,
    textTransform: node.textTransform !== 'none' ? node.textTransform : undefined,
  };
  const padCss = formatPaddingCss(node.padding);
  if (padCss !== '0px') style.padding = padCss;

  const content = renderJsxTextChildren(node, ctx);
  if (node.semanticTag === 'h1' || node.semanticTag === 'h2' || node.semanticTag === 'h3') {
    ctx.used.add('Heading');
    return `${indent}<Heading as={${JSON.stringify(node.semanticTag)}} style={${styleObjLiteral(style)}}>${content}</Heading>`;
  }

  ctx.used.add('Text');
  return `${indent}<Text style={${styleObjLiteral(style)}}>${content}</Text>`;
}

function renderTsxButton(node: EmailButtonNode, indent: string, marginBottom: number, ctx: RenderCtx): string {
  ctx.used.add('Button');
  const font = resolveFontStack(node.fontFamily, ctx.disableWebfontFallbacks);
  const style: Record<string, string | number | undefined> = {
    backgroundColor: sanitizeCssValue(node.backgroundColor),
    color: sanitizeCssValue(node.textColor),
    borderRadius: `${node.borderRadius}px`,
    border: node.border ? `${node.border.width}px ${node.border.style} ${sanitizeCssValue(node.border.color)}` : undefined,
    fontFamily: font.cssStack,
    fontSize: `${node.fontSize}px`,
    fontWeight: node.fontWeight,
    lineHeight: `${node.lineHeightPx}px`,
    padding: formatPaddingCss(node.padding),
    textAlign: 'center',
    textDecoration: 'none',
    display: node.fullWidth ? 'block' : 'inline-block',
    width: node.fullWidth ? '100%' : undefined,
    boxSizing: node.fullWidth ? 'border-box' : undefined,
  };

  const wrapStyle = styleObjLiteral({
    textAlign: node.align,
    marginBottom: marginBottom > 0 ? `${marginBottom}px` : undefined,
  });

  return [
    `${indent}<div style={${wrapStyle}}>`,
    `${indent}  <Button href={${JSON.stringify(node.href)}} style={${styleObjLiteral(style)}}>${formatJsxText(node.label)}</Button>`,
    `${indent}</div>`,
  ].join('\n');
}

function renderTsxImage(node: EmailImageNode, indent: string, marginBottom: number, ctx: RenderCtx): string {
  ctx.used.add('Img');
  const imgStyle: Record<string, string | number | undefined> = {
    display: 'block',
    maxWidth: '100%',
    height: 'auto',
    borderRadius: node.borderRadius > 0 ? `${node.borderRadius}px` : undefined,
    margin: node.align === 'center' ? '0 auto' : node.align === 'right' ? '0 0 0 auto' : '0',
    marginBottom: marginBottom > 0 ? `${marginBottom}px` : undefined,
  };

  const heightProp = node.heightPx ? ` height={${node.heightPx}}` : '';
  const imgTag = `<Img src={${JSON.stringify(node.src)}} alt={${JSON.stringify(node.alt)}} width={${node.widthPx}}${heightProp} style={${styleObjLiteral(imgStyle)}} />`;

  if (node.href) {
    ctx.used.add('Link');
    return `${indent}<Link href={${JSON.stringify(node.href)}}>${imgTag}</Link>`;
  }
  return `${indent}${imgTag}`;
}

function renderTsxDivider(node: EmailDividerNode, indent: string, marginBottom: number, ctx: RenderCtx): string {
  ctx.used.add('Hr');
  const style = styleObjLiteral({
    borderColor: sanitizeCssValue(node.color),
    borderTopWidth: `${node.thickness}px`,
    margin: `${node.padding.top}px 0 ${node.padding.bottom + marginBottom}px 0`,
  });
  return `${indent}<Hr style={${style}} />`;
}

function renderTsxSpacer(node: EmailSpacerNode, indent: string): string {
  return `${indent}<div style={{ height: ${JSON.stringify(`${node.heightPx}px`)} }} />`;
}

function renderTsxContainer(node: EmailContainerNode, indent: string, marginBottom: number, ctx: RenderCtx): string {
  ctx.used.add('Section');
  const style: Record<string, string | number | undefined> = {
    backgroundColor: node.backgroundColor ? sanitizeCssValue(node.backgroundColor) : undefined,
    border: node.border ? `${node.border.width}px ${node.border.style} ${sanitizeCssValue(node.border.color)}` : undefined,
    borderRadius: node.borderRadius > 0 ? `${node.borderRadius}px` : undefined,
    padding: formatPaddingCss(node.padding),
    marginBottom: marginBottom > 0 ? `${marginBottom}px` : undefined,
  };

  if (node.layout === 'horizontal' && node.columns && node.columns.length >= 2) {
    ctx.used.add('Row');
    ctx.used.add('Column');
    const cols = node.columns
      .map((c) => renderTsxColumn(c, `${indent}    `, true, ctx))
      .join('\n');
    return [
      `${indent}<Section style={${styleObjLiteral(style)}}>`,
      `${indent}  <Row>`,
      cols,
      `${indent}  </Row>`,
      `${indent}</Section>`,
    ].join('\n');
  }

  const children = renderTsxBlocks(node.children, node.itemSpacing, `${indent}  `, ctx);
  return [
    `${indent}<Section style={${styleObjLiteral(style)}}>`,
    ...(children ? [children] : []),
    `${indent}</Section>`,
  ].join('\n');
}

function renderTsxBlocks(
  blocks: EmailBlockNode[],
  itemSpacing: number,
  indent: string,
  ctx: RenderCtx
): string {
  return blocks
    .map((block, idx) => {
      const isLast = idx === blocks.length - 1;
      const gap = !isLast && block.kind !== 'spacer' ? itemSpacing : 0;
      switch (block.kind) {
        case 'text':
          return renderTsxText(block, indent, gap, ctx);
        case 'button':
          return renderTsxButton(block, indent, gap, ctx);
        case 'image':
          return renderTsxImage(block, indent, gap, ctx);
        case 'divider':
          return renderTsxDivider(block, indent, gap, ctx);
        case 'spacer':
          return renderTsxSpacer(block, indent);
        case 'container':
          return renderTsxContainer(block, indent, gap, ctx);
      }
    })
    .join('\n');
}

function renderTsxColumn(col: EmailColumnNode, indent: string, isMultiCol: boolean, ctx: RenderCtx): string {
  ctx.used.add('Column');
  const style: Record<string, string | number | undefined> = {
    width: isMultiCol ? `${col.widthPercent}%` : '100%',
    verticalAlign: col.verticalAlign,
    textAlign: col.horizontalAlign,
    backgroundColor: col.backgroundColor ? sanitizeCssValue(col.backgroundColor) : undefined,
    border: col.border ? `${col.border.width}px ${col.border.style} ${sanitizeCssValue(col.border.color)}` : undefined,
    borderRadius: col.borderRadius > 0 ? `${col.borderRadius}px` : undefined,
    padding: formatPaddingCss(col.padding),
  };
  const inner = renderTsxBlocks(col.children, col.itemSpacing, `${indent}  `, ctx);
  return [
    `${indent}<Column style={${styleObjLiteral(style)}}>`,
    ...(inner ? [inner] : []),
    `${indent}</Column>`,
  ].join('\n');
}

function renderTsxSection(section: EmailSectionNode, indent: string, ctx: RenderCtx): string {
  ctx.used.add('Section');
  const style: Record<string, string | number | undefined> = {
    backgroundColor: section.backgroundColor ? sanitizeCssValue(section.backgroundColor) : undefined,
    border: section.border ? `${section.border.width}px ${section.border.style} ${sanitizeCssValue(section.border.color)}` : undefined,
    borderRadius: section.borderRadius > 0 ? `${section.borderRadius}px` : undefined,
    padding: formatPaddingCss(section.padding),
    textAlign: section.align,
  };

  if (section.columns.length > 1) {
    ctx.used.add('Row');
    const cols = section.columns.map((c) => renderTsxColumn(c, `${indent}    `, true, ctx)).join('\n');
    return [
      `${indent}<Section style={${styleObjLiteral(style)}}>`,
      `${indent}  <Row>`,
      cols,
      `${indent}  </Row>`,
      `${indent}</Section>`,
    ].join('\n');
  }

  const col = section.columns[0];
  const inner = col ? renderTsxBlocks(col.children, col.itemSpacing, `${indent}  `, ctx) : '';
  return [
    `${indent}<Section style={${styleObjLiteral(style)}}>`,
    ...(inner ? [inner] : []),
    `${indent}</Section>`,
  ].join('\n');
}

const RESERVED_COMPONENT_NAMES = new Set<string>([
  'React',
  'Html',
  'Head',
  'Preview',
  'Body',
  'Container',
  'Section',
  'Row',
  'Column',
  'Heading',
  'Text',
  'Button',
  'Img',
  'Hr',
  'Link',
  'Font',
  'Markdown',
  'CodeBlock',
  'CodeInline',
  'Tailwind',
  'Props',
  'Default',
  'Function',
  'Object',
  'Array',
  'String',
  'Number',
  'Boolean',
  'Symbol',
  'Error',
  'Promise',
  'Map',
  'Set',
  'Date',
  'Math',
  'JSON',
]);

/**
 * Compiles normalized `EmailDocumentIR` into clean, syntax-verified React Email TSX (`@react-email/components`).
 */
export function compileIrToReactEmail(ir: EmailDocumentIR, options: CompileOptions = {}): string {
  const ctx: RenderCtx = {
    used: new Set<ReactEmailComponentName>(['Html', 'Head', 'Body', 'Container']),
    disableWebfontFallbacks: options.disableWebfontFallbacks === true,
  };

  if (ir.preheader) {
    ctx.used.add('Preview');
  }

  const sectionsCode = ir.sections.map((s) => renderTsxSection(s, '          ', ctx)).join('\n');

  let componentName = toPascalCaseIdentifier(options.componentName ?? ir.name ?? 'LayoutMailEmail');
  if (
    RESERVED_COMPONENT_NAMES.has(componentName) ||
    ctx.used.has(componentName as ReactEmailComponentName)
  ) {
    componentName = `${componentName}Email`;
  }

  const importOrder: ReactEmailComponentName[] = [
    'Body',
    'Button',
    'Column',
    'Container',
    'Head',
    'Heading',
    'Hr',
    'Html',
    'Img',
    'Link',
    'Preview',
    'Row',
    'Section',
    'Text',
  ];
  const imports = importOrder.filter((name) => ctx.used.has(name));

  const bodyStyle = styleObjLiteral({
    backgroundColor: sanitizeCssValue(ir.outerBackgroundColor),
    margin: '0',
    padding: '16px 8px',
  });
  const containerStyle = styleObjLiteral({
    backgroundColor: sanitizeCssValue(ir.contentBackgroundColor),
    maxWidth: `${ir.widthPx}px`,
    width: '100%',
    margin: '0 auto',
  });

  const headChildren: string[] = [
    `        <title>{title}</title>`,
  ];
  if (ir.darkModeSupport) {
    headChildren.push(
      `        <meta name="color-scheme" content="light dark" />`,
      `        <meta name="supported-color-schemes" content="light dark" />`
    );
  }

  const lines: string[] = [
    `import * as React from 'react';`,
    `import {`,
    ...imports.map((name) => `  ${name},`),
    `} from '@react-email/components';`,
    ``,
    `export interface ${componentName}Props {`,
    `  title?: string;`,
    `  previewText?: string;`,
    `}`,
    ``,
    `export function ${componentName}({`,
    `  title = ${JSON.stringify(ir.title)},`,
    `  previewText = ${JSON.stringify(ir.preheader)},`,
    `}: ${componentName}Props = {}): React.ReactElement {`,
    `  return (`,
    `    <Html lang={${JSON.stringify(ir.lang || 'en')}} dir={${JSON.stringify(ir.dir === 'rtl' ? 'rtl' : 'ltr')}}>`,
    `      <Head>`,
    ...headChildren,
    `      </Head>`,
  ];

  if (ir.preheader) {
    lines.push(`      {previewText ? <Preview>{previewText}</Preview> : null}`);
  }

  lines.push(
    `      <Body style={${bodyStyle}}>`,
    `        <Container style={${containerStyle}}>`,
    ...(sectionsCode ? [sectionsCode] : []),
    `        </Container>`,
    `      </Body>`,
    `    </Html>`,
    `  );`,
    `}`,
    ``,
    `export default ${componentName};`,
    ``
  );

  return lines.join('\n');
}
