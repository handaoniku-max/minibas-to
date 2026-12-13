import type { Level } from './types';

/**
 * 自動割り当て（SPEC 6章）。純粋関数。
 * 完璧な最適化ではなく「均等に近い案」を出し、人が手直しする前提。
 */

export interface AssignSettings {
  ok_min: number;
  ok_max: number;
  other_min: number;
  other_max: number;
  daily_limit: number;
  mop_count: number;
  weight_total: number;
  weight_role: number;
}

/** 今季の確定済み実績（実施）から数えた回数 */
export interface SeasonCounts {
  /** TO（担当）総回数 */
  toTotal: Record<string, number>;
  /** member → role → 担当回数 */
  byRole: Record<string, Record<string, number>>;
  /** モップ回数 */
  mop: Record<string, number>;
  /** 付き添い回数 */
  support: Record<string, number>;
}

export interface AssignGame {
  id: string;
  has_to: boolean;
  has_mop: boolean;
}

export interface AssignInput {
  /** 試合番号順 */
  games: AssignGame[];
  /** その日の参加者 */
  attendees: string[];
  /** TO の係（表示順） */
  toRoleIds: string[];
  mopRoleId: string | null;
  levelOf: (memberId: string, roleId: string) => Level;
  counts: SeasonCounts;
  settings: AssignSettings;
  rng?: () => number;
}

export interface PlannedSlot {
  game_id: string;
  role_id: string;
  slot: number;
  member_id: string | null;
  supporter_member_id: string | null;
}

export interface AssignWarning {
  game_id: string;
  role_id?: string;
  message: string;
}

export interface AssignResult {
  slots: PlannedSlot[];
  warnings: AssignWarning[];
}

const n = (v: number | undefined) => v ?? 0;

function inc(map: Record<string, number>, key: string, by = 1) {
  map[key] = n(map[key]) + by;
}

/** 付き添いが必要か（その係が○なら不要） */
export function needsSupport(level: Level): boolean {
  return level !== 'ok';
}

/**
 * 付き添い候補を選ぶ: その係が○の子で、その試合で担当（TO・モップ・他の付き添い）が無い子。
 * 付き添い回数が少ない順。見つからなければ null（大人を手入力）。
 */
export function pickSupporter(
  roleId: string,
  candidates: string[],
  busyInGame: Set<string>,
  levelOf: (m: string, r: string) => Level,
  supportCount: (m: string) => number,
  rand: (m: string) => number,
): string | null {
  const pool = candidates.filter((m) => !busyInGame.has(m) && levelOf(m, roleId) === 'ok');
  if (pool.length === 0) return null;
  pool.sort((a, b) => supportCount(a) - supportCount(b) || rand(a) - rand(b));
  return pool[0];
}

