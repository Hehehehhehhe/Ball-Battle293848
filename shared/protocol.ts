export const VALID_CHARS = [
  'shannon',
  'shannonbf',
  'kimber',
  'kimberblr',
  'summer',
  'shantelle',
  'speeddraw',
  'sophie',
] as const;

export type CharId = (typeof VALID_CHARS)[number];

export const CHAR_NAMES: Record<CharId, string> = {
  shannon: 'Shannon: BedWars',
  shannonbf: 'Shannon: Blox Fruits',
  kimber: 'Kimber: TSB',
  kimberblr: 'Kimber: BLR',
  summer: 'Summer: MM2',
  shantelle: 'Shantelle: DTI',
  speeddraw: 'Shantelle: SpeedDraw',
  sophie: "Sophie: Dandy's",
};

export const VALID_ARENAS = [
  'none',
  'backyard',
  'winter',
  'prison',
  'cage',
  'soccer',
  'runway',
  'beach',
  'space',
  'lava',
] as const;

export type ArenaId = (typeof VALID_ARENAS)[number];

export const ARENA_NAMES: Record<ArenaId, string> = {
  none: 'Graph Paper',
  backyard: 'Backyard',
  winter: 'Winter',
  prison: 'Prison',
  cage: 'Cage',
  soccer: 'Soccer',
  runway: 'Runway',
  beach: 'Beach',
  space: 'Space',
  lava: 'Lava',
};

export const VALID_MODES = ['classic', 'duels', 'bracket'] as const;
export type GameMode = (typeof VALID_MODES)[number];

export type RoomRole = 'host' | 'guest' | 'spectator';

export type MatchPhase =
  | 'idle'
  | 'aiming'
  | 'spinning'
  | 'running'
  | 'paused'
  | 'ended'
  | 'podium';

export interface PlayerInfo {
  id: string;
  name: string;
  role: RoomRole;
  char: CharId;
  ready: boolean;
}

export interface RoomSummary {
  code: string;
  name: string;
  hostName: string;
  guestName: string | null;
  leftChar: CharId;
  rightChar: CharId;
  arena: ArenaId;
  mode: GameMode;
  phase: MatchPhase;
  playerCount: number;
  spectatorCount: number;
  score: { left: number; right: number };
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  senderName: string;
  senderRole: RoomRole;
  text: string;
  ts: number;
}

export interface RoomStatePayload extends RoomSummary {
  hostId: string | null;
  guestId: string | null;
  guestReady: boolean;
  spectators: Array<{ id: string; name: string }>;
  recentChat: ChatMessage[];
}

export interface HudSnapshot {
  ln: string;
  rn: string;
  lt: string;
  rt: string;
  lw: string;
  rw: string;
  lc: string;
  rc: string;
  ls: string;
  rs: string;
  b: string;
  bt: '' | 'danger' | 'gold';
  ph: MatchPhase;
  w: string;
  statHp?: number;
  statClashes?: number;
  statDmg?: number;
  ov?: number;
  arena?: ArenaId;
  mode?: GameMode;
  modeInfo?: string;
}

export interface AbilityLogEvent {
  slot: 'left' | 'right';
  label: string;
  color: string;
  tag: string;
}

export interface ChamChoicePayload {
  abilities: Array<[string, string, number?]>;
}

export function isValidChar(v: unknown): v is CharId {
  return typeof v === 'string' && (VALID_CHARS as readonly string[]).includes(v);
}

export function isValidArena(v: unknown): v is ArenaId {
  return typeof v === 'string' && (VALID_ARENAS as readonly string[]).includes(v);
}

export function isValidMode(v: unknown): v is GameMode {
  return typeof v === 'string' && (VALID_MODES as readonly string[]).includes(v);
}

export function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 20);
  return cleaned.length > 0 ? cleaned : fallback;
}
