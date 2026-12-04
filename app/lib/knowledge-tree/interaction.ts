// What the student has open in the tree: the view (tree or list), the branch they're exploring, the part they've
// selected. Kept apart from the data and from the camera; the camera follows it.
//
// Three levels: the whole tree (nothing open), a branch explored (it opens, its leaves come out, the camera comes
// closer), a leaf inspected (the inspector opens beside it). One branch is open at a time, so the leaves on screen
// are always one branch's.

import { pathTo, type TreeStructure } from './structure'

export type TreeView = 'tree' | 'list'

export type TreeUI = {
  view: TreeView
  /** The node the inspector shows. */
  selected: string | null
  /** The branches that are open, root side first. */
  expanded: string[]
}

export const initialUI: TreeUI = { view: 'tree', selected: null, expanded: [] }

export type TreeAction =
  /** A branch: explore it. A leaf: inspect it. The root: the whole tree again. */
  | { type: 'open'; id: string }
  /** Close a branch, and let go of whatever was selected in it. */
  | { type: 'collapse'; id: string }
  /** One level up: a leaf to its branch, a branch to the whole tree. */
  | { type: 'back' }
  /** The whole tree, everything closed. */
  | { type: 'reset' }
  | { type: 'view'; view: TreeView }

/** The branches above a node (and the node itself, if it's a branch): what must be open for it to show. */
function openPathTo(structure: TreeStructure, id: string): string[] {
  return pathTo(structure, id).filter((n) => structure.nodes[n].kind === 'branch')
}

export function reduceTree(ui: TreeUI, action: TreeAction, structure: TreeStructure | null): TreeUI {
  if (action.type === 'view') return { ...ui, view: action.view }
  if (action.type === 'reset' || !structure) return { ...ui, selected: null, expanded: [] }
  const nodes = structure.nodes
  switch (action.type) {
    case 'open': {
      const n = nodes[action.id]
      if (!n || n.kind === 'root') return { ...ui, selected: null, expanded: [] }
      return { ...ui, selected: n.id, expanded: openPathTo(structure, n.id) }
    }
    case 'collapse': {
      if (!nodes[action.id]) return ui
      const keep = ui.expanded.slice(0, Math.max(0, ui.expanded.indexOf(action.id)))
      const inside = ui.selected !== null && pathTo(structure, ui.selected).includes(action.id)
      const parent = nodes[action.id].parent
      const up = parent && nodes[parent]?.kind === 'branch' ? parent : null
      return { ...ui, expanded: ui.expanded.includes(action.id) ? keep : ui.expanded, selected: inside ? up : ui.selected }
    }
    case 'back': {
      const sel = ui.selected ? nodes[ui.selected] : null
      if (sel?.kind === 'leaf') {
        const parent = sel.parent && nodes[sel.parent]?.kind === 'branch' ? sel.parent : null
        return { ...ui, selected: parent }
      }
      if (sel?.kind === 'branch') return reduceTree(ui, { type: 'collapse', id: sel.id }, structure)
      return ui.expanded.length ? { ...ui, expanded: [] } : ui
    }
  }
}

/** What's left open once the course has changed: nothing that no longer exists. */
export function pruneUI(ui: TreeUI, structure: TreeStructure | null): TreeUI {
  if (!structure) return ui
  const has = (id: string) => !!structure.nodes[id]
  const expanded = ui.expanded.filter(has)
  const selected = ui.selected && has(ui.selected) ? ui.selected : null
  if (expanded.length === ui.expanded.length && selected === ui.selected) return ui
  return { ...ui, expanded, selected }
}
