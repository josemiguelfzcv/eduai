'use client'

import { createContext, useContext } from 'react'
import { BookIcon, ClipboardIcon, HomeIcon, LayersIcon, NetworkIcon } from '../learn/icons'
import type { LectureSummary } from '../../lib/views'
import type { Section } from './location'

// A course's five parts, in the order the sidebar, the search and the breadcrumbs name them. The last is the
// Knowledge Tree everywhere: in the menu, in the search, in its title and in its address (it was the Knowledge Map
// at /knowledge-map, which still leads here).
const PARTS: { section: Section; label: string; icon: React.ComponentType<{ size?: number }>; path: string }[] = [
  { section: 'overview', label: 'Overview', icon: HomeIcon, path: '' },
  { section: 'lectures', label: 'Lectures', icon: BookIcon, path: '/lectures' },
  { section: 'assignments', label: 'Assignments', icon: ClipboardIcon, path: '/assignments' },
  { section: 'materials', label: 'Materials', icon: LayersIcon, path: '/materials' },
  { section: 'knowledge-tree', label: 'Knowledge Tree', icon: NetworkIcon, path: '/knowledge-tree' },
]

/** Whether the course's tree is drawn as a tree here (LYCEO_KNOWLEDGE_TREE) or shown as its list. */
export const CourseTreeEnabled = createContext(false)

/** Whether Group Study is in the navigation here (the deployment's LYCEO_GROUP_STUDY setting). */
export const GroupStudyEnabled = createContext(false)

export function useCourseParts() {
  // The name is the same either way; the context stays for whoever needs to know which of the two is shown.
  useContext(CourseTreeEnabled)
  return PARTS
}

export function materialHref(courseId: number, material: LectureSummary) {
  if (!material.sections || material.status !== 'mapped') return `/materials/${material.id}`
  const section = material.role === 'assignment' ? 'assignments' : 'lectures'
  return `/courses/${courseId}/${section}/${material.id}`
}
