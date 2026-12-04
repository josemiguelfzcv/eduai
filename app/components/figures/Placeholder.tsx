// What stands where a figure will be, or would have been. Kept apart from the figures themselves, which load only in
// lessons that have one: these two are all a lesson without figures ever downloads.

/**
 * A figure that isn't drawn yet: its specification is still arriving (the section is being written), or its code is
 * loading. It never shows any of the specification. It fills the place the lesson holds for the figure (Slot), which
 * is about as tall as the figure will be, so the text below doesn't jump when the figure appears.
 */
export function FigurePlaceholder() {
  return (
    <div role="status" aria-label="Drawing the figure" className="lw-figure-wait">
      <span className="animate-pulse motion-reduce:animate-none">Drawing the figure</span>
    </div>
  )
}

/**
 * A figure that can't be drawn. The lesson says so quietly and goes on: nothing else is shown in its place, and no
 * reason is given to the student (the reason is for the log). `onReload`: its code didn't download, so loading the
 * page again may bring it.
 */
export function FigureUnavailable({ onReload }: { onReload?: () => void }) {
  return (
    <p role="note" className="lw-figure-missing">
      A figure belongs here, but Lyceo couldn’t draw it. The explanation continues below.
      {onReload && (
        <>
          {' '}
          <button type="button" onClick={onReload} className="font-medium text-grove underline underline-offset-4">
            Load the page again
          </button>
        </>
      )}
    </p>
  )
}
