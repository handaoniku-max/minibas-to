import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { activeMembers, formatDayTitle, gamesOfDay, isAttending } from '../lib/domain';
import type { Game } from '../lib/types';
import { useData } from '../state/DataContext';

export default function DayDetail() {
  const { dayId = '' } = useParams();
  const { data, update, patch, reload } = useData();
  const nav = useNavigate();
  const day = data.game_days.find((d) => d.id === dayId);
  const [date, setDate] = useState(day?.date ?? '');
  const [venue, setVenue] = useState(day?.venue ?? '');
  useEffect(() => {
    setDate(day?.date ?? '');
    setVenue(day?.venue ?? '');
  }, [day?.date, day?.venue]);

  if (!day) return <p className="muted">試合日が見つかりません。</p>;
  const games = gamesOfDay(data, day.id);
  const members = activeMembers(data);
  const attendingCount = members.filter((m) => isAttending(data, day.id, m.id)).length;

  const saveDay = () => update((pw) => api.upsertGameDay(pw, { id: day.id, date, venue }), { done: '保存しました' });
  const removeDay = async () => {
    if (!confirm(`${formatDayTitle(day)} を削除します。シフトと実績も消えます。よろしいですか？`)) return;
    const ok = await update((pw) => api.deleteGameDay(pw, day.id).then(() => true));
    if (ok) nav('/days');
  };
  const addGame = () =>
    update(
      (pw) =>
        api.upsertGame(pw, {
          id: null,
          game_day_id: day.id,
          game_no: (games.at(-1)?.game_no ?? 0) + 1,
          matchup: '',
          has_to: true,
          has_mop: true,
        }),
      { done: '試合を追加しました' },
    );

  const toggleAttend = (memberId: string) => {
    const next = !isAttending(data, day.id, memberId);
    patch((d) => ({
      ...d,
      attendances: [
        ...d.attendances.filter((a) => !(a.game_day_id === day.id && a.member_id === memberId)),
        { game_day_id: day.id, member_id: memberId, attending: next },
      ],
    }));
    // 失敗・キャンセル時はサーバーの状態に戻す
    update((pw) => api.setAttendance(pw, day.id, memberId, next).then(() => true), { reload: false }).then((ok) => {
      if (!ok) reload();
    });
  };

  return (
    <div className="stack">
      <Link to="/days" className="back">← 試合日一覧</Link>
      <h1>{formatDayTitle(day)}</h1>

      <div className="grid-2">
        <Link to={`/days/${day.id}/shift`} className="btn btn-primary">シフト編集</Link>
        <Link to={`/days/${day.id}/records`} className="btn">実績入力</Link>
      </div>

      <section className="card">
        <h3>日付・会場</h3>
        <div className="stack-s">
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <input className="input" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="会場" />
          <div className="row gap">
            <button className="btn grow" onClick={saveDay} disabled={date === day.date && venue === day.venue}>
              保存
            </button>
            <button className="btn btn-danger" onClick={removeDay}>
              削除
            </button>
          </div>
        </div>
      </section>

      <section className="card">
        <h3>試合</h3>
        {games.length === 0 && <p className="muted">まだ試合がありません。</p>}
        <div className="stack-s">
          {games.map((g) => (
            <GameEditor key={g.id} game={g} />
          ))}
        </div>
        <button className="btn btn-block" onClick={addGame}>
          ＋ 試合を追加
        </button>
      </section>

      <section className="card">
        <h3>
          参加・不参加 <small className="muted">（参加 {attendingCount} / {members.length} 人）</small>
        </h3>
        <p className="muted small">初期値は全員参加。来ない子のチェックを外してください。</p>
        <div className="attend-grid">
          {members.map((m) => {
            const on = isAttending(data, day.id, m.id);
            return (
              <button key={m.id} className={`attend ${on ? 'on' : 'off'}`} onClick={() => toggleAttend(m.id)}>
                <span className="check">{on ? '✔' : ''}</span>
                {m.display_name}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function GameEditor({ game }: { game: Game }) {
  const { update } = useData();
  const [g, setG] = useState(game);
  useEffect(() => setG(game), [game]);
  const dirty = JSON.stringify(g) !== JSON.stringify(game);
  const save = () => update((pw) => api.upsertGame(pw, g), { done: '保存しました' });
  const remove = () => {
    if (!confirm(`第${game.game_no}試合を削除します。シフトと実績も消えます。よろしいですか？`)) return;
    update((pw) => api.deleteGame(pw, game.id));
  };
  return (
    <div className="game-editor">
      <div className="row gap center">
        <label className="field-inline">
          第
          <input
            className="input input-num"
            type="number"
            min={1}
            value={g.game_no}
            onChange={(e) => setG({ ...g, game_no: Number(e.target.value) })}
          />
          試合
        </label>
        <input
          className="input grow"
          value={g.matchup}
          onChange={(e) => setG({ ...g, matchup: e.target.value })}
          placeholder="対戦カード"
        />
      </div>
      <div className="row gap center wrap">
        <label className="toggle">
          <input type="checkbox" checked={g.has_to} onChange={(e) => setG({ ...g, has_to: e.target.checked })} /> TO担当あり
        </label>
        <label className="toggle">
          <input type="checkbox" checked={g.has_mop} onChange={(e) => setG({ ...g, has_mop: e.target.checked })} /> モップ担当あり
        </label>
        <span className="grow" />
        {dirty && (
          <button className="btn btn-small btn-primary" onClick={save}>
            保存
          </button>
        )}
        <button className="btn btn-small btn-danger" onClick={remove}>
          削除
        </button>
      </div>
    </div>
  );
}
