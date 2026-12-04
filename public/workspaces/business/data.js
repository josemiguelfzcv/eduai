// Fictional, browser-local demonstration content. No employee data or live AI calls.
export const COMPANY = {
  name: 'ASTER',
  product: 'Aster',
  description: 'A fictional company helping small teams organize tasks, owners, and handoffs in one shared workspace.'
};

export const SKILLS = [
  { id: 'discovery', label: 'Understanding needs', description: 'Ask relevant questions and confirm the customer’s actual problem.' },
  { id: 'accuracy', label: 'Product knowledge', description: 'Explain the offer and its limits using approved information.' },
  { id: 'relevance', label: 'Relevant recommendations', description: 'Connect a recommendation to a need the customer has expressed.' },
  { id: 'objections', label: 'Handling objections', description: 'Clarify a concern before deciding how to respond.' },
  { id: 'next-step', label: 'Agreeing next steps', description: 'Propose a proportionate next action and check agreement.' }
];

export const RESOURCES = [
  {
    id: 'product-guide',
    title: 'Aster product essentials',
    type: 'Product guide',
    updated: 'Demo edition · v1',
    content: 'Aster is a fictional shared workspace for small teams. It brings tasks, assigned owners, due dates, and handoff status into one place. A team can see who owns a task and which handoffs still need attention. Aster does not guarantee a particular time saving or revenue outcome. This demo does not establish any specific third-party integrations, compliance certifications, or automated data migration. Check the current approved product information before making those claims. The most relevant starting point is one workflow with unclear ownership or difficult handoffs, not a promise to replace every system a customer uses.'
  },
  {
    id: 'conversation-guide',
    title: 'A thoughtful first conversation',
    type: 'Conversation guide',
    updated: 'Demo edition · v1',
    content: 'Start by understanding how the customer works today. Ask what happens, where a difficulty occurs, who it affects, and what a better outcome would look like. Summarize what you heard and invite correction. Recommend a product capability only when it relates to an expressed need. When an objection appears, clarify its cause before answering. A concern about changing tools may be about training, disruption, budget, or a missing capability; do not assume. End with a next step that matches the customer’s interest and the information still needed. A useful next step may be a short workflow walkthrough, a documented answer, a conversation with another stakeholder, or an agreement that there is no fit.'
  },
  {
    id: 'commercial-boundaries',
    title: 'Pricing, promises & next steps',
    type: 'Commercial guidelines',
    updated: 'Demo edition · v1',
    content: 'This fictional example includes no approved dollar prices, discounts, implementation timelines, free-trial conditions, or contract terms. If asked, acknowledge the question and arrange a verified answer from the relevant owner. Do not invent an offer to keep a conversation moving. Avoid guaranteed savings, guaranteed revenue improvements, unverified integrations, and promises that a team can switch without effort. Agree on the purpose and participants of a follow-up before asking for it. The customer should understand what the next conversation will help them decide. These are sample training materials for this prototype, not commercial terms for a real product.'
  }
];

