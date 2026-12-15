import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { QuickCheckView } from '../../app/components/study/QuickCheckView'
import { checkView, Q1 } from '../helpers/check-session'

test('Quick Check accepts the same 4000-character answer shown by the lesson check and saved by the server', () => {
  for (const format of ['number', 'short_text'] as const) {
    const ending = ' Final result: 0.21.'
    const answer = format === 'number' ? '0.21' : 'My complete reasoning. '.padEnd(4000 - ending.length, 'x') + ending
    const html = renderToStaticMarkup(
      <QuickCheckView
        view={checkView({ items: [{ ...Q1, format, choices: undefined }] })}
        answer={answer} setAnswer={() => {}} clarify={null} result={null} pending={null} teachError={null}
        busy={null} closure={null} error={null} onSubmit={() => {}} onHint={() => {}} onContinue={() => {}}
        onRetryTeach={() => {}} onSkipTeach={() => {}} onFinish={() => {}} onResume={() => {}}
      />,
    )
    assert.match(html, /maxLength="4000"/)
    assert.ok(html.includes(answer), 'the accepted draft, including its conclusion, stays intact')
  }
})
