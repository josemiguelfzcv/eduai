// What stands where a figure will be, or would have been. Kept apart from the figures themselves, which load only in
// lessons that have one: these two are all a lesson without figures ever downloads.

/**
 * A figure that isn't drawn yet: its specification is still arriving (the section is being written), or its code is
 * loading. It holds the figure's place, so the text below doesn't jump when the figure appears, and it never shows
 * any of the specification.
 */
export function FigurePlaceholder() {
  return (
    <div
      role="status"
      aria-label="Drawing the figure"
      className="flex h-[240px] items-center justify-center rounded-[14px] border border-[#e9dfcd] bg-[#fffaf3]"
    >
      <span className="animate-pulse font-sans text-[0.82rem] text-[#6d6b62] motion-reduce:animate-none">Drawing the figure</span>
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
    <p role="note" className="rounded-[12px] border border-dashed border-[#e0d3bb] px-4 py-3 font-sans text-[0.84rem] text-[#6d6b62]">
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
