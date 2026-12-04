// The few things the local-setup scripts do to files and to the terminal: keep a copy before changing an env file,
// write it whole or not at all and readable only by its owner, and take a secret from the keyboard without showing it.
import { chmodSync, copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)

export const readText = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : '')

/** Saves a copy beside the file, readable only by its owner, and returns the copy's path. Null when there is no file. */
export function backup(path: string): string | null {
  if (!existsSync(path)) return null
  let copy = `${path}.backup-${stamp()}`
  for (let n = 2; existsSync(copy); n++) copy = `${path}.backup-${stamp()}-${n}`
  copyFileSync(path, copy)
  chmodSync(copy, 0o600)
  return copy
}

/** Writes the whole file or none of it, readable only by its owner. */
export function writePrivate(path: string, text: string) {
  const tmp = join(dirname(path), `.${basename(path)}.tmp-${process.pid}`)
  writeFileSync(tmp, text, { mode: 0o600 })
  renameSync(tmp, path)
  chmodSync(path, 0o600)
}

/** Reads one line without showing it. Where there is no terminal (a pipe), the whole input is the value. */
export function hidden(prompt: string): Promise<string> {
  const stdin = process.stdin
  if (!stdin.isTTY) {
    return new Promise((done) => {
      let all = ''
      stdin.setEncoding('utf8')
      stdin.on('data', (chunk) => (all += chunk))
      stdin.on('end', () => done(all))
    })
  }
  process.stdout.write(prompt)
  stdin.setRawMode(true)
  stdin.resume()
  stdin.setEncoding('utf8')
  return new Promise((done, refuse) => {
    let value = ''
    const finish = (ok: boolean) => {
      stdin.setRawMode(false)
      stdin.pause()
      stdin.off('data', onData)
      process.stdout.write('\n')
      if (ok) done(value)
      else refuse(new Error('Cancelled. Nothing was changed.'))
    }
    const onData = (chunk: string) => {
      // A terminal may wrap a paste in markers; they are not part of what was pasted.
      for (const ch of chunk.replace(/\u001b\[20[01]~/g, '')) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') return finish(true)
        if (ch === '\u0003') return finish(false)
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1)
        else value += ch
      }
    }
    stdin.on('data', onData)
  })
}
