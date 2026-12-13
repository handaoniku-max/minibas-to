import { Link } from 'react-router-dom';
import ShiftView from '../components/ShiftView';
import { formatDate, formatDayTitle, nextGameDay, pendingRecordGames } from '../lib/domain';
import { useData } from '../state/DataContext';

export default function Home() {
  const { data } = useData();
  const next = nextGameDay(data);
  const pending = pendingRecordGames(data);

  return (
    <div className="stack">
      {pending.length > 0 && (
        <section className="card warn-card">
          <h2>✍️ 実績が未入力の試合</h2>
          <ul className="link-list">
            {pending.map(({ day, games }) => (
              <li key={day.id}>
                <Link to={`/days/${day.id}/records`} className="btn btn-block">
                  {formatDate(day.date)}　{games.map((g) => `第${g.game_no}試合`).join('・')}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>次の試合日</h2>
        {next ? (
          <>
            <div className="row between center">
              <p className="day-title">{formatDayTitle(next)}</p>
              <Link to={`/days/${next.id}/shift`} className="btn btn-small">
                シフト編集
              </Link>
            </div>
            <ShiftView data={data} dayId={next.id} />
          </>
        ) : (
          <div className="card">
            <p className="muted">予定されている試合日はありません。</p>
            <Link to="/days" className="btn btn-primary btn-block">
              試合日を登録する
            </Link>
          </div>
        )}
      </section>

      {next && data.games.filter((g) => g.game_day_id === next.id).length === 0 && (
        <p className="muted">この日の試合がまだ登録されていません。{' '}
          <Link to={`/days/${next.id}`}>試合を登録</Link>
        </p>
      )}
    </div>
  );
}
