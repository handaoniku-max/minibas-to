import type { SeasonCounts } from './autoAssign';
import type { AllData, Assignment, Game, GameDay, Level, Member, RecordRow, Role } from './types';

/** 会場の選択肢（ラジオボタンの表示名と、登録する会場名）。ほかの会場は「その他」で手入力する */
export const VENUES = [
  { label: '宮本', name: '宮本小学校' },
  { label: '峰台', name: '峰台小学校' },
];

export function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
export function formatDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const w = new Date(y, m - 1, d).getDay();
  return `${m}/${d}(${WEEK[w]})`;
}

export function formatDayTitle(day: GameDay): string {
  return `${formatDate(day.date)}${day.venue ? ` ${day.venue}` : ''}`;
}

export function activeRoles(data: AllData): Role[] {
  return data.roles.filter((r) => r.active).sort((a, b) => a.sort_order - b.sort_order);
}
export function toRoles(data: AllData): Role[] {
  return activeRoles(data).filter((r) => r.kind === 'to');
}
export function mopRole(data: AllData): Role | null {
  return activeRoles(data).find((r) => r.kind === 'mop') ?? null;
}

export function activeMembers(data: AllData): Member[] {
  return data.members
    .filter((m) => m.active)
    .sort((a, b) => (b.grade ?? 0) - (a.grade ?? 0) || a.display_name.localeCompare(b.display_name, 'ja'));
}

export function memberName(data: AllData, id: string | null | undefined): string {
  if (!id) return '';
  return data.members.find((m) => m.id === id)?.display_name ?? '（削除済み）';
}

export function makeLevelOf(data: AllData): (memberId: string, roleId: string) => Level {
  const map = new Map(data.skills.map((s) => [`${s.member_id}:${s.role_id}`, s.level]));
  return (m, r) => map.get(`${m}:${r}`) ?? 'x';
}

export function hasSkill(data: AllData, memberId: string, roleId: string): boolean {
  return data.skills.some((s) => s.member_id === memberId && s.role_id === roleId);
}

export function gamesOfDay(data: AllData, dayId: string): Game[] {
  return data.games.filter((g) => g.game_day_id === dayId).sort((a, b) => a.game_no - b.game_no);
}

export function isAttending(data: AllData, dayId: string, memberId: string): boolean {
  const a = data.attendances.find((x) => x.game_day_id === dayId && x.member_id === memberId);
  return a ? a.attending : true;
}

export function attendeesOf(data: AllData, dayId: string): Member[] {
  return activeMembers(data).filter((m) => isAttending(data, dayId, m.id));
}

export function dayOfGame(data: AllData, gameId: string): GameDay | undefined {
  const g = data.games.find((x) => x.id === gameId);
  return g ? data.game_days.find((d) => d.id === g.game_day_id) : undefined;
}

/** 今季（settings.season_start 以降）の実績 */
export function seasonRecords(data: AllData): RecordRow[] {
  const dayById = new Map(data.game_days.map((d) => [d.id, d]));
  const gameDay = new Map(data.games.map((g) => [g.id, dayById.get(g.game_day_id)]));
  return data.records.filter((r) => {
    const d = gameDay.get(r.game_id);
    return d && d.date >= data.settings.season_start;
  });
}

export interface SeasonStats extends SeasonCounts {
  /** 未実施の回数 */
  notDone: Record<string, number>;
}

/** 今季の確定済み実績（実施）から回数を数える */
export function seasonCounts(data: AllData): SeasonStats {
  const roleKind = new Map(data.roles.map((r) => [r.id, r.kind]));
  const c: SeasonStats = { toTotal: {}, byRole: {}, mop: {}, support: {}, notDone: {} };
  const inc = (o: Record<string, number>, k: string) => (o[k] = (o[k] ?? 0) + 1);
  for (const r of seasonRecords(data)) {
    if (r.status === 'not_done') {
      inc(c.notDone, r.member_id);
      continue;
    }
    if (r.position === 'support') {
      inc(c.support, r.member_id);
      continue;
    }
    c.byRole[r.member_id] ??= {};
    inc(c.byRole[r.member_id], r.role_id);
    if (roleKind.get(r.role_id) === 'mop') inc(c.mop, r.member_id);
    else inc(c.toTotal, r.member_id);
  }
  return c;
}

