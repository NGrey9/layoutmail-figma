'use strict';

(function initLayoutMailDocs() {
  const navToggle = document.getElementById('nav-toggle');
  const primaryNav = document.getElementById('primary-nav');

  if (navToggle && primaryNav) {
    navToggle.addEventListener('click', () => {
      const expanded = navToggle.getAttribute('aria-expanded') === 'true';
      navToggle.setAttribute('aria-expanded', String(!expanded));
      primaryNav.classList.toggle('is-open', !expanded);
    });
  }

  const copyButtons = document.querySelectorAll('.copy-btn[data-copy-target]');
  for (const btn of copyButtons) {
    btn.addEventListener('click', async () => {
      const targetId = btn.getAttribute('data-copy-target');
      if (!targetId) return;
      const codeEl = document.getElementById(targetId);
      if (!codeEl) return;
      const text = codeEl.textContent || '';
      const defaultLabel = btn.getAttribute('data-label') || 'Copy';

      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text);
          btn.textContent = 'Copied';
        } else {
          btn.textContent = 'Select & copy';
        }
      } catch {
        btn.textContent = 'Copy failed';
      }

      window.setTimeout(() => {
        btn.textContent = defaultLabel;
      }, 1800);
    });
  }
})();
