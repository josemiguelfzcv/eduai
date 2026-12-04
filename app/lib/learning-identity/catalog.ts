// Learning Identity's catalogue: four families, three archetypes each. Plain data, the same for every student: it
// describes the ways of learning Lyceo has names for, and says nothing about anyone. Which archetype a student is
// shown as theirs comes from somewhere else entirely (see types.ts), and reading this catalogue assigns nothing.
//
// The copy describes behaviour and strategies, never a fixed limit or a best way to learn. The Builders' texts and
// the four families' summaries come from the approved mockups; the rest was written for this catalogue and is
// provisional until the founder words it.

export type FamilyId = 'builders' | 'explorers' | 'reflectors' | 'sprinters'

export type ArchetypeId =
  | 'architect'
  | 'climber'
  | 'engineer'
  | 'wanderer'
  | 'connector'
  | 'visionary'
  | 'analyst'
  | 'reviewer'
  | 'synthesizer'
  | 'sprinter'
  | 'challenger'
  | 'finisher'

export type Family = {
  id: FamilyId
  name: string
  /** Three words for what the family is about; the gallery shows the first two. */
  themes: [string, string, string]
  quote: string
  /** One sentence, for the gallery's card. */
  summary: string
  /** Who its members are, for the profile's family card. */
  community: string
  philosophy: string
  strengths: string[]
  /** How its members tend to go about learning: a description, not a prescription. */
  approach: string
  archetypes: [ArchetypeId, ArchetypeId, ArchetypeId]
}

export type Archetype = {
  id: ArchetypeId
  family: FamilyId
  name: string
  /** What it does, said of anyone: "Learns by …". Shown wherever the archetype is only being looked at. */
  line: string
  /** The same, said to the student it is shown to as theirs. */
  yours: string
  description: string
  /** What someone with these habits is often seen doing. Illustrative, not evidence about a student. */
  tendencies: [string, string, string]
  /** Things to try: strategies, not shortcomings. */
  strategies: [string, string, string]
}

/** In the order of the approved gallery: Explorers and Builders above, Reflectors and Sprinters below. */
export const FAMILY_ORDER: readonly FamilyId[] = ['explorers', 'builders', 'reflectors', 'sprinters']

export const FAMILIES: Record<FamilyId, Family> = {
  builders: {
    id: 'builders',
    name: 'The Builders',
    themes: ['Structure', 'Creation', 'Application'],
    quote: 'Great things grow from foundations.',
    summary: 'Build knowledge progressively, through systems, practice, and application.',
    community: 'A community of systematic and creative learners who build, apply, and bring ideas to life.',
    philosophy:
      'Build a clear understanding, turn ideas into something real, and create lasting solutions to meaningful problems.',
    strengths: [
      'Structure complex ideas.',
      'Turn knowledge into clear creations.',
      'Apply what you learn to real situations.',
      'Build with depth, rigor, and purpose.',
    ],
    approach:
      'Builders often organize ideas first, build step by step, and try them out through concrete examples or projects.',
    archetypes: ['architect', 'climber', 'engineer'],
  },
  explorers: {
    id: 'explorers',
    name: 'The Explorers',
    themes: ['Curiosity', 'Discovery', 'Connection'],
    quote: 'Every question opens a path.',
    summary: 'Learn by exploring ideas, asking questions, and discovering new connections.',
    community: 'A community of curious learners who ask, wander, and connect ideas across subjects.',
    philosophy:
      'Follow a question past the edge of the syllabus, look at an idea from more than one side, and let one discovery lead to the next.',
    strengths: [
      'Ask questions that open a topic up.',
      'Notice links between distant ideas.',
      'Stay curious when the answer is not obvious.',
      'Bring in examples from outside the course.',
    ],
    approach:
      'Explorers often start from a question, wander through related ideas, and come back with a wider view of the topic.',
    archetypes: ['wanderer', 'connector', 'visionary'],
  },
  reflectors: {
    id: 'reflectors',
    name: 'The Reflectors',
    themes: ['Depth', 'Understanding', 'Consolidation'],
    quote: 'Understanding takes a second look.',
    summary: 'Seek to understand deeply, reflect, and consolidate what you’ve learned.',
    community: 'A community of careful learners who examine, revisit, and consolidate what they know.',
    philosophy:
      'Slow down where it matters, test an idea against what you already know, and return to it until it holds.',
    strengths: [
      'Examine an idea until it makes sense.',
      'Return to material to strengthen it.',
      'Put what was learned into your own words.',
      'Notice what is still unclear.',
    ],
    approach: 'Reflectors often read closely, review at intervals, and summarize before moving on.',
    archetypes: ['analyst', 'reviewer', 'synthesizer'],
  },
  sprinters: {
    id: 'sprinters',
    name: 'The Sprinters',
    themes: ['Momentum', 'Challenge', 'Results'],
    quote: 'Momentum is built one finish at a time.',
    summary: 'Learn through clear goals, focused effort, and tangible results.',
    community: 'A community of driven learners who set goals, push themselves, and finish.',
    philosophy:
      'Set a clear target, work in focused bursts, and let each finished piece carry you into the next.',
    strengths: [
      'Work with focus toward a clear goal.',
      'Take on harder problems willingly.',
      'Finish what you start.',
      'Keep a steady pace under a deadline.',
    ],
    approach:
      'Sprinters often set a target, work in short intense sessions, and measure progress by what gets done.',
    archetypes: ['sprinter', 'challenger', 'finisher'],
  },
}

