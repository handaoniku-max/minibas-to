import { Link } from 'react-router-dom';
import ShiftView from '../components/ShiftView';
import { AUTO_COMPLETE_HOUR } from '../lib/autoComplete';
import { formatDate, formatDayTitle, homeDays, nextGameDay, pendingRecordGames } from '../lib/domain';
import { useData } from '../state/DataContext';

export default function Home() {
  const { data } = useData();
  // シフトが確定していて、まだ終わっていない試合がある直近3日分
  const days = homeDays(data, 3);
  const next = nextGameDay(data);
  const pending = pendingRecordGames(data);

  return (
    <div className="stack">
      {pending.length > 0 && (
        <section className="card warn-card">
          <h2>✍️ 実績が未入力の試合</h2>
          <p className="muted small">予定と違った試合だけ直してください。入力しなくても、{AUTO_COMPLETE_HOUR}時に「予定どおり完了」として自動で登録されます。</p>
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

      {days.length > 0 ? (
        days.map((day) => (
          <section key={day.id}>
            <div className="row between center">
              <p className="day-title">{formatDayTitle(day)}</p>
              <Link to={`/days/${day.id}/shift`} className="btn btn-small">
                シフト編集
              </Link>
            </div>
            <ShiftView data={data} dayId={day.id} hideRecorded />
          </section>
        ))
      ) : (
        <section>
          <h2>次の試合日</h2>
          {next ? (
            <div className="card">
              <p className="day-title">{formatDayTitle(next)}</p>
              {data.games.some((g) => g.game_day_id === next.id) ? (
                <>
                  <p className="muted">シフトはまだ確定していません。</p>
                  <Link to={`/days/${next.id}/shift`} className="btn btn-primary btn-block">
                    シフトを作る
                  </Link>
                </>
              ) : (
                <>
                  <p className="muted">この日の試合がまだ登録されていません。</p>
                  <Link to={`/days/${next.id}`} className="btn btn-primary btn-block">
                    試合を登録
                  </Link>
                </>
              )}
            </div>
          ) : (
            <div className="card">
              <p className="muted">予定されている試合日はありません。</p>
              <Link to="/days" className="btn btn-primary btn-block">
                試合日を登録する
              </Link>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
