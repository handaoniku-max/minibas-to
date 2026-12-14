import { autoCompleteRecords } from './autoComplete';
import type { Api } from './api';
import { InvalidPasswordError } from './api';
import { DEFAULT_SETTINGS, type AllData, type Level } from './types';

/**
 * デモモード（Supabase 未設定時）。データはこの端末の localStorage にだけ保存される。
 * 合言葉・更新パスワードはどちらも「demo」から始まる。名前はすべて架空。
 */

const KEY = 'to-app-demo-db-v1';

interface DemoDb extends AllData {
  password: string;
  view_password: string;
}

const uid = () => crypto.randomUUID();

function todayPlus(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function seed(): DemoDb {
  const roles = [
    { id: uid(), name: 'スコア・アロー', kind: 'to' as const, sort_order: 1, active: true },
    { id: uid(), name: 'タイマー', kind: 'to' as const, sort_order: 2, active: true },
    { id: uid(), name: '旗', kind: 'to' as const, sort_order: 3, active: true },
    { id: uid(), name: '24秒', kind: 'to' as const, sort_order: 4, active: true },
    { id: uid(), name: 'モップ', kind: 'mop' as const, sort_order: 5, active: true },
  ];
  const names = [
    'あおい', 'いつき', 'うみ', 'えま', 'おうすけ', 'かえで', 'きいろ', 'くるみ', 'けんた',
    'こはる', 'さくら', 'しおん', 'すばる', 'せな', 'そら', 'たいが', 'ちひろ',
  ];
  const members = names.map((display_name, i) => ({
    id: uid(),
    display_name,
    grade: 6 - (i % 4),
    active: true,
  }));
  const levels: Level[] = ['x', 'tri', 'ok'];
  const skills = members.flatMap((m, i) =>
    roles
      .filter((r) => r.kind === 'to')
      .map((r, j) => ({
        member_id: m.id,
        role_id: r.id,
        level: (i + j) % 4 === 0 ? ('ok' as Level) : levels[(i * 7 + j * 3) % 3],
        updated_at: new Date().toISOString(),
      })),
  );
  const day = { id: uid(), date: todayPlus(6), venue: '市民体育館（架空）' };
  const games = [
    { id: uid(), game_day_id: day.id, game_no: 1, matchup: 'Aチーム vs Bチーム', has_to: true, has_mop: true },
    { id: uid(), game_day_id: day.id, game_no: 3, matchup: 'Cチーム vs Dチーム', has_to: true, has_mop: true },
  ];
  return {
    password: 'demo',
    view_password: 'demo',
    members,
    roles,
    skills,
    game_days: [day],
    games,
    attendances: [],
    assignments: [],
    records: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

function load(): DemoDb {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as DemoDb;
    } catch {
      /* 壊れていたら作り直す */
    }
  }
  const db = seed();
  save(db);
  return db;
}

function save(db: DemoDb) {
  localStorage.setItem(KEY, JSON.stringify(db));
}

export function resetDemo() {
  localStorage.removeItem(KEY);
}

export function createDemoApi(): Api {
  const delay = () => new Promise((r) => setTimeout(r, 120));

  /** 更新系: パスワード検証 → 変更 → 保存 */
  async function mutate<T>(pw: string, fn: (db: DemoDb) => T): Promise<T> {
    await delay();
    const db = load();
    if (pw !== db.password) throw new InvalidPasswordError();
    const r = fn(db);
    save(db);
    return r;
  }

  const gamesOfDay = (db: DemoDb, dayId: string) => new Set(db.games.filter((g) => g.game_day_id === dayId).map((g) => g.id));

  return {
    demo: true,
    async checkViewPassword(pw) {
      await delay();
      const db = load();
      return pw === db.view_password || pw === db.password;
    },
    async checkUpdatePassword(pw) {
      await delay();
      return pw === load().password;
    },
    async getAll(pw) {
      await delay();
      const db = load();
      if (pw !== db.view_password && pw !== db.password) throw new InvalidPasswordError();
      // 本番では Supabase の定期実行（毎日21時）が行う自動登録を、デモでは読み込みのたびに行う
      const auto = autoCompleteRecords(db, new Date());
      if (auto.length) {
        db.records.push(...auto.map((r) => ({ ...r, id: uid() })));
        save(db);
      }
      const { password: _p, view_password: _v, ...data } = db;
      return structuredClone({
        ...data,
        members: [...data.members].sort((a, b) => a.display_name.localeCompare(b.display_name, 'ja')),
        roles: [...data.roles].sort((a, b) => a.sort_order - b.sort_order),
        game_days: [...data.game_days].sort((a, b) => a.date.localeCompare(b.date)),
        games: [...data.games].sort((a, b) => a.game_no - b.game_no),
      });
    },
    upsertMember: (pw, m) =>
      mutate(pw, (db) => {
        const name = m.display_name.trim();
        if (!name) throw new Error('表示名を入力してください');
        if (db.members.some((x) => x.display_name === name && x.id !== m.id)) throw new Error('duplicate key');
        if (m.id) {
          const t = db.members.find((x) => x.id === m.id)!;
          Object.assign(t, { display_name: name, grade: m.grade, active: m.active });
          return m.id;
        }
        const id = uid();
        db.members.push({ id, display_name: name, grade: m.grade, active: m.active });
        return id;
      }),
    setSkill: (pw, memberId, roleId, level) =>
      mutate(pw, (db) => {
        db.skills = db.skills.filter((s) => !(s.member_id === memberId && s.role_id === roleId));
        if (level) db.skills.push({ member_id: memberId, role_id: roleId, level, updated_at: new Date().toISOString() });
      }),
    importSurvey: (pw, entries) =>
      mutate(pw, (db) => {
        let count = 0;
        for (const e of entries) {
          const name = e.display_name.trim();
          if (!name) continue;
          let m = db.members.find((x) => x.display_name === name);
          if (!m) {
            m = { id: uid(), display_name: name, grade: e.grade, active: true };
            db.members.push(m);
          } else if (e.grade != null) {
            m.grade = e.grade;
          }
          for (const s of e.skills) {
            db.skills = db.skills.filter((x) => !(x.member_id === m!.id && x.role_id === s.role_id));
            db.skills.push({ member_id: m.id, role_id: s.role_id, level: s.level, updated_at: new Date().toISOString() });
          }
          count++;
        }
        return count;
      }),
    upsertRole: (pw, r) =>
      mutate(pw, (db) => {
        const name = r.name.trim();
        if (!name) throw new Error('係名を入力してください');
        if (db.roles.some((x) => x.name === name && x.id !== r.id)) throw new Error('duplicate key');
        if (r.id) {
          Object.assign(db.roles.find((x) => x.id === r.id)!, { name, kind: r.kind, active: r.active });
          return r.id;
        }
        const id = uid();
        const max = Math.max(0, ...db.roles.map((x) => x.sort_order));
        db.roles.push({ id, name, kind: r.kind, sort_order: max + 1, active: r.active });
        return id;
      }),
    reorderRoles: (pw, ids) =>
      mutate(pw, (db) => {
        ids.forEach((id, i) => {
          const r = db.roles.find((x) => x.id === id);
          if (r) r.sort_order = i + 1;
        });
      }),
    deleteRole: (pw, id) =>
      mutate(pw, (db) => {
        const used = db.records.some((x) => x.role_id === id) || db.assignments.some((x) => x.role_id === id);
        if (used) db.roles.find((x) => x.id === id)!.active = false;
        else {
          db.roles = db.roles.filter((x) => x.id !== id);
          db.skills = db.skills.filter((x) => x.role_id !== id);
        }
      }),
    upsertGameDay: (pw, d) =>
      mutate(pw, (db) => {
        if (d.id) {
          Object.assign(db.game_days.find((x) => x.id === d.id)!, { date: d.date, venue: d.venue });
          return d.id;
        }
        const id = uid();
        db.game_days.push({ id, date: d.date, venue: d.venue });
        return id;
      }),
    deleteGameDay: (pw, id) =>
      mutate(pw, (db) => {
        const gs = gamesOfDay(db, id);
        db.game_days = db.game_days.filter((x) => x.id !== id);
        db.games = db.games.filter((g) => !gs.has(g.id));
        db.assignments = db.assignments.filter((a) => !gs.has(a.game_id));
        db.records = db.records.filter((r) => !gs.has(r.game_id));
        db.attendances = db.attendances.filter((a) => a.game_day_id !== id);
      }),
    upsertGame: (pw, g) =>
      mutate(pw, (db) => {
        if (g.id) {
          Object.assign(db.games.find((x) => x.id === g.id)!, g);
          return g.id;
        }
        const id = uid();
        db.games.push({ ...g, id });
        return id;
      }),
    deleteGame: (pw, id) =>
      mutate(pw, (db) => {
        db.games = db.games.filter((g) => g.id !== id);
        db.assignments = db.assignments.filter((a) => a.game_id !== id);
        db.records = db.records.filter((r) => r.game_id !== id);
      }),
    setAttendance: (pw, dayId, memberId, attending) =>
      mutate(pw, (db) => {
        db.attendances = db.attendances.filter((a) => !(a.game_day_id === dayId && a.member_id === memberId));
        db.attendances.push({ game_day_id: dayId, member_id: memberId, attending });
      }),
    saveDayAssignments: (pw, dayId, rows) =>
      mutate(pw, (db) => {
        const gs = gamesOfDay(db, dayId);
        db.assignments = db.assignments.filter((a) => !gs.has(a.game_id));
        for (const r of rows) if (gs.has(r.game_id)) db.assignments.push({ ...r, id: uid() });
      }),
    saveRecords: (pw, games) =>
      mutate(pw, (db) => {
        const now = new Date().toISOString();
        for (const g of games) {
          db.records = db.records.filter((r) => r.game_id !== g.game_id);
          for (const row of g.rows) {
            if (!row.member_id) continue;
            db.records.push({ ...row, memo: row.memo?.trim() || null, id: uid(), game_id: g.game_id, recorded_at: now });
          }
        }
      }),
    clearRecords: (pw, gameId) =>
      mutate(pw, (db) => {
        db.records = db.records.filter((r) => r.game_id !== gameId);
      }),
    updateSettings: (pw, s) =>
      mutate(pw, (db) => {
        db.settings = { ...db.settings, ...s };
      }),
    changePassword: (current, next) =>
      mutate(current, (db) => {
        if (next.length < 4) throw new Error('パスワードは4文字以上にしてください');
        db.password = next;
      }),
    changeViewPassword: (pw, next) =>
      mutate(pw, (db) => {
        if (next.length < 4) throw new Error('合言葉は4文字以上にしてください');
        db.view_password = next;
      }),
  };
}
