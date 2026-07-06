// === Core Types ===
export type SessionToken = string; // UUID v4, no IP association
export type NumericAlias = 1 | 2 | 3 | 4 | 5;

// === System Prompt ===
export interface PromptClause {
  content: string; // max 5 lines
}

export interface SystemPrompt {
  clauses: PromptClause[]; // max 5
}

// === Room ===
export interface Room {
  id: string;
  subTopicId: string;
  systemPrompt: SystemPrompt;
  participants: NumericAlias[];
  maxParticipants: 5;
  createdAt: Date;
  founders: SessionToken[];
  /** Filename reference to /data/assumptions/{roomId}.json */
  baselineAssumptionsId: string;
}

export interface RoomState {
  room: Room;
  status: 'active' | 'voting' | 'closing';
}

/** Public room summary for the Room Discovery page */
export interface DiscoverableRoom {
  id: string;
  subTopicId: string;
  subTopicName: string;
  superTopicId: string;
  superTopicName: string;
  participantCount: number;
  maxParticipants: 5;
  status: 'active' | 'voting' | 'closing';
  createdAt: string;
  promptPreview: string;
}

export interface RoomDiscoveryGroup {
  superTopicId: string;
  superTopicName: string;
  rooms: DiscoverableRoom[];
}

export interface RoomDiscoveryResponse {
  groups: RoomDiscoveryGroup[];
  totalRooms: number;
}

export type JoinResult =
  | { success: true; alias: NumericAlias }
  | { success: false; reason: 'room_full' | 'tab_limit_reached' | 'prompt_declined' };

// === Messages ===
export interface RawMessage {
  content: string;
  roomId: string;
  senderAlias: NumericAlias;
  lang?: string; // User's browser language (e.g., 'he', 'en')
}

export interface ProcessedMessage {
  content: string;
  senderAlias: NumericAlias;
  processingType: 'transformed' | 'rewritten' | 'filtered';
  timestamp: Date;
}

export interface RoomContext {
  subTopicId: string;
  systemPrompt: SystemPrompt;
  recentMessages: ProcessedMessage[];
  discussionPhase: 'opening' | 'development' | 'convergence';
}

// === AI Detection Results ===
export interface PIIDetectionResult {
  hasPII: boolean;
  detectedTypes: ('name' | 'address' | 'id_number' | 'city' | 'other')[];
}

export interface ProfessionalInfoResult {
  hasProfessionalInfo: boolean;
  detectedTypes: ('profession' | 'degree' | 'membership' | 'affiliation' | 'other')[];
}

export interface OffensiveDetectionResult {
  isOffensive: boolean;
  severity: 'low' | 'medium' | 'high';
  types: ('threat' | 'hate_speech' | 'profanity' | 'harassment')[];
}

// === Voting ===
export interface Vote {
  id: string;
  roomId: string;
  proposedPrompt: SystemPrompt;
  proposerAlias: NumericAlias;
  votes: Map<NumericAlias, boolean>;
  status: 'active' | 'approved' | 'rejected';
  requiredApprovals: 3;
}

export type VoteResult =
  | { status: 'approved'; newPrompt: SystemPrompt }
  | { status: 'rejected' }
  | { status: 'pending'; currentVotes: number };

export type VoteStatus = Vote;

// === Reputation ===
export interface ReputationStar {
  domain: string;
  color: string;
  intensity: number; // 0-1
  score: number; // 0-100
}

export interface ReputationProfile {
  stars: ReputationStar[]; // 5 stars
  overallScore: number; // 0-100
}

export interface SubTopicReputation {
  subTopicId: string;
  score: number;
  starIntensity: number;
}

export interface ReputationBreakdown {
  timeSpent: number;
  likesReceived: number;
  votesReceived: number;
  approvedPromptInitiatives: number;
  bySubTopic: Map<string, SubTopicReputation>;
}

export type ReputationEvent =
  | { type: 'time_spent'; minutes: number; subTopicId: string }
  | { type: 'like_received'; subTopicId: string }
  | { type: 'vote_received'; subTopicId: string }
  | { type: 'prompt_approved'; subTopicId: string };

// === Summary Report ===
export interface ParticipantRating {
  alias: NumericAlias;
  subTopicStars: number;
}

export interface ParticipantInfo {
  alias: NumericAlias;
  reputation: SubTopicReputation;
}

export interface SummaryReport {
  id: string;
  superTopicId: string;
  subTopicId: string;
  dateRange: { start: Date; end: Date };
  duration: number; // minutes
  participantCount: number;
  participantRatings: ParticipantRating[];
  conclusions: string[]; // 5-10
  systemPromptLink: string;
  consensusLevel: number; // 0-100
  createdAt: Date;

  // Knowledge Base Upgrade — new fields
  authorityRating: number;              // 1-10
  discussionRating: number;             // 1-10
  sourceLinks: string[];                // validated URLs
  assumptionsDocumentLink: string | null;
}

// === Heatmap ===
export interface SubTopicBubble {
  id: string;
  name: string;
  size: number;
  saturation: number; // 0-1
  isPulsing: boolean;
  activeUsers: number;
  openRooms: number;
}

export interface SuperTopicNode {
  id: string;
  name: string;
  subTopics: SubTopicBubble[];
}

export interface HeatmapState {
  superTopics: SuperTopicNode[];
}

export interface SubTopicHoverInfo {
  consensusPercentage: number;
  highRatedActiveUsers: number;
  maxDisagreementRoomId: string | null;
}

// === AI Suggestion ===
export interface SuggestedPrompt {
  prompt: SystemPrompt;
  basedOn: 'historical_data' | 'generic_principles';
  confidence: number; // 0-1
  reasoning: string;
}

// === Heatmap Tile-Based Layout ===

/** Tile representation for the evolved heatmap (replaces bubble layout) */
export interface SubTopicTile {
  id: string;
  name: string;
  consensusLevel: number;          // 0-1 (saturation mapping)
  activeUsers: number;
  openRooms: number;
  isPulsing: boolean;
  opinionChangeCount: number;      // direction changes in last 6h
  dynamicSubtitle: 'hot_update' | 'new_consensus' | null;
  lastUpdated: string;             // ISO timestamp
}

export interface SuperTopicSection {
  id: string;
  name: string;
  subTopics: SubTopicTile[];
}

export interface HeatmapTileState {
  superTopics: SuperTopicSection[];
}

/** Timeline snapshot stored in DB */
export interface TimeSnapshot {
  id: string;
  timestamp: string;               // ISO timestamp
  data: HeatmapTileState;          // full state at that point
}

/** Timeline metadata (available range) */
export interface TimelineRange {
  earliest: string;                // ISO timestamp
  latest: string;                  // ISO timestamp
  snapshotCount: number;
}
