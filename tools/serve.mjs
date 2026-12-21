// A static file server for development: node tools/serve.mjs [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
  port = +(process.argv[2] || 8080);
const type = {
  '.html': 'text/html',
  '.mjs': 'text/javascript',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
};
const nope = (r, code, s) => {
  if (!r.headersSent) r.writeHead(code);
  r.end(s);
};
http
  .createServer((q, r) => {
    try {
      let f = decodeURIComponent(q.url.split('?')[0]);
      if (f.endsWith('/')) f += 'index.html';
      const p = path.resolve(root, '.' + path.posix.normalize('/' + f)),
        rel = path.relative(root, p);
      if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(p) || !fs.statSync(p).isFile())
        return nope(r, 404, 'not here');
      const s = fs.createReadStream(p);
      s.on('error', () => nope(r, 500, 'cannot read'));
      s.once('open', () => {
        r.writeHead(200, {
          'content-type': type[path.extname(p)] || 'application/octet-stream',
          'cache-control': 'no-store',
        });
        s.pipe(r);
      });
    } catch {
      nope(r, 400, 'bad request');
    }
  })
  .listen(port, '0.0.0.0', () => console.log('serving', root, 'on', port));
