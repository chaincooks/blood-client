import { launch } from './lib.mjs'; import fs from 'fs'
const [w, n] = process.argv.slice(2).map(Number), b = await launch(), p = await b.newPage({ viewport: { width: 1080, height: 1920 } }); p.on('pageerror', (e) => { console.log('ERR', e.message); process.exit(1) })
await p.goto('file://' + process.cwd() + '/scene.html'); await p.evaluate(() => ready)
const from = Math.floor(600 * w / n), to = Math.floor(600 * (w + 1) / n)
for (let i = from; i < to; i++) { await p.evaluate(async (t) => { seek(t); const s = document.getElementById('spin'); if (s.src) await s.decode() }, i / 60); fs.writeFileSync(`f/${i}.jpg`, await p.screenshot({ type: 'jpeg', quality: 97 })) }
await b.close()
