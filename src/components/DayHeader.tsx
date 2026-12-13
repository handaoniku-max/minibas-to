import { Link, NavLink } from 'react-router-dom';
import { formatDayTitle } from '../lib/domain';
import type { GameDay } from '../lib/types';

/** 試合日の3画面（試合・参加／シフト／実績）に共通の見出しとタブ。開いている画面のタブだけ色が付く */
export default function DayHeader({ day }: { day: GameDay }) {
  const base = `/days/${day.id}`;
  const cls = ({ isActive }: { isActive: boolean }) => (isActive ? 'on' : '');
  return (
    <div className="day-header">
      <Link to="/days" className="back">← 試合日一覧</Link>
      <h1>{formatDayTitle(day)}</h1>
      <nav className="day-tabs">
        <NavLink to={base} end className={cls}>
          試合・参加
        </NavLink>
        <NavLink to={`${base}/shift`} className={cls}>
          シフト
        </NavLink>
        <NavLink to={`${base}/records`} className={cls}>
          実績
        </NavLink>
      </nav>
    </div>
  );
}
