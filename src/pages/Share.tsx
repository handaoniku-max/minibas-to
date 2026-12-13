import { Link, useParams } from 'react-router-dom';
import ShiftView from '../components/ShiftView';
import { formatDayTitle } from '../lib/domain';
import { useData } from '../state/DataContext';

export default function Share() {
  const { dayId } = useParams();
  const { data } = useData();
  const day = data.game_days.find((d) => d.id === dayId);
  if (!day) return <p className="muted">この試合日は見つかりません（削除された可能性があります）。</p>;
  return (
    <div className="stack">
      <h1 className="day-title">{formatDayTitle(day)} のシフト</h1>
      <ShiftView data={data} dayId={day.id} />
      <p className="muted small">「変更」の印は、確定後に入れ替わった枠です。</p>
      <Link to={`/days/${day.id}/shift`} className="btn btn-block">
        担当を入れ替える（更新者）
      </Link>
    </div>
  );
}
