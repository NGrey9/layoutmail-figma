import type {
  CompileOptions,
  EmailBlockNode,
  EmailBorder,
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
  formatPaddingCss,
  resolveFontStack,
  sanitizeCssValue,
} from './utils.js';

function borderToCss(border: EmailBorder | undefined): string {
  if (!border) return '';
  return `${border.width}px ${border.style} ${sanitizeCssValue(border.color)}`;
}

function renderTextContent(node: EmailTextNode, disableWebfontFallbacks: boolean): string {
  if (node.segments && node.segments.length > 0) {
    return node.segments
      .map((seg) => {
        const escapedText = escapeHtml(seg.text).replace(/\r?\n/g, '<br />');
        const styles: string[] = [];
        if (seg.color) styles.push(`color:${sanitizeCssValue(seg.color)}`);
        if (seg.bold) styles.push('font-weight:700');
        if (seg.italic) styles.push('font-style:italic');
        if (seg.underline && seg.strikethrough) styles.push('text-decoration:underline line-through');
        else if (seg.underline) styles.push('text-decoration:underline');
        else if (seg.strikethrough) styles.push('text-decoration:line-through');
        if (seg.fontSize) styles.push(`font-size:${seg.fontSize}px`);
        if (seg.fontFamily) {
          const stack = resolveFontStack(seg.fontFamily, disableWebfontFallbacks);
          styles.push(`font-family:${stack.cssStack}`);
        }
        if (seg.href) {
          const linkStyle = styles.length > 0 ? styles.join(';') : `color:${sanitizeCssValue(node.color)};text-decoration:underline`;
          return `<a href="${escapeHtml(seg.href)}" target="_blank" rel="noopener noreferrer" style="${escapeStyleAttr(linkStyle)}">${escapedText}</a>`;
        }
        if (styles.length > 0) {
          return `<span style="${escapeStyleAttr(styles.join(';'))}">${escapedText}</span>`;
        }
        return escapedText;
      })
      .join('');
  }

  const escaped = escapeHtml(node.text).replace(/\r?\n/g, '<br />');
  if (node.href) {
    const linkStyle = `color:${sanitizeCssValue(node.color)};text-decoration:${node.textDecoration === 'none' ? 'underline' : node.textDecoration};`;
    return `<a href="${escapeHtml(node.href)}" target="_blank" rel="noopener noreferrer" style="${escapeStyleAttr(linkStyle)}">${escaped}</a>`;
  }
  return escaped;
}

function renderTextBlock(node: EmailTextNode, disableWebfontFallbacks: boolean): string {
  const font = resolveFontStack(node.fontFamily, disableWebfontFallbacks);
  const styles = [
    'margin:0',
    `font-family:${font.cssStack}`,
    `font-size:${node.fontSize}px`,
    `font-weight:${node.fontWeight}`,
    `font-style:${node.fontStyle}`,
    `line-height:${node.lineHeightPx}px`,
    'mso-line-height-rule:exactly',
    `color:${sanitizeCssValue(node.color)}`,
    `text-align:${node.textAlign}`,
  ];
  if (node.letterSpacingPx !== 0) {
    styles.push(`letter-spacing:${node.letterSpacingPx}px`);
  }
  if (node.textDecoration !== 'none') {
    styles.push(`text-decoration:${node.textDecoration}`);
  }
  if (node.textTransform !== 'none') {
    styles.push(`text-transform:${node.textTransform}`);
  }

  const padCss = formatPaddingCss(node.padding);
  const tdStyle = padCss !== '0px'
    ? `padding:${padCss};mso-line-height-rule:exactly;`
    : 'mso-line-height-rule:exactly;';

  const tag = node.semanticTag;
  const inner = renderTextContent(node, disableWebfontFallbacks);

  return [
    `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">`,
    `  <tr>`,
    `    <td align="${node.textAlign === 'justify' ? 'left' : node.textAlign}" style="${escapeStyleAttr(tdStyle)}">`,
    `      <${tag} style="${escapeStyleAttr(styles.join(';') + ';')}">${inner}</${tag}>`,
    `    </td>`,
    `  </tr>`,
    `</table>`,
  ].join('\n');
}

