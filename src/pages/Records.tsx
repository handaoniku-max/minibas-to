import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import DayHeader from '../components/DayHeader';
import { api, type RecordsForGame } from '../lib/api';
import { AUTO_COMPLETE_HOUR } from '../lib/autoComplete';
import {
  activeMembers,
  buildSlots,
  gameLabel,
  gamesOfDay,
  isDayConfirmed,
  memberName,
  recordsOfGame,
  type Slot,
} from '../lib/domain';
import type { AllData, Game, Position, RecordStatus } from '../lib/types';
import { useData } from '../state/DataContext';

interface Row {
  key: string;
  role_id: string;
  position: Position;
  member_id: string | null;
  status: RecordStatus;
  /** 予定（確定シフト）の担当者。差分表示用 */
  planned: string | null;
  /** 大人の付き添い（記録はしない。表示のみ） */
  adult?: string | null;
}

/** 確定シフトから実績の行を作る（TO・付き添い・モップ） */
function rowsFromPlan(slots: Slot[]): Row[] {
  const rows: Row[] = [];
  for (const s of slots) {
    rows.push({ key: `${s.key}:main`, role_id: s.role_id, position: 'main', member_id: s.member_id, status: 'done', planned: s.member_id, adult: s.supporter_name });
    if (s.supporter_member_id) {
      rows.push({
        key: `${s.key}:support`,
        role_id: s.role_id,
        position: 'support',
        member_id: s.supporter_member_id,
        status: 'done',
        planned: s.supporter_member_id,
      });
    }
  }
  return rows;
}

function rowsFromRecords(data: AllData, game: Game, plan: Row[]): Row[] {
  const recs = recordsOfGame(data, game.id);
  // 予定の行に実績を当てはめ、余った実績は末尾に足す
  const used = new Set<number>();
  const out = plan.map((p) => {
    const idx = recs.findIndex((r, i) => !used.has(i) && r.role_id === p.role_id && r.position === p.position && r.member_id === p.planned);
    const j = idx >= 0 ? idx : recs.findIndex((r, i) => !used.has(i) && r.role_id === p.role_id && r.position === p.position);
    if (j < 0) return { ...p, member_id: null, status: 'not_done' as RecordStatus };
    used.add(j);
    return { ...p, member_id: recs[j].member_id, status: recs[j].status };
  });
  recs.forEach((r, i) => {
    if (!used.has(i))
      out.push({ key: `extra:${r.id ?? i}`, role_id: r.role_id, position: r.position, member_id: r.member_id, status: r.status, planned: null });
  });
  return out;
}

