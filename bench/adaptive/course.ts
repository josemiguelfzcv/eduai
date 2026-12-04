import { materialById } from '../figures/materials'
import type { Facet } from '../../app/lib/mastery'
import type { OutlineSkill } from '../../app/lib/server/prompts'
import type { PageText } from '../../app/lib/skill-map'

// The course the Adaptive Teaching Engine's evaluation teaches in. It was written for this benchmark (no course's
// material, no student's), so it can be public, and it is fixed.
//
// CSCI 136 Data Structures, as four lectures. Lecture 11, binary search trees (the figures evaluation's own lecture),
// is the one planned and taught. The two before it are what it builds on: binary search on a sorted array, which a
// search in a tree repeats, and binary trees, whose depth and levels its cost is counted in. Hash tables comes after
// it, and must never be part of what its lesson is told.

export const COURSE_ID = 3
export const COURSE_NAME = 'CSCI 136 · Data Structures'

export type CourseSkill = OutlineSkill & { facets: Facet[] }

export type CourseLecture = {
  /** The material's id. */
  id: number
  title: string
  /** Its place in the course, as the student ordered it. */
  sequence: number
  pages: PageText[]
  skills: CourseSkill[]
  /** The plan of its lesson, as a student who opened it would have it kept. Null for the lecture being taught. */
  plan: Record<string, unknown> | null
  /** The sections of that lesson, by id, for how far a student read it. */
  sections: string[]
}

const pages = (texts: string[]): PageText[] => texts.map((text, i) => ({ n: i + 1, text }))
const BOTH: Facet[] = ['conceptual', 'procedural']

const BST = materialById('binary-search-trees')

/** Lecture 9: what a search in a tree repeats at every node. */
const BINARY_SEARCH: CourseLecture = {
  id: 5,
  title: 'Binary search on sorted arrays',
  sequence: 9,
  pages: pages([
    'CSCI 136 Data Structures. Lecture 9: Binary search. Today: searching a sorted array; halving the range; counting comparisons.',
    'Binary search. Keep a range lo..hi of positions that may hold the target. Compare the target with the middle key. If it is smaller, keep the left half; if larger, keep the right half; if equal, it is found. Example: searching 11 keys for 37.',
    'Cost. Each comparison halves the range, so a sorted array of n keys is searched in at most floor(log2 n) + 1 comparisons. Inserting a key still shifts up to n keys.',
  ]),
  skills: [
    { id: 101, name: 'Run binary search on a sorted array and count its comparisons', objective: null, pages: [2], facets: BOTH },
    { id: 102, name: 'Explain why binary search needs about log2 n comparisons', objective: null, pages: [3], facets: ['conceptual'] },
  ],
  plan: {
    version: 'lesson-v2.2',
    orientation: { problem: 'Finding one key among many without looking at them all.', hook: 'Guessing a number between 1 and 100 by halving the range each time.', hookIsOwn: true },
    concepts: [
      {
        name: 'Binary search',
        keyResult: 'Compare the target with the middle key and keep the half that can still hold it.',
        approach: 'The number-guessing game, played on a row of sorted cards.',
        lectureExample: { example: 'Searching a sorted array of 11 keys for 37.', pages: [2], courseReliesOnIt: false },
      },
      {
        name: 'The cost of binary search',
        keyResult: 'At most $\\lfloor \\log_2 n \\rfloor + 1$ comparisons for $n$ keys.',
        approach: 'Count how many times 1000 can be halved before one key is left.',
        lectureExample: null,
      },
    ],
    notation: [
      { symbol: '$n$', meaning: 'the number of keys' },
      { symbol: '$lo, hi$', meaning: 'the ends of the range still being searched' },
    ],
  },
  sections: ['s1', 's2', 's3', 's4'],
}

