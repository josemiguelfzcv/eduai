import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FEATURES_RETRY_MS, askFeatures, type Features } from '../app/lib/features'

// Every page inside Lyceo first asks the server which parts of Lyceo run here. The answer decides the look: the shell
// where the learning environment is on, the pages as they were where it is off. When the server refuses the session
// this device holds, that used to be read as "off": the student got the other look, each page with an error of its
// own, and a lecture's page with nothing but a link. It is a third answer now, and these are the ways of getting it
// and of not getting it.

const ON: Features = { learningLoop: true, accountDeletion: true }
const refusal = () => Object.assign(new Error('Your session expired. Sign in again.'), { status: 401 })
const failure = (status: number) => Object.assign(new Error('Could not load the app settings.'), { status })

/** The server's answers in order, and what was done about them: asked, session looked at, waited. */
function world(answers: (Features | Error)[], session: boolean | boolean[] = true) {
  const done: string[] = []
  const sessions = Array.isArray(session) ? [...session] : null
  return {
    done,
    deps: {
      ask: async () => {
        done.push('ask')
        const next = answers.shift()
        if (!next) throw new Error('asked more often than expected')
        if (next instanceof Error) throw next
        return next
      },
      holdsSession: async () => {
        done.push('session?')
        return sessions ? sessions.shift()! : (session as boolean)
      },
      wait: async (ms: number) => {
        done.push(`wait ${ms}`)
      },
    },
  }
}

describe('asking which parts of Lyceo run here', () => {
  test('an answer is the answer, kept for the visit, with nothing else done', async () => {
    const w = world([ON])
    assert.deepEqual(await askFeatures(w.deps), { answer: ON, settled: true })
    assert.deepEqual(w.done, ['ask'])
  })

  test('a session the server refuses twice is a signed-out student, not a deployment without the learning environment', async () => {
    const w = world([refusal(), refusal()])
    assert.deepEqual(await askFeatures(w.deps), { answer: { learningLoop: false, signedOut: true }, settled: false })
    assert.deepEqual(w.done, ['ask', 'session?', `wait ${FEATURES_RETRY_MS}`, 'ask', 'session?'])
  })

  test('a refusal that does not last is not shown: the second answer is the answer', async () => {
    const w = world([refusal(), ON])
    assert.deepEqual(await askFeatures(w.deps), { answer: ON, settled: true })
    assert.deepEqual(w.done, ['ask', 'session?', `wait ${FEATURES_RETRY_MS}`, 'ask'])
  })

  test('a visitor without a session is left to the page, which sends them to the landing page: no second try', async () => {
    const w = world([refusal()], false)
    assert.deepEqual(await askFeatures(w.deps), { answer: { learningLoop: false }, settled: false })
    assert.deepEqual(w.done, ['ask', 'session?'])
  })

  test('a session that is gone by the second refusal is a visitor too', async () => {
    const w = world([refusal(), refusal()], [true, false])
    assert.deepEqual(await askFeatures(w.deps), { answer: { learningLoop: false }, settled: false })
  })

  test('a session that cannot be read is no session, and the question still gets an answer', async () => {
    const w = world([refusal()])
    const unreadable = { ...w.deps, holdsSession: async () => Promise.reject(new Error('storage is not available')) }
    assert.deepEqual(await askFeatures(unreadable), { answer: { learningLoop: false }, settled: false })
    assert.deepEqual(w.done, ['ask'])
  })

  test('any other failure is read as it always was: the pages as they are without the learning environment, asked again next time', async () => {
    for (const error of [failure(500), failure(503), new TypeError('Failed to fetch')]) {
      const w = world([error])
      assert.deepEqual(await askFeatures(w.deps), { answer: { learningLoop: false }, settled: false })
      assert.deepEqual(w.done, ['ask'], 'no second try, and the session is not looked at')
    }
    const w = world([refusal(), failure(500)])
    assert.deepEqual(await askFeatures(w.deps), { answer: { learningLoop: false }, settled: false })
  })

  test('the second try comes soon enough to wait for and late enough to be another attempt', () => {
    assert.ok(FEATURES_RETRY_MS >= 300 && FEATURES_RETRY_MS <= 1500)
  })
})

describe('where the answer is used', () => {
  const read = (path: string) => readFileSync(join(import.meta.dirname, '..', path), 'utf8')

  test('the app asks through the session-carrying helper, and keeps only what the server answered', () => {
    const client = read('app/components/study/client.ts')
    assert.match(client, /ask: \(\) => getJSON<Features>\('\/api\/features'\)/)
    assert.match(client, /holdsSession: async \(\) => !!\(await supabase\.auth\.getSession\(\)\)\.data\.session/)
    assert.match(client, /if \(settled\) known = answer\s+else features = null/)
  })

  test('the frame around every page inside Lyceo looks at it before choosing a look', () => {
    const frame = read('app/components/shell/Frame.tsx')
    const at = (text: string) => {
      const i = frame.indexOf(text)
      assert.ok(i > 0, `${text} is not in the frame`)
      return i
    }
    assert.ok(at('if (!features) return null') < at('if (features.signedOut) return <SignedOut />'))
    assert.ok(at('if (features.signedOut) return <SignedOut />') < at('if (!features.learningLoop) return <>{children}</>'))
  })
})
