// The simulated student's five courses, written by hand for the showcase: what each course is called, its three
// lectures as lessons, and the question each of its six skills is checked with. Nothing here was produced by a
// model for a real student, and none of it is anyone's record.

/**
 * One lecture of a course: its title, the two skills it teaches, a sentence that states the idea, a worked example,
 * and a question on the lecture with its choices, which choice is right (0, 1 or 2) and why.
 */
export type ShowcaseUnit = [
  title: string,
  skillA: string,
  skillB: string,
  idea: string,
  example: string,
  question: string,
  choices: string[],
  key: number,
  why: string,
]

export type ShowcaseCourse = {
  code: string
  name: string
  /** The exam or quiz the course is heading to. */
  assessment: string
  assignment: string
  reading: string
  units: ShowcaseUnit[]
}

export const COURSES: ShowcaseCourse[] = [
  {
    code: 'HIST 214',
    name: 'Revolutions in the Atlantic World',
    assessment: 'Atlantic revolutions source analysis',
    assignment: 'Pair a petition with a proclamation',
    reading: 'Source packet · Petitions, proclamations and silence',
    units: [
      [
        'Reading a revolutionary petition',
        'Source provenance',
        'Corroboration',
        'A petition asks a government to act. Before treating it as a description of conditions, identify the signatories, the audience and the action they wanted.',
        'Two petitions use the same sentence. Both quote a common pamphlet. Their agreement establishes that a phrase circulated, but gives you only one independent origin for the claim.',
        'A governor’s report and an independent dock ledger both record a strike. Which claim gains support?',
        ['A strike occurred', 'Every worker supported it', 'The governor caused it'],
        0,
        'Independent traces can corroborate the event while leaving motives uncertain.',
      ],
      [
        'Who speaks for a revolution?',
        'Political audience',
        'Archival silence',
        'Compare the person speaking with the people the source claims to represent. A printed declaration can travel widely while the decision to print stays in a few hands.',
        'Imagine an assembly calling a port unanimous. A private letter records dissent. Write two narrower claims: the assembly projected unity, and at least one observer reported disagreement.',
        'A petition has no signatures from dockworkers. What can you conclude?',
        ['Dockworkers opposed it', 'Their position is not established by this source', 'Dockworkers could not read'],
        1,
        'Absence in one document is a reason to seek another kind of record.',
      ],
      [
        'Abolition and emancipation',
        'Historical causation',
        'Comparative chronology',
        'A legal decree records a change in law. To explain change in everyday life, track the actions of enslaved people, military pressure and local enforcement across the same timeline.',
        'In a constructed timeline, refusal to work precedes a decree by three months. This rules out the decree as the cause of the earlier refusal, but timing alone does not establish what produced the decree.',
        'What evidence would strengthen a causal account?',
        ['A later anniversary speech', 'The decree’s page length', 'Correspondence linking the unrest to the decision'],
        2,
        'A documented decision process connects events more tightly than sequence alone.',
      ],
    ],
  },
  {
    code: 'PHYS 141',
    name: 'Mechanics and Motion',
    assessment: 'Mechanics · forces and motion',
    assignment: 'Cart on a ramp · lab preparation',
    reading: 'Lab notebook · A motion-sensor cart trial',
    units: [
      [
        'Reading motion graphs',
        'Velocity from slope',
        'Displacement from area',
        'A position graph answers where an object is. Its slope answers how fast and in which direction the object moves. On a velocity graph, signed area gives displacement.',
        'A cart moves at +3 m/s for 2 s, then −1 m/s for 2 s. The signed areas are +6 m and −2 m. It ends 4 m from its starting position and has traveled 8 m.',
        'A cart moves at −2 m/s for 3 s. What is its displacement?',
        ['−6 m', '6 m', '−2/3 m'],
        0,
        'Multiply signed velocity by time: (−2)(3) = −6 m.',
      ],
      [
        'Drawing free-body diagrams',
        'Force pairs',
        'Net force',
        'Choose one object before drawing force arrows. Each arrow names an interaction acting on that object. The reaction force acts on its partner.',
        'A 4 kg cart experiences a 12 N pull and 4 N of opposing friction. The horizontal net force is 8 N, so the acceleration is 2 m/s² in the direction of the pull.',
        'A 3 kg sled feels 15 N forward and 6 N back. What is its acceleration?',
        ['7 m/s²', '3 m/s²', '5 m/s²'],
        1,
        'The net force is 9 N. Dividing by 3 kg gives 3 m/s².',
      ],
      [
        'Energy on a track',
        'Work by friction',
        'Energy accounting',
        'Follow energy across two positions, and identify work done by external forces. A loss of mechanical energy can accompany an increase in thermal energy.',
        'A cart begins with 20 J of kinetic energy. Friction does −6 J of work on a level track. The final kinetic energy is 14 J.',
        'A block loses 8 J of gravitational energy while friction dissipates 3 J. How much kinetic energy does it gain?',
        ['11 J', '3 J', '5 J'],
        2,
        'Five of the eight joules become kinetic energy; three become thermal energy.',
      ],
    ],
  },
  {
    code: 'MATH 241',
    name: 'Probability and Inference',
    assessment: 'Probability · conditional reasoning',
    assignment: 'Explain a diagnostic-test paradox',
    reading: 'Practice sheet · Two-way tables',
    units: [
      [
        'Counting the right population',
        'Sample spaces',
        'Conditional probability',
        'The word “given” changes the population you count. List the possible outcomes inside that group before dividing.',
        'Of 100 commuters, 40 cycle. Ten cyclists arrive early and 20 commuters arrive early overall. The chance of cycling given an early arrival is 10/20; the chance of arriving early given cycling is 10/40.',
        'In a club, 12 of 30 violinists sing. What is P(sings | violinist)?',
        ['12/30', '30/12', '12/100'],
        0,
        'The denominator is the 30 violinists, because that is the given group.',
      ],
      [
        'Natural frequencies and Bayes',
        'Base rates',
        'Bayes’ rule',
        'Translate percentages into counts for one imaginary cohort. Follow the true positives and false positives into the same final column.',
        'Among 1,000 people, 20 have a condition. The test flags 18 of those and also flags 49 of the other 980. Among flagged people the fraction with the condition is 18/67, about 27%.',
        'Ten people truly have a condition and test positive; 30 others also test positive. What fraction of positive results are true positives?',
        ['1/3', '1/4', '3/4'],
        1,
        'There are 40 positive tests. Ten are true positives, so the fraction is one quarter.',
      ],
      [
        'An expectation before the experiment',
        'Expected value',
        'Linearity of expectation',
        'An expectation is a probability-weighted average. It can fall between all the values a single trial can actually produce.',
        'A game pays 6 units with probability 1/3 and zero otherwise. The expected payout is 2 units. For two plays the expected total is 4 by linearity.',
        'A fair die pays 9 for a six and zero otherwise. What is the expected payout?',
        ['9', '3', '1.5'],
        2,
        'One sixth of 9 is 1.5; the other outcomes contribute zero.',
      ],
    ],
  },
  {
    code: 'ARTH 206',
    name: 'Looking at Renaissance Art',
    assessment: 'Visual analysis · space and patronage',
    assignment: 'Write a two-paragraph visual analysis',
    reading: 'Studio handout · Looking before interpreting',
    units: [
      [
        'Building depth on a flat surface',
        'Linear perspective',
        'Overlapping forms',
        'Extend parallel edges that recede into a painted room. Their convergence helps locate a vanishing point. Overlap alone can also suggest depth, without a constructed grid.',
        'In an imagined arcade, the ceiling beams converge behind the sitter while the bench overlaps a column. Mark the geometric cue separately from the occlusion cue before interpreting the composition.',
        'Which observation is evidence of linear perspective?',
        ['Parallel floor edges converge toward one point', 'A figure wears red', 'A face appears near the center'],
        0,
        'Systematic convergence of receding parallel edges is the relevant visual cue.',
      ],
      [
        'Light directs the viewer',
        'Value contrast',
        'Directional light',
        'Describe an observable relationship first: where the lightest and darkest shapes meet, how a cast shadow falls and which edge you notice first.',
        'In a study of a bowl, the right rim is bright and a cast shadow falls left. This supports lighting from the right. Calling the lighting “hopeful” would require another interpretive step.',
        'Which sentence reports a visual observation?',
        ['The patron wanted to look wise', 'The brightest edge touches the darkest sleeve', 'The artist disliked symmetry'],
        1,
        'It identifies visible values rather than attributing an unobserved intention.',
      ],
      [
        'Reading a commissioned portrait',
        'Patronage',
        'Iconographic evidence',
        'A commission links an image to a patron, setting and audience. A depicted object may suggest an identity, but the interpretation is stronger when another source supports it.',
        'A painted compass could refer to navigation or geometry. A commission naming a surveyor strengthens the second reading. Keep competing explanations open until the evidence distinguishes them.',
        'Which evidence best tests a proposed reading of a portrait?',
        ['A modern frame', 'Its digital file size', 'An inventory describing the sitter’s instruments'],
        2,
        'The inventory independently connects the sitter with the depicted instruments.',
      ],
    ],
  },
  {
    code: 'CSCI 136',
    name: 'Data Structures and Algorithms',
    assessment: 'Algorithms · traversal and search',
    assignment: 'Trace a search through a transit map',
    reading: 'Code notes · Queue and stack traces',
    units: [
      [
        'Queues as a model of waiting',
        'Queue order',
        'Stack order',
        'A queue removes the oldest waiting item. A stack removes the newest. Use a trace of pending items to predict the next removal.',
        'Insert A, B and C. A queue returns A first, leaving B and C. A stack returns C first, leaving A and B. The same insertions can produce different visit orders.',
        'A queue receives X then Y; X leaves; Z arrives. Who leaves next?',
        ['Y', 'Z', 'X'],
        0,
        'Y has been waiting longest.',
      ],
      [
        'Breadth-first search in a city',
        'Breadth-first search',
        'Visited sets',
        'Breadth-first search explores an unweighted graph in layers. Mark a vertex when it enters the queue so that two routes cannot enqueue it twice.',
        'A connects to B and C; both connect to D. Starting at A gives layers {A}, {B,C}, {D}. D is two edges from A regardless of which neighbor is processed first.',
        'What does the first discovery of a vertex certify in unweighted BFS?',
        ['Minimum travel time with arbitrary weights', 'Fewest edges from the start', 'Lexicographically smallest path'],
        1,
        'The FIFO queue processes all vertices at one distance before the next distance.',
      ],
      [
        'Binary search as an invariant',
        'Search invariants',
        'Logarithmic growth',
        'State which interval can still contain the target. Each comparison must preserve that statement while shrinking the interval.',
        'In [3, 7, 9, 16, 22], searching for 16 first tests 9. The sorted order excludes 9 and everything left of it. Only [16, 22] remains.',
        'What must be true to discard half the array after one comparison?',
        ['All entries are distinct', 'Its length is a power of two', 'The array is sorted by the comparison key'],
        2,
        'Sorted order turns a comparison at the midpoint into information about an entire half.',
      ],
    ],
  },
]

