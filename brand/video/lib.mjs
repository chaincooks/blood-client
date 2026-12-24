import { createRequire } from 'module'; import fs from 'fs'
const { chromium } = createRequire(new URL('../pw/x.js', import.meta.url))('playwright')
const find = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? find(d + '/' + e.name) : /^chrome-headless-shell$|^headless_shell$/.test(e.name) ? [d + '/' + e.name] : [])
export const launch = () => chromium.launch({ executablePath: find(process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1259')[0], args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--allow-file-access-from-files'] })
