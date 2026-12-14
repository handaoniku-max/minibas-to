import type { AllData, RecordRow } from './types';

/** 実績を自動で「予定どおり完了」にする時刻（日本時間） */
export const AUTO_COMPLETE_HOUR = 21;
export const AUTO_COMPLETE_MEMO = '21時に自動で「予定どおり完了」';

/** 日本時間の日付（YYYY-MM-DD）と時 */
function jst(now: Date): { date: string; hour: number } {
  const t = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return { date: t.toISOString().slice(0, 10), hour: t.getUTCHours() };
}

/**
 * 21時の自動登録で追加する実績（Supabase の auto_complete_records と同じ規則。デモモードとテストで使う）。
 * 対象: 試合日が今日以前（今日は21時以降）・当番あり・シフト確定済み・実績なしの試合。
 * 確定シフトの担当と付き添い（子ども）を「実施」で記録し、その日不参加の子は「未実施」にする。
 */
export function autoCompleteRecords(data: Pick<AllData, 'game_days' | 'games' | 'assignments' | 'records' | 'attendances'>, now: Date): RecordRow[] {
  const { date: today, hour } = jst(now);
  const dayOf = new Map(data.game_days.map((d) => [d.id, d]));
  const recorded = new Set(data.records.map((r) => r.game_id));
  const attending = (dayId: string, memberId: string) =>
    data.attendances.find((a) => a.game_day_id === dayId && a.member_id === memberId)?.attending ?? true;
  const out: RecordRow[] = [];
  for (const g of data.games) {
    const day = dayOf.get(g.game_day_id);
    if (!day || !(g.has_to || g.has_mop) || recorded.has(g.id)) continue;
    if (day.date > today || (day.date === today && hour < AUTO_COMPLETE_HOUR)) continue;
    const slots = data.assignments.filter((a) => a.game_id === g.id);
    if (!slots.some((a) => a.confirmed)) continue;
    for (const a of slots) {
      for (const [memberId, position] of [
        [a.member_id, 'main'],
        [a.supporter_member_id, 'support'],
      ] as const) {
        if (!memberId) continue;
        out.push({
          game_id: g.id,
          role_id: a.role_id,
          member_id: memberId,
          position,
          status: attending(day.id, memberId) ? 'done' : 'not_done',
          memo: AUTO_COMPLETE_MEMO,
          recorded_at: now.toISOString(),
        });
      }
    }
  }
  return out;
}
