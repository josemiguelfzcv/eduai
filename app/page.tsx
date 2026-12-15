import { AcademySection } from './components/landing/AcademySection'
import { SiteFooter } from './components/landing/Closing'
import { Hero } from './components/landing/Hero'
import { LearningSection } from './components/landing/LearningSection'
import { LyceumSection } from './components/landing/LyceumSection'
import { SiteNav } from './components/landing/SiteNav'

/** Lyceo's public introduction, with layouts for phones, tablets and desktop screens. */
export default function Home() {
  return (
    <>
      <SiteNav />
      <main id="main" className="min-w-0 overflow-x-clip">
        <Hero />
        <AcademySection />
        <LearningSection />
        <LyceumSection />
      </main>
      <SiteFooter />
    </>
  )
}
