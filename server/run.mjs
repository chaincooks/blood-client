// Runs inside the throwaway machine: reads one job from a file and prints its result as JSON.
import { readFile } from 'node:fs/promises'
import { job } from './build.mjs'
process.stdout.write('\n@@' + JSON.stringify(await job(JSON.parse(await readFile(process.argv[2], 'utf8')))))
