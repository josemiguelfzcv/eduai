import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { GLOBAL_PLACES, GROUP_STUDY_PLACE } from '../../app/components/shell/Sidebar'

// Group Study in the application's navigation: where it stands when it is shown, and that nothing of it is drawn
// where it is not.

const root = join(import.meta.dirname, '../..')
const readSource = (path: string) => readFileSync(join(root, path), 'utf8')

describe('Group Study in the main panel', () => {
  test('stands after Exam Readiness, and is lit on the gallery and on each way of studying', () => {
    assert.deepEqual([GROUP_STUDY_PLACE.href, GROUP_STUDY_PLACE.label], ['/group-study', 'Group Study'])
    assert.deepEqual(['/group-study', '/group-study/open-table', '/group-study-x', '/courses/3', '/dashboard'].map(GROUP_STUDY_PLACE.match), [true, true, false, false, false])
    // The places every account has are as they were; it is added between the third and the fourth.
    assert.deepEqual(GLOBAL_PLACES.map((p) => p.label), ['My Academy', 'Study Plan', 'Exam Readiness', 'Note taking', 'Global Progress'])
    assert.match(readSource('app/components/shell/Sidebar.tsx'), /const places = group \? \[\.\.\.GLOBAL_PLACES\.slice\(0, 3\), GROUP_STUDY_PLACE, \.\.\.GLOBAL_PLACES\.slice\(3\)\] : GLOBAL_PLACES/)
  })

  test('is drawn only where the deployment shows it: the sidebar, the search and a course’s page all ask', () => {
    assert.match(readSource('app/components/shell/Frame.tsx'), /<GroupStudyEnabled\.Provider value=\{!!features\.groupStudy\}>/)
    assert.match(readSource('app/components/shell/Sidebar.tsx'), /const group = useContext\(GroupStudyEnabled\)/)
    assert.match(readSource('app/components/shell/Search.tsx'), /group \? \[\.\.\.PLACES, \{ kind: 'Page', label: 'Group Study'/)
    assert.match(readSource('app/courses/[id]/page.tsx'), /\{groupStudy && \(\s*<Link href="\/group-study" className="btn btn-quiet no-underline">\s*Group Study/)
  })

  test('has a page for the gallery and one for each way, inside the application’s frame, with its trail', () => {
    assert.ok(existsSync(join(root, 'app/group-study/page.tsx')))
    assert.ok(existsSync(join(root, 'app/group-study/[mode]/page.tsx')))
    assert.match(readSource('app/components/shell/Frame.tsx'), /const INSIDE = \[[^\]]*'\/group-study'/)
    const crumbs = readSource('app/components/shell/Breadcrumbs.tsx')
    assert.match(crumbs, /if \(path === '\/group-study'\) return \[home, \{ label: 'Group Study' \}\]/)
    assert.match(crumbs, /return \[home, \{ label: 'Group Study', href: '\/group-study' \}, \{ label: GROUP_MODES\[mode\] \}\]/)
    for (const page of ['app/group-study/page.tsx', 'app/group-study/[mode]/page.tsx']) assert.match(readSource(page), /robots: \{ index: false, follow: false \}/, page)
  })

  test('draws a round with the widget’s own elements, and follows its links without loading the application again', () => {
    const page = readSource('app/components/group/GroupStudy.tsx')
    assert.match(page, /const WIDGET = '\/widgets\/group-study\.js'/)
    assert.ok(existsSync(join(root, 'public/widgets/group-study.js')))
    assert.match(page, /const element = mode === 'whiteboard-relay' \? 'lyceo-board-relay' : 'lyceo-group-study'/)
    assert.match(page, /if \(!href\?\.startsWith\('\/group-study'\)\) return\s+e\.preventDefault\(\)\s+router\.push\(href\)/)
    // The student at the table is called by their own first name.
    assert.match(page, /student=\{name \|\| 'You'\}/)
  })

  test('the strip of the showcase leads to the classroom demonstration, as the professor and as the student', () => {
    const bar = readSource('app/components/showcase/ShowcaseBar.tsx')
    assert.match(bar, /<a href="\/professors\/classroom\?view=plan&from=academy">Lyceo Professors<\/a>/)
    assert.match(bar, /<a href="\/professors\/classroom\?view=student&from=academy">Class activities<\/a>/)
  })
})
