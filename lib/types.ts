import type { Desk, PieceType, Rating, SavedKind, Status } from "./catalog";
import type { DocNode } from "./doc/model";

export interface PieceMeta {
  id: string;
  title: string;
  type: PieceType;
  status: Status;
  folderId: string | null;
  labels: string[];
  excerpt: string;
  words: number;
  due: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Piece extends PieceMeta {
  dek: string;
  kicker: string;
  work: string;
  issue: string;
  cover: string | null;
  doc: DocNode;
  rev: number;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
}

export interface Label {
  id: string;
  name: string;
}

export interface SavedMeta {
  id: string;
  kind: SavedKind;
  title: string;
  url: string;
  source: string;
  published: string;
  image: string | null;
  length: string;
  labels: string[];
  usedIn: string[];
  createdAt: string;
}

export interface Highlight {
  id: string;
  text: string;
  at: string;
}

export interface Saved extends SavedMeta {
  text: string;
  note: string;
  highlights: Highlight[];
}

export type FindingState = "open" | "accepted" | "edited" | "rejected" | "flagged" | "noted" | "muted";
export type FindingAction = "replace" | "replace_all" | "insert_before" | "insert_after" | "note" | "link";

export interface Alternative {
  label: string;
  text: string;
}

export interface Finding {
  id: string;
  reviewId: string;
  pieceId: string;
  desk: Desk;
  category: string;
  rating: Rating;
  label: string;
  why: string;
  tone: "error" | "style" | "note";
  block: number;
  joinsTo: number | null;
  quote: string;
  action: FindingAction;
  text: string;
  alternatives: Alternative[];
  scale: { labels: string[]; at: number } | null;
  savedId: string | null;
  state: FindingState;
  finalText: string | null;
  ord: number;
}

export interface ReportRating {
  category: string;
  rating: Rating;
  verdict: string;
}

export interface Review {
  id: string;
  pieceId: string;
  kind: Desk | "report" | "letter";
  /** How each block began and ended when this was written. See lib/doc/follow.ts. */
  blocks: string[];
  headline: string;
  summary: string;
  ratings: ReportRating[];
  letter: { paragraphs: string[]; fixes: { text: string; block: number }[]; question: string } | null;
  dropped: number;
  createdAt: string;
}

export type JobKind = "review" | "report" | "letter" | "alternative" | "sources" | "research";
export type JobStatus = "queued" | "running" | "done" | "error" | "canceled";

export interface Job {
  id: string;
  kind: JobKind;
  pieceId: string | null;
  input: Record<string, unknown>;
  status: JobStatus;
  runner: string | null;
  error: string | null;
  output: unknown;
  createdAt: string;
}

export interface SourcePick {
  role: string;
  title: string;
  url: string;
  publisher: string;
  kind: string;
  quote: string;
  savedId: string | null;
}

export interface ResearchSource {
  title: string;
  url: string;
  publisher: string;
  kind: SavedKind;
  date: string;
  stance: "agrees" | "disagrees" | "context";
  quote: string;
  savedId: string | null;
}

export interface ResearchRun {
  id: string;
  question: string;
  status: JobStatus;
  error: string | null;
  jobId: string;
  brief: string[];
  sources: ResearchSource[];
  createdAt: string;
}

export interface Settings {
  byline: string;
  standard: string;
  strength: string;
  reader: string;
  house: string[];
}

export type ClaudeMode = "bridge" | "api" | "connector" | "app";

export interface ClaudeStatus {
  mode: ClaudeMode;
  apiKey: boolean;
  bridgeSeen: string | null;
  model: string;
}

export interface VersionMeta {
  id: string;
  title: string;
  reason: string;
  words: number;
  createdAt: string;
}

export interface Bootstrap {
  pieces: PieceMeta[];
  folders: Folder[];
  labels: Label[];
  saved: SavedMeta[];
  research: { id: string; question: string; createdAt: string }[];
  settings: Settings;
  claude: ClaudeStatus;
  jobs: Job[];
  signIn: boolean;
  /** Whether the owner has begun using this studio. Until then they can look around the demo, and after that never again. */
  started: boolean;
  /** Whether this is the demo, which keeps nothing. */
  demo: boolean;
  /** Whether samples from an earlier version of Stet are still here, so they can be taken out. */
  samples: boolean;
}
