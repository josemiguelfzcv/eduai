import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Lyceo',
    short_name: 'Lyceo',
    description: 'Your courses, lessons and exam preparation, wherever you study.',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    background_color: '#f6f1e7',
    theme_color: '#1f3b2d',
    lang: 'en',
    icons: [
      { src: '/mobile-icon/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/mobile-icon/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/mobile-icon/maskable', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'My Academy', url: '/dashboard' },
      { name: 'Exam Readiness', url: '/exam-readiness' },
      { name: 'Study Plan', url: '/study-plan' },
    ],
  }
}
