// Serves the site and its compile service on this computer: node server/dev.mjs [port]
import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { job } from './build.mjs'
const ROOT = new URL('../site', import.meta.url).pathname, PORT = +(process.argv[2] ?? 8931)
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', wasm: 'application/wasm', svg: 'image/svg+xml', json: 'application/json', png: 'image/png', webp: 'image/webp' }
const HEADERS = Object.fromEntries(JSON.parse(await readFile(ROOT + '/vercel.json')).headers[0].headers.map((h) => [h.key, h.value]))
const own = [`127.0.0.1:${PORT}`, `localhost:${PORT}`]
let busy = 0
http.createServer(async (q, r) => {
  const send = (code, type, body) => { r.writeHead(code, { ...HEADERS, 'content-type': type, 'cache-control': 'no-store' }); r.end(body) }
  // Other websites can reach a local server through your browser. Only this page may use it.
  if (!own.includes(q.headers.host) || (q.headers.origin && !own.includes(q.headers.origin.replace('http://', '')))) return send(403, 'text/plain', 'no')
  const path = q.url.split('?')[0]
  if (path === '/api/build') {
    if (q.method === 'GET') return send(200, TYPES.json, '{"ready":true,"where":"this computer"}')
    if (q.method !== 'POST' || !/^application\/json/.test(q.headers['content-type'] ?? '')) return send(405, 'text/plain', 'no')
    if (busy >= 2) return send(429, TYPES.json, '{"ok":false,"why":"Two builds are already running. Try again in a moment."}')
    busy++
    try {
      let body = ''
      for await (const b of q) { body += b; if (body.length > 500_000) return send(413, TYPES.json, '{"ok":false,"why":"That program is too long to compile here."}') }
      send(200, TYPES.json, JSON.stringify(await job(JSON.parse(body))))
    } catch (e) { console.error(e); send(500, TYPES.json, '{"ok":false,"why":"The compile service had a problem."}') } finally { busy-- }
    return
  }
  const file = path === '/' ? '/index.html' : /\.\w+$/.test(path) ? path : path + '.html'
  if (!/^\/[\w./-]+$/.test(file) || file.includes('..')) return send(404, 'text/plain', 'not found')
  try { send(200, TYPES[file.split('.').pop()] ?? 'application/octet-stream', await readFile(ROOT + file)) } catch { send(404, 'text/plain', 'not found') }
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}`))
