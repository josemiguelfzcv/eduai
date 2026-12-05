import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseLocation } from '../../app/components/shell/location'
import nextConfig from '../../next.config'

// The way around a course: its tree under its name and address (Knowledge Tree, /knowledge-tree), and the address it
// had before still leading to it.

const root = join(import.meta.dirname, '../..')
const readSource = (path: string) => readFileSync(join(root, path), 'utf8')

describe('the Knowledge Tree’s name and address', () => {
  test('is one of the course’s five parts, at /knowledge-tree', () => {
    const parts = readSource('app/components/shell/course-navigation.ts')
    assert.match(parts, /\{ section: 'knowledge-tree', label: 'Knowledge Tree', icon: NetworkIcon, path: '\/knowledge-tree' \}/)
    assert.doesNotMatch(parts, /label: '(Knowledge Map|Tree of Knowledge)'/)
    assert.deepEqual(parseLocation('/courses/3/knowledge-tree'), { path: '/courses/3/knowledge-tree', courseId: 3, section: 'knowledge-tree', itemId: null })
    assert.ok(existsSync(join(root, 'app/courses/[id]/knowledge-tree/page.tsx')))
  })

  test('is what the search, My Academy and Global Progress link to', () => {
    for (const path of ['app/components/shell/Search.tsx', 'app/components/academy/MyAcademyBoard.tsx', 'app/progress/page.tsx']) {
      const source = readSource(path)
      assert.match(source, /\/courses\/\$\{[\w.]+\}\/knowledge-tree`/, path)
      assert.doesNotMatch(source, /\/knowledge-map/, path)
    }
    // Someone who types the old names still finds it.
    assert.match(readSource('app/components/shell/Search.tsx'), /aliases: 'Knowledge Map Tree of Knowledge'/)
  })

  test('keeps the old address: /knowledge-map is redirected to the tree', async () => {
    const redirects = (await nextConfig.redirects?.()) ?? []
    assert.deepEqual(
      redirects.filter((r) => r.source.includes('knowledge-map')),
      [{ source: '/courses/:id(\\d+)/knowledge-map', destination: '/courses/:id/knowledge-tree', permanent: false }],
    )
    // The redirect is the only thing left at the old address: no page of its own to keep in step.
    assert.ok(!existsSync(join(root, 'app/courses/[id]/knowledge-map')))
  })
})