/**
 * Bulletproof CTA Button with Outlook Desktop VML `<v:roundrect>` fallback.
 */
function renderButtonBlock(node: EmailButtonNode, disableWebfontFallbacks: boolean): string {
  const font = resolveFontStack(node.fontFamily, disableWebfontFallbacks);
  const safeHref = escapeHtml(node.href);
  const safeLabel = escapeHtml(node.label);
  const bgColor = sanitizeCssValue(node.backgroundColor);
  const textColor = sanitizeCssValue(node.textColor);
  const strokeColor = node.border ? sanitizeCssValue(node.border.color) : bgColor;
  const strokeWeight = node.border ? `${node.border.width}px` : '1px';
  const strokeAttr = node.border
    ? `stroke="t" strokecolor="${escapeHtml(strokeColor)}" strokeweight="${escapeHtml(strokeWeight)}"`
    : `stroke="f"`;
  const arcsize = node.heightPx > 0
    ? Math.min(50, Math.max(0, Math.round((node.borderRadius / node.heightPx) * 100)))
    : 0;

  const anchorStyles = [
    `background-color:${bgColor}`,
    `border-radius:${node.borderRadius}px`,
    `color:${textColor}`,
    'display:inline-block',
    `font-family:${font.cssStack}`,
    `font-size:${node.fontSize}px`,
    `font-weight:${node.fontWeight}`,
    `line-height:${node.lineHeightPx}px`,
    'mso-line-height-rule:exactly',
    'text-align:center',
    'text-decoration:none',
    `padding:${formatPaddingCss(node.padding)}`,
    '-webkit-text-size-adjust:none',
    'mso-hide:all',
  ];
  if (node.border) {
    anchorStyles.push(`border:${borderToCss(node.border)}`);
  }
  if (node.fullWidth) {
    anchorStyles.push('width:100%', 'box-sizing:border-box');
  }

  const vmlRectStyle = `height:${node.heightPx}px;v-text-anchor:middle;width:${node.widthPx}px;`;
  const vmlCenterStyle = `color:${textColor};font-family:${font.outlookSafeStack};font-size:${node.fontSize}px;font-weight:${node.fontWeight >= 600 ? 'bold' : 'normal'};`;

  return [
    `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="${node.fullWidth ? '100%' : 'auto'}" align="${node.align}" style="${escapeStyleAttr(`border-collapse:separate;margin:${node.align === 'center' ? '0 auto' : node.align === 'right' ? '0 0 0 auto' : '0'};`)}">`,
    `  <tr>`,
    `    <td align="${node.align}" style="border-radius:${node.borderRadius}px;">`,
    `      <!--[if mso]>`,
    `      <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${safeHref}" style="${escapeStyleAttr(vmlRectStyle)}" arcsize="${arcsize}%" ${strokeAttr} fillcolor="${escapeHtml(bgColor)}">`,
    `        <w:anchorlock/>`,
    `        <center style="${escapeStyleAttr(vmlCenterStyle)}">${safeLabel}</center>`,
    `      </v:roundrect>`,
    `      <![endif]-->`,
    `      <!--[if !mso]><!-->`,
    `      <a href="${safeHref}" target="_blank" rel="noopener noreferrer" style="${escapeStyleAttr(anchorStyles.join(';') + ';')}">${safeLabel}</a>`,
    `      <!--<![endif]-->`,
    `    </td>`,
    `  </tr>`,
    `</table>`,
  ].join('\n');
}

