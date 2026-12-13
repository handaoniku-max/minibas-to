export type Level = 'x' | 'tri' | 'ok';
export type RoleKind = 'to' | 'mop';

export interface Member {
  id: string;
  display_name: string;
  grade: number | null;
  active: boolean;
}

export interface Role {
  id: string;
  name: string;
  kind: RoleKind;
  sort_order: number;
  active: boolean;
}

export interface Skill {
  member_id: string;
  role_id: string;
  level: Level;
  updated_at?: string;
}

export interface GameDay {
  id: string;
  date: string; // YYYY-MM-DD
  venue: string;
}

export interface Game {
  id: string;
  game_day_id: string;
  game_no: number;
  matchup: string;
  has_to: boolean;
  has_mop: boolean;
}

export interface Attendance {
  game_day_id: string;
  member_id: string;
  attending: boolean;
}

/** 1行 = 1枠。付き添いは担当行に持たせる */
export interface Assignment {
  id?: string;
  game_id: string;
  role_id: string;
  slot: number;
  member_id: string | null;
  supporter_member_id: string | null;
  supporter_name: string | null;
  confirmed: boolean;
  changed_after_confirm: boolean;
}

export type Position = 'main' | 'support';
export type RecordStatus = 'done' | 'not_done';

export interface RecordRow {
  id?: string;
  game_id: string;
  role_id: string;
  member_id: string;
  position: Position;
  status: RecordStatus;
  memo: string | null;
  recorded_at?: string;
}

export interface Settings {
  ok_min: number;
  ok_max: number;
  other_min: number;
  other_max: number;
  daily_limit: number;
  mop_count: number;
  weight_total: number;
  weight_role: number;
  season_start: string;
}

export interface AllData {
  members: Member[];
  roles: Role[];
  skills: Skill[];
  game_days: GameDay[];
  games: Game[];
  attendances: Attendance[];
  assignments: Assignment[];
  records: RecordRow[];
  settings: Settings;
}

export const LEVEL_SYMBOL: Record<Level, string> = { x: '×', tri: '△', ok: '○' };
export const LEVEL_LABEL: Record<Level, string> = {
  x: 'ちょっと不安',
  tri: 'まあまあできる',
  ok: '自信がある',
};

export const DEFAULT_SETTINGS: Settings = {
  ok_min: 1,
  ok_max: 2,
  other_min: 2,
  other_max: 3,
  daily_limit: 2,
  mop_count: 4,
  weight_total: 10,
  weight_role: 1,
  season_start: '2026-04-01',
};