export const PROGRAMS = [
  {
    id: 'foundations',
    title: 'Sales Foundations',
    type: 'Onboarding',
    description: 'Know your product. Understand your customer. Build a thoughtful first conversation.',
    duration: '48 min',
    label: 'Your onboarding path',
    skills: ['accuracy', 'discovery', 'relevance', 'next-step'],
    modules: [
      {
        id: 'foundation-1', title: 'Know what you offer', minutes: 7, kind: 'lesson',
        summary: 'Start with the product, the problem it addresses, and the promises you can support.',
        sections: [
          { title: 'A clear product story', body: 'Aster brings tasks, owners, due dates, and handoff status into one shared workspace. That description gives a customer something concrete to consider. Keep it simple enough to invite a conversation about their workflow.' },
          { title: 'Know the boundaries', body: 'A capability is different from a guaranteed result. You can explain how assigned owners make responsibility visible. You cannot promise that every team will save a fixed number of hours. If a detail is missing from the approved material, confirm it before offering an answer.' }
        ],
        takeaway: 'Describe a supported capability first. Connect it to a customer’s situation after you understand that situation.',
        source: 'product-guide',
        question: {
          prompt: 'Which statement is supported by the product guide?',
          options: [
            { text: 'Aster keeps task owners and handoff status visible in one workspace.', correct: true, feedback: 'Yes. This describes an approved capability without inventing an outcome.' },
            { text: 'Aster will cut every team’s project time in half.', correct: false, feedback: 'The materials make no guaranteed time-saving claim. Explain the capability instead.' },
            { text: 'Aster connects automatically to every CRM.', correct: false, feedback: 'No such integration is established in the approved demo materials.' }
          ]
        }
      },
      {
        id: 'foundation-2', title: 'Recognize a useful fit', minutes: 7, kind: 'lesson',
        summary: 'Learn which problems are worth exploring before recommending a solution.',
        sections: [
          { title: 'Begin with a workflow', body: 'A team may have a useful reason to explore Aster when responsibility is unclear or handoffs are difficult to track. The fact that a company is small is not enough. Find a specific workflow and ask what happens today.' },
          { title: 'Leave room for no fit', body: 'A customer may already have a process that works, or may need a capability the product does not support. Explore that honestly. A sound recommendation depends on the problem and the product’s limits, not on making every conversation end in a sale.' }
        ],
        takeaway: 'Look for a specific problem you can investigate, rather than treating a customer profile as proof of need.',
        source: 'product-guide',
        question: {
          prompt: 'Which situation gives you the clearest reason to ask more questions?',
          options: [
            { text: 'The team often cannot tell who owns a task after a handoff.', correct: true, feedback: 'This is a specific workflow issue that relates to Aster’s documented capabilities.' },
            { text: 'The company has an attractive website.', correct: false, feedback: 'That does not tell you whether the team has a workflow problem Aster can address.' },
            { text: 'The customer says their current process works well.', correct: false, feedback: 'Respect that answer. You would need an actual unmet need before recommending a change.' }
          ]
        }
      },
      {
        id: 'foundation-3', title: 'Understand the customer first', minutes: 9, kind: 'lesson',
        summary: 'Ask one useful question, listen carefully, and confirm what you heard.',
        sections: [
          { title: 'Make space for their story', body: 'Start with how the customer works today: “Could you walk me through what happens when a task moves from one person to another?” A question like this invites an account of the process. Listen for where something becomes difficult before choosing a follow-up.' },
          { title: 'Turn an answer into understanding', body: 'If the customer mentions missed handoffs, ask for a recent example and who was affected. Then summarize: “So the task is recorded, but ownership becomes unclear when another team takes over. Have I understood that correctly?” This gives the customer a chance to correct your interpretation.' }
        ],
        takeaway: 'A useful discovery conversation moves from what happens, to what is difficult, to a shared understanding of the problem.',
        source: 'conversation-guide',
        question: {
          prompt: 'A customer says, “Things sometimes slip between teams.” What is the most useful next question?',
          options: [
            { text: 'Could you walk me through a recent example of a handoff that became difficult?', correct: true, feedback: 'This invites concrete evidence and helps you understand the problem before presenting a solution.' },
            { text: 'Would you like to hear every feature Aster offers?', correct: false, feedback: 'A feature tour arrives before you understand what happened or what the customer needs.' },
            { text: 'So you need to replace your entire process, right?', correct: false, feedback: 'This assumes both the cause and the solution. Ask about an actual example first.' }
          ]
        }
      },
      {
        id: 'foundation-4', title: 'Make a relevant recommendation', minutes: 8, kind: 'lesson',
        summary: 'Connect one supported capability to a need the customer has actually described.',
        sections: [
          { title: 'Build a clear connection', body: 'A relevant explanation starts with the customer’s own situation: “You mentioned that ownership gets lost during handoffs. Aster lets a team assign an owner and see the current handoff status in one place.” That makes the relationship between the problem and capability explicit.' },
          { title: 'Check the recommendation', body: 'Follow the explanation with a question: “Would seeing that in the workflow you described be useful?” A recommendation is an opportunity to test understanding. It does not require a long list of unrelated features or a promise that the product will solve everything.' }
        ],
        takeaway: 'Express the connection: their stated need, a documented capability, and a question to check relevance.',
        source: 'product-guide',
        question: {
          prompt: 'The customer is unsure who owns tasks after handoffs. Which recommendation fits?',
          options: [
            { text: 'We could look at how assigned owners and handoff status would appear in that workflow.', correct: true, feedback: 'The recommendation directly addresses an expressed need with documented capabilities.' },
            { text: 'Aster is the perfect solution for every department.', correct: false, feedback: 'This is too broad to justify from the need you have learned about.' },
            { text: 'Aster will automatically fix every missed handoff.', correct: false, feedback: 'The product guide supports visibility, not a guarantee that every handoff will be fixed.' }
          ]
        }
      },
      {
        id: 'foundation-5', title: 'Respond with curiosity', minutes: 8, kind: 'lesson',
        summary: 'Explore the concern behind an objection before choosing a response.',
        sections: [
          { title: 'Understand what is behind the words', body: '“We already use another tool” may mean the current process works well, a switch feels disruptive, or the customer is unsure why a change would help. Acknowledge what you heard and ask what is most important to preserve.' },
          { title: 'Answer the actual concern', body: 'If the concern is disruption, explain only the next step you can support, such as a short walkthrough of one workflow. If the customer asks about a capability or commercial condition you cannot verify, arrange a confirmed answer. Guessing creates a new problem instead of resolving the concern.' }
        ],
        takeaway: 'Clarify the objection before responding, and keep every answer within what you can support.',
        source: 'conversation-guide',
        question: {
          prompt: 'A customer says, “I am worried about changing how the team works.” How should you begin?',
          options: [
            { text: 'What part of a change would be most difficult for your team?', correct: true, feedback: 'This makes room for the customer to identify the concern instead of asking you to guess.' },
            { text: 'There will be no effort involved in switching.', correct: false, feedback: 'The materials do not support this promise. First understand the concern.' },
            { text: 'Your current process is probably outdated.', correct: false, feedback: 'This dismisses the customer’s experience and does not clarify the difficulty.' }
          ]
        }
      },
      {
        id: 'foundation-6', title: 'Your first conversation', minutes: 9, kind: 'practice',
        summary: 'Bring discovery, a relevant recommendation, and an agreed next step together.',
        sections: [
          { title: 'Prepare a useful conversation', body: 'Read the case, review the product essentials, and identify what you still need to learn from the customer. In this guided exercise you will choose responses at three decision points. Each choice receives feedback tied to an observable action.' },
          { title: 'Agree on a proportionate next step', body: 'If the customer sees a potential fit, propose a clear next action with a purpose. For example, offer to walk through the particular handoff they described. Confirm their interest and who should join. A follow-up should help the customer decide something useful.' }
        ],
        takeaway: 'Understand first, recommend with evidence, and agree on a next step that fits the situation.',
        source: 'commercial-boundaries',
        question: {
          prompt: 'The customer is curious but has not seen their workflow in Aster. Which next step is most appropriate?',
          options: [
            { text: 'Offer a short walkthrough of that workflow and ask whether it would help them evaluate the fit.', correct: true, feedback: 'The proposed step has a clear purpose and lets the customer decide whether it is useful.' },
            { text: 'Send a contract and assume they are ready to sign.', correct: false, feedback: 'The customer has expressed curiosity, not a purchase decision.' },
            { text: 'Promise an unapproved discount if they decide today.', correct: false, feedback: 'No discount is established, and the customer still needs to evaluate the fit.' }
          ]
        }
      }
    ]
  },
  {
    id: 'discovery',
    title: 'Discovery & Objection Handling',
    type: 'Skill development',
    description: 'Go beyond the first answer. Explore concerns and make recommendations that fit.',
    duration: '34 min',
    label: 'Build your next skill',
    skills: ['discovery', 'objections', 'relevance', 'next-step'],
    modules: [
      {
        id: 'discovery-1', title: 'Go beyond the first answer', minutes: 8, kind: 'lesson',
        summary: 'Use a specific example to understand the impact of an unclear problem.',
        sections: [
          { title: 'Make a broad concern concrete', body: 'When a customer says “We need better visibility,” ask where visibility is missing. Explore a recent situation, the people involved, and the decision they could not make. This helps distinguish a useful product opportunity from a broad request.' },
          { title: 'Let the answer guide the next question', body: 'A prepared question list can help, but a conversation needs follow-up. If ownership is the issue, explore the handoff. If priorities are the issue, investigate how the team decides what comes next. Confirm the explanation before switching to a recommendation.' }
        ],
        takeaway: 'One well-understood example can make a vague need specific enough to evaluate.',
        source: 'conversation-guide',
        question: {
          prompt: 'A customer asks for “better visibility.” What should you clarify first?',
          options: [
            { text: 'A recent situation where missing information made a decision difficult.', correct: true, feedback: 'An example reveals the context, the missing information, and its relevance.' },
            { text: 'Which color they want their dashboard to be.', correct: false, feedback: 'A visual preference does not clarify the underlying workflow problem.' },
            { text: 'Whether they can sign before the end of the week.', correct: false, feedback: 'A purchase timeline does not establish what they need or whether the product fits.' }
          ]
        }
      },
      {
        id: 'discovery-2', title: 'Find the concern beneath the objection', minutes: 9, kind: 'lesson',
        summary: 'Distinguish disruption, value, uncertainty, and an actual lack of fit.',
        sections: [
          { title: 'The same sentence can mean different things', body: '“Now is not the right time” could refer to workload, a competing project, or a lack of clear value. Acknowledge the timing and ask a neutral follow-up. Do not assume the customer wants to be persuaded out of a legitimate constraint.' },
          { title: 'Respond to the reason you uncovered', body: 'If workload is the concern, a smaller next step may help. If value is unclear, return to the problem and the evidence for a fit. If a required capability is absent, say so. A good response follows the customer’s reason rather than a memorized rebuttal.' }
        ],
        takeaway: 'The strongest response begins with an accurate understanding of the concern.',
        source: 'conversation-guide',
        question: {
          prompt: 'The customer says, “This is not a priority right now.” Which reply investigates the concern respectfully?',
          options: [
            { text: 'Understood. Is that mainly about the team’s current workload, or is the value of changing still unclear?', correct: true, feedback: 'This invites clarification and leaves room for the customer to explain another reason.' },
            { text: 'It should be a priority for any serious business.', correct: false, feedback: 'This judges the customer rather than investigating their situation.' },
            { text: 'Then I can guarantee an immediate return on investment.', correct: false, feedback: 'That guarantee is unsupported and does not clarify their reason.' }
          ]
        }
      },
      {
        id: 'discovery-3', title: 'Recommend without overpromising', minutes: 8, kind: 'lesson',
        summary: 'Stay precise when a customer asks for integrations, savings, or commercial terms.',
        sections: [
          { title: 'Separate what is known from what needs checking', body: 'You can explain approved capabilities with confidence and acknowledge an unanswered question at the same time. If a customer asks whether Aster connects to a particular system, check the current product information instead of treating every integration as available.' },
          { title: 'Keep the conversation useful', body: 'Agree on who will confirm the detail and what the answer will help the customer decide. You can still explore the underlying workflow while a specialist verifies the capability. Clear follow-through is more useful than a convenient but unsupported promise.' }
        ],
        takeaway: 'A credible recommendation is specific about both its supporting evidence and its open questions.',
        source: 'commercial-boundaries',
        question: {
          prompt: 'An integration is essential to the customer, but it is absent from the approved guide. What should you say?',
          options: [
            { text: 'I will confirm that capability before recommending a next step that depends on it.', correct: true, feedback: 'This recognizes that the missing fact may change the fit and avoids an unsupported claim.' },
            { text: 'Yes, all integrations are available.', correct: false, feedback: 'The guide does not establish this capability.' },
            { text: 'The integration does not matter if the rest of the product is good.', correct: false, feedback: 'The customer has identified it as essential. Their requirement needs to be understood and verified.' }
          ]
        }
      },
      {
        id: 'discovery-4', title: 'Put your judgment into practice', minutes: 9, kind: 'practice',
        summary: 'Make deliberate choices in a customer conversation and review the evidence.',
        sections: [
          { title: 'Practice under clear conditions', body: 'This prototype uses a guided scenario with written choices. Read each customer statement and choose the response you would make. Your result describes the choices observed in this exercise; it does not establish how you perform in every sales conversation.' },
          { title: 'Use feedback to choose the next attempt', body: 'Review which response clarified a need, stayed within the product facts, or created a useful next step. If a choice missed the mark, read the explanation and try again. A later evaluated conversation would use a new case and stated rules about assistance.' }
        ],
        takeaway: 'Treat practice as a source of specific evidence and a guide to the next thing to work on.',
        source: 'conversation-guide',
        question: {
          prompt: 'What can a result from one guided scenario tell you?',
          options: [
            { text: 'Which decisions you demonstrated in that exercise and what to practice next.', correct: true, feedback: 'That interpretation matches the evidence available from a guided scenario.' },
            { text: 'That you are guaranteed to exceed your sales target.', correct: false, feedback: 'A guided exercise cannot establish future sales results.' },
            { text: 'That every skill not tested in the scenario is weak.', correct: false, feedback: 'A skill that was not observed remains unassessed.' }
          ]
        }
      }
    ]
  }
];

