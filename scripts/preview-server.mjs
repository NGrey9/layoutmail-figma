import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');
const docsDir = resolve(rootDir, 'docs');
const pluginUiPath = resolve(rootDir, 'dist', 'plugin', 'ui.html');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const port = Number(process.env.PORT ?? 4173);

const server = createServer((req, res) => {
  const urlPath = (req.url ?? '/').split('?')[0];

  if (urlPath === '/plugin' || urlPath === '/plugin/') {
    if (!existsSync(pluginUiPath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('dist/plugin/ui.html not built yet. Run: npm run build');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(readFileSync(pluginUiPath));
    return;
  }

  const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const candidate = resolve(docsDir, relative);
  if (!candidate.startsWith(docsDir) || !existsSync(candidate)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = extname(candidate).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
  res.end(readFileSync(candidate));
});

server.listen(port, '127.0.0.1', () => {
  console.log(`LayoutMail Local Preview Server running:`);
  console.log(`  Landing Page:    http://127.0.0.1:${port}/`);
  console.log(`  Plugin Live UI:  http://127.0.0.1:${port}/plugin`);
  console.log(`  Privacy / Terms: http://127.0.0.1:${port}/privacy.html`);
});
