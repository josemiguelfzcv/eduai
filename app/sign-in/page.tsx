import type { Metadata } from 'next'
import Link from 'next/link'
import { LyceoWordmark } from '../components/LyceoMark'
import { StudentSignIn } from '../components/mobile/StudentSignIn'

export const metadata: Metadata = {
  title: 'Open Lyceo',
  description: 'Sign in to your courses and continue studying with Lyceo.',
}

export default function SignInPage() {
  return (
    <main className="flex min-h-dvh flex-col bg-ivory px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(28px,env(safe-area-inset-top))] text-ink sm:px-8">
      <header className="mx-auto flex w-full max-w-[960px] items-center justify-between gap-5">
        <Link href="/dashboard" aria-label="Open Lyceo"><LyceoWordmark /></Link>
        <Link href="/install" className="inline-flex min-h-11 items-center text-sm font-medium text-forest underline underline-offset-4">Add to Home Screen</Link>
      </header>
      <section className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-14 sm:py-20" aria-labelledby="sign-in-title">
        <p className="eyebrow">Your place to learn</p>
        <h1 id="sign-in-title" className="mt-5 text-[clamp(2.6rem,9vw,3.75rem)] leading-[1.06]">Welcome to<br />your academy.</h1>
        <p className="mt-5 text-base leading-relaxed text-ink-soft">Your courses, lectures and exam preparation, together. Sign in with the account you use for Lyceo.</p>
        <StudentSignIn />
        <div className="mt-9 border-t border-line pt-6">
          <p className="text-sm leading-relaxed text-ink-soft">Want Lyceo on your Home Screen? Add the web app to open it from its own icon.</p>
          <Link href="/install" className="mt-2 inline-flex min-h-11 items-center font-medium text-forest underline underline-offset-4">See how to install it</Link>
        </div>
      </section>
      <footer className="mx-auto flex w-full max-w-[440px] flex-wrap justify-between gap-4 text-sm text-ink-soft">
        <Link href="/" className="inline-flex min-h-11 items-center">About Lyceo</Link>
        <Link href="/privacy" className="inline-flex min-h-11 items-center">Your privacy</Link>
      </footer>
    </main>
  )
}