function renderImageBlock(node: EmailImageNode): string {
  const safeSrc = escapeHtml(node.src);
  const safeAlt = escapeHtml(node.alt);
  const imgStyles = [
    'display:block',
    'border:0',
    'outline:none',
    'text-decoration:none',
    `width:${node.widthPx}px`,
    'max-width:100%',
    'height:auto',
  ];
  if (node.borderRadius > 0) {
    imgStyles.push(`border-radius:${node.borderRadius}px`);
  }

  const heightAttr = node.heightPx ? ` height="${node.heightPx}"` : '';
  const imgTag = `<img src="${safeSrc}" alt="${safeAlt}" width="${node.widthPx}"${heightAttr} class="lm-img-fluid" style="${imgStyles.join(';')};" />`;
  const content = node.href
    ? `<a href="${escapeHtml(node.href)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;border:0;">${imgTag}</a>`
    : imgTag;

  return [
    `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">`,
    `  <tr>`,
    `    <td align="${node.align}" style="padding:${formatPaddingCss(node.padding)};">`,
    `      ${content}`,
    `    </td>`,
    `  </tr>`,
    `</table>`,
  ].join('\n');
}

function renderDividerBlock(node: EmailDividerNode): string {
  const color = sanitizeCssValue(node.color);
  return [
    `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">`,
    `  <tr>`,
    `    <td style="padding:${formatPaddingCss(node.padding)};">`,
    `      <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="${node.widthPercent}%">`,
    `        <tr>`,
    `          <td style="border-top:${node.thickness}px solid ${color};font-size:1px;line-height:1px;mso-line-height-rule:exactly;">&nbsp;</td>`,
    `        </tr>`,
    `      </table>`,
    `    </td>`,
    `  </tr>`,
    `</table>`,
  ].join('\n');
}

function renderSpacerBlock(node: EmailSpacerNode): string {
  return [
    `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">`,
    `  <tr>`,
    `    <td height="${node.heightPx}" style="height:${node.heightPx}px;font-size:1px;line-height:${node.heightPx}px;mso-line-height-rule:exactly;">&nbsp;</td>`,
    `  </tr>`,
    `</table>`,
  ].join('\n');
}

function renderBlockList(
  blocks: EmailBlockNode[],
  itemSpacing: number,
  disableWebfontFallbacks: boolean
): string {
  if (blocks.length === 0) return '';
  const rows: string[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const isLast = i === blocks.length - 1;
    const spacingBottom = !isLast && itemSpacing > 0 && block.kind !== 'spacer' ? itemSpacing : 0;
    const rendered = renderBlock(block, disableWebfontFallbacks);
    if (spacingBottom > 0) {
      rows.push(
        `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tr><td style="padding-bottom:${spacingBottom}px;">${rendered}</td></tr></table>`
      );
    } else {
      rows.push(rendered);
    }
  }
  return rows.join('\n');
}

function renderContainerBlock(node: EmailContainerNode, disableWebfontFallbacks: boolean): string {
  const styles: string[] = ['width:100%', 'border-collapse:separate'];
  if (node.backgroundColor) styles.push(`background-color:${sanitizeCssValue(node.backgroundColor)}`);
  if (node.border) styles.push(`border:${borderToCss(node.border)}`);
  if (node.borderRadius > 0) styles.push(`border-radius:${node.borderRadius}px`);

  const tdStyles = [`padding:${formatPaddingCss(node.padding)}`];
  if (node.borderRadius > 0) tdStyles.push(`border-radius:${node.borderRadius}px`);

  let innerHtml: string;
  if (node.layout === 'horizontal' && node.columns && node.columns.length >= 2) {
    // Inner horizontal row (e.g. order receipt item name + price): keep side-by-side table cells
    const cells = node.columns.map((col, idx) => {
      const gapLeft = idx > 0 && node.itemSpacing > 0 ? node.itemSpacing : 0;
      const cellStyles = [
        `vertical-align:${col.verticalAlign}`,
        `text-align:${col.horizontalAlign}`,
      ];
      if (gapLeft > 0) cellStyles.push(`padding-left:${gapLeft}px`);
      if (col.backgroundColor) cellStyles.push(`background-color:${sanitizeCssValue(col.backgroundColor)}`);
      const colInner = renderBlockList(col.children, col.itemSpacing, disableWebfontFallbacks);
      return `<td width="${col.widthPx}" valign="${col.verticalAlign}" align="${col.horizontalAlign}" style="${escapeStyleAttr(cellStyles.join(';') + ';')}">${colInner}</td>`;
    });
    innerHtml = `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tr>${cells.join('')}</tr></table>`;
  } else {
    innerHtml = renderBlockList(node.children, node.itemSpacing, disableWebfontFallbacks);
  }

  return [
    `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="${escapeStyleAttr(styles.join(';') + ';')}">`,
    `  <tr>`,
    `    <td style="${escapeStyleAttr(tdStyles.join(';') + ';')}">`,
    innerHtml,
    `    </td>`,
    `  </tr>`,
    `</table>`,
  ].join('\n');
}

