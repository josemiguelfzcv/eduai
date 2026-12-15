import Link from 'next/link'
import type { LearnerSummary } from '../../lib/lesson'
import { getStyle } from '../../lib/learning-styles'

const PACE: Record<LearnerSummary['pace'], string> = { gentle: 'Smaller steps', steady: 'Steady', brisk: 'Brisk' }

/** Study preferences the student can change, alongside historical check-in statistics. */
export function LearningProfile({ learner }: { learner: LearnerSummary }) {
  const style = getStyle(learner.styleId)
  return (
    <section aria-labelledby="profile-title" className="panel p-5 sm:p-6">
      <h2 id="profile-title" className="text-[1.3rem]">
        Your study preferences
      </h2>
      {learner.conceptsSeen === 0 ? (
        <p className="mt-2 text-[0.92rem] text-ink-soft">
          Choose how you prefer explanations to be presented. You can change this at any time. Your check-in
          statistics appear here after you begin practicing.
        </p>
      ) : (
        <dl className="mt-4 grid grid-cols-2 gap-4">
          <div>
            <dt className="text-[0.82rem] text-ink-soft">Right on the first try</dt>
            <dd className="font-display text-[1.6rem] leading-tight text-moss">
              {learner.firstTryAccuracy === null ? 'None yet' : `${Math.round(learner.firstTryAccuracy * 100)}%`}
            </dd>
          </div>
          <div>
            <dt className="text-[0.82rem] text-ink-soft">Ideas checked</dt>
            <dd className="font-display text-[1.6rem] leading-tight">{learner.conceptsSeen}</dd>
          </div>
          <div>
            <dt className="text-[0.82rem] text-ink-soft">Pace</dt>
            <dd className="font-display text-[1.3rem] leading-tight">{PACE[learner.pace]}</dd>
          </div>
          <div>
            <dt className="text-[0.82rem] text-ink-soft">Presentation preference</dt>
            <dd className="font-display text-[1.3rem] leading-tight">
              {style ? style.label : 'Not set'}
            </dd>
          </div>
        </dl>
      )}
      <p className="mt-4 text-[0.86rem] text-ink-soft">
        {style ? 'This preference guides explanations and can change with what you are studying.' : 'Choose a presentation you would like to try.'}{' '}
        <Link href="/profile" className="text-forest underline underline-offset-4">
          {style ? 'Change preference' : 'Set a presentation preference'}
        </Link>
      </p>
    </section>
  )
}
