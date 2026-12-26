import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');
const pluginSrcDir = resolve(rootDir, 'plugin');
const outDir = resolve(rootDir, 'dist', 'plugin');

async function buildPlugin() {
  mkdirSync(outDir, { recursive: true });

  // 1. Validate and copy manifest.json
  const manifestPath = resolve(pluginSrcDir, 'manifest.json');
  const manifestRaw = readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(manifestRaw);

  if (manifest.api !== '1.0.0') {
    throw new Error(`Invalid Figma manifest api: expected "1.0.0", got "${manifest.api}"`);
  }
  if (!Array.isArray(manifest.editorType) || !manifest.editorType.includes('figma')) {
    throw new Error('Invalid Figma manifest editorType: must include "figma"');
  }
  const allowedDomains = manifest.networkAccess?.allowedDomains;
  if (!Array.isArray(allowedDomains) || allowedDomains.length !== 1 || allowedDomains[0] !== 'none') {
    throw new Error('LayoutMail Core manifest must strictly declare networkAccess.allowedDomains = ["none"]');
  }

  writeFileSync(resolve(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  // 2. Bundle Figma sandbox code.ts -> dist/plugin/code.js
  await esbuild.build({
    entryPoints: [resolve(pluginSrcDir, 'code.ts')],
    outfile: resolve(outDir, 'code.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2017',
    minify: false,
    logLevel: 'silent',
  });

  // 3. Bundle UI app into a self-contained zero-CDN dist/plugin/ui.html
  const uiBundleResult = await esbuild.build({
    entryPoints: [resolve(pluginSrcDir, 'ui-app.ts')],
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    minify: false,
    logLevel: 'silent',
  });

  const bundledJs = uiBundleResult.outputFiles[0].text;
  // Prevent accidental </script> breakout inside inline HTML script tag
  const safeInlineJs = bundledJs.replace(/<\/script>/gi, '<\\/script>');

  const cssRaw = readFileSync(resolve(pluginSrcDir, 'ui.css'), 'utf8');
  const htmlTemplate = readFileSync(resolve(pluginSrcDir, 'ui.html'), 'utf8');

  if (!htmlTemplate.includes('/* __LAYOUTMAIL_UI_CSS__ */') || !htmlTemplate.includes('/* __LAYOUTMAIL_UI_JS__ */')) {
    throw new Error('plugin/ui.html is missing CSS or JS inline placeholders.');
  }

  const finalUiHtml = htmlTemplate
    .replace('/* __LAYOUTMAIL_UI_CSS__ */', () => cssRaw)
    .replace('/* __LAYOUTMAIL_UI_JS__ */', () => safeInlineJs);

  writeFileSync(resolve(outDir, 'ui.html'), finalUiHtml, 'utf8');

  console.log(
    `[LayoutMail] Built Figma plugin bundle in dist/plugin/ (manifest.json, code.js, ui.html ${(
      Buffer.byteLength(finalUiHtml, 'utf8') / 1024
    ).toFixed(1)} KB — zero CDN)`
  );
}

buildPlugin().catch((err) => {
  console.error('[LayoutMail] Plugin build failed:', err);
  process.exit(1);
});
