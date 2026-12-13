import { describe, expect, it } from 'vitest';
import { autoAssign, type AssignSettings, type SeasonCounts } from './autoAssign';
import type { Level } from './types';

const ROLES = ['score', 'timer', 'flag', 'shot'];
const MOP = 'mop';
const SETTINGS: AssignSettings = {
  ok_min: 1,
  ok_max: 2,
  other_min: 2,
  other_max: 3,
  daily_limit: 2,
  mop_count: 4,
  weight_total: 10,
  weight_role: 1,
};

/** 再現性のある乱数 */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** 架空の17人。各係に○の子が数人ずつ、誰もがどこかの係は○ */
function makeTeam(count: number, seed: number) {
  const rng = seeded(seed);
  const members = Array.from({ length: count }, (_, i) => `m${i + 1}`);
  const skills: Record<string, Record<string, Level>> = {};
  members.forEach((m, i) => {
    skills[m] = {};
    for (const r of ROLES) {
      const x = rng();
      skills[m][r] = x < 0.25 ? 'ok' : x < 0.6 ? 'tri' : 'x';
    }
    skills[m][ROLES[i % ROLES.length]] = 'ok';
  });
  return { members, levelOf: (m: string, r: string): Level => skills[m]?.[r] ?? 'x' };
}

function emptyCounts(): SeasonCounts {
  return { toTotal: {}, byRole: {}, mop: {}, support: {} };
}

/** 割り当てどおり実施したとして回数を足す */
function applyAsDone(counts: SeasonCounts, slots: ReturnType<typeof autoAssign>['slots']) {
  for (const s of slots) {
    if (!s.member_id) continue;
    if (s.role_id === MOP) {
      counts.mop[s.member_id] = (counts.mop[s.member_id] ?? 0) + 1;
      continue;
    }
    counts.toTotal[s.member_id] = (counts.toTotal[s.member_id] ?? 0) + 1;
    counts.byRole[s.member_id] ??= {};
    counts.byRole[s.member_id][s.role_id] = (counts.byRole[s.member_id][s.role_id] ?? 0) + 1;
    if (s.supporter_member_id) {
      counts.support[s.supporter_member_id] = (counts.support[s.supporter_member_id] ?? 0) + 1;
    }
  }
}

const games = (day: number, k: number) =>
  Array.from({ length: k }, (_, i) => ({ id: `d${day}g${i + 1}`, has_to: true, has_mop: true }));

