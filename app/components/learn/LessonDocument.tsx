'use client'

// Inter's italic face, for emphasis in a sans body. Only pages that draw a lesson load it.
import '@fontsource-variable/inter/wght-italic.css'
import './workspace.css'
import { lazy, Suspense, useEffect, useMemo } from 'react'
import { FIGURES_PER_SECTION } from '../../lib/figures/block'
import { renderDisplayMath, renderInline } from '../../lib/lesson-render'
import { blockText, figuresOf, parseSection, splitDisplayMath, type Block, type BoxKind } from '../../lib/written-lesson'
import { FigureBoundary } from '../figures/FigureBoundary'
import { FigurePlaceholder, FigureUnavailable } from '../figures/Placeholder'
import { FigureSlot } from '../figures/Slot'
import { ChatIcon } from './icons'

// Drawing a written lesson in the Learning Workspace (workspace.css): prose in the sans at a readable measure,
// formulas set apart by space, and boxes for definitions, results and worked examples, each example with its
// takeaways at its end. Every leaf block carries its id (data-block) so the reading position can point at it.

/** Figures, and all they need, are downloaded by the first lesson that shows one: a lesson without figures never pays for them. */
const Figure = lazy(() => import('../figures/Figure'))

/** Asks Lyceo about a section or a passage; "intuitive" asks for a more intuitive explanation of the passage at once. */
export type AskAbout = (context: { sectionId: string; quote?: string; intent?: 'intuitive' }) => void

const OWN_LABEL = 'Lyceo example'
const OWN_NOTE = 'An example Lyceo made to explain this idea. It isn’t from your lecture.'
const THEIRS_LABEL = 'From your lecture'
const THEIRS_NOTE = 'An example your lecture itself uses.'

const BOX_LABEL: Record<BoxKind, string> = {
  definition: 'Definition',
  theorem: 'Result',
  example: 'Example',
  note: 'Watch out',
  takeaways: 'Key takeaways',
  practice: 'Try it',
}

/** Hidden until hovered or focused where there's a mouse; always shown on touch screens. */
const REVEAL =
  'opacity-100 transition-opacity motion-reduce:transition-none [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/box:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100'

/**
 * "Ask about this", as its mark alone: beside a section's title and on a box, so a title gets the whole line. Its
 * name is its label for a screen reader, and shows when it is pointed at or reached with the keyboard.
 */
