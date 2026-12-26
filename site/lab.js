/** Makes the function that runs the Blood inspector on a program's bytes. */
export function inspector(loading) {
  const lab = loading.then(({ instance }) => { instance.exports.__wasm_call_ctors(); return instance.exports })
  return (bytes) => run(lab, bytes)
}

async function run(lab, bytes) {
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