/**
 * シフトを組むときに使う回数：今季の実績（実施）＋ ほかの試合日の「確定済みで、まだ実績が無い」担当。
 * 先の日のシフトを続けて作っても同じ子に偏らないようにする。
 * dayId（今組んでいる日）の予定は含めない。不参加の子の担当は、代わりの子がやるので数えない。
 */
export function planningCounts(data: AllData, dayId: string): SeasonStats {
  const c = seasonCounts(data);
  const inc = (o: Record<string, number>, k: string) => (o[k] = (o[k] ?? 0) + 1);
  const mop = mopRole(data);
  for (const day of data.game_days) {
    if (day.id === dayId || day.date < data.settings.season_start || !isDayConfirmed(data, day.id)) continue;
    const open = new Set(unfinishedGames(data, day.id).map((g) => g.id));
    for (const s of buildSlots(data, day.id)) {
      if (!open.has(s.game_id)) continue;
      if (s.member_id && isAttending(data, day.id, s.member_id)) {
        c.byRole[s.member_id] ??= {};
        inc(c.byRole[s.member_id], s.role_id);
        inc(s.role_id === mop?.id ? c.mop : c.toTotal, s.member_id);
      }
      if (s.supporter_member_id && isAttending(data, day.id, s.supporter_member_id)) inc(c.support, s.supporter_member_id);
    }
  }
  return c;
}

/** シフトの1枠 */
export interface Slot {
  key: string;
  game_id: string;
  role_id: string;
  slot: number;
  member_id: string | null;
  supporter_member_id: string | null;
  supporter_name: string | null;
  confirmed: boolean;
  changed_after_confirm: boolean;
}

export const slotKey = (gameId: string, roleId: string, slot: number) => `${gameId}:${roleId}:${slot}`;

/** 試合日の全枠（既存の担当を反映。未割り当ては空き枠） */
export function buildSlots(data: AllData, dayId: string): Slot[] {
  const games = gamesOfDay(data, dayId);
  const tRoles = toRoles(data);
  const mop = mopRole(data);
  const existing = new Map<string, Assignment>();
  for (const a of data.assignments) existing.set(slotKey(a.game_id, a.role_id, a.slot), a);
  const confirmed = isDayConfirmed(data, dayId);

  const make = (game: Game, roleId: string, slot: number): Slot => {
    const key = slotKey(game.id, roleId, slot);
    const a = existing.get(key);
    return {
      key,
      game_id: game.id,
      role_id: roleId,
      slot,
      member_id: a?.member_id ?? null,
      supporter_member_id: a?.supporter_member_id ?? null,
      supporter_name: a?.supporter_name ?? null,
      confirmed,
      changed_after_confirm: a?.changed_after_confirm ?? false,
    };
  };

  const out: Slot[] = [];
  for (const g of games) {
    if (g.has_to) for (const r of tRoles) out.push(make(g, r.id, 0));
    if (g.has_mop && mop) {
      const extra = data.assignments.filter((a) => a.game_id === g.id && a.role_id === mop.id).map((a) => a.slot + 1);
      const count = Math.max(data.settings.mop_count, ...extra, 0);
      for (let i = 0; i < count; i++) out.push(make(g, mop.id, i));
    }
  }
  return out;
}

export function isDayConfirmed(data: AllData, dayId: string): boolean {
  const gs = new Set(gamesOfDay(data, dayId).map((g) => g.id));
  return data.assignments.some((a) => gs.has(a.game_id) && a.confirmed);
}