/** A lecture's lesson as it is read: how its first section opens, and its three sections' text. */
export type ShowcaseLecture = { opening: string; concept: string; example: string; challenge: string }

/** The written lessons, by lecture: course 1's are 101 to 103, course 2's 201 to 203, and so on. */
export const LECTURES: Record<number, ShowcaseLecture> = {
  101: {
    opening: 'What can a petition establish?',
    concept: `Imagine finding a petition that starts, \u201CWe, the inhabitants of the port\u2026\u201D You have strong evidence that **someone wanted to speak in the port\u2019s name**. Whether most inhabitants agreed is a second question. Separating those claims is the first move in reading a political source.

Start with the occasion. Who drafted the petition, who could sign it, and who would receive it? A request sent to a customs official has to persuade a particular reader to do something. Its authors may describe hardship in language that the official has the authority to act on. The form of the document helps explain both what it records and what it leaves out.

Try annotating a sentence twice. Underline the action the authors ask for. Circle the people included in \u201Cwe.\u201D The first mark often points to something the document establishes directly. The second points to a claim about representation that may need evidence from elsewhere.`,
    example: `Consider two **fictional classroom documents**. In a petition, twelve merchants write, \u201CThe harbor stands idle. Reopen the western quay.\u201D In a private notebook, a clerk records three unloaded vessels on the eastern quay that morning. The notebook puts a limit on a literal reading of \u201Cidle.\u201D It does not establish that the western quay was operating.

| Proposed claim | Evidence you have | What you could check next |
| --- | --- | --- |
| Twelve merchants requested reopening | Signatures and request | Date and recipient |
| No ship unloaded anywhere that day | One sweeping phrase | Entries for both quays |
| The closure hurt dockworkers | A plausible consequence | Wage or hiring records |

Now imagine a second petition repeats the first word for word. Trace where it came from. Two sheets copied from the same draft give you evidence that the appeal **circulated**. An independently kept register can tell you whether the events in the appeal occurred.`,
    challenge: `A fictional petition calls the port closed. A separately kept wage book records one crew unloading a vessel that afternoon. Write the strongest one-sentence conclusion you can defend.

**Check your reasoning.** At least one crew worked that afternoon, so a complete shutdown is doubtful. The wage entry says little about how many other crews worked or what merchants believed. To estimate the scale of the interruption, compare a run of entries with the port\u2019s usual traffic.`,
  },
  102: {
    opening: 'Who gets to tell the story?',
    concept: `A proclamation says \u201Cthe city rejoiced.\u201D Before using that sentence to describe a crowd, ask who had access to a printing press. The council could publish a collective voice even when individual residents disagreed. A public document can reveal how officials wanted an event understood as well as what they saw.

Three groups matter here. The **speaker** produces the words. The **intended audience** is the group the speaker hopes to reach. The **people described** may have had no part in writing the account. Write those three groups in the margin. If they differ, a sentence about what \u201Ceveryone\u201D thought needs a closer look.

Survival matters too. A printed proclamation might survive in several offices. A conversation at a market might leave one indirect reference or none at all. That difference in preservation changes what a historian can infer from silence.`,
    example: `Compare two invented accounts of the same morning. A council publishes, \u201CTrade has resumed by public consent.\u201D A private letter says, \u201CThree warehouses opened. Our crew still waits for an answer about wages.\u201D

Both sources support a modest observation: some commercial activity resumed. The council adds a claim about **consent**. The letter establishes that one crew still had an unresolved issue. Its writer could observe that crew closely but could not speak for every crew in the port.

Try drafting a caption for the two sources together: \u201COfficials presented reopening as agreed; a worker described unresolved wage demands.\u201D Each clause tells the reader whose conclusion it is. A caption saying \u201Cthe whole city was split evenly\u201D would go beyond either source.`,
    challenge: `A printed list of signatories names thirty shopkeepers and no apprentices. What would help distinguish \u201Capprentices declined to sign\u201D from \u201Capprentices were excluded\u201D?

**Check your reasoning.** Look for the eligibility rule, a record of how signatures were gathered, or a separate apprentice account. The list establishes who appears on this copy. Evidence about the collection process is what lets you explain an absence.`,
  },
  103: {
    opening: 'Separate a decree from a change in daily life',
    concept: `A law can change legal status on a particular date. Freedom as experienced at a plantation, a port, or a courthouse can follow a different timeline. A historian studying emancipation must decide which outcome a proposed cause is supposed to explain.

Build two parallel timelines. On one, place laws, orders, and official announcements. On the other, place observable actions such as leaving a workplace, demanding wages, or seeking enforcement. Ask where the timelines cross. An official might respond to work stoppages. A later order might change how a court handles a claim. Those are two distinct causal arguments.

Chronology is a first test. A cause must come early enough to influence its proposed effect. To go further, look for a mechanism: who learned of an action, what choices it changed, and what evidence connects that decision to the outcome.`,
    example: `Use this invented sequence to practice the method.

| Month | Record | What it can date |
| --- | --- | --- |
| March | Workers leave two estates | A local interruption of labor |
| May | An official reports the cost of the stoppage to the council | Information reaching decision-makers |
| June | The council issues a decree | A change in the legal rule |
| September | A court enforces a wage claim under the decree | One local use of the rule |

The June decree could help explain the September ruling. It could not have initiated the March departure. The May report supplies a possible route by which collective action influenced the council. To test that route, examine the debate or letters of members who made the decision.`,
    challenge: `Two districts publish the same decree in June. Workers in one district begin collecting wages immediately; in the other, payments begin months later. Give one hypothesis and name a record that would help test it.

**One defensible answer.** Local enforcement differed. Compare complaints, decisions, and evidence that employers complied. The common decree helps hold one factor constant. Different payment dates alone do not identify the reason for the gap.`,
  },
  201: {
    opening: 'Read the axes before the curve',
    concept: `Picture a cart traveling away from a motion sensor, pausing, then rolling back. The shape of its graph depends on what the sensor reports. On a position\u2013time graph, height tells you **where** the cart was. The change in height per second tells you how fast, and in which direction, it traveled.

Set the direction first: positive points away from the sensor. A line that rises from 2 m to 8 m in 3 s has an average velocity of (8 \u2212 2) / 3 = +2 m/s. Starting 2 m away affects the starting height, but it does not add 2 m to the displacement.

On a velocity\u2013time graph, the vertical axis already gives the velocity. Here a horizontal line above zero means steady motion away from the sensor. Multiplying its height by its duration gives the signed displacement for that interval. Units offer a quick check: metres per second multiplied by seconds gives metres.`,
    example: `A cart starts 1 m from the sensor. For the first 2 s its velocity is +3 m/s. For the next 2 s it is \u22121 m/s.

| Interval | Velocity \xD7 duration | Position at the end |
| --- | --- | --- |
| 0 to 2 s | (+3)(2) = +6 m | 1 + 6 = 7 m |
| 2 to 4 s | (\u22121)(2) = \u22122 m | 7 \u2212 2 = 5 m |

The cart ends 4 m farther from the sensor than it began. Its wheels covered 8 m of track because the return trip still counts toward distance. The average velocity is +4 m / 4 s = +1 m/s. On a position graph, connect the points (0, 1), (2, 7), and (4, 5); the second segment slopes downward even though the cart remains on the positive side of the sensor.`,
    challenge: `A cart moves at +2 m/s for 3 s and \u22123 m/s for 2 s. Predict its final position relative to its starting point. Could a sensor that only compared the start and end tell whether it moved?

**Check your reasoning.** The signed displacements are +6 m and \u22126 m. It returns to the start after covering 12 m. Equal endpoints establish zero displacement; the intermediate readings reveal the journey.`,
  },
  202: {
    opening: 'Choose the object before adding arrows',
    concept: `Suppose you push a loaded cart across the floor. To predict the acceleration of the cart, draw an imaginary boundary around the cart alone. Each arrow in its free-body diagram represents a force **on the cart** from something across that boundary. Your hands exert a push; the floor can exert friction and a normal force; Earth exerts gravity.

Label each arrow with the object exerting it. This prevents a common error with Newton\u2019s third law. The cart pushes back on your hands, but that force belongs on a diagram of you. If you put both sides of the interaction on the cart\u2019s diagram, you accidentally cancel a force that really can accelerate the cart.

Choose rightward as positive. Resolve and add horizontal forces with that sign convention. Only then divide the net horizontal force by the mass. A leftward acceleration can slow a cart that is presently moving right.`,
    example: `A 4 kg cart experiences a 12 N pull to the right and 4 N of friction to the left on a level floor. It has no vertical acceleration.

| Direction | Forces on the cart | Sum |
| --- | --- | --- |
| Horizontal | +12 N and \u22124 N | +8 N |
| Vertical | Upward normal and downward weight | 0 N |

Newton\u2019s second law gives a = 8 N / 4 kg = +2 m/s\xB2. In one second under those same forces, its rightward velocity would increase by 2 m/s. If it initially moves left at 3 m/s, it is still moving left after that second, now at 1 m/s.

Notice that the vertical forces balance because of the particular motion and forces here. They arise from two different interactions. The reaction partner to Earth\u2019s pull on the cart is the cart\u2019s gravitational pull on Earth.`,
    challenge: `A cart travels right at constant speed while a hand pushes right with 5 N on a level surface. Assume friction is its only other horizontal force. Predict the friction force. Then predict the initial acceleration if the hand lets go while the cart is still sliding and friction stays at 5 N. The mass is 2 kg.

**Check your reasoning.** Initially the net horizontal force is zero, so friction is 5 N left. After release, the net force is 5 N left and the acceleration is 2.5 m/s\xB2 left.`,
  },
  203: {
    opening: 'Where does a rolling cart’s energy go?',
    concept: `Imagine Maya releases a cart from rest at the top of a track. At the bottom it is moving. If a rough strip slows it on the way down, where did the missing energy go?

Compare **two positions**. Kinetic energy depends on speed. Gravitational potential energy depends on height relative to a reference you choose. On a smooth track, a decrease in gravitational potential energy can become an equal increase in kinetic energy. On a rough track, part of that decrease warms the cart and track. A slower cart at the bottom can still satisfy energy conservation.

For a sliding cart treated as a particle, write the balance as **change in kinetic energy + change in gravitational potential energy = work by friction** when friction is the only other force doing work. Friction points against the motion in this example, so its work is negative. Alternatively, account explicitly for the thermal gain inside the cart\u2013track system. Choose one accounting method and use it throughout.`,
    example: `First try a level track. A cart enters with 20 J of kinetic energy. Friction exerts a 2 N force opposite the motion over 3 m. Its work is \u22122 \xD7 3 = \u22126 J. Height stays constant, so the cart leaves with 20 \u2212 6 = **14 J of kinetic energy**.

Now give the cart a downhill approach. It starts from rest with 12 J of gravitational potential energy relative to the bottom. On the way down, a rough patch transfers 3 J into thermal energy.

| Energy account | Top | Bottom |
| --- | --- | --- |
| Gravitational potential | 12 J | 0 J |
| Kinetic | 0 J | 9 J |
| Thermal gain since release | 0 J | 3 J |
| Total accounted for | 12 J | 12 J |

Predict the effect of polishing the rough patch. With negligible friction the cart reaches the bottom with all 12 J as kinetic energy. You can make that prediction without knowing how many seconds it took to descend.`,
    challenge: `A 2 kg cart starts from rest and loses 16 J of gravitational potential energy on the way down. A rough patch transfers 7 J to thermal energy. Before calculating, predict whether its final speed will be greater or less than on a smooth track.

**Work it through.** The kinetic gain is 16 \u2212 7 = 9 J. Substitute into kinetic energy = \xBD \xD7 mass \xD7 speed\xB2. With a 2 kg mass, speed\xB2 = 9, so the speed is **3 m/s**. On the smooth track it would reach 4 m/s. If you obtained 23 J, trace the extra seven joules back through your energy account.`,
  },
  301: {
    opening: 'Choose the group behind the denominator',
    concept: `A probability is a fraction of an explicitly defined group of possibilities. In a classroom count, let each person count once. Asking \u201CWho cycles?\u201D uses everyone as the starting group. Asking \u201CAmong the people who arrived early, who cycles?\u201D first restricts attention to the early arrivals. The word **given** performs that restriction.

Imagine covering every row of a class list that fails the condition. Count the people still visible for your denominator. Then count how many of those also have the property you care about for your numerator. Reversing the question often keeps the numerator and changes the denominator.

For events A and B with P(B) greater than zero, this is the rule P(A given B) = P(A and B) / P(B). Writing out the words once is a good way to keep the symbols tied to actual people.`,
    example: `Of 100 commuters, 40 cycle and 60 use another way to travel. A total of 20 arrive early, including 10 cyclists. Fill the margins before calculating a probability.

| How they travel | Early | Not early | Total |
| --- | ---: | ---: | ---: |
| Cycle | 10 | 30 | 40 |
| Another way | 10 | 50 | 60 |
| Total | 20 | 80 | 100 |

Given an early arrival, look down the Early column: 10 of 20 are cyclists, or 50%. Given a cyclist, look across the Cycle row: 10 of 40 arrived early, or 25%. The same ten people sit at the intersection. Reading a different margin is enough to change the answer.`,
    challenge: `Thirty students sing in a choir; twelve of them also play violin. Altogether there are twenty violinists. If a violinist is chosen at random, what is the chance the student sings? What if you choose a singer and ask whether they play violin?

**Check your reasoning.** The first choice uses the twenty violinists, giving 12/20 = 60%. The second uses the thirty singers, giving 12/30 = 40%. Write a complete sentence identifying the pool before you divide.`,
  },
  302: {
    opening: 'Build the population that produced the signal',
    concept: `A flag goes up in a screening system. How much evidence does that flag provide? The answer depends on how often the underlying event happens **before** any signal arrives. Even a small false-alarm rate can produce many false alarms when the group without the event is large.

Translate rates into counts in an imaginary group. Split the group by the underlying state first. Within each branch, apply the rate at which the signal appears. Finally combine everyone who produced the signal, because those are the cases available once you know the signal occurred.

The distinction to watch is the direction of conditioning. The fraction of true cases that produce a signal measures detection. The fraction of signals that come from true cases is the probability you are trying to infer.`,
    example: `Consider a fictional batch of 1,000 parts. Twenty have a defect. The scanner flags 90% of the defective parts and 5% of the 980 intact parts.

| Actual state | Flag | Clear | Total |
| --- | ---: | ---: | ---: |
| Defective | 18 | 2 | 20 |
| Intact | 49 | 931 | 980 |
| Total | 67 | 933 | 1,000 |

Maya opens a bin containing **only flagged parts**. There are 67 parts in it. Eighteen have a defect, so the chance for one part selected uniformly from that bin is 18/67, about 27%. The 90% figure answers a different question: if you filled a bin with all twenty defective parts, eighteen would carry a flag.

A quick sanity check is to point to the 49 intact parts in the flagged bin. A claim that almost every flag is a genuine defect would have to account for those parts.`,
    challenge: `Apply the same scanner to a different batch of 1,000 parts with 10% defective. Keep its detection and false-alarm rates fixed. Predict the direction of the change before computing the new fraction.

**Check your reasoning.** There are 90 true flags among 100 defective parts and 45 false flags among 900 intact parts. The new fraction is 90/135 = 2/3. The scanner\u2019s behavior within each group stayed the same. Changing how many parts entered each group changed what a flag means.`,
  },
  303: {
    opening: 'What an average predicts about a single play',
    concept: `Imagine a spinner that awards either zero or six tokens. If the six-token sector covers one third of the wheel, what single number summarizes its payout over repeated plays? An ordinary average of zero and six gives three, but that treats two unequally likely outcomes as equally frequent.

Instead, multiply each outcome by its probability and add the contributions. The six-token outcome contributes 6 \xD7 1/3 = 2 tokens to the mean. The zero outcome contributes 0 \xD7 2/3 = 0. **Two tokens is the expected payout per play**, even though two tokens can never appear on a single spin.

Imagine a long sequence of spins with stable probabilities. The average payout can approach two while individual spins keep producing zero or six. Expected value describes a center; it does not tell you how widely the payouts vary.`,
    example: `Compare two games. Game A pays two tokens every time. Game B pays six with probability one third and zero otherwise. Both give the same expected return, but only Game A guarantees two tokens on the next play.

Suppose a ticket gives two plays of Game B. Write the total as X + Y. The expected total is E[X] + E[Y] = 2 + 2 = 4. This addition still works even if the second payout is forced to repeat the first one. In that case the pair pays either zero or twelve. Its expectation is still four, but the distribution of the total has changed.

Try the figure below after that comparison. Moving the spread while holding the mean fixed shows how two models can share a center and assign different probabilities to values near it.`,
    challenge: `A ticket pays nine tokens on a six and zero on any other face of a fair die. It costs two tokens to play. Find the expected **net** gain and decide whether a single player could still finish ahead.

**Check your reasoning.** The expected gross payout is 9/6 = 1.5 tokens. Subtract the fixed cost of two to obtain \u22120.5 token per play. A winning roll still leaves a net gain of seven tokens. An unfavorable average and a favorable individual outcome can coexist.`,
  },
  401: {
    opening: 'How a flat picture builds a room',
    concept: `Look across a tiled hallway. Two floor edges that stay parallel in the building appear closer together in the distance. A painter can use this regular convergence to give a flat panel a believable interior. In one-point perspective, receding lines parallel to the viewing direction lead toward one vanishing point on the horizon.

To read a painted room, choose edges that would be parallel in the depicted space. Extend two of those edges in imagination. Where do they meet? Try a third edge to test the prediction. A diagonal sleeve or a tilted staff can lead the eye, yet neither is automatically evidence of a perspective grid.

Other cues work independently. If a bench hides the base of a column, the bench appears nearer through **overlap**. That observation establishes an order of depth even if you cannot find a vanishing point.`,
    example: `Reconstruct an invented gallery scene. The lower edges of a row of windows rise toward a point behind a seated figure. The upper edges descend toward that same point. Meanwhile, the sitter\u2019s sleeve covers the frame of a bench.

| Observation | Cue | What it supports |
| --- | --- | --- |
| Receding window edges meet behind the sitter | Convergence | A constructed viewpoint into the room |
| The sleeve hides part of the bench | Overlap | The arm is in front of that part of the bench |
| The sitter wears a saturated red | Color | A possible focal emphasis |

Explain the geometry before interpreting the placement. You might argue that the room directs attention to the sitter because several receding edges draw the eye there. That claim now has visual evidence another viewer can check.`,
    challenge: `Imagine a small painting in which two figures overlap against a blank gold background. Could it show which figure stands in front? Could you locate a vanishing point from the overlap alone?

**Check your reasoning.** The interrupted outline supports an order of depth. Locating a vanishing point takes evidence from a set of receding parallel directions. In the course\u2019s studio handout, predict where the gallery edges meet before revealing the construction lines.`,
  },
  402: {
    opening: 'Read the light before interpreting the mood',
    concept: `Begin with a painted bowl on a table. One rim is nearly white, the underside is dark, and a shadow extends across the tabletop. These are three clues with different jobs. A highlight marks returned light, a form shadow describes a surface turning away from light, and a cast shadow forms where an object blocks light from reaching another surface.

Squint at the arrangement to simplify it into light and dark masses. Where is the strongest boundary between them? A small light edge against a dark sleeve may catch your attention before a larger area of medium tone. That is a concrete starting point for an argument about where a painter directs the viewer\u2019s gaze.

Keep the interpretation testable. Describe the edge and its location, then suggest its effect. Another viewer should be able to point to the same evidence even if they read the painting differently.`,
    example: `In an invented study, the right edge of a white bowl is bright, the left flank is dim, and the bowl casts a shadow to the left. A single lamp high on the right accounts for all three observations. The cast shadow puts the light on the opposite side; the gradual change across the bowl explains its rounded form.

Now imagine a bright cloth laid behind the right rim. The bowl receives the same light, but its bright edge sits against another light value. The silhouette becomes harder to pick out. Illumination and contrast are related, yet changing the backdrop can change the focal point while the lamp stays in place.

Build a sentence from that experiment: \u201CThe rim first draws the eye where its pale highlight meets the dark field.\u201D The reader can test your claim by covering that small region.`,
    challenge: `A portrait includes a gleaming earring beside a dark strand of hair and casts a nose shadow to the sitter\u2019s left. Identify one clue about attention and one about the likely light direction.

**Check your reasoning.** The earring and hair create local value contrast. The shadow suggests light from the right under the single-source assumption. Neither observation alone establishes a mood or a patron\u2019s intention.`,
  },
  403: {
    opening: 'Use a painted object as a hypothesis',
    concept: `A sitter holds a compass. Before naming the sitter a navigator, describe what you can actually see: a hinged instrument, its position in the hand, and its relationship to nearby objects. A tool can support several historically plausible readings. Navigation, surveying, geometry, and learned status could each be relevant in a particular setting.

A commissioned portrait was made for someone and intended to be seen somewhere. Ask who paid, where it hung, and who could recognize its references. An emblem visible in a guild hall can address a different audience from the same emblem in a family room.

Treat an interpretation as a prediction. If the compass refers to surveying, what independent record or second feature would you expect? An instrument alone can suggest the reading. A commission asking for surveying tools or a map with measured boundaries can give it more support.`,
    example: `Consider an imagined commission with three pieces of evidence. The portrait shows a compass beside a gridded sheet. A household inventory lists the sitter\u2019s surveying instruments. A later owner, writing generations afterward, calls the sitter a captain.

Start with the picture: the grid and compass fit several forms of measurement. The inventory links surveying tools to the sitter\u2019s household. Its date and ownership make it stronger evidence for that association than the later owner\u2019s label. Still, ownership alone does not identify every painted object or prove what all viewers understood.

Draft a measured claim: \u201CThe compass and grid present the sitter as skilled in measurement; the household inventory makes a surveying association plausible.\u201D Adding \u201Cthe sitter surveyed this particular estate\u201D would require more specific evidence.`,
    challenge: `A contract requests a guild emblem on a portrait. The finished panel shows that emblem pinned to the sitter\u2019s coat. What claim can you defend about patronage, and what claim about private belief would go too far?

**Check your reasoning.** The contract and panel together show that the commission specified a public sign of affiliation and that the painter included it. They cannot establish the sitter\u2019s private feelings toward the guild. A personal letter might address that separate question.`,
  },
  501: {
    opening: 'The same arrivals, two different rules',
    concept: `Three print jobs arrive while a printer is busy. Which one should print next? A queue answers by preserving arrival order. You add each new job at the back and remove the job at the front. With a stack, you add and remove at the same end, so the most recent item leaves first.

These are rules for observable behavior. A queue can be implemented with a linked list or a circular array and still produce the same removal sequence. Before choosing an implementation, describe the contract: what gets inserted, what is returned, and what happens if removal is requested when the structure is empty.

For a hand trace, declare how you write the state. Here the queue front is on the left; for a stack we put the top on the right. That one line prevents a diagram from silently changing its meaning halfway through.`,
    example: `Send the same operations to both structures. Write down the item returned by each removal as well as the items left behind.

| Operation | Queue, front at left | Stack, top at right |
| --- | --- | --- |
| Insert A, then B | A, B | A, B |
| Remove once | returns A; leaves B | returns B; leaves A |
| Insert C | B, C | A, C |
| Remove once | returns B; leaves C | returns C; leaves A |

The states have the same size after each step, so size cannot tell you which structure was used. The first returned item can. This gives you a small test for an implementation: insert two distinguishable values, remove one, and check its identity.`,
    challenge: `Requests X and Y enter a queue in that order. X is served; Z then arrives. Predict the next two removals. Design a second trace that also checks whether the queue can be used again after becoming empty.

**Check your reasoning.** The pending sequence is Y, Z. After removing both, insert W and remove again. That last operation should return W. A failure there can reveal that the queue retained a stale front or back reference.`,
  },
  502: {
    opening: 'Explore one stop farther at a time',
    concept: `A transit map gives stations as vertices and direct connections as edges. Suppose every ride between neighboring stations counts as one hop. To discover how many hops separate two stations, explore all stations one hop from the start before any two hops away. Breadth-first search achieves that order with a queue.

Give the starting station distance zero and mark it discovered when you enqueue it. When you remove a station at distance d, inspect its neighbors. Give each unseen neighbor distance d + 1, record its parent, mark it seen, and enqueue it. The parent records one shortest route; the distance records how many edges it uses.

The timing of the mark matters. Two stations at the same distance may share a neighbor. Marking only on removal lets both stations enqueue that neighbor before either copy is processed.`,
    example: `Take the connections A\u2013B, A\u2013C, B\u2013D, and C\u2013D. Process neighbors alphabetically and write the front of the queue on the left.

| Station processed | Newly discovered | Queue afterward |
| --- | --- | --- |
| Start | A at distance 0 | A |
| A | B and C at distance 1 | B, C |
| B | D at distance 2, parent B | C, D |
| C | None; D is already marked | D |
| D | None | Empty |

Following parent links from D gives D, B, A. Reverse those to get a route from A. If C were processed before B, D might receive parent C instead. The route could change while the two-hop distance would stay the same.`,
    challenge: `Add a direct A\u2013D service that takes 20 minutes. Suppose A\u2013B and B\u2013D each take 3 minutes. Which route will breadth-first search call shortest, and which arrives earlier?

**Check your reasoning.** A\u2013D wins on hop count with one edge. A\u2013B\u2013D wins on travel time with six minutes. A FIFO search that counts edges solves the first problem. To solve the second, the travel time on each edge must take part in deciding what to explore next.`,
  },
  503: {
    opening: 'What is still possible after a comparison?',
    concept: `Suppose a sorted shelf has hundreds of numbered folders. Open the middle folder. If its number is smaller than your target, the order of the shelf lets you eliminate every folder through that position. One observation rules out many candidates because you know how the shelf was arranged.

Write the promise you preserve: **if the target is present, it lies within the current search interval**. Here both endpoints are included. Test the midpoint. After a low comparison move the left endpoint to midpoint + 1. After a high comparison move the right endpoint to midpoint \u2212 1. You have already inspected the midpoint, so excluding it guarantees progress.

An empty interval is meaningful: all candidates have been excluded. In a one-element interval you still have to inspect that one value. Testing that boundary case is a good way to catch an implementation that stops too early.`,
    example: `Search the sorted array [3, 7, 9, 16, 22] for 16 with zero-based indices. Choose the lower midpoint when two middle positions are possible.

| Left | Right | Midpoint | Observation and next move |
| ---: | ---: | ---: | --- |
| 0 | 4 | 2 | 9 is too small; set left to 3 |
| 3 | 4 | 3 | 16 matches; return index 3 |

Now search for 15. The first comparison still discards indices 0 through 2. The value 16 at index 3 is too large, so right becomes 2. The interval from 3 to 2 is empty. That is the evidence for reporting \u201Cabsent.\u201D

The tree figure below explores a related idea. Following a comparison down a binary search tree preserves an ordering rule too. Its shape determines how much work each comparison saves. The array version gets its halving guarantee from choosing the middle index.`,
    challenge: `A programmer sets left = midpoint after a too-small value. Try it on [4, 10] while searching for 10, using the lower midpoint. What happens to the interval?

**Check your reasoning.** It starts at [0, 1] and tests index 0. Assigning left = 0 leaves exactly the same interval. The algorithm can repeat forever. Setting left = midpoint + 1 leaves [1, 1], where the next comparison finds 10.`,
  },
}