describe('autoAssign', () => {
  it('参加者17人・TO4係で繰り返しても TO 回数の差が1以内', () => {
    for (const seed of [1, 2, 3, 42, 99]) {
      const { members, levelOf } = makeTeam(17, seed);
      const counts = emptyCounts();
      const rng = seeded(seed * 7);
      for (let day = 0; day < 30; day++) {
        const gamesPerDay = 1 + (day % 3); // 1〜3試合
        const { slots } = autoAssign({
          games: games(day, gamesPerDay),
          attendees: members,
          toRoleIds: ROLES,
          mopRoleId: MOP,
          levelOf,
          counts,
          settings: SETTINGS,
          rng,
        });
        applyAsDone(counts, slots);
        const totals = members.map((m) => counts.toTotal[m] ?? 0);
        expect(Math.max(...totals) - Math.min(...totals), `seed=${seed} day=${day}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('休んだ子は次に来た日に優先して入る', () => {
    const { members, levelOf } = makeTeam(17, 5);
    const counts = emptyCounts();
    const rng = seeded(1);
    const absent = members[0];
    for (let day = 0; day < 6; day++) {
      const { slots } = autoAssign({
        games: games(day, 2),
        attendees: members.filter((m) => m !== absent),
        toRoleIds: ROLES,
        mopRoleId: MOP,
        levelOf,
        counts,
        settings: SETTINGS,
        rng,
      });
      applyAsDone(counts, slots);
    }
    const { slots } = autoAssign({
      games: games(99, 1),
      attendees: members,
      toRoleIds: ROLES,
      mopRoleId: MOP,
      levelOf,
      counts,
      settings: SETTINGS,
      rng,
    });
    expect(slots.filter((s) => s.role_id !== MOP).map((s) => s.member_id)).toContain(absent);
  });

  it('各試合の組に○の子が設定どおり入り、△・×の枠には付き添いが付く', () => {
    const { members, levelOf } = makeTeam(17, 11);
    const counts = emptyCounts();
    const rng = seeded(3);
    for (let day = 0; day < 20; day++) {
      const { slots } = autoAssign({
        games: games(day, 3),
        attendees: members,
        toRoleIds: ROLES,
        mopRoleId: MOP,
        levelOf,
        counts,
        settings: SETTINGS,
        rng,
      });
      for (const g of games(day, 3)) {
        const to = slots.filter((s) => s.game_id === g.id && s.role_id !== MOP);
        const mop = slots.filter((s) => s.game_id === g.id && s.role_id === MOP);
        expect(to).toHaveLength(4);
        expect(to.every((s) => s.member_id)).toBe(true);
        const okCount = to.filter((s) => levelOf(s.member_id!, s.role_id) === 'ok').length;
        expect(okCount).toBeGreaterThanOrEqual(SETTINGS.ok_min);
        expect(okCount).toBeLessThanOrEqual(SETTINGS.ok_max);
        expect(4 - okCount).toBeGreaterThanOrEqual(SETTINGS.other_min);

        const mains = new Set(to.map((s) => s.member_id));
        expect(mains.size).toBe(4); // 1人1係
        const mopMembers = new Set(mop.map((s) => s.member_id));
        for (const s of to) {
          if (levelOf(s.member_id!, s.role_id) === 'ok') {
            expect(s.supporter_member_id).toBeNull();
          } else {
            const sup = s.supporter_member_id!;
            expect(sup).toBeTruthy();
            expect(levelOf(sup, s.role_id)).toBe('ok');
            // 担当がある子は付き添い不可
            expect(mains.has(sup)).toBe(false);
            expect(mopMembers.has(sup)).toBe(false);
          }
        }
        // モップは4人、TO と重ならない（人数が足りているので）
        expect(mop.every((s) => s.member_id && !mains.has(s.member_id))).toBe(true);
        expect(mopMembers.size).toBe(4);
      }
      applyAsDone(counts, slots);
    }
  });

  it('1日の担当上限を超えない', () => {
    const { members, levelOf } = makeTeam(6, 8);
    const { slots } = autoAssign({
      games: games(0, 4),
      attendees: members,
      toRoleIds: ROLES,
      mopRoleId: null,
      levelOf,
      counts: emptyCounts(),
      settings: SETTINGS,
      rng: seeded(2),
    });
    const per: Record<string, number> = {};
    for (const s of slots) if (s.member_id) per[s.member_id] = (per[s.member_id] ?? 0) + 1;
    expect(Math.max(...Object.values(per))).toBeLessThanOrEqual(2);
  });

  it('その係が○の子がいなければ枠は空き＋警告', () => {
    const members = ['a', 'b', 'c', 'd', 'e', 'f'];
    const { slots, warnings } = autoAssign({
      games: [{ id: 'g', has_to: true, has_mop: false }],
      attendees: members,
      toRoleIds: ROLES,
      mopRoleId: MOP,
      levelOf: () => 'tri',
      counts: emptyCounts(),
      settings: SETTINGS,
      rng: seeded(1),
    });
    expect(slots.filter((s) => s.member_id === null)).toHaveLength(1);
    expect(warnings.some((w) => w.message.includes('○'))).toBe(true);
    // 付き添いもいない
    expect(slots.every((s) => s.supporter_member_id === null)).toBe(true);
  });

  it('人数が足りなければモップは TO と兼務', () => {
    const members = ['a', 'b', 'c', 'd', 'e', 'f'];
    const { slots } = autoAssign({
      games: [{ id: 'g', has_to: true, has_mop: true }],
      attendees: members,
      toRoleIds: ROLES,
      mopRoleId: MOP,
      levelOf: () => 'ok',
      counts: emptyCounts(),
      settings: { ...SETTINGS, ok_max: 4, other_min: 0 },
      rng: seeded(1),
    });
    const mop = slots.filter((s) => s.role_id === MOP);
    expect(mop.every((s) => s.member_id)).toBe(true);
  });

  it('TO なし・モップなしの試合は枠を作らない', () => {
    const { slots } = autoAssign({
      games: [{ id: 'g', has_to: false, has_mop: false }],
      attendees: ['a'],
      toRoleIds: ROLES,
      mopRoleId: MOP,
      levelOf: () => 'ok',
      counts: emptyCounts(),
      settings: SETTINGS,
    });
    expect(slots).toEqual([]);
  });
});
