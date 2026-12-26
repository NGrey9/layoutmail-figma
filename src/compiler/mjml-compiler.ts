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
  escapeHtml,
  escapeStyleAttr,
  escapeXml,
  formatPaddingCss,
  resolveFontStack,
  sanitizeCssValue,
} from './utils.js';

function attrs(map: Record<string, string | number | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(map)) {
    if (v === undefined || v === '') continue;
    parts.push(`${k}="${escapeXml(String(v))}"`);
  }
  return parts.length > 0 ? ' ' + parts.join(' ') : '';
}

function renderMjmlTextInner(node: EmailTextNode, disableWebfontFallbacks: boolean): string {
  if (node.segments && node.segments.length > 0) {
    return node.segments
      .map((seg) => {
        const txt = escapeHtml(seg.text).replace(/\r?\n/g, '<br />');
        const styles: string[] = [];
        if (seg.color) styles.push(`color:${sanitizeCssValue(seg.color)}`);
        if (seg.bold) styles.push('font-weight:700');
        if (seg.italic) styles.push('font-style:italic');
        if (seg.underline) styles.push('text-decoration:underline');
        if (seg.strikethrough) styles.push('text-decoration:line-through');
        if (seg.fontSize) styles.push(`font-size:${seg.fontSize}px`);
        if (seg.fontFamily) {
          styles.push(`font-family:${resolveFontStack(seg.fontFamily, disableWebfontFallbacks).cssStack}`);
        }
        if (seg.href) {
          const linkStyle = styles.join(';') || `color:${sanitizeCssValue(node.color)}`;
          return `<a href="${escapeXml(seg.href)}" style="${escapeStyleAttr(linkStyle)}">${txt}</a>`;
        }
        return styles.length > 0 ? `<span style="${escapeStyleAttr(styles.join(';'))}">${txt}</span>` : txt;
      })
      .join('');
  }

  const txt = escapeHtml(node.text).replace(/\r?\n/g, '<br />');
  if (node.href) {
    const linkStyle = `color:${sanitizeCssValue(node.color)};text-decoration:underline;`;
    return `<a href="${escapeXml(node.href)}" style="${escapeStyleAttr(linkStyle)}">${txt}</a>`;
  }
  return txt;
}

function renderMjmlText(node: EmailTextNode, indent: string, paddingBottom: number, disableWebfontFallbacks: boolean): string {
  const font = resolveFontStack(node.fontFamily, disableWebfontFallbacks);
  const pad = formatPaddingCss({
    top: node.padding.top,
    right: node.padding.right,
    bottom: node.padding.bottom + paddingBottom,
    left: node.padding.left,
  });
  const a = attrs({
    align: node.textAlign,
    color: sanitizeCssValue(node.color),
    'font-family': font.cssStack,
    'font-size': `${node.fontSize}px`,
    'font-weight': String(node.fontWeight),
    'font-style': node.fontStyle !== 'normal' ? node.fontStyle : undefined,
    'line-height': `${node.lineHeightPx}px`,
    'letter-spacing': node.letterSpacingPx !== 0 ? `${node.letterSpacingPx}px` : undefined,
    'text-decoration': node.textDecoration !== 'none' ? node.textDecoration : undefined,
    'text-transform': node.textTransform !== 'none' ? node.textTransform : undefined,
    padding: pad,
  });
  return `${indent}<mj-text${a}>${renderMjmlTextInner(node, disableWebfontFallbacks)}</mj-text>`;
}

