#!/usr/bin/env node
// Runs the agent check on this computer: claude mcp add blood -- node <this file>
import { createInterface } from 'node:readline'
import { answer } from './agent.mjs'
for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue
  let m; try { m = JSON.parse(line) } catch { console.log('{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}'); continue }
  answer(m).then((a) => a && console.log(JSON.stringify(a)))
}
