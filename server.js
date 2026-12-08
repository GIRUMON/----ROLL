import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/rules.js', ['rules.js', 'text/javascript']],
  ['/data.js', ['data.js', 'text/javascript']],
  ['/battle.js', ['battle.js', 'text/javascript']],
]);
const port = Number(process.env.PORT ?? 4173);
createServer(async (request, response) => {
  const file = files.get(request.url.split('?')[0]);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(new URL('public/' + file[0], import.meta.url));
    response.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(500).end('Could not read application file.');
  }
}).on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
}).listen(port, '127.0.0.1', () => {
  console.log('Everything is Loot  http://127.0.0.1:' + port);
});
