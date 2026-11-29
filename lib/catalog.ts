/** Names and choices shared by the app, the server and Claude's instructions. */

export const PIECE_TYPES = {
  blog: { name: "Blog post", note: "Cover image, short sections" },
  newspaper: { name: "Newspaper article", note: "Headline, byline, columns" },
  newsletter: { name: "Newsletter", note: "Issue number, quick sections" },
  criticism: { name: "Criticism", note: "Long form, drop cap, work discussed" },
} as const;
export type PieceType = keyof typeof PIECE_TYPES;

export const STATUSES = ["Idea", "Draft", "Revising", "Ready", "Published"] as const;
export type Status = (typeof STATUSES)[number];

export const SAVED_KINDS = ["Article", "Video", "Post", "Paper"] as const;
export type SavedKind = (typeof SAVED_KINDS)[number];

export const RATINGS = ["Strong", "Solid", "Needs work", "Must fix"] as const;
export type Rating = (typeof RATINGS)[number];

export const STANDARDS = ["A personal blog", "A magazine", "A national newspaper"] as const;
export const EDIT_STRENGTHS = ["Light", "Medium", "Heavy"] as const;

export const DESKS = {
  argument: { name: "Argument", q: "Is the premise clear, and does the piece prove it?" },
  flow: { name: "Flow", q: "Does each paragraph follow from the last?" },
  prose: { name: "Prose", q: "Who is it for, does it hook them, is it a pleasure?" },
  evidence: { name: "Evidence", q: "Would a fact-checker pass it?" },
  fairness: { name: "Fairness and risk", q: "Is it fair, and is it safe to publish?" },
  value: { name: "Worth publishing", q: "Is it new, and why now?" },
  copy: { name: "Copy edit", q: "Grammar, style, wordiness" },
} as const;
export type Desk = keyof typeof DESKS;
export const DESK_KEYS = Object.keys(DESKS) as Desk[];

/** The 18 things a senior editor checks, and the review each belongs to. */
export const CATEGORIES: { desk: Desk; name: string; q: string }[] = [
  { desk: "argument", name: "Thesis and central argument", q: "Is there a clear, defensible, meaningful central premise?" },
  { desk: "argument", name: "Logical integrity", q: "Do the conclusions follow from the premises and evidence?" },
  { desk: "argument", name: "Intellectual rigor", q: "Is there depth, nuance and serious engagement?" },
  { desk: "argument", name: "Rhetorical effectiveness", q: "Does it persuade without resorting to manipulation?" },
  { desk: "flow", name: "Narrative structure", q: "Does it develop in a coherent and compelling sequence?" },
  { desk: "prose", name: "Clarity and accessibility", q: "Will the intended reader follow it?" },
  { desk: "prose", name: "Tone and voice", q: "Is the language appropriate, credible and consistent?" },
  { desk: "prose", name: "Reader engagement", q: "Does it capture and sustain attention?" },
  { desk: "prose", name: "Precision of language", q: "Do the words carry exactly the intended meaning?" },
  { desk: "evidence", name: "Factual accuracy", q: "Are the facts accurate, current and checkable?" },
  { desk: "evidence", name: "Evidence and substantiation", q: "Is there enough support for the claims?" },
  { desk: "evidence", name: "Source credibility", q: "Are sources authoritative, independent and relevant?" },
  { desk: "evidence", name: "Contextual completeness", q: "Is important context missing?" },
  { desk: "fairness", name: "Fairness and objectivity", q: "Are competing views represented accurately and in proportion?" },
  { desk: "fairness", name: "Legal and ethical risk", q: "Any defamation, privacy, attribution or similar concern?" },
  { desk: "value", name: "Originality", q: "Does it add something to the conversation?" },
  { desk: "value", name: "Editorial relevance", q: "Is it timely, consequential and worth publishing?" },
  { desk: "copy", name: "Mechanics and style", q: "Grammar, punctuation, syntax, formatting and house style" },
];

/** Which reviews matter most for each kind of piece. */
export const EMPHASIS: Record<PieceType, Desk[]> = {
  criticism: ["argument", "flow", "prose"],
  newspaper: ["evidence", "fairness", "copy"],
  blog: ["prose", "flow"],
  newsletter: ["prose", "value"],
};
