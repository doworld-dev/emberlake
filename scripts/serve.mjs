import { createServer } from 'node:http';
import { page } from './build.mjs';

const port = Number(process.env.PORT ?? 4173);
createServer(async (req, res) => {
  if (req.url !== '/' && req.url !== '/index.html') {
    res.writeHead(404).end();
    return;
  }
  try {
    const html = await page();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
  } catch (error) {
    console.error(error);
    res.writeHead(500).end('Build failed');
  }
}).listen(port, '127.0.0.1', () => console.log('Emberlake · http://127.0.0.1:' + port));
