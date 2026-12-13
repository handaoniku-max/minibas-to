import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createDemoApi } from './demoApi';
import type { AllData, Assignment, Level, RecordRow, RoleKind, Settings } from './types';

export interface MemberInput {
  id: string | null;
  display_name: string;
  grade: number | null;
  active: boolean;
}

export interface SurveyImportEntry {
  display_name: string;
  grade: number | null;
  skills: { role_id: string; level: Level }[];
}

export interface RecordsForGame {
  game_id: string;
  rows: Omit<RecordRow, 'id' | 'game_id' | 'recorded_at'>[];
}

export type AssignmentInput = Omit<Assignment, 'id'>;

/** サーバー（Supabase RPC）とデモ実装の共通インターフェース */
export interface Api {
  readonly demo: boolean;
  checkViewPassword(pw: string): Promise<boolean>;
  checkUpdatePassword(pw: string): Promise<boolean>;
  getAll(viewPw: string): Promise<AllData>;
  upsertMember(pw: string, m: MemberInput): Promise<string>;
  setSkill(pw: string, memberId: string, roleId: string, level: Level | null): Promise<void>;
  importSurvey(pw: string, entries: SurveyImportEntry[]): Promise<number>;
  upsertRole(pw: string, r: { id: string | null; name: string; kind: RoleKind; active: boolean }): Promise<string>;
  reorderRoles(pw: string, ids: string[]): Promise<void>;
  deleteRole(pw: string, id: string): Promise<void>;
  upsertGameDay(pw: string, d: { id: string | null; date: string; venue: string }): Promise<string>;
  deleteGameDay(pw: string, id: string): Promise<void>;
  upsertGame(
    pw: string,
    g: { id: string | null; game_day_id: string; game_no: number; matchup: string; has_to: boolean; has_mop: boolean },
  ): Promise<string>;
  deleteGame(pw: string, id: string): Promise<void>;
  setAttendance(pw: string, dayId: string, memberId: string, attending: boolean): Promise<void>;
  saveDayAssignments(pw: string, dayId: string, rows: AssignmentInput[]): Promise<void>;
  saveRecords(pw: string, games: RecordsForGame[]): Promise<void>;
  clearRecords(pw: string, gameId: string): Promise<void>;
  updateSettings(pw: string, s: Partial<Settings>): Promise<void>;
  changePassword(current: string, next: string): Promise<void>;
  changeViewPassword(pw: string, next: string): Promise<void>;
}

export class InvalidPasswordError extends Error {
  constructor() {
    super('パスワードが違います');
  }
}

/** エラーを利用者向けの日本語にする */
export function errorMessage(e: unknown): string {
  if (e instanceof InvalidPasswordError) return e.message;
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as any).message) : String(e);
  if (/duplicate key|unique/i.test(msg)) return '同じ名前がすでにあります';
  if (/Failed to fetch|NetworkError/i.test(msg)) return '通信できませんでした。電波の良い所でもう一度試してください';
  return msg;
}

function createSupabaseApi(url: string, key: string): Api {
  const sb: SupabaseClient = createClient(url, key, { auth: { persistSession: false } });

  async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await sb.rpc(fn, args);
    if (error) {
      if (error.code === '28P01' || /invalid_password/.test(error.message)) throw new InvalidPasswordError();
      throw new Error(error.message);
    }
    return data as T;
  }

  return {
    demo: false,
    checkViewPassword: (pw) => rpc('check_view_password', { p_password: pw }),
    checkUpdatePassword: (pw) => rpc('check_update_password', { p_password: pw }),
    getAll: (pw) => rpc('get_all', { p_password: pw }),
    upsertMember: (pw, m) =>
      rpc('upsert_member', {
        p_password: pw,
        p_id: m.id,
        p_display_name: m.display_name,
        p_grade: m.grade,
        p_active: m.active,
      }),
    setSkill: (pw, memberId, roleId, level) =>
      rpc('set_skill', { p_password: pw, p_member_id: memberId, p_role_id: roleId, p_level: level }),
    importSurvey: (pw, entries) => rpc('import_survey', { p_password: pw, p_entries: entries }),
    upsertRole: (pw, r) =>
      rpc('upsert_role', { p_password: pw, p_id: r.id, p_name: r.name, p_kind: r.kind, p_active: r.active }),
    reorderRoles: (pw, ids) => rpc('reorder_roles', { p_password: pw, p_ids: ids }),
    deleteRole: (pw, id) => rpc('delete_role', { p_password: pw, p_id: id }),
    upsertGameDay: (pw, d) => rpc('upsert_game_day', { p_password: pw, p_id: d.id, p_date: d.date, p_venue: d.venue }),
    deleteGameDay: (pw, id) => rpc('delete_game_day', { p_password: pw, p_id: id }),
    upsertGame: (pw, g) =>
      rpc('upsert_game', {
        p_password: pw,
        p_id: g.id,
        p_game_day_id: g.game_day_id,
        p_game_no: g.game_no,
        p_matchup: g.matchup,
        p_has_to: g.has_to,
        p_has_mop: g.has_mop,
      }),
    deleteGame: (pw, id) => rpc('delete_game', { p_password: pw, p_id: id }),
    setAttendance: (pw, dayId, memberId, attending) =>
      rpc('set_attendance', { p_password: pw, p_game_day_id: dayId, p_member_id: memberId, p_attending: attending }),
    saveDayAssignments: (pw, dayId, rows) =>
      rpc('save_day_assignments', { p_password: pw, p_game_day_id: dayId, p_rows: rows }),
    saveRecords: (pw, games) => rpc('save_records', { p_password: pw, p_games: games }),
    clearRecords: (pw, gameId) => rpc('clear_records', { p_password: pw, p_game_id: gameId }),
    updateSettings: (pw, s) => rpc('update_settings', { p_password: pw, p_s: s }),
    changePassword: (current, next) => rpc('change_password', { p_current: current, p_new: next }),
    changeViewPassword: (pw, next) => rpc('change_view_password', { p_password: pw, p_new: next }),
  };
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const api: Api = url && key ? createSupabaseApi(url, key) : createDemoApi();
