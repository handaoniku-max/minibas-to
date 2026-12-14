import { describe, expect, it } from 'vitest';
import { autoCompleteRecords } from './autoComplete';
import type { AllData } from './types';

type D = Pick<AllData, 'game_days' | 'games' | 'assignments' | 'records' | 'attendances'>;

function fixture(): D {
  const a = (game_id: string, role_id: string, member_id: string | null, supporter_member_id: string | null = null, confirmed = true) => ({
    game_id, role_id, slot: 0, member_id, supporter_member_id, supporter_name: null, confirmed, changed_after_confirm: false,
  });
  return {
    game_days: [
      { id: 'yesterday', date: '2026-12-13', venue: '' },
      { id: 'today', date: '2026-12-14', venue: '' },
      { id: 'tomorrow', date: '2026-12-15', venue: '' },
    ],
    games: [
      { id: 'y1', game_day_id: 'yesterday', game_no: 1, matchup: '', has_to: true, has_mop: true },
      { id: 'y2', game_day_id: 'yesterday', game_no: 2, matchup: '', has_to: true, has_mop: false },
      { id: 'y3', game_day_id: 'yesterday', game_no: 3, matchup: '', has_to: false, has_mop: false },
      { id: 't1', game_day_id: 'today', game_no: 1, matchup: '', has_to: true, has_mop: false },
      { id: 'n1', game_day_id: 'tomorrow', game_no: 1, matchup: '', has_to: true, has_mop: false },
    ],
    assignments: [
      a('y1', 'timer', 'm1', 'm2'),
      a('y1', 'mop', 'm3'),
      a('y1', 'mop', null),
      a('y2', 'timer', 'm4'),
      a('t1', 'timer', 'm5'),
      a('n1', 'timer', 'm6'),
    ],
    // y2 は手入力済み
    records: [{ game_id: 'y2', role_id: 'timer', member_id: 'm9', position: 'main', status: 'done', memo: null }],
    // m3 は昨日不参加
    attendances: [{ game_day_id: 'yesterday', member_id: 'm3', attending: false }],
  };
}

const at = (jstTime: string) => new Date(`2026-12-14T${jstTime}:00+09:00`);

describe('autoCompleteRecords', () => {
  it('21時前は前日までの未入力の試合だけ。担当・付き添いを実施、不参加の子は未実施', () => {
    const rows = autoCompleteRecords(fixture(), at('20:59'));
    expect(rows.map((r) => [r.game_id, r.member_id, r.position, r.status])).toEqual([
      ['y1', 'm1', 'main', 'done'],
      ['y1', 'm2', 'support', 'done'],
      ['y1', 'm3', 'main', 'not_done'],
    ]);
  });
  it('21時を過ぎると今日の試合も入る。明日の試合と手入力済みの試合は入らない', () => {
    const ids = new Set(autoCompleteRecords(fixture(), at('21:00')).map((r) => r.game_id));
    expect([...ids]).toEqual(['y1', 't1']);
  });
  it('未確定のシフトは対象外', () => {
    const d = fixture();
    d.assignments = d.assignments.map((x) => ({ ...x, confirmed: false }));
    expect(autoCompleteRecords(d, at('22:00'))).toEqual([]);
  });
});