export function autoAssign(input: AssignInput): AssignResult {
  const { games, attendees, toRoleIds, mopRoleId, levelOf, counts, settings } = input;
  const rng = input.rng ?? Math.random;
  const slots: PlannedSlot[] = [];
  const warnings: AssignWarning[] = [];

  // その日の中で増えた回数（前の試合で入った子が後ろの試合で後回しになる）
  const dayTo: Record<string, number> = {};
  const dayRole: Record<string, Record<string, number>> = {};
  const dayMop: Record<string, number> = {};
  const daySupport: Record<string, number> = {};

  const roleCount = (m: string, r: string) => n(counts.byRole[m]?.[r]) + n(dayRole[m]?.[r]);
  const toTotal = (m: string) => n(counts.toTotal[m]) + n(dayTo[m]);
  const score = (m: string, r: string) =>
    settings.weight_total * toTotal(m) + settings.weight_role * roleCount(m, r);

  for (const game of games) {
    const randKey: Record<string, number> = {};
    for (const m of attendees) randKey[m] = rng();
    const rand = (m: string) => randKey[m] ?? 0;

    const busy = new Set<string>(); // この試合で担当がある子
    const mains: Record<string, string | null> = {};

    if (game.has_to && toRoleIds.length > 0) {
      const eligible = attendees.filter((m) => n(dayTo[m]) < settings.daily_limit);
      // 1試合の TO は最大でも数枠なので、組み合わせ枠を守る組を全探索（枝刈りあり）し、
      // 「重み付き回数」の合計が最小の組を選ぶ。→ 今季の回数が少ない子から入り、
      // 同点ならその係の経験が少ない子、それでも同点ならランダム。
      const BIG = 1e9; // 空き枠・組み合わせ不足のペナルティ
      const slotCost = (m: string, r: string) => score(m, r) + rand(m) * 0.1;
      // 係ごと・区分（○ / △×）ごとに安い順の上位 K 人だけを候補にする。
      // 他の係で使われるのは高々 K-1 人なので、最適解はこの中に必ずある（交換論法）。
      const K = toRoleIds.length;
      const candByRole = toRoleIds.map((r) => {
        const sorted = [...eligible].sort((a, b) => slotCost(a, r) - slotCost(b, r));
        const oks = sorted.filter((m) => levelOf(m, r) === 'ok').slice(0, K);
        const others = sorted.filter((m) => levelOf(m, r) !== 'ok').slice(0, K);
        return [...oks, ...others].sort((a, b) => slotCost(a, r) - slotCost(b, r));
      });
      // 下限: 残りの係それぞれの最安コスト（重複を無視）の合計
      const minRest: number[] = new Array(K + 1).fill(0);
      for (let i = K - 1; i >= 0; i--) {
        const c = candByRole[i][0];
        minRest[i] = minRest[i + 1] + (c ? slotCost(c, toRoleIds[i]) : BIG);
      }
      let bestCost = Infinity;
      let best: (string | null)[] = toRoleIds.map(() => null);
      const pick: (string | null)[] = [];
      const used = new Set<string>();
      const dfs = (i: number, cost: number, ok: number, other: number) => {
        if (cost + minRest[i] >= bestCost) return;
        if (i === toRoleIds.length) {
          const total =
            cost +
            Math.max(0, settings.ok_min - ok) * BIG +
            Math.max(0, settings.other_min - other) * BIG;
          if (total < bestCost) {
            bestCost = total;
            best = [...pick];
          }
          return;
        }
        const r = toRoleIds[i];
        for (const m of candByRole[i]) {
          if (used.has(m)) continue;
          const isOk = levelOf(m, r) === 'ok';
          if (isOk ? ok >= settings.ok_max : other >= settings.other_max) continue;
          used.add(m);
          pick[i] = m;
          dfs(i + 1, cost + slotCost(m, r), ok + (isOk ? 1 : 0), other + (isOk ? 0 : 1));
          used.delete(m);
        }
        pick[i] = null;
        dfs(i + 1, cost + BIG, ok, other);
      };
      dfs(0, 0, 0, 0);

      let okFilled = 0;
      toRoleIds.forEach((r, i) => {
        const m = best[i];
        if (m) {
          mains[r] = m;
          busy.add(m);
          if (levelOf(m, r) === 'ok') okFilled++;
        }
      });

      for (const r of toRoleIds) {
        if (!(r in mains)) {
          mains[r] = null;
          warnings.push({ game_id: game.id, role_id: r, message: '条件を満たす子がいないため空き' });
        }
      }
      if (okFilled < settings.ok_min) {
        warnings.push({ game_id: game.id, message: `○の子が${settings.ok_min}人そろいません` });
      }

      // 3) 付き添い: △・×の子が入った係に、その試合で担当の無い「その係が○の子」
      const supporters: Record<string, string | null> = {};
      for (const r of toRoleIds) {
        const m = mains[r];
        if (!m || !needsSupport(levelOf(m, r))) {
          supporters[r] = null;
          continue;
        }
        const s = pickSupporter(
          r,
          attendees,
          busy,
          levelOf,
          (x) => n(counts.support[x]) + n(daySupport[x]),
          rand,
        );
        supporters[r] = s;
        if (s) {
          busy.add(s);
          inc(daySupport, s);
        } else {
          warnings.push({ game_id: game.id, role_id: r, message: '付き添いできる○の子がいません（大人を入力）' });
        }
      }

      for (const r of toRoleIds) {
        const m = mains[r];
        if (m) {
          inc(dayTo, m);
          dayRole[m] ??= {};
          inc(dayRole[m], r);
        }
        slots.push({ game_id: game.id, role_id: r, slot: 0, member_id: m, supporter_member_id: supporters[r] });
      }
    }

    // 4) モップ: 回数が少ない子から。TO・付き添いの子は外す（足りなければ TO 担当と兼務）
    if (game.has_mop && mopRoleId && settings.mop_count > 0) {
      const mopScore = (m: string) => n(counts.mop[m]) + n(dayMop[m]);
      const sortMop = (a: string, b: string) => mopScore(a) - mopScore(b) || rand(a) - rand(b);
      const toMains = new Set(Object.values(mains).filter((m): m is string => !!m));
      const free = attendees.filter((m) => !busy.has(m)).sort(sortMop);
      const shared = attendees.filter((m) => toMains.has(m)).sort(sortMop);
      const picked = [...free, ...shared].slice(0, settings.mop_count);
      for (let i = 0; i < settings.mop_count; i++) {
        const m = picked[i] ?? null;
        if (m) inc(dayMop, m);
        slots.push({ game_id: game.id, role_id: mopRoleId, slot: i, member_id: m, supporter_member_id: null });
      }
      if (picked.length < settings.mop_count) {
        warnings.push({ game_id: game.id, role_id: mopRoleId, message: 'モップの人数が足りません' });
      }
    }
  }

  return { slots, warnings };
}
