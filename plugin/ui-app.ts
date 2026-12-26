import {
  buildEspExportPayload,
  compileFigmaToEmail,
  formatKilobytes,
  GMAIL_CLIPPING_BYTES,
  GMAIL_WARNING_BYTES,
  type CompileResult,
  type EspTarget,
  type FigmaNodeInput,
  type LintIssue,
} from '../src/compiler/index.js';
import { SAMPLE_FIXTURES } from '../src/fixtures/samples.js';

interface UiState {
  activeSourceNodes: FigmaNodeInput | FigmaNodeInput[];
  sourceLabel: string;
  figmaSelectionNodes: FigmaNodeInput[];
  viewport: 'desktop' | 'mobile';
  simulatedDarkMode: boolean;
  activeTab: 'lint' | 'html' | 'mjml' | 'tsx' | 'esp';
  lintFilter: 'all' | 'error' | 'warning' | 'pass';
  espTarget: EspTarget;
  darkModeMetaOverride: boolean | undefined;
  minifyHtml: boolean;
  preheaderOverride: string | undefined;
  lastResult: CompileResult | null;
}

const state: UiState = {
  activeSourceNodes: SAMPLE_FIXTURES[0].node,
  sourceLabel: `Demo: ${SAMPLE_FIXTURES[0].label}`,
  figmaSelectionNodes: [],
  viewport: 'desktop',
  simulatedDarkMode: false,
  activeTab: 'lint',
  lintFilter: 'all',
  espTarget: 'klaviyo',
  darkModeMetaOverride: undefined,
  minifyHtml: false,
  preheaderOverride: undefined,
  lastResult: null,
};

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required UI element #${id}`);
  return el as T;
}

function showToast(message: string): void {
  const toast = byId<HTMLDivElement>('toast');
  toast.textContent = message;
  toast.classList.add('visible');
  window.setTimeout(() => {
    toast.classList.remove('visible');
  }, 2000);
}

function copyTextSafe(text: string, label: string): void {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard.writeText(text).then(
      () => showToast(`Copied ${label} to clipboard`),
      () => fallbackCopy(text, label)
    );
  } else {
    fallbackCopy(text, label);
  }
}

function fallbackCopy(text: string, label: string): void {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showToast(`Copied ${label} to clipboard`);
  } catch {
    showToast(`Select and copy ${label} manually`);
  } finally {
    document.body.removeChild(ta);
  }
}

function downloadFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Downloaded ${filename}`);
}

/**
 * Injects preview-only dark mode simulation styles into iframe srcdoc
 * without mutating the exported email HTML.
 */
function buildPreviewHtml(rawHtml: string, simulatedDarkMode: boolean): string {
  if (!simulatedDarkMode) return rawHtml;
  const simStyle = [
    '<style id="lm-preview-dark-sim">',
    '  html, body, .lm-body-bg { background-color: #0F1115 !important; color: #E8EAED !important; }',
    '  .lm-surface, table[bgcolor="#FFFFFF"], table[bgcolor="#ffffff"], table[bgcolor="#F9FAFB"], table[bgcolor="#f9fafb"] { background-color: #1A1D24 !important; }',
    '  td[style*="background-color:#FFFFFF"], td[style*="background-color:#F9FAFB"] { background-color: #1A1D24 !important; }',
    '  p, h1, h2, h3, span, td { color: #E8EAED !important; }',
    '  a[style*="background-color"] { color: #FFFFFF !important; }',
    '</style>',
  ].join('\n');
  const closeHead = rawHtml.indexOf('</head>');
  if (closeHead !== -1) {
    return rawHtml.slice(0, closeHead) + simStyle + rawHtml.slice(closeHead);
  }
  return simStyle + rawHtml;
}

function renderLintIssues(issues: LintIssue[]): void {
  const list = byId<HTMLDivElement>('lint-list');
  const filtered =
    state.lintFilter === 'all'
      ? issues
      : issues.filter((item) => item.severity === state.lintFilter);

  const nodes: HTMLElement[] = [];

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'lint-card pass';
    const title = document.createElement('div');
    title.className = 'lint-title';
    title.textContent = 'No items match the current filter.';
    empty.appendChild(title);
    nodes.push(empty);
  } else {
    for (const item of filtered) {
      const card = document.createElement('article');
      card.className = `lint-card ${item.severity}`;

      const head = document.createElement('div');
      head.className = 'lint-card-head';

      const title = document.createElement('span');
      title.className = 'lint-title';
      title.textContent = item.title;

      const rule = document.createElement('span');
      rule.className = 'lint-rule';
      rule.textContent = item.nodeName ? `${item.ruleId} · ${item.nodeName}` : item.ruleId;

      head.appendChild(title);
      head.appendChild(rule);

      const msg = document.createElement('p');
      msg.className = 'lint-msg';
      msg.textContent = item.message;

      card.appendChild(head);
      card.appendChild(msg);

      if (item.severity !== 'pass' && item.remediation) {
        const fix = document.createElement('p');
        fix.className = 'lint-fix';
        fix.textContent = `Fix: ${item.remediation}`;
        card.appendChild(fix);
      }

      nodes.push(card);
    }
  }

  list.replaceChildren(...nodes);
}

function renderAll(): void {
  const result = compileFigmaToEmail(state.activeSourceNodes, {
    darkModeSupport: state.darkModeMetaOverride,
    minifyHtml: state.minifyHtml,
    preheader: state.preheaderOverride,
  });
  state.lastResult = result;

  // 1. Preview iframe (sandbox="" prevents any script execution)
  const shell = byId<HTMLDivElement>('preview-shell');
  shell.classList.toggle('mobile', state.viewport === 'mobile');
  shell.classList.toggle('dark-shell', state.simulatedDarkMode);
  const iframe = byId<HTMLIFrameElement>('preview-frame');
  iframe.srcdoc = buildPreviewHtml(result.html, state.simulatedDarkMode);

  // 2. Score & Gmail clipping meter
  const badge = byId<HTMLDivElement>('score-badge');
  badge.classList.remove('warn', 'danger');
  if (result.lint.score < 60) badge.classList.add('danger');
  else if (result.lint.score < 85) badge.classList.add('warn');

  byId<HTMLSpanElement>('score-num').textContent = String(result.lint.score);
  byId<HTMLSpanElement>('score-grade').textContent = `Grade ${result.lint.grade}`;

  const bytes = result.htmlBytes;
  const pct = Math.min(100, Math.round((bytes / GMAIL_CLIPPING_BYTES) * 100));
  byId<HTMLSpanElement>('byte-label').textContent =
    `${formatKilobytes(bytes)} (${bytes.toLocaleString('en-US')} B) / 100.00 KB`;

  const fill = byId<HTMLDivElement>('byte-fill');
  fill.style.width = `${pct}%`;
  fill.classList.remove('warn', 'danger');
  if (bytes >= GMAIL_CLIPPING_BYTES) fill.classList.add('danger');
  else if (bytes >= GMAIL_WARNING_BYTES) fill.classList.add('warn');

  // Stat chips (constructed with safe DOM APIs)
  const chipsWrap = byId<HTMLDivElement>('stat-chips');
  const chipSpecs: Array<{ label: string; cls: string }> = [
    { label: `${result.lint.summary.errors} Errors`, cls: result.lint.summary.errors > 0 ? 'error' : 'pass' },
    { label: `${result.lint.summary.warnings} Warnings`, cls: result.lint.summary.warnings > 0 ? 'warning' : 'pass' },
    { label: `${result.lint.summary.passes} Passed`, cls: 'pass' },
    { label: `${result.ir.widthPx}px Canvas`, cls: '' },
    { label: `${result.ir.stats.buttonsCount} VML CTAs`, cls: '' },
  ];
  chipsWrap.replaceChildren(
    ...chipSpecs.map((spec) => {
      const el = document.createElement('span');
      el.className = spec.cls ? `chip ${spec.cls}` : 'chip';
      el.textContent = spec.label;
      return el;
    })
  );

  byId<HTMLSpanElement>('source-status').textContent = state.sourceLabel;

  // 3. Lint issues
  renderLintIssues(result.lint.issues);

  // 4. Code outputs (strictly textContent)
  byId<HTMLPreElement>('code-html').textContent = result.html;
  byId<HTMLSpanElement>('html-meta').textContent =
    `Outlook MSO/VML HTML · ${formatKilobytes(result.htmlBytes)}`;

  byId<HTMLPreElement>('code-mjml').textContent = result.mjml;
  byId<HTMLSpanElement>('mjml-meta').textContent =
    `MJML 4 · ${result.mjml.length.toLocaleString('en-US')} chars`;

  byId<HTMLPreElement>('code-tsx').textContent = result.reactEmailTsx;
  byId<HTMLSpanElement>('tsx-meta').textContent =
    `React Email TSX · ${result.reactEmailTsx.length.toLocaleString('en-US')} chars`;

  const esp = buildEspExportPayload(result, state.espTarget);
  byId<HTMLPreElement>('code-esp').textContent = esp.payload;
}

function populateSourceSelect(): void {
  const select = byId<HTMLSelectElement>('sample-select');
  const options: HTMLOptionElement[] = [];

  if (state.figmaSelectionNodes.length > 0) {
    const opt = document.createElement('option');
    opt.value = '__figma_selection__';
    opt.textContent = `Figma Selection (${state.figmaSelectionNodes.length} node${state.figmaSelectionNodes.length > 1 ? 's' : ''})`;
    options.push(opt);
  }

  for (const sample of SAMPLE_FIXTURES) {
    const opt = document.createElement('option');
    opt.value = sample.id;
    opt.textContent = `Demo: ${sample.label}`;
    options.push(opt);
  }

  select.replaceChildren(...options);
}

function syncSettingsControlsToSource(node: FigmaNodeInput | FigmaNodeInput[]): void {
  const first = Array.isArray(node) ? node[0] : node;
  const darkCheckbox = byId<HTMLInputElement>('opt-dark-meta');
  const preheaderInput = byId<HTMLInputElement>('opt-preheader');
  darkCheckbox.checked = first?.darkModeSupport !== false;
  preheaderInput.value = first?.preheader ?? '';
  state.darkModeMetaOverride = undefined;
  state.preheaderOverride = undefined;
}

function init(): void {
  populateSourceSelect();
  syncSettingsControlsToSource(state.activeSourceNodes);

  const sampleSelect = byId<HTMLSelectElement>('sample-select');
  sampleSelect.addEventListener('change', () => {
    const val = sampleSelect.value;
    if (val === '__figma_selection__' && state.figmaSelectionNodes.length > 0) {
      state.activeSourceNodes = state.figmaSelectionNodes;
      state.sourceLabel = `Figma Selection (${state.figmaSelectionNodes.length})`;
    } else {
      const found = SAMPLE_FIXTURES.find((s) => s.id === val) ?? SAMPLE_FIXTURES[0];
      state.activeSourceNodes = found.node;
      state.sourceLabel = `Demo: ${found.label}`;
    }
    syncSettingsControlsToSource(state.activeSourceNodes);
    renderAll();
  });

  byId<HTMLButtonElement>('btn-refresh-figma').addEventListener('click', () => {
    window.parent.postMessage({ pluginMessage: { type: 'refresh-selection' } }, '*');
    showToast('Requested Figma selection sync');
  });

  // Viewport toggles
  const btnDesktop = byId<HTMLButtonElement>('btn-desktop');
  const btnMobile = byId<HTMLButtonElement>('btn-mobile');
  btnDesktop.addEventListener('click', () => {
    state.viewport = 'desktop';
    btnDesktop.classList.add('active');
    btnMobile.classList.remove('active');
    renderAll();
  });
  btnMobile.addEventListener('click', () => {
    state.viewport = 'mobile';
    btnMobile.classList.add('active');
    btnDesktop.classList.remove('active');
    renderAll();
  });

  // Simulated Dark Mode toggle
  const btnDark = byId<HTMLButtonElement>('btn-dark-toggle');
  btnDark.addEventListener('click', () => {
    state.simulatedDarkMode = !state.simulatedDarkMode;
    btnDark.classList.toggle('active', state.simulatedDarkMode);
    btnDark.textContent = state.simulatedDarkMode
      ? 'Simulated Dark Mode: ON'
      : 'Simulated Dark Mode: OFF';
    renderAll();
  });

  // Export settings
  byId<HTMLInputElement>('opt-dark-meta').addEventListener('change', (ev) => {
    state.darkModeMetaOverride = (ev.target as HTMLInputElement).checked;
    renderAll();
  });
  byId<HTMLInputElement>('opt-minify').addEventListener('change', (ev) => {
    state.minifyHtml = (ev.target as HTMLInputElement).checked;
    renderAll();
  });
  byId<HTMLInputElement>('opt-preheader').addEventListener('input', (ev) => {
    state.preheaderOverride = (ev.target as HTMLInputElement).value;
    renderAll();
  });

  // Tabs
  document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab as UiState['activeTab'];
      if (!targetTab) return;
      state.activeTab = targetTab;
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      byId<HTMLDivElement>(`panel-${targetTab}`).classList.add('active');
    });
  });

  // Lint filter buttons
  document.querySelectorAll<HTMLButtonElement>('#lint-filter-group button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = btn.dataset.filter as UiState['lintFilter'];
      if (!f) return;
      state.lintFilter = f;
      document.querySelectorAll('#lint-filter-group button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (state.lastResult) renderLintIssues(state.lastResult.lint.issues);
    });
  });

  // Copy & Download actions
  byId<HTMLButtonElement>('copy-html').addEventListener('click', () => {
    if (state.lastResult) copyTextSafe(state.lastResult.html, 'Outlook-safe HTML');
  });
  byId<HTMLButtonElement>('dl-html').addEventListener('click', () => {
    if (state.lastResult) downloadFile('layoutmail-email.html', state.lastResult.html, 'text/html');
  });

  byId<HTMLButtonElement>('copy-mjml').addEventListener('click', () => {
    if (state.lastResult) copyTextSafe(state.lastResult.mjml, 'MJML');
  });
  byId<HTMLButtonElement>('dl-mjml').addEventListener('click', () => {
    if (state.lastResult) downloadFile('layoutmail-email.mjml', state.lastResult.mjml, 'application/xml');
  });

  byId<HTMLButtonElement>('copy-tsx').addEventListener('click', () => {
    if (state.lastResult) copyTextSafe(state.lastResult.reactEmailTsx, 'React Email TSX');
  });
  byId<HTMLButtonElement>('dl-tsx').addEventListener('click', () => {
    if (state.lastResult) downloadFile('LayoutMailEmail.tsx', state.lastResult.reactEmailTsx, 'text/plain');
  });

  byId<HTMLSelectElement>('esp-select').addEventListener('change', (ev) => {
    state.espTarget = (ev.target as HTMLSelectElement).value as EspTarget;
    renderAll();
  });
  byId<HTMLButtonElement>('copy-esp').addEventListener('click', () => {
    if (!state.lastResult) return;
    const esp = buildEspExportPayload(state.lastResult, state.espTarget);
    copyTextSafe(esp.payload, `${esp.provider.toUpperCase()} payload`);
  });
  byId<HTMLButtonElement>('dl-esp').addEventListener('click', () => {
    if (!state.lastResult) return;
    const esp = buildEspExportPayload(state.lastResult, state.espTarget);
    downloadFile(esp.filename, esp.payload, esp.mimeType);
  });

  // Listen for Figma sandbox messages
  window.addEventListener('message', (event: MessageEvent) => {
    const msg = event.data?.pluginMessage;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'selection-ast' && Array.isArray(msg.nodes)) {
      state.figmaSelectionNodes = msg.nodes as FigmaNodeInput[];
      populateSourceSelect();
      if (state.figmaSelectionNodes.length > 0) {
        state.activeSourceNodes = state.figmaSelectionNodes;
        state.sourceLabel = `Figma: ${msg.pageName ?? 'Page'} (${state.figmaSelectionNodes.length})`;
        sampleSelect.value = '__figma_selection__';
        syncSettingsControlsToSource(state.activeSourceNodes);
        renderAll();
      }
    }
  });

  renderAll();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
