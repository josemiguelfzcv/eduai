import 'server-only'

/**
 * Whether the development pages (/dev/figures, /dev/reading) open here. They are for looking at figures and at a
 * lesson's page with text written by hand: they open on a developer's machine and on a Vercel preview, and never in
 * production. A production build run outside Vercel keeps them closed too, unless LYCEO_DEV_GALLERY=1 says the
 * build is being checked by hand.
 */
export function devGalleryOpen(env: Record<string, string | undefined> = process.env): boolean {
  if (env.VERCEL_ENV === 'production') return false
  return env.VERCEL_ENV === 'preview' || env.NODE_ENV !== 'production' || env.LYCEO_DEV_GALLERY === '1'
}
