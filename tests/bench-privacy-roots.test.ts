import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { test, type TestContext } from 'node:test'
import { privatePath } from '../bench/teach/privacy'

function repository(t: TestContext) {
  const directory = mkdtempSync(join(realpathSync(tmpdir()), 'lyceo-private-root-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const root = join(directory, 'repository')
  const alias = join(directory, 'repository-alias')
  mkdirSync(join(root, 'bench', 'private'), { recursive: true })
  mkdirSync(join(root, 'public'))
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' })
  git('init', '-q')
  writeFileSync(join(root, '.gitignore'), 'bench/private/\n')
  // Reproduce an alias like macOS /var -> /private/var on every platform.
  symlinkSync(root, alias, 'junction')
  return { directory, root, alias, git }
}

test('explicit physical, symlink and relative roots accept the same ignored private output', (t) => {
  const { root, alias } = repository(t)
  const expected = join(root, 'bench', 'private', 'runs', 'new-run')
  for (const suppliedRoot of [root, alias, relative(process.cwd(), alias)]) {
    for (const pathRoot of [root, alias]) {
      assert.equal(
        privatePath(join(pathRoot, 'bench', 'private', 'runs', 'new-run'), { what: 'Output', root: suppliedRoot }),
        expected,
      )
    }
  }
})

test('a symlink root still rejects force-tracked private files and accepts them only after untracking', (t) => {
  const { root, alias, git } = repository(t)
  writeFileSync(join(root, 'bench', 'private', 'leaked.txt'), 'synthetic fixture')
  git('add', '-f', 'bench/private/leaked.txt')
  const output = join(alias, 'bench', 'private', 'runs')
  assert.throws(() => privatePath(output, { what: 'Output', root: alias }), /holds files git tracks/)
  git('rm', '-q', '--cached', 'bench/private/leaked.txt')
  assert.equal(privatePath(output, { what: 'Output', root: alias }), join(root, 'bench', 'private', 'runs'))
})

test('a symlink root still requires git to ignore the full private output path', (t) => {
  const { root, alias } = repository(t)
  writeFileSync(join(root, '.gitignore'), 'bench/private/*.pdf\n')
  assert.throws(
    () => privatePath(join(alias, 'bench', 'private', 'runs'), { what: 'Output', root: alias, allowTemp: true }),
    /does not ignore/,
  )
})

test('a repository reached through an alias is not treated as allowed temporary output', (t) => {
  const { root, alias } = repository(t)
  for (const output of [root, join(root, 'public', 'out'), join(alias, 'public', 'out')]) {
    assert.throws(
      () => privatePath(output, { what: 'Output', root: alias, allowTemp: true }),
      /elsewhere in the repository/,
    )
  }
})

test('a private symlink into public stays forbidden when the repository root is also a symlink', (t) => {
  const { root, alias } = repository(t)
  symlinkSync(join(root, 'public'), join(root, 'bench', 'private', 'public-link'), 'junction')
  assert.throws(
    () => privatePath(join(alias, 'bench', 'private', 'public-link', 'out'), { what: 'Output', root: alias, allowTemp: true }),
    /elsewhere in the repository/,
  )
})

test('an alias root preserves the explicit opt-in for synthetic output outside the repository', (t) => {
  const { directory, alias } = repository(t)
  const output = join(directory, 'synthetic-run')
  assert.throws(() => privatePath(output, { what: 'Output', root: alias }), /must be under bench\/private/)
  assert.equal(privatePath(output, { what: 'Output', root: alias, allowTemp: true }), output)
})