function renderMjmlButton(node: EmailButtonNode, indent: string, paddingBottom: number, disableWebfontFallbacks: boolean): string {
  const font = resolveFontStack(node.fontFamily, disableWebfontFallbacks);
  const a = attrs({
    href: node.href,
    align: node.align,
    'background-color': sanitizeCssValue(node.backgroundColor),
    color: sanitizeCssValue(node.textColor),
    'border-radius': `${node.borderRadius}px`,
    border: node.border ? `${node.border.width}px ${node.border.style} ${sanitizeCssValue(node.border.color)}` : undefined,
    'font-family': font.cssStack,
    'font-size': `${node.fontSize}px`,
    'font-weight': String(node.fontWeight),
    'line-height': `${node.lineHeightPx}px`,
    'inner-padding': formatPaddingCss(node.padding),
    padding: paddingBottom > 0 ? `0px 0px ${paddingBottom}px 0px` : '0px',
    width: node.fullWidth ? '100%' : `${node.widthPx}px`,
  });
  return `${indent}<mj-button${a}>${escapeXml(node.label)}</mj-button>`;
}

function renderMjmlImage(node: EmailImageNode, indent: string, paddingBottom: number): string {
  const a = attrs({
    src: node.src,
    alt: node.alt,
    href: node.href,
    align: node.align,
    width: `${node.widthPx}px`,
    'border-radius': node.borderRadius > 0 ? `${node.borderRadius}px` : undefined,
    padding: formatPaddingCss({
      top: node.padding.top,
      right: node.padding.right,
      bottom: node.padding.bottom + paddingBottom,
      left: node.padding.left,
    }),
  });
  return `${indent}<mj-image${a} />`;
}

function renderMjmlDivider(node: EmailDividerNode, indent: string, paddingBottom: number): string {
  const a = attrs({
    'border-color': sanitizeCssValue(node.color),
    'border-width': `${node.thickness}px`,
    width: `${node.widthPercent}%`,
    padding: formatPaddingCss({
      top: node.padding.top,
      right: node.padding.right,
      bottom: node.padding.bottom + paddingBottom,
      left: node.padding.left,
    }),
  });
  return `${indent}<mj-divider${a} />`;
}

function renderMjmlSpacer(node: EmailSpacerNode, indent: string): string {
  return `${indent}<mj-spacer height="${node.heightPx}px" />`;
}

/**
 * Renders an inline HTML cell content for nested MJML `<mj-table>` (MJML does not permit nested `<mj-section>` inside `<mj-column>`).
 */
function renderInlineHtmlForMjTable(blocks: EmailBlockNode[], disableWebfontFallbacks: boolean): string {
  return blocks
    .map((b) => {
      if (b.kind === 'text') {
        const font = resolveFontStack(b.fontFamily, disableWebfontFallbacks);
        const divStyle = `font-family:${font.cssStack};font-size:${b.fontSize}px;font-weight:${b.fontWeight};line-height:${b.lineHeightPx}px;color:${sanitizeCssValue(b.color)};text-align:${b.textAlign};`;
        return `<div style="${escapeStyleAttr(divStyle)}">${renderMjmlTextInner(b, disableWebfontFallbacks)}</div>`;
      }
      if (b.kind === 'button') {
        const font = resolveFontStack(b.fontFamily, disableWebfontFallbacks);
        const btnStyle = `display:inline-block;background-color:${sanitizeCssValue(b.backgroundColor)};color:${sanitizeCssValue(b.textColor)};border-radius:${b.borderRadius}px;padding:${formatPaddingCss(b.padding)};font-family:${font.cssStack};font-size:${b.fontSize}px;font-weight:${b.fontWeight};text-decoration:none;`;
        return `<a href="${escapeXml(b.href)}" style="${escapeStyleAttr(btnStyle)}">${escapeXml(b.label)}</a>`;
      }
      if (b.kind === 'image') {
        return `<img src="${escapeXml(b.src)}" alt="${escapeXml(b.alt)}" width="${b.widthPx}" style="display:block;max-width:100%;height:auto;border:0;" />`;
      }
      if (b.kind === 'divider') {
        return `<div style="${escapeStyleAttr(`border-top:${b.thickness}px solid ${sanitizeCssValue(b.color)};margin:8px 0;`)}"></div>`;
      }
      if (b.kind === 'spacer') {
        return `<div style="height:${b.heightPx}px;line-height:${b.heightPx}px;">&nbsp;</div>`;
      }
      if (b.kind === 'container') {
        const styleParts = [`padding:${formatPaddingCss(b.padding)}`];
        if (b.backgroundColor) styleParts.push(`background-color:${sanitizeCssValue(b.backgroundColor)}`);
        if (b.border) styleParts.push(`border:${b.border.width}px ${b.border.style} ${sanitizeCssValue(b.border.color)}`);
        if (b.borderRadius > 0) styleParts.push(`border-radius:${b.borderRadius}px`);
        const safeBoxStyle = escapeStyleAttr(styleParts.join(';'));
        if (b.layout === 'horizontal' && b.columns) {
          const tds = b.columns
            .map((c) => `<td align="${c.horizontalAlign}" valign="${c.verticalAlign}" style="padding:2px 0;">${renderInlineHtmlForMjTable(c.children, disableWebfontFallbacks)}</td>`)
            .join('');
          return `<div style="${safeBoxStyle}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${tds}</tr></table></div>`;
        }
        return `<div style="${safeBoxStyle}">${renderInlineHtmlForMjTable(b.children, disableWebfontFallbacks)}</div>`;
      }
      return '';
    })
    .join('');
}

