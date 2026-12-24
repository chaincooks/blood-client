// Set this to https://github.com/chaincooks/blood-client once the repository is public, and the
// GitHub links and install steps appear.
export const REPO = ''
export const $ = (id) => document.getElementById(id)
export const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k != null && k !== '')); return e }
export const num = (n) => n.toLocaleString('en-US')
if (REPO) for (const a of document.querySelectorAll('.repo')) { a.href = REPO; a.hidden = false }

const lab = WebAssembly.instantiateStreaming(fetch('inspect.wasm')).then(({ instance }) => { instance.exports.__wasm_call_ctors(); return instance.exports })

/** Runs the Blood inspector on a program's bytes. */
export async function inspect(bytes) {
  const e = await lab, OUT = 65536
  const p = e.blood_alloc(bytes.length || 1, 16) >>> 0, out = e.blood_alloc(OUT, 16) >>> 0
  if (!p || !out) throw Error('That file is too big to test here.')
  try {
    new Uint8Array(e.memory.buffer, p, bytes.length).set(bytes)
    const n = e.inspect(p, bytes.length, out, OUT) >>> 0
    const r = JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, out, n).slice()))
    if (r.error) throw Error(`This isn't a program we can test: ${r.error}.`)
    return r
  } finally { e.blood_free(p, bytes.length || 1); e.blood_free(out, OUT) }
}

export async function copy(button, text) {
  const was = button.textContent
  try { await navigator.clipboard.writeText(text); button.textContent = 'Copied' } catch { button.textContent = "Couldn't copy" }
  setTimeout(() => { button.textContent = was }, 1600)
}

export function save(name, blob) {
  const a = make('a', { href: URL.createObjectURL(blob), download: name })
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
