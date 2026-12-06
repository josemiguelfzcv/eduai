import Link from 'next/link'
import type { StudyAction } from '../../lib/academy'
import { StepTrigger, type StepStarter } from './board'

type FocusProps = {
  lecture: { title: string; course: string; href: string; opened: boolean } | null
  action?: StudyAction
  starter: StepStarter
  course: { id: number; name: string } | null
  loading: boolean
  loadFailed: boolean
  hasMaterials: boolean
}

export function StudyFocus({ lecture, action, starter, course, loading, loadFailed, hasMaterials }: FocusProps) {
  let title: string
  let context: string | null = null
  let control: React.ReactNode
  const button = 'btn btn-primary mt-4 no-underline'
  if (action?.kind === 'resume' && action.href) {
    title = 'Finish your Quick Check'
    context = action.courseName
    control = <Link href={action.href} className={button}>Resume practice</Link>
  } else if (lecture?.opened) {
    title = lecture.title
    context = lecture.course
    control = <Link href={lecture.href} className={button}>Continue lesson</Link>
  } else if (loading) {
    title = 'Finding your next study session…'
  } else if (action) {
    title = action.title
    context = [action.courseName, action.minutes > 0 && `About ${action.minutes} min`].filter(Boolean).join(' · ')
    control = <StepTrigger action={action} starter={starter} className={button}>
      {starter.busy === action.key ? 'Preparing practice…' : action.kind === 'add-material' ? 'Add material' : 'Start studying'}
    </StepTrigger>
  } else if (lecture) {
    title = lecture.title
    context = lecture.course
    control = <Link href={lecture.href} className={button}>Start lesson</Link>
  } else {
    const readyToUpload = !hasMaterials && !loadFailed && course
    title = readyToUpload ? 'Add material for your first lesson' : course ? 'Open your course' : 'Choose a course to study'
    context = course?.name ?? null
    const href = readyToUpload ? `/materials/new?course=${course.id}` : course ? `/courses/${course.id}` : '#your-courses'
    control = <Link href={href} className={button}>{readyToUpload ? 'Add material' : course ? 'View course' : 'View courses'}</Link>
  }
  return (
    <section aria-labelledby="study-focus-title" className="academy-focus rounded-xl bg-[#f7f2e5] p-6 sm:p-8">
      {context && <p className="mb-1 text-sm text-ink-soft">{context}</p>}
      <h2 id="study-focus-title" className="font-display text-[clamp(1.5rem,3vw,2.2rem)]">{title}</h2>
      {control}
      {starter.error && <p role="alert" className="mt-3 text-terracotta">{starter.error}</p>}
    </section>
  )
}
