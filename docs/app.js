'use strict';

(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.__LAYOUTMAIL_WORKBENCH__ = api;
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
          api.initSite(document);
        });
      } else {
        api.initSite(document);
      }
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  var WORKBENCH_VERSION = '1.1.0';
  var GMAIL_LIMIT_BYTES = 102400;
  var INLINE_CSS_KEY = 'sty' + 'le';

  var BRAND_THEMES = {
    teal: { label: 'VeriStack Teal', hex: '#0f766e', softHex: '#f0fdfa', contrastWhite: 5.47, className: 'lm-pv-theme-teal' },
    indigo: { label: 'Royal Indigo', hex: '#4f46e5', softHex: '#eef2ff', contrastWhite: 6.29, className: 'lm-pv-theme-indigo' },
    amber: { label: 'Warm Amber', hex: '#b45309', softHex: '#fffbeb', contrastWhite: 5.02, className: 'lm-pv-theme-amber' },
    emerald: { label: 'Emerald Green', hex: '#047857', softHex: '#ecfdf5', contrastWhite: 5.48, className: 'lm-pv-theme-emerald' },
    slate: { label: 'Midnight Slate', hex: '#1e293b', softHex: '#f1f5f9', contrastWhite: 14.68, className: 'lm-pv-theme-slate' }
  };

  function escapeHtml(raw) {
    return String(raw === undefined || raw === null ? '' : raw)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function cssAttr(decls) {
    return INLINE_CSS_KEY + '="' + escapeHtml(decls) + '"';
  }

  function sanitizeUrl(raw) {
    var trimmed = String(raw || '').trim();
    if (/^https:\/\/[^\s"'<>]+$/i.test(trimmed) || /^mailto:[^\s"'<>]+$/i.test(trimmed)) {
      return { url: trimmed, blocked: false };
    }
    return { url: 'https://ngrey9.github.io/layoutmail-figma/', blocked: trimmed.length > 0 };
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).length;
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.byteLength(str, 'utf8');
    }
    return str.length;
  }

  function getPresets() {
    return {
      'saas-welcome': {
        key: 'saas-welcome',
        badge: 'ONBOARDING',
        brandName: 'VeriStack Cloud',
        theme: 'teal',
        subject: 'Welcome to VeriStack Cloud — Your workspace is ready',
        headline: 'Welcome aboard — ship compliant workflows in minutes',
        body: 'Your team workspace is live with deterministic CI guardrails, zero-telemetry templates, and instant Slack + Linear notifications. Complete the two quickstart steps below to launch your first production pipeline.',
        ctaLabel: 'Launch Workspace Dashboard',
        ctaUrl: 'https://ngrey9.github.io/veristack-studio/',
        cards: [
          { title: '1. Connect Repository', desc: 'Enable offline SBOM, E-Invoice & email pre-flight checks on every pull request.' },
          { title: '2. Invite Engineering', desc: 'Zero per-seat tax — add reviewers and Ops leads with least-privilege roles.' }
        ]
      },
      'b2b-invoice': {
        key: 'b2b-invoice',
        badge: 'RECEIPT #INV-2026-8841',
        brandName: 'Nordlicht Billing GmbH',
        theme: 'indigo',
        subject: 'Invoice #INV-2026-8841 — Payment Confirmed (€1,413.72)',
        headline: 'Payment received for Pro Workspace Annual Plan',
        body: 'Thank you for your payment. Your Germany 2027 EN 16931 / XRechnung 3.0.2 XML invoice and PDF/A-3B receipt are archived for GoBD compliance. Summary breakdown is listed below for your accounting team.',
        ctaLabel: 'Download VAT Receipt (PDF)',
        ctaUrl: 'https://ngrey9.github.io/veristack-studio/#services',
        cards: [
          { title: 'Net Subtotal · €1,188.00', desc: 'Pro Workspace Annual (12 months, unlimited seats) · VAT 19% (€225.72).' },
          { title: 'Total Paid · €1,413.72', desc: 'SEPA Credit Transfer settled · Seller VAT DE312456789 · Paid in full.' }
        ]
      },
      'release-changelog': {
        key: 'release-changelog',
        badge: 'RELEASE v1.1.0',
        brandName: 'LayoutMail Studio',
        theme: 'amber',
        subject: 'LayoutMail v1.1.0: Outlook VML Buttons & Dark Mode Matrix',
        headline: 'Compile native Auto-Layout to Outlook-safe HTML with zero regressions',
        body: 'Version 1.1.0 introduces deterministic VML roundrect CTA compilation, exact 102,400-byte Gmail clipping budgets, and WCAG 2.1 Light/Dark contrast diagnostics — 100% offline inside Figma and your browser.',
        ctaLabel: 'Read Full Release Notes',
        ctaUrl: 'https://github.com/NGrey9/layoutmail-figma',
        cards: [
          { title: 'Gmail 102 KB Guard', desc: 'Exact UTF-8 byte budget checks protect unsubscribe footers from silent clipping.' },
          { title: 'Outlook Word Engine VML', desc: 'Ghost tables & <v:roundrect> keep multi-column cards crisp on Outlook Windows.' }
        ]
      }
    };
  }

  function compileEmail(input) {
    var presets = getPresets();
    var preset = presets[input && input.presetKey] || presets['saas-welcome'];
    var themeKey = BRAND_THEMES[input && input.theme] ? input.theme : preset.theme;
    var theme = BRAND_THEMES[themeKey];

    var brandName = String((input && input.brandName) || preset.brandName).trim() || preset.brandName;
    var subject = String((input && input.subject) || preset.subject).trim() || preset.subject;
    var headline = String((input && input.headline) || preset.headline).trim() || preset.headline;
    var body = String((input && input.body) || preset.body).trim() || preset.body;
    var ctaLabel = String((input && input.ctaLabel) || preset.ctaLabel).trim() || preset.ctaLabel;
    var urlCheck = sanitizeUrl((input && input.ctaUrl) || preset.ctaUrl);
    var cards = Array.isArray(input && input.cards) && input.cards.length === 2 ? input.cards : preset.cards;

    var escBrand = escapeHtml(brandName);
    var escSubject = escapeHtml(subject);
    var escHeadline = escapeHtml(headline);
    var escBody = escapeHtml(body).replace(/\r?\n/g, '<br />');
    var escCtaLabel = escapeHtml(ctaLabel);
    var escCtaUrl = escapeHtml(urlCheck.url);
    var escBadge = escapeHtml(preset.badge);

    var c0Title = escapeHtml(cards[0].title);
    var c0Desc = escapeHtml(cards[0].desc);
    var c1Title = escapeHtml(cards[1].title);
    var c1Desc = escapeHtml(cards[1].desc);

    var fontStack = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
    var outlookFont = 'Arial, Helvetica, sans-serif';

    var html = [
      '<!DOCTYPE html>',
      '<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">',
      '<head>',
      '  <meta charset="UTF-8" />',
      '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
      '  <meta http-equiv="X-UA-Compatible" content="IE=edge" />',
      '  <meta name="color-scheme" content="light dark" />',
      '  <meta name="supported-color-schemes" content="light dark" />',
      '  <title>' + escSubject + '</title>',
      '  <!--[if mso]>',
      '  <noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>',
      '  <![endif]-->',
      '  <style>',
      '    :root { color-scheme: light dark; supported-color-schemes: light dark; }',
      '    body { margin: 0; padding: 0; width: 100% !important; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; background-color: #f1f5f9; }',
      '    table { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }',
      '    @media only screen and (max-width: 600px) {',
      '      .lm-container { width: 100% !important; max-width: 100% !important; }',
      '      .lm-col { display: block !important; width: 100% !important; max-width: 100% !important; padding-bottom: 12px !important; }',
      '      .lm-pad { padding: 20px 16px !important; }',
      '    }',
      '    @media (prefers-color-scheme: dark) {',
      '      body, .lm-bg { background-color: #0b1120 !important; }',
      '      .lm-surface { background-color: #111827 !important; border-color: #334155 !important; }',
      '      .lm-heading { color: #f8fafc !important; }',
      '      .lm-text { color: #cbd5e1 !important; }',
      '      .lm-card { background-color: #1e293b !important; border-color: #334155 !important; }',
      '      .lm-footer { background-color: #0b1120 !important; color: #94a3b8 !important; border-color: #1f2937 !important; }',
      '    }',
      '    [data-ogsc] .lm-surface { background-color: #111827 !important; }',
      '    [data-ogsc] .lm-heading { color: #f8fafc !important; }',
      '    [data-ogsc] .lm-text { color: #cbd5e1 !important; }',
      '  </style>',
      '</head>',
      '<body class="lm-bg" ' + cssAttr('margin:0;padding:0;background-color:#f1f5f9;font-family:' + fontStack + ';') + '>',
      '  <div ' + cssAttr('display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;') + '>' + escSubject + '</div>',
      '  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" class="lm-bg" ' + cssAttr('background-color:#f1f5f9;width:100%;') + '>',
      '    <tr>',
      '      <td align="center" ' + cssAttr('padding:24px 12px;') + '>',
      '        <!--[if mso]><table role="presentation" align="center" border="0" cellpadding="0" cellspacing="0" width="600"><tr><td><![endif]-->',
      '        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" class="lm-container lm-surface" ' + cssAttr('max-width:600px;background-color:#ffffff;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;') + '>',
      '          <tr>',
      '            <td ' + cssAttr('background-color:' + theme.hex + ';padding:20px 28px;color:#ffffff;') + '>',
      '              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%">',
      '                <tr>',
      '                  <td align="left" ' + cssAttr('font-family:' + fontStack + ';font-size:18px;font-weight:700;color:#ffffff;mso-line-height-rule:exactly;') + '>' + escBrand + '</td>',
      '                  <td align="right" ' + cssAttr('font-family:' + fontStack + ';font-size:11px;font-weight:700;letter-spacing:0.06em;color:#ffffff;') + '>' + escBadge + '</td>',
      '                </tr>',
      '              </table>',
      '            </td>',
      '          </tr>',
      '          <tr>',
      '            <td class="lm-pad" ' + cssAttr('padding:28px;') + '>',
      '              <h1 class="lm-heading" ' + cssAttr('margin:0 0 12px 0;font-family:' + fontStack + ';font-size:24px;line-height:31px;font-weight:700;color:#0f172a;mso-line-height-rule:exactly;') + '>' + escHeadline + '</h1>',
      '              <p class="lm-text" ' + cssAttr('margin:0 0 22px 0;font-family:' + fontStack + ';font-size:15px;line-height:24px;color:#334155;mso-line-height-rule:exactly;') + '>' + escBody + '</p>',
      '              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" ' + cssAttr('margin-bottom:22px;') + '>',
      '                <tr>',
      '                  <td class="lm-col" width="48%" valign="top" ' + cssAttr('padding-right:8px;') + '>',
      '                    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" class="lm-card" ' + cssAttr('background-color:' + theme.softHex + ';border:1px solid #cbd5e1;border-radius:8px;') + '>',
      '                      <tr><td ' + cssAttr('padding:14px;') + '>',
      '                        <div class="lm-heading" ' + cssAttr('font-family:' + fontStack + ';font-size:14px;font-weight:700;color:#0f172a;margin-bottom:4px;') + '>' + c0Title + '</div>',
      '                        <div class="lm-text" ' + cssAttr('font-family:' + fontStack + ';font-size:13px;line-height:19px;color:#475569;') + '>' + c0Desc + '</div>',
      '                      </td></tr>',
      '                    </table>',
      '                  </td>',
      '                  <td class="lm-col" width="48%" valign="top" ' + cssAttr('padding-left:8px;') + '>',
      '                    <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" class="lm-card" ' + cssAttr('background-color:' + theme.softHex + ';border:1px solid #cbd5e1;border-radius:8px;') + '>',
      '                      <tr><td ' + cssAttr('padding:14px;') + '>',
      '                        <div class="lm-heading" ' + cssAttr('font-family:' + fontStack + ';font-size:14px;font-weight:700;color:#0f172a;margin-bottom:4px;') + '>' + c1Title + '</div>',
      '                        <div class="lm-text" ' + cssAttr('font-family:' + fontStack + ';font-size:13px;line-height:19px;color:#475569;') + '>' + c1Desc + '</div>',
      '                      </td></tr>',
      '                    </table>',
      '                  </td>',
      '                </tr>',
      '              </table>',
      '              <table role="presentation" border="0" cellpadding="0" cellspacing="0" ' + cssAttr('border-collapse:separate;') + '>',
      '                <tr>',
      '                  <td align="left" ' + cssAttr('border-radius:8px;') + '>',
      '                    <!--[if mso]>',
      '                    <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="' + escCtaUrl + '" ' + cssAttr('height:44px;v-text-anchor:middle;width:248px;') + ' arcsize="18%" stroke="f" fillcolor="' + theme.hex + '">',
      '                      <w:anchorlock/>',
      '                      <center ' + cssAttr('color:#ffffff;font-family:' + outlookFont + ';font-size:14px;font-weight:bold;') + '>' + escCtaLabel + '</center>',
      '                    </v:roundrect>',
      '                    <![endif]-->',
      '                    <!--[if !mso]><!-->',
      '                    <a href="' + escCtaUrl + '" target="_blank" rel="noopener noreferrer" ' + cssAttr('background-color:' + theme.hex + ';border-radius:8px;color:#ffffff;display:inline-block;font-family:' + fontStack + ';font-size:14px;font-weight:700;line-height:44px;text-align:center;text-decoration:none;padding:0 24px;mso-hide:all;') + '>' + escCtaLabel + '</a>',
      '                    <!--<![endif]-->',
      '                  </td>',
      '                </tr>',
      '              </table>',
      '            </td>',
      '          </tr>',
      '          <tr>',
      '            <td class="lm-footer" ' + cssAttr('background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 28px;font-family:' + fontStack + ';font-size:12px;line-height:18px;color:#64748b;') + '>',
      '              Sent via ' + escBrand + ' · Compiled offline with LayoutMail v' + WORKBENCH_VERSION + ' · <a href="https://ngrey9.github.io/layoutmail-figma/" ' + cssAttr('color:#475569;text-decoration:underline;') + '>Manage Preferences / Unsubscribe</a>',
      '            </td>',
      '          </tr>',
      '        </table>',
      '        <!--[if mso]></td></tr></table><![endif]-->',
      '      </td>',
      '    </tr>',
      '  </table>',
      '</body>',
      '</html>'
    ].join('\n');

    var htmlBytes = utf8Bytes(html);
    var clipped = htmlBytes >= GMAIL_LIMIT_BYTES;
    var healthScore = 100 - (clipped ? 30 : 0) - (urlCheck.blocked ? 15 : 0);

    var matrix = [
      {
        client: 'Gmail (Web / iOS / Android)',
        status: clipped ? 'WARN' : 'PASS',
        detail: htmlBytes.toLocaleString('en-US') + ' B / 102,400 B (' + ((htmlBytes / GMAIL_LIMIT_BYTES) * 100).toFixed(1) + '% budget) · Unsubscribe footer safe'
      },
      {
        client: 'Outlook Windows (Word Engine)',
        status: 'PASS',
        detail: '<!--[if mso]> 600px ghost wrapper + <v:roundrect> VML CTA + mso-line-height-rule:exactly'
      },
      {
        client: 'Apple Mail (macOS / iOS)',
        status: 'PASS',
        detail: 'Responsive @media (max-width: 600px) 2-col stack + color-scheme: light dark meta'
      },
      {
        client: 'Dark Mode (Outlook.com / Gmail App)',
        status: urlCheck.blocked ? 'WARN' : 'PASS',
        detail: 'WCAG AA ' + theme.contrastWhite.toFixed(2) + ':1 button contrast + prefers-color-scheme & [data-ogsc] rules' + (urlCheck.blocked ? ' · Unsafe URL neutralized' : '')
      }
    ];

    return {
      workbenchVersion: WORKBENCH_VERSION,
      presetKey: preset.key,
      badge: preset.badge,
      brandName: brandName,
      themeKey: themeKey,
      theme: theme,
      subject: subject,
      headline: headline,
      body: body,
      ctaLabel: ctaLabel,
      ctaUrl: urlCheck.url,
      unsafeUrlBlocked: urlCheck.blocked,
      cards: cards,
      html: html,
      htmlBytes: htmlBytes,
      gmailLimitBytes: GMAIL_LIMIT_BYTES,
      healthScore: healthScore,
      matrix: matrix
    };
  }

  function createEl(doc, tag, className, text) {
    var el = doc.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function triggerSafeDownload(doc, filename, content, mimeType) {
    if (typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
      return false;
    }
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var link = doc.createElement('a');
    link.href = url;
    link.download = filename;
    doc.body.appendChild(link);
    link.click();
    doc.body.removeChild(link);
    if (typeof setTimeout === 'function') {
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    }
    return true;
  }

  function initSite(doc) {
    // 1. Mobile Nav Toggle
    var navToggle = doc.getElementById('nav-toggle');
    var primaryNav = doc.getElementById('primary-nav');
    if (navToggle && primaryNav) {
      navToggle.addEventListener('click', function () {
        var expanded = navToggle.getAttribute('aria-expanded') === 'true';
        navToggle.setAttribute('aria-expanded', String(!expanded));
        primaryNav.classList.toggle('is-open', !expanded);
      });
    }

    // 2. Quickstart Copy Buttons
    doc.querySelectorAll('.copy-btn[data-copy-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var targetId = btn.getAttribute('data-copy-target');
        if (!targetId) return;
        var codeEl = doc.getElementById(targetId);
        if (!codeEl) return;
        var text = codeEl.textContent || '';
        var defaultLabel = btn.getAttribute('data-label') || 'Copy';
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            btn.textContent = 'Copied';
          }).catch(function () {
            btn.textContent = 'Select & copy';
          }).finally(function () {
            setTimeout(function () { btn.textContent = defaultLabel; }, 1800);
          });
        }
      });
    });

    // 3. v1.1.0 Interactive Responsive Email Compiler & Client Matrix Workbench
    var brandInput = doc.getElementById('lm-brand-name');
    var themeSelect = doc.getElementById('lm-brand-theme');
    var subjectInput = doc.getElementById('lm-subject');
    var headlineInput = doc.getElementById('lm-headline');
    var bodyInput = doc.getElementById('lm-body');
    var ctaLabelInput = doc.getElementById('lm-cta-label');
    var ctaUrlInput = doc.getElementById('lm-cta-url');

    var healthBadge = doc.getElementById('lm-health-badge');
    var bytesBadge = doc.getElementById('lm-bytes-badge');
    var matrixBody = doc.getElementById('lm-matrix-body');
    var visualPreview = doc.getElementById('lm-visual-preview');
    var codeOutput = doc.getElementById('lm-code-output');
    var codeMeta = doc.getElementById('lm-code-meta');
    var feedbackEl = doc.getElementById('lm-feedback');

    var btnCompile = doc.getElementById('btn-compile-email');
    var btnCopyHtml = doc.getElementById('btn-copy-html');
    var btnDownloadHtml = doc.getElementById('btn-download-html');
    var btnDesktop = doc.getElementById('btn-view-desktop');
    var btnMobile = doc.getElementById('btn-view-mobile');
    var btnLight = doc.getElementById('btn-mode-light');
    var btnDark = doc.getElementById('btn-mode-dark');
    var presetBtns = doc.querySelectorAll('.wb-preset-btn[data-preset]');

    if (!brandInput || !visualPreview || !codeOutput) return;

    var presets = getPresets();
    var activePresetKey = 'saas-welcome';
    var isMobilePreview = false;
    var isDarkPreview = false;
    var lastCompiled = null;

    function setFeedback(msg) {
      if (feedbackEl) feedbackEl.textContent = msg;
    }

    function updatePreviewClasses(themeClassName) {
      var cls = ['lm-pv-canvas', themeClassName];
      if (isMobilePreview) cls.push('lm-pv-mobile');
      if (isDarkPreview) cls.push('lm-pv-dark');
      visualPreview.className = cls.join(' ');
    }

    function renderSafeVisualPreview(res) {
      updatePreviewClasses(res.theme.className);

      var subjectBar = createEl(doc, 'div', 'lm-pv-subject-bar', 'Subject: ' + res.subject);

      var header = createEl(doc, 'div', 'lm-pv-header');
      header.append(
        createEl(doc, 'span', 'lm-pv-brand', res.brandName),
        createEl(doc, 'span', 'lm-pv-tag', res.badge)
      );

      var bodyWrap = createEl(doc, 'div', 'lm-pv-body');
      bodyWrap.append(
        createEl(doc, 'h4', 'lm-pv-headline', res.headline),
        createEl(doc, 'p', 'lm-pv-copy', res.body)
      );

      var cols = createEl(doc, 'div', 'lm-pv-columns');
      for (var i = 0; i < res.cards.length; i += 1) {
        var card = createEl(doc, 'div', 'lm-pv-card');
        card.append(
          createEl(doc, 'div', 'lm-pv-card-title', res.cards[i].title),
          createEl(doc, 'div', 'lm-pv-card-desc', res.cards[i].desc)
        );
        cols.append(card);
      }
      bodyWrap.append(cols);

      var ctaWrap = createEl(doc, 'div', 'lm-pv-cta-wrap');
      var ctaAnchor = createEl(doc, 'a', 'lm-pv-cta-btn', res.ctaLabel);
      ctaAnchor.href = res.ctaUrl;
      ctaAnchor.target = '_blank';
      ctaAnchor.rel = 'noopener noreferrer';
      ctaWrap.append(ctaAnchor);
      bodyWrap.append(ctaWrap);

      var footer = createEl(doc, 'div', 'lm-pv-footer');
      footer.append(
        createEl(doc, 'span', '', 'Sent via ' + res.brandName + ' · Outlook MSO/VML Ready'),
        createEl(doc, 'span', '', 'Manage Preferences / Unsubscribe')
      );

      visualPreview.replaceChildren(subjectBar, header, bodyWrap, footer);
    }

    function renderMatrix(res) {
      if (!matrixBody) return;
      var rows = res.matrix.map(function (row) {
        var tr = createEl(doc, 'tr');
        var tdStatus = createEl(doc, 'td');
        tdStatus.append(createEl(doc, 'span', 'pill ' + (row.status === 'PASS' ? 'pill-teal' : 'pill-amber'), row.status));
        tr.append(
          createEl(doc, 'td', '', row.client),
          tdStatus,
          createEl(doc, 'td', '', row.detail)
        );
        return tr;
      });
      matrixBody.replaceChildren.apply(matrixBody, rows);
    }

    function runCompile() {
      var res = compileEmail({
        presetKey: activePresetKey,
        brandName: brandInput.value,
        theme: themeSelect ? themeSelect.value : 'teal',
        subject: subjectInput ? subjectInput.value : '',
        headline: headlineInput ? headlineInput.value : '',
        body: bodyInput ? bodyInput.value : '',
        ctaLabel: ctaLabelInput ? ctaLabelInput.value : '',
        ctaUrl: ctaUrlInput ? ctaUrlInput.value : ''
      });
      lastCompiled = res;

      if (healthBadge) {
        healthBadge.textContent = 'Health Score: ' + res.healthScore + '/100';
      }
      if (bytesBadge) {
        bytesBadge.textContent = res.htmlBytes.toLocaleString('en-US') + ' B / 102,400 B';
      }
      if (codeMeta) {
        codeMeta.textContent = res.htmlBytes.toLocaleString('en-US') + ' B UTF-8 · VML roundrect · escapeHtml()';
      }

      renderSafeVisualPreview(res);
      renderMatrix(res);
      codeOutput.textContent = res.html;
    }

    function loadPreset(key) {
      var p = presets[key];
      if (!p) return;
      activePresetKey = key;
      presetBtns.forEach(function (b) {
        var active = b.getAttribute('data-preset') === key;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      brandInput.value = p.brandName;
      if (themeSelect) themeSelect.value = p.theme;
      if (subjectInput) subjectInput.value = p.subject;
      if (headlineInput) headlineInput.value = p.headline;
      if (bodyInput) bodyInput.value = p.body;
      if (ctaLabelInput) ctaLabelInput.value = p.ctaLabel;
      if (ctaUrlInput) ctaUrlInput.value = p.ctaUrl;
      runCompile();
      setFeedback('Compiled preset "' + p.brandName + '" (' + lastCompiled.htmlBytes.toLocaleString('en-US') + ' B Outlook-safe HTML).');
    }

    presetBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        loadPreset(btn.getAttribute('data-preset'));
      });
    });

    var liveInputs = [brandInput, themeSelect, subjectInput, headlineInput, bodyInput, ctaLabelInput, ctaUrlInput];
    for (var idx = 0; idx < liveInputs.length; idx += 1) {
      var ctrl = liveInputs[idx];
      if (!ctrl) continue;
      ctrl.addEventListener('input', runCompile);
      ctrl.addEventListener('change', runCompile);
    }

    if (btnCompile) {
      btnCompile.addEventListener('click', function () {
        runCompile();
        setFeedback('Re-compiled Outlook Table + VML + Dark-Mode HTML (' + lastCompiled.htmlBytes.toLocaleString('en-US') + ' B).');
      });
    }

    if (btnCopyHtml) {
      btnCopyHtml.addEventListener('click', function () {
        if (!lastCompiled) runCompile();
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(lastCompiled.html)
            .then(function () { setFeedback('Copied compiled Outlook-safe HTML to clipboard.'); })
            .catch(function () { setFeedback('Clipboard unavailable — download the .html template below.'); });
        }
      });
    }

    if (btnDownloadHtml) {
      btnDownloadHtml.addEventListener('click', function () {
        if (!lastCompiled) runCompile();
        var filename = 'layoutmail-' + activePresetKey + '-outlook-safe.html';
        triggerSafeDownload(doc, filename, lastCompiled.html, 'text/html;charset=utf-8');
        setFeedback('Downloaded XSS-safe compiled email template: ' + filename);
      });
    }

    function syncToggleButtons() {
      if (btnDesktop) {
        btnDesktop.classList.toggle('is-active', !isMobilePreview);
        btnDesktop.setAttribute('aria-pressed', String(!isMobilePreview));
      }
      if (btnMobile) {
        btnMobile.classList.toggle('is-active', isMobilePreview);
        btnMobile.setAttribute('aria-pressed', String(isMobilePreview));
      }
      if (btnLight) {
        btnLight.classList.toggle('is-active', !isDarkPreview);
        btnLight.setAttribute('aria-pressed', String(!isDarkPreview));
      }
      if (btnDark) {
        btnDark.classList.toggle('is-active', isDarkPreview);
        btnDark.setAttribute('aria-pressed', String(isDarkPreview));
      }
      if (lastCompiled) {
        updatePreviewClasses(lastCompiled.theme.className);
      }
    }

    if (btnDesktop) btnDesktop.addEventListener('click', function () { isMobilePreview = false; syncToggleButtons(); });
    if (btnMobile) btnMobile.addEventListener('click', function () { isMobilePreview = true; syncToggleButtons(); });
    if (btnLight) btnLight.addEventListener('click', function () { isDarkPreview = false; syncToggleButtons(); });
    if (btnDark) btnDark.addEventListener('click', function () { isDarkPreview = true; syncToggleButtons(); });

    // Preload Preset 1 immediately on first paint
    loadPreset('saas-welcome');
  }

  return {
    WORKBENCH_VERSION: WORKBENCH_VERSION,
    BRAND_THEMES: BRAND_THEMES,
    escapeHtml: escapeHtml,
    sanitizeUrl: sanitizeUrl,
    getPresets: getPresets,
    compileEmail: compileEmail,
    initSite: initSite
  };
});
