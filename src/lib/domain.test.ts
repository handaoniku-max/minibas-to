import { describe, expect, it } from 'vitest';
import { homeDays, planningCounts, seasonCounts, shiftText } from './domain';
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

describe('planningCounts', () => {
  it('実績に、ほかの日の確定済みで未実施の担当を足す（今の日・未確定の日は除く）', () => {
    const d = fixture();
    expect(seasonCounts(d).toTotal.m1).toBe(3);
    // 実績3 + d1g2 + d2の2試合 + d3の2試合
    expect(planningCounts(d, 'd4').toTotal.m1).toBe(8);
    expect(planningCounts(d, 'd4').byRole.m1.r1).toBe(8);
    expect(planningCounts(d, 'd3').toTotal.m1).toBe(6);
  });
  it('不参加の子の予定と、今季より前の日は数えない', () => {
    const d = fixture();
    d.attendances.push({ game_day_id: 'd3', member_id: 'm1', attending: false });
    expect(planningCounts(d, 'd4').toTotal.m1).toBe(6);
    d.settings = { ...d.settings, season_start: '2026-12-10' };
    expect(planningCounts(d, 'd4').toTotal.m1).toBe(2);
  });
  it('付き添いとモップも種類ごとに足す', () => {
    const d = fixture();
    d.members.push({ id: 'm2', display_name: 'い', grade: 6, active: true });
    d.roles.push({ id: 'mop', name: 'モップ', kind: 'mop', sort_order: 2, active: true });
    const g = d.games.find((x) => x.id === 'd3g1')!;
    g.has_mop = true;
    d.assignments.find((a) => a.game_id === 'd3g1')!.supporter_member_id = 'm2';
    d.assignments.push({ game_id: 'd3g1', role_id: 'mop', slot: 0, member_id: 'm2', supporter_member_id: null, supporter_name: null, confirmed: true, changed_after_confirm: false });
    const c = planningCounts(d, 'd4');
    expect([c.support.m2, c.mop.m2, c.toTotal.m2]).toEqual([1, 1, undefined]);
  });
});

describe('shiftText', () => {
  it('担当・付き添い・URLを文章にする', () => {
    const d = fixture();
    d.game_days[3].venue = '宮本小学校';
    d.assignments.find((a) => a.game_id === 'd3g1')!.supporter_name = '山田コーチ';
    expect(shiftText(d, 'd3', 'https://example.test/#/share/d3')).toBe(
      [
        '🏀 12/20(日) 宮本小学校 TO当番',
        '',
        '■ 第1試合',
        '・タイマー：あ（付き添い：山田コーチ）',
        '',
        '■ 第2試合',
        '・タイマー：あ（付き添い：未定）',
        '',
        '▼ 最新のシフトと覚えること（合言葉が必要）',
        'https://example.test/#/share/d3',
      ].join('\n'),
    );
  });
  it('○の子には付き添いを書かず、不参加の子は分かるようにする', () => {
    const d = fixture();
    d.skills.push({ member_id: 'm1', role_id: 'r1', level: 'ok' });
    expect(shiftText(d, 'd3', 'u')).toContain('・タイマー：あ\n');
    d.attendances.push({ game_day_id: 'd3', member_id: 'm1', attending: false });
    expect(shiftText(d, 'd3', 'u')).toContain('・タイマー：あ（不参加・調整中）');
  });
});
