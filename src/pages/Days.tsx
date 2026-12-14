import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import VenueOptions from '../components/VenueOptions';
import { formatDayTitle, gamesOfDay, isDayConfirmed, recordsOfGame, todayStr } from '../lib/domain';
import { useData } from '../state/DataContext';

export default function Days() {
  const { data, update } = useData();
  const nav = useNavigate();
  const [date, setDate] = useState(todayStr());
  const [venue, setVenue] = useState('');
  const today = todayStr();
  const days = [...data.game_days].sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = days.filter((d) => d.date >= today);
  const past = days.filter((d) => d.date < today).reverse();

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = await update((pw) => api.upsertGameDay(pw, { id: null, date, venue }), { done: '試合日を登録しました' });
    if (id) nav(`/days/${id}`);
  };

  const status = (dayId: string) => {
    const games = gamesOfDay(data, dayId);
    if (games.length === 0) return <span className="tag">試合未登録</span>;
    if (!isDayConfirmed(data, dayId)) return <span className="tag">シフト未確定</span>;
    const recorded = games.every((g) => (!g.has_to && !g.has_mop) || recordsOfGame(data, g.id).length > 0);
    return recorded ? <span className="tag tag-ok">実績入力済み</span> : <span className="tag tag-blue">シフト確定</span>;
  };

  const DayItem = ({ id }: { id: string }) => {
    const d = data.game_days.find((x) => x.id === id)!;
    return (
      <li>
        <Link to={`/days/${d.id}`} className="list-item">
          <span>
            {formatDayTitle(d)}
            <small className="muted"> {gamesOfDay(data, d.id).length}試合</small>
          </span>
          {status(d.id)}
        </Link>
      </li>
    );
  };

  return (
    <div className="stack">
      <h1>試合日</h1>
      <section>
        <h3>これからの試合日</h3>
        {upcoming.length ? <ul className="plain-list">{upcoming.map((d) => <DayItem key={d.id} id={d.id} />)}</ul> : <p className="muted">ありません</p>}
      </section>
      <section className="card">
        <h3>試合日を追加</h3>
        <form className="stack-s" onSubmit={add}>
          <label className="field">
            日付
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className="field">
            会場
            <input className="input" list="venue-options" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="選ぶか入力" />
            <VenueOptions />
          </label>
          <button className="btn btn-primary btn-block">追加</button>
        </form>
      </section>
      {past.length > 0 && (
        <section>
          <h3>過去の試合日</h3>
          <ul className="plain-list">{past.map((d) => <DayItem key={d.id} id={d.id} />)}</ul>
        </section>
      )}
    </div>
  );
}
