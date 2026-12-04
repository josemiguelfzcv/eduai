// What the component that draws one kind of figure is given. It never reads a specification's text or keeps the
// figure's state itself: both arrive checked, and every change goes back through the kind's own clamp.

export type FigureViewProps<Spec, State> = {
  /** The checked specification. */
  spec: Spec
  /** The figure as it stands, already inside what the specification allows. */
  state: State
  /** Asks for a new state. Whatever is passed is brought inside what the specification allows before it is kept. */
  onChange: (next: State) => void
  /** Drawn in the larger view, where there is room for a taller plot. */
  expanded: boolean
}
