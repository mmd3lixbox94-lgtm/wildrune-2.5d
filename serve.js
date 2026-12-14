// Local preview only: node serve.js, then open http://localhost:8430/dashboard.html
const http = require('http'), fs = require('fs'), path = require('path');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
http.createServer((req, res) => {
  const name = path.basename(new URL(req.url, 'http://x').pathname) || 'index.html', type = TYPES[path.extname(name)];
  fs.readFile(path.join(__dirname, name), (err, data) => {
    if (err || !type) return res.writeHead(404).end('Not found');
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(data);
  });
}).listen(8430, '127.0.0.1', () => console.log('http://localhost:8430/dashboard.html'));
