import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const outDir = resolve(process.cwd(), 'dist')
const html = readFileSync(resolve(outDir, 'index.html'), 'utf8')
const sw = readFileSync(resolve(outDir, 'sw.js'), 'utf8')

function getAttr(tag, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')
  const match = tag.match(re)
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : ''
}

function normalizeLocalRef(raw) {
  if (!raw || /^(?:https?:|data:|blob:|\/\/)/i.test(raw)) return null
  return raw.replace(/^\//, '').split(/[?#]/)[0] || null
}

const assetRefs = new Set()
for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
  const tag = m[0]
  const rel = getAttr(tag, 'rel').toLowerCase().split(/\s+/)
  if (rel.includes('modulepreload') || rel.includes('stylesheet') || rel.includes('manifest')) {
    const ref = normalizeLocalRef(getAttr(tag, 'href'))
    if (ref) assetRefs.add(ref)
  }
}
for (const m of html.matchAll(/<script\b[^>]*>/gi)) {
  const tag = m[0]
  const ref = normalizeLocalRef(getAttr(tag, 'src'))
  if (ref) assetRefs.add(ref)
}

const precacheMatch = sw.match(/precacheAndRoute\(\[(.*?)\]/)
if (!precacheMatch) {
  console.error('verify-sw-precache: could not find precacheAndRoute([...]) in dist/sw.js')
  process.exit(1)
}

const precacheUrls = [...precacheMatch[1].matchAll(/url:"([^"]+)"/g)].map((m) => m[1])
const seen = new Set()
const duplicates = []
for (const url of precacheUrls) {
  if (seen.has(url)) {
    duplicates.push(url)
  } else {
    seen.add(url)
  }
}

const missing = [...assetRefs].filter((ref) => !seen.has(ref))
if (missing.length > 0 || duplicates.length > 0) {
  if (missing.length > 0) {
    console.error(
      `verify-sw-precache: index.html assets missing from sw.js precache: ${missing.join(', ')}`,
    )
  }
  if (duplicates.length > 0) {
    console.error(
      `verify-sw-precache: duplicate entries in sw.js precache: ${[...new Set(duplicates)].join(', ')}`,
    )
  }
  process.exit(1)
}

console.log(
  `verify-sw-precache: ok (${seen.size} precache entries, ${assetRefs.size} index.html refs checked, 0 duplicates, 0 missing)`,
)
