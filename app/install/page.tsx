import type { Metadata } from 'next'
import Link from 'next/link'
import { LyceoWordmark } from '../components/LyceoMark'
import { InstallHelp } from '../components/mobile/InstallHelp'

export const metadata: Metadata = {
  title: 'Install Lyceo on iPhone and iPad',
  description: 'Add Lyceo to your Home Screen and keep your courses close.',
}

export default function InstallPage() {
  return (
    <main className="min-h-dvh bg-ivory px-5 pb-[max(28px,env(safe-area-inset-bottom))] pt-[max(28px,env(safe-area-inset-top))] text-ink sm:px-8">
      <div className="mx-auto max-w-[880px]">
        <header className="flex flex-wrap items-center justify-between gap-5 border-b border-line pb-6">
          <Link href="/dashboard" aria-label="Open Lyceo"><LyceoWordmark /></Link>
          <Link className="btn btn-quiet min-h-11" href="/dashboard">Open Lyceo</Link>
        </header>
        <section className="mx-auto max-w-[680px] py-10 sm:py-16">
          <p className="eyebrow">Take your academy with you</p>
          <h1 className="mt-5 text-[clamp(2.5rem,7vw,4rem)] leading-[1.05]">A place for Lyceo<br />on your Home Screen.</h1>
          <p className="mt-6 max-w-[560px] text-base leading-relaxed text-ink-soft sm:text-lg">
            Install the Lyceo web app to open it from its own icon, without Safari’s browser bars.
            Use your Lyceo account to access your courses and saved work.
          </p>
          <InstallHelp />
          <section className="mt-8 rounded-2xl border border-line bg-panel p-6">
            <h2 className="text-2xl">Ready when you are online</h2>
            <p className="mt-3 text-base text-ink-soft">
              Lyceo uses an internet connection to load course materials, save your answers and teach with AI.
              If your connection drops, reconnect before submitting your work.
            </p>
          </section>
          <p className="mt-7 text-sm text-ink-soft">
            No App Store download is needed. You can also keep using Lyceo in your browser.
          </p>
        </section>
      </div>
    </main>
  )
}
