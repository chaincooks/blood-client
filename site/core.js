import { inspector } from './lab.js'
// Empty hides the GitHub links and install steps.
export const REPO = 'https://github.com/chaincooks/blood-client'
export const $ = (id) => document.getElementById(id)
export const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k != null && k !== '')); return e }
export const num = (n) => n.toLocaleString('en-US')
if (REPO) for (const a of document.querySelectorAll('.repo')) { a.href = REPO; a.hidden = false }

export const inspect = inspector(WebAssembly.instantiateStreaming(fetch('inspect.wasm')))

export async function copy(button, text) {
  const was = button.textContent
  try { await navigator.clipboard.writeText(text); button.textContent = 'Copied' } catch { button.textContent = "Couldn't copy" }
  setTimeout(() => { button.textContent = was }, 1600)
}

export function save(name, blob) {
  const a = make('a', { href: URL.createObjectURL(blob), download: name })
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