export const SCENARIO = {
  title: 'The customer who already has a solution',
  client: { name: 'Morgan Ellis', role: 'Operations lead · Cedar Studio', initials: 'ME' },
  brief: 'Morgan leads a small project team. They use a spreadsheet today and are curious about Aster, but concerned about switching tools. Explore their workflow, make a relevant recommendation, and agree on a useful next step. This is a scripted, three-decision practice with feedback after each choice.',
  opening: 'We already track everything in a spreadsheet. I am not sure another tool would be worth the effort.',
  steps: [
    {
      id: 'discover',
      customer: 'We already track everything in a spreadsheet. I am not sure another tool would be worth the effort.',
      options: [
        {
          id: 'discover-strong', text: 'That makes sense. Could you walk me through a recent handoff and what worked well or became difficult?',
          skill: 'discovery', level: 'strong',
          reply: 'The spreadsheet is useful until work moves between teams. Last week, two people assumed the other person owned a task, so it sat untouched.',
          feedback: 'You acknowledged the concern and asked for a concrete example before recommending anything. The answer reveals an ownership problem.'
        },
        {
          id: 'discover-partial', text: 'Would it help if I showed you Aster’s shared workspace?',
          skill: 'discovery', level: 'partial',
          reply: 'Possibly. The main difficulty is that ownership gets unclear when a task moves between teams. I would want to understand how that changes.',
          feedback: 'You offered a modest next action, but began a demonstration before investigating the workflow. Ask about a recent handoff first.'
        },
        {
          id: 'discover-weak', text: 'You should replace the spreadsheet. Aster will solve all your handoff problems.',
          skill: 'discovery', level: 'weak',
          reply: 'That feels like a big claim. Our actual issue is that ownership gets unclear between teams. I need to understand how you would address that.',
          feedback: 'You assumed the solution and promised an outcome before learning about the problem. Begin by investigating the customer’s experience.'
        }
      ]
    },
    {
      id: 'recommend',
      customer: 'The main issue is knowing who owns a task after it moves between teams. How would Aster help with that?',
      options: [
        {
          id: 'recommend-strong', text: 'Aster lets you assign an owner and see the handoff status in one place. We could look at the workflow you described to see whether that visibility would help.',
          skill: 'relevance', level: 'strong',
          reply: 'That is the part I would want to see. My other concern is how much effort it would take the team to learn a new way of working.',
          feedback: 'You connected a documented capability to the stated need and invited the customer to evaluate the fit. You did not guarantee an outcome.'
        },
        {
          id: 'recommend-partial', text: 'Aster has tasks, due dates, owners, and shared views. There are several features your team could use.',
          skill: 'relevance', level: 'partial',
          reply: 'Those sound useful, but I would want to see how ownership works in our handoff. I also worry about the effort of learning a new system.',
          feedback: 'The capabilities are accurate, but the explanation is broad. Make the connection between task ownership and the customer’s specific difficulty explicit.'
        },
        {
          id: 'recommend-weak', text: 'Aster automatically fixes missed handoffs and connects to every system you already use.',
          skill: 'relevance', level: 'weak',
          reply: 'I would need those claims verified. My concern is still whether the handoff would be clearer without creating too much work for the team.',
          feedback: 'Neither guaranteed fixes nor universal integrations are supported by the materials. Recommend only documented capabilities and verify open questions.'
        }
      ]
    },
    {
      id: 'next-step',
      customer: 'I am interested in seeing the handoff, but I am worried about the effort of changing how the team works.',
      options: [
        {
          id: 'next-strong', text: 'Which part of the change feels most difficult? If it would help, we could use a short walkthrough of one handoff to understand that together before discussing a wider change.',
          skill: 'next-step', level: 'strong',
          reply: 'Training the team is my main concern. A walkthrough of that one handoff would be useful. I would like our project coordinator to join.',
          feedback: 'You clarified the concern, proposed a proportionate next step, and gave the customer a clear purpose for the follow-up.'
        },
        {
          id: 'next-partial', text: 'Would you like to book a general product demo next week?',
          skill: 'next-step', level: 'partial',
          reply: 'Maybe. I would prefer to focus on the handoff and what the team would need to learn, rather than a full product tour.',
          feedback: 'You checked interest instead of assuming agreement. Make the purpose more specific and investigate the concern about learning a new process.'
        },
        {
          id: 'next-weak', text: 'There is no effort involved in switching. Let us get a contract started today.',
          skill: 'next-step', level: 'weak',
          reply: 'I am not ready for a contract, and I do not think we can assume the change would take no effort.',
          feedback: 'You made an unsupported promise and advanced beyond the customer’s interest. Clarify the concern and agree on a smaller step.'
        }
      ]
    }
  ]
};
