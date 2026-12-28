// Draws the Kleos logo and writes every icon the app uses.
// Run: node scripts/build-logo.mjs   (needs Playwright's Chromium)
// The SVGs land in design/, the PNGs in public/. Do not edit the PNGs by hand.
import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'

const NAVY = '#000618'
const gold = `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe09a"/><stop offset=".5" stop-color="#eeb64b"/><stop offset="1" stop-color="#c98a26"/></linearGradient>`

// A pointed leaf lying along the x axis, from 0 to `l`, `w` wide.
const leaf = (l, w) => `M0 0C${l * 0.25} ${-w * 0.75} ${l * 0.7} ${-w * 0.6} ${l} 0C${l * 0.7} ${w * 0.6} ${l * 0.25} ${w * 0.75} 0 0Z`

// The K: a column, a leg, and an upper arm that is a laurel leaf. 100 x 120, centred on 0,0.
const K = `<g fill="url(#g)"><path d="M-44 -60H-18V60H-44Z"/><path d="M-10 6L10 -8L52 60H20Z"/><path transform="translate(-10 0) rotate(-46)" d="${leaf(88, 38)}"/></g>`

// Two laurel branches, open at the top. One is drawn, the other is its mirror.
function wreath(r) {
  const at = (deg, rr = r) => [Math.sin((deg * Math.PI) / 180) * rr, Math.cos((deg * Math.PI) / 180) * rr] // 0 = bottom, going up the right side
  const n = (v) => v.map((x) => x.toFixed(1)).join(' ')
  let out = `<path d="M${n(at(4))}A${r} ${r} 0 0 0 ${n(at(140))}" fill="none" stroke="url(#g)" stroke-width="4.5" stroke-linecap="round"/>`
  for (let i = 0; i < 7; i++) {
    const deg = 18 + i * 19
    const size = 1 - i * 0.05
    for (const [turn, l] of [[-30, 36], [30, 32]]) out += `<path transform="translate(${n(at(deg))}) rotate(${(-deg + turn).toFixed(1)})" d="${leaf(l * size, 17 * size)}"/>`
  }
  out += `<path transform="translate(${n(at(139))}) rotate(-139)" d="${leaf(24, 12)}"/>`
  return `<g fill="url(#g)">${out}</g><g fill="url(#g)" transform="scale(-1 1)">${out}</g>`
}

const svg = (w, h, inner, bg = NAVY) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs>${gold}</defs>${bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : ''}${inner}</svg>`
const full = (cx, cy, s) => `<g transform="translate(${cx} ${cy}) scale(${s})">${wreath(108)}<g transform="translate(-4 -6) scale(1.02)">${K}</g></g>`
const small = (cx, cy, s) => `<g transform="translate(${cx} ${cy}) scale(${s})">${K}</g>`

const word = (x, y, size, anchor = 'middle') => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Recursive" font-weight="800" font-size="${size}" letter-spacing="${size * 0.16}" fill="#fdf6ea">KLEOS</text>`

const art = {
  'icon.svg': svg(512, 512, full(256, 256, 1.62)),
  'icon-maskable.svg': svg(512, 512, full(256, 256, 1.24)),
  'mark.svg': svg(512, 512, small(252, 256, 3.1)),
  'logo.svg': svg(528, 360, full(264, 142, 0.98) + word(270, 334, 62)),
  'share.svg': svg(1200, 630, full(300, 315, 1.75) + word(560, 318, 112, 'start') + `<text x="564" y="384" font-family="Recursive" font-weight="500" font-size="35" fill="#f0bd58">Every win, saved.</text>`),
}
for (const [name, text] of Object.entries(art)) writeFileSync(`design/${name}`, `${text}\n`)

const out = [
  ['icon.svg', 'icon-512.png', 512, 512], ['icon.svg', 'icon-192.png', 192, 192], ['icon.svg', 'apple-touch-icon.png', 180, 180],
  ['icon-maskable.svg', 'icon-512-maskable.png', 512, 512], ['mark.svg', 'logo-mark.png', 144, 144], ['mark.svg', 'favicon.png', 64, 64],
  ['logo.svg', 'logo.png', 1056, 720], ['share.svg', 'share.png', 1200, 630],
]
const font = readFileSync('src/fonts/recursive.woff2').toString('base64')
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH })
const page = await browser.newPage()
for (const [from, to, width, height] of out) {
  await page.setViewportSize({ width, height })
  await page.setContent(`<style>@font-face{font-family:Recursive;font-weight:400 900;src:url(data:font/woff2;base64,${font})}body{margin:0}svg{display:block;width:${width}px;height:${height}px}</style>${art[from]}`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `public/${to}` })
}
await browser.close()