export default function Records() {
  const { dayId = '' } = useParams();
  const { data, update } = useData();
  const day = data.game_days.find((d) => d.id === dayId);
  const games = day ? gamesOfDay(data, day.id).filter((g) => g.has_to || g.has_mop) : [];
  const slots = useMemo(() => (day ? buildSlots(data, day.id) : []), [data, day]);
  const plans = useMemo(() => {
    const m: Record<string, Row[]> = {};
    for (const g of games) m[g.id] = rowsFromPlan(slots.filter((s) => s.game_id === g.id));
    return m;
  }, [slots, games.map((g) => g.id).join()]);

  // 実績未入力の試合の編集中の状態
  const [edits, setEdits] = useState<Record<string, Row[]>>({});
  const [memos, setMemos] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<Record<string, boolean>>({});

  if (!day) return <p className="muted">試合日が見つかりません。</p>;
  const confirmed = isDayConfirmed(data, day.id);

  const recorded = (g: Game) => recordsOfGame(data, g.id).length > 0;
  const rowsOf = (g: Game): Row[] =>
    edits[g.id] ?? (recorded(g) ? rowsFromRecords(data, g, plans[g.id]) : plans[g.id]);
  const memoOf = (g: Game) => memos[g.id] ?? recordsOfGame(data, g.id).find((r) => r.memo)?.memo ?? '';
  const touched = (g: Game) => !!edits[g.id] && rowsOf(g).some((r) => r.member_id !== r.planned || r.status !== 'done');

  const payload = (g: Game): RecordsForGame => {
    const memo = memoOf(g).trim() || null;
    return {
      game_id: g.id,
      rows: rowsOf(g)
        .filter((r) => r.member_id)
        .map((r) => ({ role_id: r.role_id, member_id: r.member_id!, position: r.position, status: r.status, memo })),
    };
  };

  const clearLocal = (ids: string[]) => {
    setEdits((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !ids.includes(k))));
    setMemos((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !ids.includes(k))));
    setEditing((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !ids.includes(k))));
  };

  const saveGames = async (gs: Game[], done: string) => {
    const ok = await update((pw) => api.saveRecords(pw, gs.map(payload)).then(() => true), { done });
    if (ok) clearLocal(gs.map((g) => g.id));
  };

  const setRow = (g: Game, key: string, changes: Partial<Row>) => {
    setEdits((e) => ({ ...e, [g.id]: rowsOf(g).map((r) => (r.key === key ? { ...r, ...changes } : r)) }));
  };

  const pendingGames = games.filter((g) => !recorded(g));
  const members = activeMembers(data);
  const roleName = (id: string) => data.roles.find((r) => r.id === id)?.name ?? '';

  return (
    <div className="stack">
      <DayHeader day={day} />
      {!confirmed && <p className="card warn-card small">この日のシフトはまだ確定していません。<Link to={`/days/${day.id}/shift`}>シフト編集へ</Link></p>}
      {confirmed && pendingGames.length > 0 && (
        <p className="muted small">
          入力しなくても、試合の日の{AUTO_COMPLETE_HOUR}時に「予定どおり完了」として自動で登録されます。予定と違った試合だけ、それまでに直してください（自動登録のあとも「修正する」から直せます）。
        </p>
      )}

      {pendingGames.length > 1 && (
        <button className="btn btn-primary btn-block btn-big" onClick={() => saveGames(pendingGames, `${pendingGames.length}試合の実績を確定しました`)}>
          ✔ 未入力の{pendingGames.length}試合をまとめて完了
        </button>
      )}

      {games.map((g) => {
        const isRec = recorded(g);
        const isEdit = !isRec || editing[g.id];
        const rows = rowsOf(g);
        return (
          <section key={g.id} className={`card ${isRec ? 'card-done' : ''}`}>
            <div className="row between center">
              <h3>{gameLabel(g)}</h3>
              {isRec && <span className="tag tag-ok">入力済み</span>}
            </div>

            {!isEdit ? (
              <>
                <ul className="record-list">
                  {rows.filter((r) => r.member_id).map((r) => (
                    <li key={r.key} className={r.status === 'not_done' ? 'not-done' : ''}>
                      <span className="rl-role">
                        {roleName(r.role_id)}
                        {r.position === 'support' && '（付き添い）'}
                      </span>
                      <span>{memberName(data, r.member_id)}</span>
                      {r.status === 'not_done' && <span className="tag tag-red">未実施</span>}
                    </li>
                  ))}
                </ul>
                {memoOf(g) && <p className="small muted">メモ：{memoOf(g)}</p>}
                <button className="btn btn-block" onClick={() => setEditing((e) => ({ ...e, [g.id]: true }))}>
                  修正する
                </button>
              </>
            ) : (
              <>
                {rows.length === 0 && <p className="muted">シフトがありません。</p>}
                <ul className="record-edit">
                  {rows.map((r) => {
                    const changed = r.member_id !== r.planned || r.status !== 'done';
                    return (
                      <li key={r.key} className={changed ? 'changed' : ''}>
                        <div className="re-role">
                          {roleName(r.role_id)}
                          {r.position === 'support' && <small>（付き添い）</small>}
                          {r.adult && <small className="muted"> 付き添い：{r.adult}（大人）</small>}
                        </div>
                        <div className="row gap">
                          <select
                            className="input grow"
                            value={r.member_id ?? ''}
                            onChange={(e) => setRow(g, r.key, { member_id: e.target.value || null })}
                          >
                            <option value="">（空き）</option>
                            {members.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.display_name}
                                {m.id === r.planned ? '（予定）' : ''}
                              </option>
                            ))}
                          </select>
                          <button
                            className={`btn btn-small ${r.status === 'done' ? 'btn-ok' : 'btn-danger'}`}
                            onClick={() => setRow(g, r.key, { status: r.status === 'done' ? 'not_done' : 'done' })}
                          >
                            {r.status === 'done' ? '実施' : '未実施'}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <input
                  className="input"
                  value={memoOf(g)}
                  onChange={(e) => setMemos((m) => ({ ...m, [g.id]: e.target.value }))}
                  placeholder="一言メモ（任意）"
                />
                <button
                  className="btn btn-primary btn-block btn-big"
                  onClick={() => saveGames([g], `${gameLabel(g)}の実績を確定しました`)}
                  disabled={rows.length === 0}
                >
                  {touched(g) || isRec ? '✔ この内容で確定' : '✔ 予定どおり完了'}
                </button>
                {isRec && (
                  <div className="row gap">
                    <button className="btn grow" onClick={() => clearLocal([g.id])}>
                      やめる
                    </button>
                    <button
                      className="btn btn-danger"
                      onClick={async () => {
                        if (!confirm('この試合の実績を消して、未入力に戻します。よろしいですか？')) return;
                        const ok = await update((pw) => api.clearRecords(pw, g.id).then(() => true), { done: '未入力に戻しました' });
                        if (ok) clearLocal([g.id]);
                      }}
                    >
                      未入力に戻す
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        );
      })}
      {games.length === 0 && <p className="muted">当番のある試合がありません。</p>}
    </div>
  );
}
