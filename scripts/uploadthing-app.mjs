// Which UploadThing app a token or a file belongs to, without showing any secret. Runs on your own computer and
// makes no network calls.
//
//   pbpaste | node scripts/uploadthing-app.mjs token        a token on stdin (macOS: copied to the clipboard)
//   node scripts/uploadthing-app.mjs token --env-file FILE  the UPLOADTHING_TOKEN line of a file, e.g. one made by
//                                                           `vercel env pull --environment=production FILE`
//   node scripts/uploadthing-app.mjs file <url-or-key> <appId>   whether a file was issued for that app
//
// A token is base64 of {"apiKey":"sk_...","appId":"...","regions":[...]}. This prints the app ID and regions, and a
// one-way fingerprint of the key (the first 12 hex digits of its SHA-256) so two tokens can be compared without
// either key being shown. The key itself is never printed. A file's URL names its app (https://<appId>.ufs.sh/f/...),
// and its key starts with a code derived from the app ID; the second command checks that code with UploadThing's
// own verifyKey.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const [command, ...rest] = process.argv.slice(2)

function decodeToken(raw) {
  const token = raw.trim().replace(/^UPLOADTHING_TOKEN=/, '').replace(/^["']|["']$/g, '')
  if (!token) throw new Error('The token is empty. (Vercel does not return the value of a Sensitive variable.)')
  let parsed
  try {
    parsed = JSON.parse(Buffer.from(token, 'base64').toString('utf8'))
  } catch {
    throw new Error('That is not an UploadThing v7 token (base64 JSON).')
  }
  if (typeof parsed.appId !== 'string' || typeof parsed.apiKey !== 'string')
    throw new Error('The token has no appId or apiKey.')
  return {
    appId: parsed.appId,
    regions: Array.isArray(parsed.regions) ? parsed.regions : [],
    keyKind: parsed.apiKey.startsWith('sk_live_') ? 'live' : parsed.apiKey.startsWith('sk_test_') ? 'test' : 'unknown',
    fingerprint: createHash('sha256').update(parsed.apiKey).digest('hex').slice(0, 12),
  }
}

async function readStdin() {
  let data = ''
  for await (const chunk of process.stdin) data += chunk
  return data
}

async function main() {
  if (command === 'token') {
    const fileAt = rest.indexOf('--env-file')
    let raw
    if (fileAt >= 0) {
      const line = readFileSync(rest[fileAt + 1], 'utf8')
        .split('\n')
        .find((l) => l.startsWith('UPLOADTHING_TOKEN='))
      if (line === undefined) throw new Error('That file has no UPLOADTHING_TOKEN line.')
      raw = line
    } else raw = await readStdin()
    const t = decodeToken(raw)
    console.log(`App ID:          ${t.appId}`)
    console.log(`Regions:         ${t.regions.join(', ') || '(none listed)'}`)
    console.log(`Key kind:        ${t.keyKind}`)
    console.log(`Key fingerprint: ${t.fingerprint} (compare between tokens; this is not the key)`)
    console.log(`Its files live at https://${t.appId}.ufs.sh/f/<key>`)
    return
  }
  if (command === 'file') {
    const [target, appId] = rest
    if (!target || !appId) throw new Error('Usage: node scripts/uploadthing-app.mjs file <url-or-key> <appId>')
    let key = target
    if (/^https?:\/\//.test(target)) {
      const url = new URL(target)
      const sub = url.hostname.endsWith('.ufs.sh') ? url.hostname.slice(0, -'.ufs.sh'.length) : null
      if (sub) console.log(`The URL names app ${sub}${sub === appId ? ' (the same app)' : ` (not ${appId})`}.`)
      key = url.pathname.split('/').filter(Boolean).pop()
    }
    const { verifyKey } = await import('@uploadthing/shared')
    const { runSync } = await import('effect/Micro')
    const belongs = runSync(verifyKey(key, appId))
    console.log(`File key ${key.slice(0, 16)}… ${belongs ? 'was' : 'was NOT'} issued for app ${appId}.`)
    return
  }
  console.log('Usage: see the comment at the top of scripts/uploadthing-app.mjs')
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