export function hasAssignments(data: AllData, dayId: string): boolean {
  const gs = new Set(gamesOfDay(data, dayId).map((g) => g.id));
  return data.assignments.some((a) => gs.has(a.game_id) && (a.member_id || a.supporter_member_id || a.supporter_name));
}

export function recordsOfGame(data: AllData, gameId: string): RecordRow[] {
  return data.records.filter((r) => r.game_id === gameId);
}

/** 実績が未入力の試合（確定シフトがあり、今日以前、実績なし） */
export function pendingRecordGames(data: AllData): { day: GameDay; games: Game[] }[] {
  const today = todayStr();
  const out: { day: GameDay; games: Game[] }[] = [];
  for (const day of [...data.game_days].sort((a, b) => a.date.localeCompare(b.date))) {
    if (day.date > today || !isDayConfirmed(data, day.id)) continue;
    const games = gamesOfDay(data, day.id).filter(
      (g) => (g.has_to || g.has_mop) && recordsOfGame(data, g.id).length === 0,
    );
    if (games.length) out.push({ day, games });
  }
  return out;
}

/** 当番のある試合のうち、実績がまだ登録されていない試合（＝終わっていない試合） */
export function unfinishedGames(data: AllData, dayId: string): Game[] {
  return gamesOfDay(data, dayId).filter((g) => (g.has_to || g.has_mop) && recordsOfGame(data, g.id).length === 0);
}

/**
 * ホームに出す試合日：シフトが確定していて、まだ終わっていない試合がある日を日付の早い順に limit 日分。
 * 全試合の実績が登録済みの日は出さない。
 */
export function homeDays(data: AllData, limit = 3): GameDay[] {
  return [...data.game_days]
    .sort((a, b) => a.date.localeCompare(b.date))
    .filter((d) => isDayConfirmed(data, d.id) && unfinishedGames(data, d.id).length > 0)
    .slice(0, limit);
}

export function nextGameDay(data: AllData): GameDay | undefined {
  const today = todayStr();
  return [...data.game_days].sort((a, b) => a.date.localeCompare(b.date)).find((d) => d.date >= today);
}

export function gameLabel(g: Game): string {
  return `第${g.game_no}試合${g.matchup ? ` ${g.matchup}` : ''}`;
}

export function shareUrl(dayId: string): string {
  return `${location.origin}${location.pathname}#/share/${dayId}`;
}

/** LINE・BAND に貼る文章（担当一覧＋共有URL）。○△×は載せない */
export function shiftText(data: AllData, dayId: string, url: string): string {
  const day = data.game_days.find((d) => d.id === dayId);
  if (!day) return '';
  const levelOf = makeLevelOf(data);
  const mop = mopRole(data);
  const slots = buildSlots(data, dayId);
  const name = (id: string | null) =>
    !id ? '未定' : isAttending(data, dayId, id) ? memberName(data, id) : `${memberName(data, id)}（不参加・調整中）`;

  const lines = [`🏀 ${formatDayTitle(day)} TO当番`];
  for (const g of gamesOfDay(data, dayId)) {
    lines.push('', `■ ${gameLabel(g)}`);
    if (!g.has_to && !g.has_mop) lines.push('当番なし');
    const gs = slots.filter((s) => s.game_id === g.id);
    for (const s of gs.filter((x) => x.role_id !== mop?.id)) {
      const role = data.roles.find((r) => r.id === s.role_id)?.name ?? '';
      const needSupport = s.member_id && levelOf(s.member_id, s.role_id) !== 'ok';
      const support = needSupport ? `（付き添い：${s.supporter_member_id ? name(s.supporter_member_id) : s.supporter_name || '未定'}）` : '';
      lines.push(`・${role}：${name(s.member_id)}${support}`);
    }
    const mops = gs.filter((s) => s.role_id === mop?.id);
    if (mop && mops.length) lines.push(`・${mop.name}：${mops.map((s) => name(s.member_id)).join('、')}`);
  }
  lines.push('', '▼ 最新のシフトと覚えること（合言葉が必要）', url);
  return lines.join('\n');
}