/** Lecture 10: the words a tree's cost is counted in. */
const BINARY_TREES: CourseLecture = {
  id: 6,
  title: 'Binary trees and recursion',
  sequence: 10,
  pages: pages([
    'CSCI 136 Data Structures. Lecture 10: Binary trees. Today: nodes and children; depth and levels; recursion on a tree.',
    'A binary tree. A node holds a key and has a left child and a right child, either of which may be empty. The depth of a node is the number of edges from the root to it. The number of levels of a tree is one more than the depth of its deepest node.',
    'Recursion on a tree. A function on a tree handles the empty tree, then calls itself on the left and right subtrees. Example: counting the nodes of a tree with 7 nodes.',
  ]),
  skills: [
    { id: 103, name: 'Describe a binary tree: nodes, children, depth and levels', objective: null, pages: [2], facets: ['conceptual'] },
    { id: 104, name: 'Trace a recursive function on a binary tree', objective: null, pages: [3], facets: BOTH },
  ],
  plan: {
    version: 'lesson-v2.2',
    orientation: { problem: 'Describing a branching structure precisely enough to compute on it.', hook: 'A family tree read from the oldest ancestor down.', hookIsOwn: true },
    concepts: [
      {
        name: 'Binary tree',
        keyResult: 'Every node has a left child and a right child, either of which may be empty.',
        approach: 'A knockout tournament bracket drawn upside down.',
        lectureExample: null,
      },
      {
        name: 'Depth and levels',
        keyResult: 'The number of levels is one more than the depth of the deepest node.',
        approach: 'Count the floors of a building against the stairs between them.',
        lectureExample: null,
      },
      {
        name: 'Recursion on a tree',
        keyResult: 'Handle the empty tree, then recurse on the left and right subtrees.',
        approach: 'Count the nodes of a small tree by asking each child for its own count.',
        lectureExample: { example: 'Counting the nodes of a tree with 7 nodes.', pages: [3], courseReliesOnIt: true },
      },
    ],
    notation: [{ symbol: '$h$', meaning: 'the number of levels of the tree' }],
  },
  sections: ['s1', 's2', 's3', 's4', 's5'],
}

/** Lecture 11: the one the evaluation plans and teaches. */
export const TARGET: CourseLecture = {
  id: 7,
  title: BST.title,
  sequence: 11,
  pages: BST.pages,
  skills: [
    { ...BST.skills[0], facets: BOTH },
    { ...BST.skills[1], facets: BOTH },
    { ...BST.skills[2], facets: ['conceptual'] },
    { ...BST.skills[3], facets: BOTH },
  ],
  plan: null,
  sections: [],
}

/** Lecture 13: after the one being taught. Nothing of it may reach that lecture's lesson. */
const HASH_TABLES: CourseLecture = {
  id: 8,
  title: 'Hash tables',
  sequence: 13,
  pages: pages(['CSCI 136 Data Structures. Lecture 13: Hash tables. Today: hashing; collisions; chaining.', 'Hashing. A hash function maps each key to a slot of an array.']),
  skills: [
    { id: 201, name: 'Hash keys and resolve collisions by chaining', objective: null, pages: [2], facets: BOTH },
    { id: 202, name: 'Insert and search with linear probing', objective: null, pages: [2], facets: BOTH },
  ],
  plan: {
    version: 'lesson-v2.2',
    orientation: { problem: 'Looking a key up without comparing it with others.', hook: 'Coat-check tickets.', hookIsOwn: true },
    concepts: [{ name: 'Hash function', keyResult: '$h(k) = k \\bmod m$', approach: 'Sorting mail into pigeonholes by the last digit.', lectureExample: null }],
    notation: [{ symbol: '$m$', meaning: 'the number of slots' }],
  },
  sections: ['s1', 's2', 's3'],
}

export const EARLIER = [BINARY_SEARCH, BINARY_TREES]
export const LATER = [HASH_TABLES]
export const LECTURES = [BINARY_SEARCH, BINARY_TREES, TARGET, HASH_TABLES]

/** The skills of the lectures before the one being taught, and of the one after it. */
export const PRIOR_SKILL_IDS = EARLIER.flatMap((l) => l.skills.map((s) => s.id))
export const LATER_SKILL_IDS = LATER.flatMap((l) => l.skills.map((s) => s.id))
export const ALL_SKILLS = LECTURES.flatMap((l) => l.skills)
