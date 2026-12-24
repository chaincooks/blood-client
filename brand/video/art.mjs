import { launch } from './lib.mjs'; import fs from 'fs'
const only = process.argv[2], put = (f, d) => fs.writeFileSync('a/' + f, Buffer.from(d.split(',')[1], 'base64'))
const b = await launch(), p = await b.newPage(); p.setDefaultTimeout(90000)
await p.goto('file://' + process.cwd() + '/land.html')
for (const [n, i, h] of [['sky', 0, 2200], ['far', 1, 1400], ['mid', 2, 1400], ['near', 3, 1400]]) { const t = Date.now(); put(n + '.png', await p.evaluate(([w, h, i]) => draw(w, h, i), [1240, h, i])); console.log(n, Date.now() - t) }
if (!only) { await p.goto('file://' + process.cwd() + '/../pw/drop.html')
for (let i = 0; i < 60; i++) { const e = 1 - (1 - i / 59) ** 3; put(`spin/${i}.png`, await p.evaluate((o) => draw(560, 700, o), { light: 0, yaw: -3.4 + e * 3.0, pitch: .10, cuts: 1 })) }
put('drop.png', await p.evaluate(() => draw(640, 800, { light: .9, yaw: 0, pitch: .05, cuts: 0 }))); put('hilldrop.png', await p.evaluate(() => draw(640, 800, { light: 1, yaw: -.35, pitch: .02, cuts: 1 }))) }
await p.setViewportSize({ width: 1300, height: 700 }); await p.setContent(`<body style="margin:0;background:#777;display:flex;gap:6px">${['sky', 'far', 'mid', 'near'].map((n) => `<img height=690 src="data:image/png;base64,${fs.readFileSync(`a/${n}.png`).toString('base64')}">`).join('')}`); await p.waitForTimeout(300); await p.screenshot({ path: 'art.png' }); await b.close()
