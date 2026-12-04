'use client'

import { createContext, useContext } from 'react'
import { BookIcon, ClipboardIcon, HomeIcon, LayersIcon, NetworkIcon } from '../learn/icons'
import type { Section } from './location'

const MAP_PARTS: { section: Section; label: string; icon: React.ComponentType<{ size?: number }>; path: string }[] = [
  { section: 'overview', label: 'Overview', icon: HomeIcon, path: '' },
  { section: 'lectures', label: 'Lectures', icon: BookIcon, path: '/lectures' },
  { section: 'assignments', label: 'Assignments', icon: ClipboardIcon, path: '/assignments' },
  { section: 'materials', label: 'Materials', icon: LayersIcon, path: '/materials' },
  { section: 'knowledge-map', label: 'Knowledge Map', icon: NetworkIcon, path: '/knowledge-map' },
]

const TREE_PARTS = MAP_PARTS.map((part) =>
  part.section === 'knowledge-map' ? { ...part, label: 'Tree of Knowledge' } : part,
)

export const CourseTreeEnabled = createContext(false)

export function useCourseParts() {
  return useContext(CourseTreeEnabled) ? TREE_PARTS : MAP_PARTS
}