function renderMjmlContainer(
  node: EmailContainerNode,
  indent: string,
  paddingBottom: number,
  disableWebfontFallbacks: boolean
): string {
  const pad = paddingBottom > 0 ? `0px 0px ${paddingBottom}px 0px` : '0px';
  const boxStyleParts = [`padding:${formatPaddingCss(node.padding)}`];
  if (node.backgroundColor) boxStyleParts.push(`background-color:${sanitizeCssValue(node.backgroundColor)}`);
  if (node.border) boxStyleParts.push(`border:${node.border.width}px ${node.border.style} ${sanitizeCssValue(node.border.color)}`);
  if (node.borderRadius > 0) boxStyleParts.push(`border-radius:${node.borderRadius}px`);

  if (node.layout === 'horizontal' && node.columns && node.columns.length >= 2) {
    const cells = node.columns
      .map((col) => {
        const inner = renderInlineHtmlForMjTable(col.children, disableWebfontFallbacks);
        return `          <td align="${col.horizontalAlign}" valign="${col.verticalAlign}" style="padding:2px 4px;">${inner}</td>`;
      })
      .join('\n');
    return [
      `${indent}<mj-table padding="${pad}" cellpadding="0" cellspacing="0" width="100%">`,
      `${indent}  <tr>`,
      `${indent}    <td style="${escapeXml(boxStyleParts.join(';'))}">`,
      `${indent}      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">`,
      `${indent}        <tr>`,
      cells,
      `${indent}        </tr>`,
      `${indent}      </table>`,
      `${indent}    </td>`,
      `${indent}  </tr>`,
      `${indent}</mj-table>`,
    ].join('\n');
  }

  // Vertical nested card
  const innerHtml = renderInlineHtmlForMjTable(node.children, disableWebfontFallbacks);
  return [
    `${indent}<mj-table padding="${pad}" cellpadding="0" cellspacing="0" width="100%">`,
    `${indent}  <tr>`,
    `${indent}    <td style="${escapeXml(boxStyleParts.join(';'))}">${innerHtml}</td>`,
    `${indent}  </tr>`,
    `${indent}</mj-table>`,
  ].join('\n');
}

function renderMjmlBlocks(
  blocks: EmailBlockNode[],
  itemSpacing: number,
  indent: string,
  disableWebfontFallbacks: boolean
): string {
  return blocks
    .map((block, idx) => {
      const isLast = idx === blocks.length - 1;
      const gap = !isLast && block.kind !== 'spacer' ? itemSpacing : 0;
      switch (block.kind) {
        case 'text':
          return renderMjmlText(block, indent, gap, disableWebfontFallbacks);
        case 'button':
          return renderMjmlButton(block, indent, gap, disableWebfontFallbacks);
        case 'image':
          return renderMjmlImage(block, indent, gap);
        case 'divider':
          return renderMjmlDivider(block, indent, gap);
        case 'spacer':
          return renderMjmlSpacer(block, indent);
        case 'container':
          return renderMjmlContainer(block, indent, gap, disableWebfontFallbacks);
      }
    })
    .join('\n');
}

