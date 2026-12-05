import 'server-only'

/**
 * Whether Group Study is shown here. LYCEO_GROUP_STUDY says so (on, 1 or true); without it, it is shown on the local
 * development server and nowhere else. What it shows is a preview: practice rounds with simulated partners, which
 * its pages say. Sessions between classmates do not exist yet.
 */
export function groupStudyEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const setting = env.LYCEO_GROUP_STUDY?.trim().toLowerCase()
  if (!setting) return env.NODE_ENV === 'development'
  return ['on', '1', 'true'].includes(setting)
}