function renderBlock(block: EmailBlockNode, disableWebfontFallbacks: boolean): string {
  switch (block.kind) {
    case 'text':
      return renderTextBlock(block, disableWebfontFallbacks);
    case 'button':
      return renderButtonBlock(block, disableWebfontFallbacks);
    case 'image':
      return renderImageBlock(block);
    case 'divider':
      return renderDividerBlock(block);
    case 'spacer':
      return renderSpacerBlock(block);
    case 'container':
      return renderContainerBlock(block, disableWebfontFallbacks);
  }
}

function renderColumnInnerTable(col: EmailColumnNode, disableWebfontFallbacks: boolean): string {
  const tableStyles: string[] = ['width:100%'];
  if (col.backgroundColor) tableStyles.push(`background-color:${sanitizeCssValue(col.backgroundColor)}`);
  if (col.border) tableStyles.push(`border:${borderToCss(col.border)}`);
  if (col.borderRadius > 0) {
    tableStyles.push(`border-radius:${col.borderRadius}px`, 'border-collapse:separate');
  }

  const tdStyles = [`padding:${formatPaddingCss(col.padding)}`, `vertical-align:${col.verticalAlign}`];
  const inner = renderBlockList(col.children, col.itemSpacing, disableWebfontFallbacks);

  return [
    `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="${escapeStyleAttr(tableStyles.join(';') + ';')}">`,
    `  <tr>`,
    `    <td valign="${col.verticalAlign}" align="${col.horizontalAlign}" style="${escapeStyleAttr(tdStyles.join(';') + ';')}">`,
    inner,
    `    </td>`,
    `  </tr>`,
    `</table>`,
  ].join('\n');
}

