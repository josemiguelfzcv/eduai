import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { StudyFocus } from '../../app/components/academy/StudyFocus'

const base: React.ComponentProps<typeof StudyFocus> = {
  lecture: null, course: { id: 12, name: 'Probability' }, loadFailed: false,
  loading: false, hasMaterials: false,
  starter: { busy: null, error: null, start: async () => {}, check: async () => {} },
}
const show = (v: Partial<typeof base> = {}) => renderToStaticMarkup(<StudyFocus {...base} {...v} />)
test('one available action follows the actual course and reading state', () => {
  assert.match(show(), /href="\/materials\/new\?course=12"/)
  assert.doesNotMatch(show({loading:true}), /<a /)
  assert.match(show({loadFailed:true}), /href="\/courses\/12"/)
  assert.match(show({course:null}), /href="#your-courses"/)
  const resumed = show({ lecture: { title:'Conditional probability', course:'MATH 341', href:'/courses/12/lectures/4', opened:true } })
  assert.match(resumed, /Continue lesson/)
  assert.match(resumed, /Conditional probability/)
  assert.equal((resumed.match(/<a /g) ?? []).length, 1)
})
