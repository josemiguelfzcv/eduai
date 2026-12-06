import { execFileSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'

// Where the benchmark may keep private things: lecture PDFs, manifests with the simulated student, model answers,
// transcriptions, reviews, reports and the spending ledger.
//
// - Inside the repository, only under bench/private/: git must ignore it (asked of git itself, not assumed from
//   .gitignore) and nothing under it may be tracked. Anywhere else in the repository (app/, public/, .next/, docs/,
//   bench/teach/ ...) could be committed, pushed to this public repository or published with a build.
// - Outside the repository, only a folder inside the system's temporary directory, and only for dry runs on synthetic
//   material, which contain nothing private.
//
// Paths are resolved through symlinks first, so a link inside bench/private can't lead out of it, and a temporary
// folder can't lead into the repository.

export class PrivatePathError extends Error {}

/** The repository the benchmark runs in. */
export function repoRoot(cwd = process.cwd()) {
  return realpathSync(execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8' }).trim())
}

/** The real path of a path that may not exist yet: its nearest existing ancestor resolved through symlinks, plus the rest. */
export function realPath(p: string) {
  let head = resolve(p)
  const tail: string[] = []
  while (!existsSync(head)) {
    const up = dirname(head)
    if (up === head) break
    tail.unshift(basename(head))
    head = up
  }
  return join(realpathSync(head), ...tail)
}

const within = (child: string, parent: string) => {
  const r = relative(parent, child)
  return r === '' || (!r.startsWith('..') && !isAbsolute(r))
}

export type PrivateUse = {
  /** What the folder is for, for the error message. */
  what: string
  /** Allow a folder in the system's temporary directory (dry runs on synthetic material only). */
  allowTemp?: boolean
  root?: string
}

/**
 * Returns the real path of `p` if private benchmark files may be kept there, and throws PrivatePathError otherwise.
 */
export function privatePath(p: string, use: PrivateUse) {
  // Explicit roots may use an alias such as /var -> /private/var on macOS.
  // Git-relative paths and containment checks must use the same real root as the output.
  const root = realpathSync(use.root ?? repoRoot())
  const real = realPath(p)
  const privateRoot = realPath(join(root, 'bench', 'private'))
  if (within(real, privateRoot)) {
    assertIgnoredAndUntracked(real, privateRoot, root, use.what)
    return real
  }
  if (within(real, root))
    throw new PrivatePathError(
      `${use.what} must be under bench/private/, which git ignores. ${p} is elsewhere in the repository, where it could be committed, pushed or published with a build.`,
    )
  const temp = realpathSync(tmpdir())
  if (use.allowTemp && within(real, temp) && real !== temp) return real
  throw new PrivatePathError(
    use.allowTemp
      ? `${use.what} must be under bench/private/ or in a folder of the system's temporary directory (${temp}); got ${p}.`
      : `${use.what} must be under bench/private/ (real lecture material and paid results stay there); got ${p}.`,
  )
}

function assertIgnoredAndUntracked(real: string, privateRoot: string, root: string, what: string) {
  const rel = relative(root, real) || '.'
  try {
    // A path inside the folder that doesn't exist: git says whether its ignore rules cover it.
    execFileSync('git', ['check-ignore', '-q', join(rel, '.private-probe')], { cwd: root })
  } catch {
    throw new PrivatePathError(`${what}: git does not ignore ${rel}, so files written there could be committed.`)
  }
  // A file someone force-added anywhere under bench/private means it is no longer private.
  const privateRel = relative(root, privateRoot)
  const tracked = execFileSync('git', ['ls-files', '--', privateRel], { cwd: root, encoding: 'utf8' }).trim()
  if (tracked) throw new PrivatePathError(`${what}: ${privateRel} holds files git tracks (${tracked.split('\n')[0]}), so it is not private.`)
}