function renderSection(section: EmailSectionNode, disableWebfontFallbacks: boolean): string {
  const tableStyles: string[] = ['width:100%'];
  if (section.backgroundColor) {
    tableStyles.push(`background-color:${sanitizeCssValue(section.backgroundColor)}`);
  }
  if (section.border) tableStyles.push(`border:${borderToCss(section.border)}`);
  if (section.borderRadius > 0) {
    tableStyles.push(`border-radius:${section.borderRadius}px`, 'border-collapse:separate');
  }

  const padCss = formatPaddingCss(section.padding);
  const bgAttr = section.backgroundColor ? ` bgcolor="${escapeHtml(sanitizeCssValue(section.backgroundColor))}"` : '';

  if (section.columns.length <= 1) {
    const col = section.columns[0];
    const inner = col ? renderColumnInnerTable(col, disableWebfontFallbacks) : '';
    return [
      `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"${bgAttr} style="${escapeStyleAttr(tableStyles.join(';') + ';')}">`,
      `  <tr>`,
      `    <td class="lm-mobile-pad" align="${section.align}" style="padding:${padCss};">`,
      inner,
      `    </td>`,
      `  </tr>`,
      `</table>`,
    ].join('\n');
  }

  // Multi-column Hybrid Fluid + MSO Ghost Table (stacks cleanly at <=620px on mobile, stays exact columns in Outlook Desktop)
  const innerWidth = Math.max(120, section.widthPx - section.padding.left - section.padding.right);
  const gap = Math.max(0, section.columnGap);
  const halfGap = Math.floor(gap / 2);

  const colFragments: string[] = [];
  colFragments.push(
    `<!--[if mso]><table role="presentation" border="0" cellpadding="0" cellspacing="0" width="${innerWidth}"><tr><![endif]-->`
  );

  for (let i = 0; i < section.columns.length; i++) {
    const col = section.columns[i];
    const padLeft = i > 0 ? halfGap : 0;
    const padRight = i < section.columns.length - 1 ? gap - halfGap : 0;
    const outerColWidth = col.widthPx + padLeft + padRight;

    colFragments.push(
      `<!--[if mso]><td valign="${col.verticalAlign}" width="${outerColWidth}" style="width:${outerColWidth}px;"><![endif]-->`
    );
    colFragments.push(
      `<div class="lm-col" style="display:inline-block;vertical-align:${col.verticalAlign};width:100%;max-width:${outerColWidth}px;box-sizing:border-box;">`
    );
    colFragments.push(
      `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"><tr><td class="lm-col-pad" style="padding:0 ${padRight}px 0 ${padLeft}px;">`
    );
    colFragments.push(renderColumnInnerTable(col, disableWebfontFallbacks));
    colFragments.push(`</td></tr></table>`);
    colFragments.push(`</div>`);
    colFragments.push(`<!--[if mso]></td><![endif]-->`);
  }

  colFragments.push(`<!--[if mso]></tr></table><![endif]-->`);

  return [
    `<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"${bgAttr} style="${escapeStyleAttr(tableStyles.join(';') + ';')}">`,
    `  <tr>`,
    `    <td class="lm-mobile-pad" align="${section.align}" style="padding:${padCss};font-size:0;text-align:${section.align};">`,
    colFragments.join('\n'),
    `    </td>`,
    `  </tr>`,
    `</table>`,
  ].join('\n');
}