export const ARCHETYPES: Record<ArchetypeId, Archetype> = {
  architect: {
    id: 'architect',
    family: 'builders',
    name: 'The Architect',
    line: 'Builds understanding by connecting ideas into clear systems.',
    yours: 'You build understanding by connecting ideas, patterns, and principles.',
    description:
      'The Architect looks for the structure under a topic: how its ideas depend on one another, and where a new one fits.',
    tendencies: [
      'Organizes new ideas into frameworks.',
      'Connects concepts across lessons.',
      'Builds from worked examples toward the general rule.',
    ],
    strategies: [
      'Try an open-ended question before the structure is clear.',
      'Stay with an unfamiliar topic a while before organizing it.',
      'Move a little faster once the foundations are in place.',
    ],
  },
  climber: {
    id: 'climber',
    family: 'builders',
    name: 'The Climber',
    line: 'Learns by tackling challenging problems and pushing further.',
    yours: 'You learn by tackling challenging problems and pushing further.',
    description:
      'The Climber builds skill one hold at a time: each problem solved becomes the footing for a harder one.',
    tendencies: [
      'Takes the harder problem when there is a choice.',
      'Returns to a problem after a miss.',
      'Builds skill step by step toward a difficult goal.',
    ],
    strategies: [
      'Pause to consolidate before the next climb.',
      'Explain the method, not only the result.',
      'Mix in easier problems to check the basics.',
    ],
  },
  engineer: {
    id: 'engineer',
    family: 'builders',
    name: 'The Engineer',
    line: 'Brings ideas to life by designing, testing, and refining solutions.',
    yours: 'You bring ideas to life by designing, testing, and refining solutions.',
    description:
      'The Engineer wants to see an idea work: a concrete case, a test, and a better version after what the test showed.',
    tendencies: [
      'Tests an idea on a concrete case.',
      'Refines a solution after feedback.',
      'Asks how something works in practice.',
    ],
    strategies: [
      'State the principle behind a fix that worked.',
      'Try the abstract version after the concrete one.',
      'Compare two designs before choosing one.',
    ],
  },
  wanderer: {
    id: 'wanderer',
    family: 'explorers',
    name: 'The Wanderer',
    line: 'Learns by following questions wherever they lead.',
    yours: 'You learn by following questions wherever they lead.',
    description:
      'The Wanderer treats a course as a landscape: the side paths are part of the trip, and often where things click.',
    tendencies: [
      'Asks questions beyond the section at hand.',
      'Explores related topics before returning.',
      'Finds examples in unexpected places.',
    ],
    strategies: [
      'Bring one detour back to the goal of the course.',
      'Finish the current unit before the next question.',
      'Keep a short list of open questions to revisit.',
    ],
  },
  connector: {
    id: 'connector',
    family: 'explorers',
    name: 'The Connector',
    line: 'Learns by linking ideas across subjects.',
    yours: 'You learn by linking ideas across subjects.',
    description:
      'The Connector understands a new idea by what it resembles: another course, an earlier lecture, something from outside.',
    tendencies: [
      'Relates a new idea to another course.',
      'Uses analogies to explain.',
      'Notices the same pattern in different topics.',
    ],
    strategies: [
      'Check where an analogy stops working.',
      'Go deep on one idea before linking it.',
      'Write the link down in one precise sentence.',
    ],
  },
  visionary: {
    id: 'visionary',
    family: 'explorers',
    name: 'The Visionary',
    line: 'Learns by asking where an idea could go next.',
    yours: 'You learn by asking where an idea could go next.',
    description:
      'The Visionary starts from the big picture and from what an idea makes possible, then works back to the details.',
    tendencies: [
      'Asks what an idea makes possible.',
      'Thinks about future uses of a concept.',
      'Looks for the big picture first.',
    ],
    strategies: [
      'Work one concrete example through to the end.',
      'Check the details behind the big picture.',
      'Tie a long-term question to this week’s material.',
    ],
  },
  analyst: {
    id: 'analyst',
    family: 'reflectors',
    name: 'The Analyst',
    line: 'Learns by examining ideas until they make sense.',
    yours: 'You learn by examining ideas until they make sense.',
    description:
      'The Analyst does not take a step on trust: each one is checked, compared with another explanation, and only then kept.',
    tendencies: [
      'Asks why a step is valid.',
      'Compares two explanations of the same idea.',
      'Checks an answer before accepting it.',
    ],
    strategies: [
      'Decide when an answer is good enough.',
      'Try the problem before analyzing the method.',
      'Summarize the analysis in two lines.',
    ],
  },
  reviewer: {
    id: 'reviewer',
    family: 'reflectors',
    name: 'The Reviewer',
    line: 'Learns by returning to material until it holds.',
    yours: 'You learn by returning to material until it holds.',
    description:
      'The Reviewer knows that understanding fades: coming back, days later, is how an idea is made to stay.',
    tendencies: [
      'Comes back to earlier lectures.',
      'Practices again after some days.',
      'Rereads the passage a question came from.',
    ],
    strategies: [
      'Test yourself before rereading.',
      'Space reviews a little further apart.',
      'Spend review time on what was missed.',
    ],
  },
  synthesizer: {
    id: 'synthesizer',
    family: 'reflectors',
    name: 'The Synthesizer',
    line: 'Learns by bringing ideas together in their own words.',
    yours: 'You learn by bringing ideas together in your own words.',
    description:
      'The Synthesizer is not done with a topic until it can be said simply: several sources, one account of their own.',
    tendencies: [
      'Restates an idea in their own words.',
      'Summarizes before moving on.',
      'Combines several sources into one view.',
    ],
    strategies: [
      'Check a summary against the original.',
      'Keep one detail that does not fit.',
      'Share a summary and ask what is missing.',
    ],
  },
  sprinter: {
    id: 'sprinter',
    family: 'sprinters',
    name: 'The Sprinter',
    line: 'Learns in focused bursts toward a clear goal.',
    yours: 'You learn in focused bursts toward a clear goal.',
    description:
      'The Sprinter works best with a finish line in sight: a short, intense session, and then the next one.',
    tendencies: [
      'Works in short, intense sessions.',
      'Starts quickly once the goal is clear.',
      'Keeps a fast pace through practice.',
    ],
    strategies: [
      'Slow down on the first question of a new topic.',
      'Leave time for one review pass.',
      'Spread a long task across two sessions.',
    ],
  },
  challenger: {
    id: 'challenger',
    family: 'sprinters',
    name: 'The Challenger',
    line: 'Learns by testing themselves against harder problems.',
    yours: 'You learn by testing yourself against harder problems.',
    description:
      'The Challenger would rather try and miss than be shown: the attempt comes first, and a miss is a reason to go again.',
    tendencies: [
      'Attempts a question before asking for help.',
      'Takes on the difficult version first.',
      'Treats a miss as a reason to try again.',
    ],
    strategies: [
      'Ask for a hint sooner on a problem that is stuck.',
      'Go back to the basics a miss points at.',
      'Alternate hard problems with steady practice.',
    ],
  },
  finisher: {
    id: 'finisher',
    family: 'sprinters',
    name: 'The Finisher',
    line: 'Learns by carrying every task through to the end.',
    yours: 'You learn by carrying every task through to the end.',
    description:
      'The Finisher closes what is open: the unit started is the unit completed, and progress is what has been done.',
    tendencies: [
      'Completes the units they start.',
      'Finishes a practice set in one sitting.',
      'Closes open items before a deadline.',
    ],
    strategies: [
      'Stop to question a result, even when it is done.',
      'Leave a hard item open overnight on purpose.',
      'Explore one optional topic each week.',
    ],
  },
}

export const FAMILY_IDS = Object.keys(FAMILIES) as FamilyId[]
export const ARCHETYPE_IDS = Object.keys(ARCHETYPES) as ArchetypeId[]

export const isFamilyId = (id: string): id is FamilyId => Object.hasOwn(FAMILIES, id)
export const isArchetypeId = (id: string): id is ArchetypeId => Object.hasOwn(ARCHETYPES, id)

/** A family's three archetypes, in its own order. */
export const archetypesOf = (family: FamilyId): Archetype[] => FAMILIES[family].archetypes.map((id) => ARCHETYPES[id])

/** The family an archetype belongs to. */
export const familyOf = (archetype: ArchetypeId): Family => FAMILIES[ARCHETYPES[archetype].family]
