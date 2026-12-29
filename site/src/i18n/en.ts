import type { Copy } from './pt-PT'
import { totals } from './figures'

const number = new Intl.NumberFormat('en')
const money = new Intl.NumberFormat('en', { style: 'currency', currency: 'EUR' })

const copy: Copy = {
  meta: {
    home: { title: 'Martellus: 3D furniture design with cut lists and costs', description: 'Design wood and steel tube furniture in 3D in your browser. Martellus picks the hardware, checks that the piece will stand, works out the material and hands you the cutting plan.' },
    features: { title: 'Martellus features: design, checks, cutting plans and floor plans', description: '3D design, hardware and structural checks, costs, cutting plans, floor plans, an assistant and teamwork: everything Martellus does.' },
    plans: { title: 'Martellus plans', description: 'Martellus plans for people who design alone, for workshops with a team and for several companies.' },
    contact: { title: 'Contact Martellus', description: 'A question about Martellus or its plans, or a problem using it? Write to us.' },
  },
  /** The words of llms.txt that aren't on the pages (see src/llms.ts). */
  llms: { pages: 'Pages', features: 'Features', plans: 'Plans', questions: 'Common questions', other: 'Other languages', app: 'Application' },
  nav: { features: 'Features', plans: 'Plans', contact: 'Contact', login: 'Log in', register: 'Sign up', menu: 'Menu', language: 'Language', main: 'Main' },
  footer: ['From the medieval Latin', ': hammer.'],
  hero: {
    title: 'From first sketch to last nail.',
    text: 'Martellus designs wood and steel tube furniture in 3D, picks the hardware, checks that it will stand and hands you the cutting plan.',
    strike: 'Swing the hammer',
  },
  chapters: {
    draw: {
      title: 'Design it part by part',
      text: 'Build with boards, solid wood and steel tube, at any angle. Start from scratch, from a ready-made module or by asking the assistant. Swapped a 15 mm board for 18 mm? The other parts adjust and the outside size stays the same.',
      figures: [
        { value: number.format(totals.parts), label: 'parts in this sideboard' },
        { value: totals.size.map(n => number.format(n)).join(' × '), label: 'mm overall' },
      ],
    },
    test: {
      title: 'Open it before you cut it',
      text: 'Doors swing and drawers slide on screen, with their real gaps. If one hits another, if a shelf will sag or if the piece tips over with a door open, you find out now.',
      figures: [
        { value: `${number.format(totals.weight_kg)} kg`, label: 'of its own weight' },
        { value: '3 mm', label: 'gap between the fronts' },
      ],
    },
    fasten: {
      title: 'A place for every screw',
      text: 'Put two parts together and the joint appears: screws, dowels, cam locks, hinges, slides or welds, with their number, size and position. You can change any of them.',
      figures: [
        { value: number.format(totals.joints), label: 'joints' },
        { value: number.format(totals.fasteners), label: 'fasteners, one by one' },
      ],
    },
    cut: {
      title: 'From the drawing to the saw',
      text: 'The same parts, laid out on boards and bars, allowing for the saw blade and the edge trim. Export it as CSV or print it, with the shopping list and the cost.',
      figures: [
        { value: `${totals.sheets} boards and ${totals.bars} bar`, label: 'to buy' },
        { value: money.format(totals.cost), label: 'in boards and bars, at sample prices' },
      ],
    },
    place: {
      title: 'See it in the room',
      text: 'Draw the floor plan with doors, windows and lights, and put the piece where it will go. Martellus tells you if it covers the window or stops a door from opening.',
      figures: [],
    },
  },
  assistant: {
    title: 'Or just say what you want',
    text: [
      'The assistant builds the piece from your own materials while you watch. Then ask for changes, or drag the parts yourself.',
      'Do you use Claude Code, Cursor or another program with MCP? Connect it to your company and ask from there.',
    ],
    all: 'See all the features',
    chatLabel: 'Sample conversation with the assistant',
    chat: [
      'An 80 × 180 cm bookcase with four shelves, in white MDF.',
      'Done, in 15 mm board and 30 cm deep. The shelves are adjustable.',
      'It will hold heavy books.',
      'Then 18 mm board and a divider in the middle would stop it from sagging. Shall I?',
    ],
  },
  questions: {
    title: 'Common questions',
    list: [
      { question: 'Do I need to install anything?', answer: 'No. Martellus runs in your computer’s browser. Create an account and start designing.' },
      { question: 'Is the application in English?', answer: 'Not yet. This site is, but the application itself is in Brazilian Portuguese for now.' },
      { question: 'Does it work for metalwork?', answer: 'Yes. Tube, angle, flat bar and U-channel come in as bars, with welds or bolts, angled cuts and a cutting plan for each bar.' },
      { question: 'Where do the prices come from?', answer: 'From your own list of materials. Type them in, or import them from a link, a photo, a spreadsheet or a PDF, and check them before saving.' },
      { question: 'Can my team use it together?', answer: 'Yes. Invite people by email and everyone works on the company’s materials, furniture and floor plans.' },
      { question: 'Does the analysis replace an engineer?', answer: 'No. It uses average catalogue values and a safety margin to compare options and find weak points. High loads and heavy wall-hung pieces need a professional.' },
    ],
  },
  ending: 'Your next piece starts here.',
  features: {
    title: 'Everything it does, from part to cut',
    text: 'One drawing to look at, check, cost and cut from. Change a size and the rest follows.',
    groups: {
      design: {
        title: 'Design',
        text: 'A 3D editor, in millimetres, with the materials you have.',
        shot: 'The furniture editor, with ready-made parts on the left and sizes on the right.',
        list: [
          { name: 'Board, wood and metal', text: 'MDF, plywood, pine, steel tube, angle and glass in the same piece.' },
          { name: 'Any angle', text: 'Turn a part, cut its ends at 45° or let Martellus fit them to their neighbours.' },
          { name: 'Swap materials', text: 'From 15 to 18 mm, or from one tube to another: the parts around it adjust and the outside size stays.' },
          { name: 'Ready-made modules', text: 'Base units, wall units, tall units and drawer units, built to the size you ask for.' },
          { name: 'Textures to scale', text: 'Twenty textures, or a photo of your own board, with the grain running the right way.' },
        ],
      },
      check: {
        title: 'Check',
        text: 'The analysis runs on every change and tells you what is wrong, and where.',
        shot: 'Test mode: doors and drawers open on screen, and the analysis keeps up.',
        list: [
          { name: 'Automatic hardware', text: 'Screws, dowels, cam locks, hinges, slides and welds, with their size, number and position.' },
          { name: 'Sagging shelves', text: 'How far they bend over time, given the span, the board and the load.' },
          { name: 'Tipping over', text: 'With a drawer open, someone leaning on a door or a push at the top.' },
          { name: 'Doors and drawers', text: 'They open on screen and stop where they would hit. The gaps are checked.' },
          { name: 'Real-time physics', text: 'Pull, push and see whether the piece slides or falls.' },
        ],
      },
      produce: {
        title: 'Cost and cut',
        text: 'The drawing gives you the shopping list and the sheet for the workshop.',
        shot: 'The cutting plan, with every part on its board.',
        list: [
          { name: 'Cutting plan', text: 'Boards and bars, allowing for the saw blade and the edge trim.' },
          { name: 'Bill of materials', text: 'Identical parts grouped and coded, as CSV or on paper.' },
          { name: 'Edge banding', text: 'Chosen side by side and added up in metres.' },
          { name: 'Cost and stock', text: 'What it costs, what is wasted and what you still need to buy.' },
          { name: 'Import materials', text: 'From a link, a photo, a spreadsheet or a PDF. You check them before saving.' },
        ],
      },
      house: {
        title: 'Furnish the house',
        text: 'The floor plan your furniture goes into, in 2D and 3D.',
        shot: 'The floor plan in 3D, with the furniture in place.',
        list: [
          { name: 'Rooms and openings', text: 'Doors, windows, passages and free-standing walls, with their sizes.' },
          { name: 'Placement warnings', text: 'A door that hits the furniture, a covered window, a blocked passage.' },
          { name: 'Lights', text: 'Pendants, spots and LED strips, with lumens and colour temperature.' },
          { name: 'Pictures to show', text: 'By day, by night or in a studio, as PNG.' },
          { name: 'Decoration models', text: 'From the free Poly Haven library or a file of your own.' },
        ],
      },
      team: {
        title: 'Work together',
        text: 'The whole workshop, and the programs it already uses, on the same project.',
        shot: 'The company’s materials, which everyone sees and uses.',
        list: [
          { name: 'A company of several people', text: 'Invitations by email, and owners who look after them.' },
          { name: 'Assistant', text: 'Say what you want and it builds the open piece. One Ctrl+Z undoes it.' },
          { name: 'MCP', text: 'Claude Code, Cursor and others create and edit your furniture.' },
          { name: 'A catalogue of your own', text: 'Change a module or a ready-made part, and your company uses your version from then on.' },
        ],
      },
    },
  },
  plans: {
    title: 'A plan for every workshop',
    text: 'They all include the whole of Martellus. What changes is how many people and companies use it.',
    onRequest: 'Price on request',
    ask: 'Ask about this plan',
    list: {
      solo: { name: 'Solo', text: 'For people who design on their own.', points: ['1 person', '1 company'] },
      workshop: { name: 'Workshop', text: 'For the team that designs, costs and cuts together.', points: ['Several people', '1 company', 'Invitations and owners'] },
      group: { name: 'Several companies', text: 'For those who run more than one brand or site.', points: ['Several people', 'Several companies in one account', 'Terms agreed with you'] },
    },
    included: 'In every plan',
    includes: ['3D design', 'Structural checks', 'Costs and shopping list', 'Cutting plan as CSV and on paper', 'Floor plan in 2D and 3D', 'Assistant and MCP', 'Ready-made modules and parts'],
    tryTitle: 'Want a look first?',
    tryText: 'Create an account, add the sample data and open a finished piece.',
  },
  contact: {
    title: 'Talk to us',
    text: 'Tell us what you make and what you need. We’ll reply to the email address you leave here.',
    name: 'Name',
    email: 'Email',
    topic: 'Subject',
    topics: { question: 'A question about Martellus', plans: 'Plans', problem: 'A problem using it', other: 'Something else' },
    message: 'Message',
    send: 'Send message',
    sending: 'Sending…',
    sent: 'Message sent',
    sentText: 'We’ll reply to',
    again: 'Write another',
    failed: 'We couldn’t send it just now. Your text is still here: try again in a little while.',
    tooMany: 'You’ve already sent several messages. Wait an hour before sending another.',
    errors: { name: 'Enter your name.', email: 'Enter a valid email address, like name@example.com.', message: 'Write your message.' },
    planWanted: 'I’m interested in the {plan} plan.',
  },
}

export default copy