export function AskMark({ about, onClick, reveal = true }: { about: string; onClick: () => void; reveal?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Ask about this: ${about}`} className={`lw-ask ${reveal ? REVEAL : ''}`}>
      <ChatIcon size={16} />
      <span aria-hidden="true">Ask about this</span>
    </button>
  )
}

type BlocksProps = {
  blocks: Block[]
  sectionId: string
  onAsk?: AskAbout
  /**
   * Beside the lesson rather than in it (an answer of Ask Lyceo, the takeaways at the end of an example): no reading
   * anchors, a box is only its title and a rule, and there is no room to draw a figure.
   */
  compact?: boolean
  /** The text is still arriving, so a block without its end may yet get one. */
  writing?: boolean
  /** The figures this section draws: the first few it holds (lib/figures/block). Absent, every figure is drawn. */
  drawn?: ReadonlySet<string>
}

export function Blocks({ blocks, sectionId, onAsk, compact = false, writing = false, drawn }: BlocksProps) {
  const leaf = (id: string) => (compact ? {} : { 'data-block': id, 'data-section': sectionId })
  return (
    <>
      {blocks.map((b) => {
        switch (b.type) {
          case 'paragraph':
            return <p key={b.id} {...leaf(b.id)} className="lesson-text lw-p" dangerouslySetInnerHTML={{ __html: renderInline(b.text) }} />
          case 'heading':
            return <h3 key={b.id} {...leaf(b.id)} className="lw-h3" dangerouslySetInnerHTML={{ __html: renderInline(b.text) }} />
          case 'list': {
            const List = b.ordered ? 'ol' : 'ul'
            return (
              <List key={b.id} {...leaf(b.id)} {...(b.ordered && b.start !== 1 ? { start: b.start } : {})} className="lesson-text lw-list">
                {b.items.map((item, i) => (
                  <li key={i} dangerouslySetInnerHTML={{ __html: renderInline(item) }} />
                ))}
              </List>
            )
          }
          case 'table':
            return (
              <div key={b.id} {...leaf(b.id)} className="lw-table">
                <table>
                  <thead>
                    <tr>
                      {b.header.map((cell, i) => (
                        <th key={i} scope="col" style={{ textAlign: b.align[i] ?? 'left' }} dangerouslySetInnerHTML={{ __html: renderInline(cell) }} />
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, r) => (
                      <tr key={r}>
                        {row.map((cell, i) => (
                          <td key={i} style={{ textAlign: b.align[i] ?? 'left' }} dangerouslySetInnerHTML={{ __html: renderInline(cell) }} />
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          case 'code':
            return (
              <pre key={b.id} {...leaf(b.id)} className="lw-code">
                <code>{b.text}</code>
              </pre>
            )
          case 'math':
            return (
              <div key={b.id} {...leaf(b.id)} className="lw-math">
                {splitDisplayMath(b.tex).map((tex, i) => (
                  <div key={i} className="lesson-math" dangerouslySetInnerHTML={{ __html: renderDisplayMath(tex) }} />
                ))}
              </div>
            )
          case 'figure':
            // Nothing of a figure's specification is ever shown as text. While its end hasn't arrived (the section
            // is still being written) its place is held; once it has, the figure is drawn, or a quiet line says it
            // couldn't be. In an answer or a side note there is no room to draw one, and a section draws only its
            // first few: one past that gets the same quiet line.
            if (compact) return b.open && writing ? null : <FigureUnavailable key={b.id} />
            if (drawn && !drawn.has(b.id))
              return (
                <div key={b.id} {...leaf(b.id)} className="lw-figure" data-figure-over-limit="">
                  {b.open && writing ? null : <FigureUnavailable />}
                </div>
              )
            return (
              <div key={b.id} {...leaf(b.id)} className="lw-figure">
                {/* The figure's place is held at about its own height from the start, so the text under it stays put. */}
                <FigureSlot sectionId={sectionId} blockId={b.id} raw={b.raw} pending={b.open && writing}>
                  {/* If the figure's code can't be downloaded or fails, the lesson stays and says so quietly. */}
                  <FigureBoundary type="figure">
                    <Suspense fallback={<FigurePlaceholder />}>
                      <Figure sectionId={sectionId} blockId={b.id} raw={b.raw} onAsk={onAsk} />
                    </Suspense>
                  </FigureBoundary>
                </FigureSlot>
              </div>
            )
          case 'box':
            return compact ? (
              <div key={b.id} className="lw-note">
                {b.title && <p className="lw-note-title" dangerouslySetInnerHTML={{ __html: renderInline(b.title) }} />}
                <Blocks blocks={b.blocks} sectionId={sectionId} compact writing={writing} />
              </div>
            ) : (
              <LessonBox key={b.id} box={b} sectionId={sectionId} onAsk={onAsk} writing={writing} drawn={drawn} />
            )
        }
      })}
    </>
  )
}

function LessonBox({
  box,
  sectionId,
  onAsk,
  writing,
  drawn,
}: {
  box: Extract<Block, { type: 'box' }>
  sectionId: string
  onAsk?: AskAbout
  writing: boolean
  drawn?: ReadonlySet<string>
}) {
  // An example of Lyceo's own carries a quiet label, so the student can tell it from the lecture's examples. A box
  // opened under another name (a proof, a warning, an intuition) is drawn as the nearest kind and called by its own.
  const kind = box.own ? OWN_LABEL : box.theirs ? THEIRS_LABEL : (box.called ?? BOX_LABEL[box.kind])
  const title = box.title ?? kind
  // A title that only repeats the kind ("Key takeaways" titled "Key takeaways") is said once.
  const named = !!box.title && box.title.trim().toLowerCase() !== kind.toLowerCase()
  return (
    <section
      // What kind of box it is and whether it was given a title of its own: the styles tell the kinds apart by these.
      data-box={box.kind}
      data-box-titled={named ? '' : undefined}
      className="lw-box group/box"
      aria-label={box.own && box.title ? `${OWN_LABEL}: ${title}` : box.theirs && box.title ? `${THEIRS_LABEL}: ${title}` : title}
    >
      <header data-block={box.id} data-section={sectionId} className="lw-box-head">
        <h3 className="lw-box-title">
          <span className="lw-box-kind" title={box.own ? OWN_NOTE : box.theirs ? THEIRS_NOTE : undefined}>
            {kind}
          </span>
          {named && <span className="lw-box-name" dangerouslySetInnerHTML={{ __html: renderInline(title) }} />}
        </h3>
        {onAsk && <AskMark about={title} onClick={() => onAsk({ sectionId, quote: blockText({ ...box, title }).slice(0, 1200) })} />}
      </header>
      <div className="lw-box-body">
        <div className="lw-flow-box">
          <Blocks blocks={box.blocks} sectionId={sectionId} onAsk={onAsk} writing={writing} drawn={drawn} />
        </div>
        {box.aside?.type === 'box' && (
          <aside className="lw-box-aside" aria-label={box.aside.title ?? 'Key takeaways'}>
            <p>{box.aside.title ?? 'Key takeaways'}</p>
            <div className="lw-flow-box">
              <Blocks blocks={box.aside.blocks} sectionId={sectionId} compact />
            </div>
          </aside>
        )}
      </div>
    </section>
  )
}

/** A section's text drawn whole, or as far as it has arrived while it is still being written (`writing`). */
export function SectionBody({
  sectionId,
  text,
  onAsk,
  writing = false,
}: {
  sectionId: string
  text: string
  onAsk?: AskAbout
  writing?: boolean
}) {
  const blocks = useMemo(() => parseSection(sectionId, text), [sectionId, text])
  // A section draws its first figures and no more (lib/figures/block): its text stays whole, and one past the limit
  // gets the line that says a figure belongs there. The reason goes to the log, not to the student.
  const figures = useMemo(() => figuresOf(blocks).map((f) => f.id), [blocks])
  const drawn = useMemo(() => new Set(figures.slice(0, FIGURES_PER_SECTION)), [figures])
  const over = writing ? 0 : figures.length - drawn.size
  useEffect(() => {
    if (over > 0) console.warn('figure_over_limit', { section: sectionId, figures: figures.length, drawn: FIGURES_PER_SECTION })
  }, [over, sectionId, figures.length])
  return (
    // "lw" again here: a section carries the workspace's type and colours wherever it is drawn, not only on a lesson's sheet.
    <div className="lw lw-flow">
      <Blocks blocks={blocks} sectionId={sectionId} onAsk={onAsk} writing={writing} drawn={drawn} />
    </div>
  )
}

/** Markdown-ish text for Ask Lyceo's answers: paragraphs, lists and formulas, without reading anchors. */
export function RichText({ text }: { text: string }) {
  return (
    <div className="lw lw-answer">
      <Blocks blocks={parseSection('chat', text)} sectionId="chat" compact />
    </div>
  )
}
