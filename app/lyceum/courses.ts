import { machineLearning } from './machine-learning'

export type Check = { prompt: string; choices: string[]; correct: number; reason: string; hint: string }
export type Lesson = { title: string; idea: string; example: string; analogy: string; checks: [Check, Check] }
export type Course = {
  id: string
  subject: string
  title: string
  aim: string
  image: string
  accent: string
  lessons: Lesson[]
}
function check(prompt: string, choices: string[], correct: number, reason: string, hint: string): Check {
  return { prompt, choices, correct, reason, hint }
}
export const courses: Course[] = [
  machineLearning,
  {
    id: 'probability',
    subject: 'Mathematics',
    title: 'Thinking in probabilities',
    aim: 'Use counts to make better decisions when the evidence changes.',
    image: 'math',
    accent: '#33604c',
    lessons: [
      {
        title: 'Change the denominator',
        idea: 'A condition changes who counts. To find the probability of A given B, start with the people who satisfy B. Then ask how many of those people also satisfy A.',
        example:
          'Of 40 commuters, 10 cycle. Four cyclists arrive early. If you meet a cyclist, the chance they arrived early is 4 out of 10, or 40%. Choosing from all 40 would answer a different question.',
        analogy:
          'Imagine putting the ten cyclists’ names in a hat. Four names have an early-arrival star. Only names in the hat can be drawn.',
        checks: [
          check(
            'Of 60 students, 15 play piano and 6 of those also sing. Among pianists, what share sing?',
            ['10%', '40%', '25%'],
            1,
            'Six of the fifteen eligible students sing. 6 ÷ 15 = 40%.',
            'Which students are still eligible after “among pianists”?',
          ),
          check(
            'Eight of 20 hikers carry maps. Six of the map carriers finish before noon. Among map carriers, what share finish before noon?',
            ['75%', '30%', '40%'],
            0,
            'The condition leaves eight hikers. Six of eight is 75%.',
            'First picture just the hikers who carry maps.',
          ),
        ],
      },
      {
        title: 'Read a signal in context',
        idea: 'A useful signal can still have many false alarms when the thing it detects is rare. Build two piles: true alerts and false alerts. A flagged item comes from either pile.',
        example:
          'A filter flags 9 damaged parcels and 21 intact parcels. Thirty parcels were flagged altogether. The chance a flagged parcel is damaged is 9 out of 30, or 30%.',
        analogy:
          'A small puddle and a full bucket can supply drops to the same bowl. Knowing where one drop came from requires comparing how many drops each supplied.',
        checks: [
          check(
            'A sensor flags 8 cracked tiles and 12 intact tiles. What portion of the flagged tiles are cracked?',
            ['60%', '40%', '67%'],
            1,
            'Eight of twenty alerts are true. The twelve false alerts stay in the denominator.',
            'Count every tile the sensor flagged.',
          ),
          check(
            'A librarian flags 6 truly overdue books and 24 books returned on time. What is the chance a flagged book is overdue?',
            ['25%', '80%', '20%'],
            2,
            'Six true alerts out of thirty total alerts is 20%.',
            'The flagged pile includes the mistaken flags.',
          ),
        ],
      },
      {
        title: 'Decide when to multiply',
        idea: 'For two events in sequence, multiply the chance of the first by the chance of the second given the first. A draw without replacement changes what remains.',
        example:
          'A bag holds three green tiles and one gold tile. After drawing one green tile, two of the remaining three are green. The chance of two greens is 3/4 × 2/3 = 1/2.',
        analogy:
          'Picture taking one green tile out and placing it on the table. Count the tiles still inside before predicting the next draw.',
        checks: [
          check(
            'A bag holds three blue tokens and two red. Draw two without replacement. What is the chance both are blue?',
            ['9/25', '3/10', '2/5'],
            1,
            '3/5 × 2/4 = 3/10. The first blue draw leaves two blue among four.',
            'How many blue tokens are left after the first blue draw?',
          ),
          check(
            'A box holds two gold and two green tiles. Draw twice without replacement. What is the chance both are gold?',
            ['1/4', '1/2', '1/6'],
            2,
            '2/4 × 1/3 = 1/6.',
            'After one gold tile leaves, count the remaining gold tiles and total tiles.',
          ),
        ],
      },
    ],
  },
  {
    id: 'art',
    subject: 'Art & design',
    title: 'A painter’s eye',
    aim: 'Read depth, light and emphasis in a painting and explain what guides your eye.',
    image: 'art',
    accent: '#894f54',
    lessons: [
      {
        title: 'Find the horizon',
        idea: 'In a one-point perspective view, parallel lines that recede straight into the scene meet at a vanishing point. The horizon through that point tells you the viewer’s eye level.',
        example:
          'Follow the long edges of the floor tiles in a painted hallway. Extend two of them until they meet. A horizontal line through that meeting point marks eye level.',
        analogy:
          'Think of standing between train tracks on level ground. The rails appear closer together as they stretch away from you.',
        checks: [
          check(
            'Receding floor edges meet near the seated figure’s eyes. What is at that height?',
            ['The light source', 'The viewer’s eye level', 'The gallery ceiling'],
            1,
            'The vanishing point for these horizontal lines lies on the horizon.',
            'A seated viewer and a standing viewer see different horizons.',
          ),
          check(
            'A painter raises the viewpoint while keeping the painted street level. Which line moves up on the scene relative to the buildings?',
            ['The horizon', 'The pavement edge at ground level', 'Every vertical edge'],
            0,
            'The horizon represents the new, higher eye level.',
            'Trace a line outward at the height of the viewer’s eyes.',
          ),
        ],
      },
      {
        title: 'Read an overlap',
        idea: 'Where one shape hides part of another, the visible interruption tells you which is closer. You can read this depth cue even with a flat color and no shadow.',
        example:
          'A blue sleeve hides the edge of an ochre vase. The edge of the sleeve continues while the edge of the vase stops. The sleeve sits in front.',
        analogy:
          'Hold your hand in front of a window. The scenery disappears behind your fingers wherever their outlines cross it.',
        checks: [
          check(
            'A column hides half of a dancer’s arm. Which object seems closer?',
            ['The dancer’s arm', 'Both are at the same depth', 'The column'],
            2,
            'The column interrupts the arm’s contour, so it appears in front.',
            'Which contour remains visible at the crossing?',
          ),
          check(
            'A chair back disappears behind a painted book. What does that tell you?',
            ['The chair is larger', 'The book is in front of the chair', 'The book is farther away'],
            1,
            'The book covers part of the chair and supplies the nearer edge.',
            'Imagine tracing the chair’s edge with your finger.',
          ),
        ],
      },
      {
        title: 'Direct attention with value',
        idea: 'Value is the lightness or darkness of a color. An area with a sharp value contrast can pull attention even when the whole painting uses a small range of hues.',
        example:
          'In a dim portrait, a small lit cheek beside a deep shadow can catch the eye before a much larger coat painted in similar dark tones.',
        analogy:
          'Imagine a single pale tile on a charcoal floor. It stands out even if every tile has exactly the same size.',
        checks: [
          check(
            'On a dark wall, which detail creates the strongest local value contrast?',
            ['A dark green shadow', 'A white cuff', 'A charcoal sleeve'],
            1,
            'The white cuff has the largest light–dark difference against the wall.',
            'Squint and imagine the scene in grayscale.',
          ),
          check(
            'You want a face to remain the focal point. Which edit reduces competition from a bright background vase?',
            ['Make the vase larger', 'Outline the vase in white', 'Bring the vase’s value closer to the wall'],
            2,
            'Reducing the local light–dark contrast makes the vase less prominent.',
            'Look for the edit that softens the edge in grayscale.',
          ),
        ],
      },
    ],
  },
  {
    id: 'algorithms',
    subject: 'Computer science',
    title: 'The art of search',
    aim: 'Choose a search strategy and explain why each comparison is worth making.',
    image: 'computing',
    accent: '#414e75',
    lessons: [
      {
        title: 'Use the order',
        idea: 'In an ascending list, one comparison can rule out many entries. If the middle value is smaller than your target, every value at or before it is too small.',
        example:
          'In [4, 9, 16, 22, 31], search for 22. Compare with 16. The first three entries can all be discarded. Only 22 and 31 remain.',
        analogy:
          'Open a dictionary at M while looking for “violet.” The order of the alphabet lets you skip the entire first part.',
        checks: [
          check(
            'In [3, 7, 11, 20, 28], compare target 7 with 11. Which candidates remain?',
            ['20 and 28', '3 and 7', '7, 11 and 20'],
            1,
            'The target is smaller. Keep only entries strictly before 11.',
            'Use the fact that numbers grow from left to right.',
          ),
          check(
            'In [2, 5, 8, 13, 21], compare target 21 with 8. Which candidates remain?',
            ['13 and 21', '2 and 5', '8, 13 and 21'],
            0,
            'All entries up to and including 8 are too small.',
            'Which side can still contain a larger number?',
          ),
        ],
      },
      {
        title: 'Count the comparisons',
        idea: 'Choosing the middle makes the largest remaining half as small as possible. For seven sorted keys, a middle-first search needs at most three comparisons to locate a present key.',
        example:
          'Seven candidates become at most three after one miss, then at most one after another miss. The final comparison checks that last key.',
        analogy:
          'Fold a paper strip in half repeatedly. Each fold doubles the original length you can represent with the same final width.',
        checks: [
          check(
            'With 15 sorted keys, how many middle-first comparisons are sufficient to find any present key?',
            ['3', '4', '8'],
            1,
            'The largest candidate counts go 15 → 7 → 3 → 1, with one comparison at each size.',
            'Count the comparison with the final single key too.',
          ),
          check(
            'With 31 sorted keys, what is the worst case for a present key?',
            ['5 comparisons', '4 comparisons', '16 comparisons'],
            0,
            '31 → 15 → 7 → 3 → 1 uses at most five comparisons.',
            'Start the count at the comparison made when there are 31 candidates.',
          ),
        ],
      },
      {
        title: 'Recognize when search stops',
        idea: 'Keep this promise at every step: if the target exists, it is in the remaining range. When the range is empty, that promise lets you conclude the target is absent.',
        example:
          'Search for 6 in [2, 4, 8]. Comparing with 4 leaves only 8. Since 6 is smaller than 8 and no smaller candidates remain, the range is empty.',
        analogy:
          'Cross out rooms you have ruled out on a floor plan. If the plan is complete and no rooms remain, the item is absent.',
        checks: [
          check(
            'Looking for 10, the only candidate left is 12. You compare them. What comes next?',
            ['Compare 12 again', 'Return 12', 'Report that 10 is absent'],
            2,
            'The last candidate was checked and ruled out. The remaining range is empty.',
            'Does any unchecked candidate remain?',
          ),
          check(
            'After a miss, why must the new range exclude the middle key you just checked?',
            ['To rearrange the values', 'To make progress and avoid checking it again', 'To keep the range symmetric'],
            1,
            'The comparison already ruled it out. Excluding it shrinks even a one-element range.',
            'Consider what could happen with a range of length one.',
          ),
        ],
      },
    ],
  },
]
