import { before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'

// What a page inside Lyceo opens in, once the server has said which parts of Lyceo run here. A session the server
// refuses gets one page that says so and offers to sign in again, in place of the pages of a deployment without the
// learning environment, which is what a refusal used to be taken for. (With the learning environment on, the page
// opens in the shell: that needs the app's router, and is looked at in a browser.)

describe('the frame around every page inside Lyceo', () => {
  let Inside: typeof import('../../app/components/shell/Frame').Inside
  let SignedOut: typeof import('../../app/components/shell/SignedOut').SignedOut
  before(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://example.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'stand-in'
    Inside = (await import('../../app/components/shell/Frame')).Inside
    SignedOut = (await import('../../app/components/shell/SignedOut')).SignedOut
  })
  const page = <p>The page that was opened</p>

  test('draws nothing until it knows', () => {
    assert.equal(renderToStaticMarkup(<Inside features={null}>{page}</Inside>), '')
  })

  test('where the learning environment is off, the page opens as it always did', () => {
    assert.equal(renderToStaticMarkup(<Inside features={{ learningLoop: false }}>{page}</Inside>), '<p>The page that was opened</p>')
    assert.equal(renderToStaticMarkup(<Inside features={{ learningLoop: false, accountDeletion: true }}>{page}</Inside>), '<p>The page that was opened</p>')
  })

  test('a session the server refuses gets the signed-out page, and the page that was opened is not drawn', () => {
    const html = renderToStaticMarkup(<Inside features={{ learningLoop: false, signedOut: true }}>{page}</Inside>)
    assert.equal(html, renderToStaticMarkup(<SignedOut />))
    assert.ok(!html.includes('The page that was opened'))
  })

  test('the signed-out page says what happened and offers the one thing that helps', () => {
    const html = renderToStaticMarkup(<SignedOut />)
    // The notice is what is announced: what happened, then what to do. The name above it is not part of it.
    assert.match(html, /<div role="alert"[^>]*><h1[^>]*>You’re signed out<\/h1>/)
    assert.match(html, /^<main[^>]*><div[^>]*><p[^>]*>Lyceo<\/p><div role="alert"/)
    assert.ok(html.includes('Your session ended. Sign in again to go on: your courses and your place in them are kept.'))
    assert.match(html, /<button type="button" class="btn btn-primary[^"]*"> Sign in again<\/button>/)
    assert.equal((html.match(/<button/g) ?? []).length, 1)
    // No way back into Lyceo from here, which would be refused again, and no link to the landing page, which would
    // offer My Academy for as long as this device holds the session.
    assert.ok(!html.includes('href='))
  })
})
