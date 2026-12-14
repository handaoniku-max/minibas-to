import { describe, expect, it } from 'vitest';
import { homeDays } from './domain';
import { DEFAULT_SETTINGS, type AllData } from './types';

function fixture(): AllData {
  const days = ['2026-12-01', '2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27'];
  const data: AllData = {
    members: [{ id: 'm1', display_name: 'あ', grade: 5, active: true }],
    roles: [{ id: 'r1', name: 'タイマー', kind: 'to', sort_order: 1, active: true }],
    skills: [],
    game_days: days.map((date, i) => ({ id: `d${i}`, date, venue: '' })),
    games: days.flatMap((_, i) => [1, 2].map((n) => ({ id: `d${i}g${n}`, game_day_id: `d${i}`, game_no: n, matchup: '', has_to: true, has_mop: false }))),
    attendances: [],
    assignments: [],
    records: [],
    settings: DEFAULT_SETTINGS,
  };
  // d0〜d3 はシフト確定、d4 は未確定
  for (const g of data.games.filter((g) => g.game_day_id !== 'd4')) {
    data.assignments.push({ game_id: g.id, role_id: 'r1', slot: 0, member_id: 'm1', supporter_member_id: null, supporter_name: null, confirmed: true, changed_after_confirm: false });
  }
  const done = (gameId: string) => data.records.push({ game_id: gameId, role_id: 'r1', member_id: 'm1', position: 'main', status: 'done', memo: null });
  // d0 は全試合の実績が登録済み、d1 は第1試合だけ登録済み
  done('d0g1');
  done('d0g2');
  done('d1g1');
  return data;
}

describe('homeDays', () => {
  it('確定済みで、終わっていない試合がある日を早い順に3日分', () => {
    expect(homeDays(fixture()).map((d) => d.id)).toEqual(['d1', 'd2', 'd3']);
  });
  it('件数を変えられる', () => {
    expect(homeDays(fixture(), 1).map((d) => d.id)).toEqual(['d1']);
  });
});
