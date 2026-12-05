// Group Study: the ways of studying together, by the name each has in an address.

export const GROUP_MODES = {
  'whiteboard-relay': 'Whiteboard Relay',
  'open-table': 'Open Table',
  'guided-session': 'Guided Session',
  'parallel-challenge': 'Parallel Challenge',
} as const

export type GroupMode = keyof typeof GROUP_MODES

export const isGroupMode = (value: string): value is GroupMode => Object.prototype.hasOwnProperty.call(GROUP_MODES, value)
