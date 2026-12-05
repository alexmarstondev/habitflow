/** Copies frontend/dist into desktop/dist so electron-builder can package it
 *  (builder refuses to reach outside the project directory). */
'use strict'

const fs = require('node:fs')
const path = require('node:path')

const from = path.resolve(__dirname, '..', 'frontend', 'dist')
const to = path.join(__dirname, 'dist')

if (!fs.existsSync(path.join(from, 'index.html'))) {
  console.error('[copy-dist] frontend/dist/index.html missing — run `npm run build` in frontend/ first.')
  process.exit(1)
}
fs.rmSync(to, { recursive: true, force: true })
fs.cpSync(from, to, { recursive: true })
console.log(`[copy-dist] ${from} -> ${to}`)