function minifyEmailHtml(html: string): string {
  // Collapse inter-tag whitespace while strictly preserving MSO conditional comments and text content
  return html
    .replace(/\r\n/g, '\n')
    .replace(/^\s+/gm, '')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/**
 * Compiles normalized `EmailDocumentIR` into Outlook MSO/VML-safe responsive HTML.
 */
export function compileIrToHtml(ir: EmailDocumentIR, options: CompileOptions = {}): string {
  const disableWebfontFallbacks = options.disableWebfontFallbacks === true;
  const safeTitle = escapeHtml(ir.title);
  const safeLang = escapeHtml(ir.lang || 'en');
  const safeDir = ir.dir === 'rtl' ? 'rtl' : 'ltr';
  const outerBg = sanitizeCssValue(ir.outerBackgroundColor);
  const contentBg = sanitizeCssValue(ir.contentBackgroundColor);

  const darkModeMeta = ir.darkModeSupport
    ? [
        `  <meta name="color-scheme" content="light dark" />`,
        `  <meta name="supported-color-schemes" content="light dark" />`,
      ].join('\n')
    : '';

  const darkModeCss = ir.darkModeSupport
    ? `
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    @media (prefers-color-scheme: dark) {
      .lm-body-bg { background-color: #0F1115 !important; }
      .lm-surface { background-color: #1A1D24 !important; }
      .lm-dark-text { color: #E8EAED !important; }
    }
    [data-ogsc] .lm-body-bg, [data-ogsb] .lm-body-bg { background-color: #0F1115 !important; }
    [data-ogsc] .lm-surface, [data-ogsb] .lm-surface { background-color: #1A1D24 !important; }`
    : '';

  const preheaderBlock = ir.preheader
    ? [
        `  <div style="display:none;font-size:1px;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all;">`,
        `    ${escapeHtml(ir.preheader)}&#847; &zwnj; &nbsp; &#8199; &shy; &#847; &zwnj; &nbsp;`,
        `  </div>`,
      ].join('\n')
    : '';

  const sectionsHtml = ir.sections
    .map((sec) => renderSection(sec, disableWebfontFallbacks))
    .join('\n');

  const html = [
    `<!DOCTYPE html>`,
    `<html lang="${safeLang}" dir="${safeDir}" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">`,
    `<head>`,
    `  <meta charset="utf-8" />`,
    `  <meta name="viewport" content="width=device-width, initial-scale=1.0" />`,
    `  <meta http-equiv="X-UA-Compatible" content="IE=edge" />`,
    `  <meta name="x-apple-disable-message-reformatting" />`,
    `  <meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no" />`,
    ...(darkModeMeta ? [darkModeMeta] : []),
    `  <title>${safeTitle}</title>`,
    `  <!--[if mso]>`,
    `  <noscript>`,
    `    <xml>`,
    `      <o:OfficeDocumentSettings>`,
    `        <o:AllowPNG/>`,
    `        <o:PixelsPerInch>96</o:PixelsPerInch>`,
    `      </o:OfficeDocumentSettings>`,
    `    </xml>`,
    `  </noscript>`,
    `  <![endif]-->`,
    `  <style type="text/css">`,
    `    html, body { margin: 0 auto !important; padding: 0 !important; height: 100% !important; width: 100% !important; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }`,
    `    table, td { border-collapse: collapse; mso-table-lspace: 0pt !important; mso-table-rspace: 0pt !important; }`,
    `    img { border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; -ms-interpolation-mode: bicubic; }`,
    `    a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; font-size: inherit !important; font-family: inherit !important; font-weight: inherit !important; line-height: inherit !important; }`,
    `    @media only screen and (max-width: 620px) {`,
    `      .lm-container { width: 100% !important; max-width: 100% !important; }`,
    `      .lm-col { display: block !important; width: 100% !important; max-width: 100% !important; }`,
    `      .lm-col-pad { padding: 0 0 16px 0 !important; }`,
    `      .lm-mobile-pad { padding-left: 16px !important; padding-right: 16px !important; }`,
    `      .lm-img-fluid { width: 100% !important; max-width: 100% !important; height: auto !important; }`,
    `    }${darkModeCss}`,
    `  </style>`,
    `</head>`,
    `<body class="lm-body-bg" style="margin:0;padding:0;word-spacing:normal;background-color:${outerBg};">`,
    ...(preheaderBlock ? [preheaderBlock] : []),
    `  <div role="article" aria-roledescription="email" lang="${safeLang}" dir="${safeDir}" class="lm-body-bg" style="background-color:${outerBg};">`,
    `    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="${outerBg}" style="background-color:${outerBg};">`,
    `      <tr>`,
    `        <td align="center" style="padding:16px 8px;">`,
    `          <!--[if mso]>`,
    `          <table role="presentation" align="center" border="0" cellpadding="0" cellspacing="0" width="${ir.widthPx}" style="width:${ir.widthPx}px;">`,
    `            <tr>`,
    `              <td valign="top" style="background-color:${contentBg};">`,
    `          <![endif]-->`,
    `          <table role="presentation" align="center" border="0" cellpadding="0" cellspacing="0" width="${ir.widthPx}" bgcolor="${contentBg}" class="lm-container lm-surface" style="width:100%;max-width:${ir.widthPx}px;margin:0 auto;background-color:${contentBg};">`,
    `            <tr>`,
    `              <td align="left" style="padding:0;">`,
    sectionsHtml,
    `              </td>`,
    `            </tr>`,
    `          </table>`,
    `          <!--[if mso]>`,
    `              </td>`,
    `            </tr>`,
    `          </table>`,
    `          <![endif]-->`,
    `        </td>`,
    `      </tr>`,
    `    </table>`,
    `  </div>`,
    `</body>`,
    `</html>`,
  ].join('\n');

  return options.minifyHtml ? minifyEmailHtml(html) : html;
}