function renderMjmlColumn(col: EmailColumnNode, isMultiCol: boolean, disableWebfontFallbacks: boolean): string {
  const a = attrs({
    width: isMultiCol ? `${col.widthPercent}%` : '100%',
    'vertical-align': col.verticalAlign,
    'background-color': col.backgroundColor ? sanitizeCssValue(col.backgroundColor) : undefined,
    border: col.border ? `${col.border.width}px ${col.border.style} ${sanitizeCssValue(col.border.color)}` : undefined,
    'border-radius': col.borderRadius > 0 ? `${col.borderRadius}px` : undefined,
    padding: formatPaddingCss(col.padding),
  });
  const body = renderMjmlBlocks(col.children, col.itemSpacing, '        ', disableWebfontFallbacks);
  return [
    `      <mj-column${a}>`,
    ...(body ? [body] : []),
    `      </mj-column>`,
  ].join('\n');
}

function renderMjmlSection(section: EmailSectionNode, disableWebfontFallbacks: boolean): string {
  const isMultiCol = section.columns.length > 1;
  const a = attrs({
    'background-color': section.backgroundColor ? sanitizeCssValue(section.backgroundColor) : undefined,
    border: section.border ? `${section.border.width}px ${section.border.style} ${sanitizeCssValue(section.border.color)}` : undefined,
    'border-radius': section.borderRadius > 0 ? `${section.borderRadius}px` : undefined,
    padding: formatPaddingCss(section.padding),
    'text-align': section.align,
  });
  const cols = section.columns.map((c) => renderMjmlColumn(c, isMultiCol, disableWebfontFallbacks)).join('\n');
  return [
    `    <mj-section${a}>`,
    cols,
    `    </mj-section>`,
  ].join('\n');
}

/**
 * Compiles normalized `EmailDocumentIR` into clean, valid MJML 4 markup.
 */
export function compileIrToMjml(ir: EmailDocumentIR, options: CompileOptions = {}): string {
  const disableWebfontFallbacks = options.disableWebfontFallbacks === true;
  const defaultFont = resolveFontStack(ir.detectedFonts[0] ?? 'Arial', disableWebfontFallbacks);

  const headLines: string[] = [
    `  <mj-head>`,
    `    <mj-title>${escapeXml(ir.title)}</mj-title>`,
  ];
  if (ir.preheader) {
    headLines.push(`    <mj-preview>${escapeXml(ir.preheader)}</mj-preview>`);
  }
  headLines.push(
    `    <mj-attributes>`,
    `      <mj-all font-family="${escapeXml(defaultFont.cssStack)}" />`,
    `      <mj-section background-color="${sanitizeCssValue(ir.contentBackgroundColor)}" />`,
    `    </mj-attributes>`
  );
  if (ir.darkModeSupport) {
    headLines.push(
      `    <mj-raw>`,
      `      <meta name="color-scheme" content="light dark" />`,
      `      <meta name="supported-color-schemes" content="light dark" />`,
      `    </mj-raw>`,
      `    <mj-style>`,
      `      :root { color-scheme: light dark; supported-color-schemes: light dark; }`,
      `    </mj-style>`
    );
  }
  headLines.push(`  </mj-head>`);

  const sections = ir.sections.map((s) => renderMjmlSection(s, disableWebfontFallbacks)).join('\n');

  return [
    `<mjml lang="${escapeXml(ir.lang || 'en')}">`,
    headLines.join('\n'),
    `  <mj-body background-color="${sanitizeCssValue(ir.outerBackgroundColor)}" width="${ir.widthPx}px">`,
    sections,
    `  </mj-body>`,
    `</mjml>`,
  ].join('\n');
}
