import { NavLink, Outlet } from 'react-router-dom';
import { api } from '../lib/api';
import { useData } from '../state/DataContext';

const NAV = [
  { to: '/', label: 'ホーム', icon: '🏠', end: true },
  { to: '/days', label: '試合・シフト', icon: '📅' },
  { to: '/stats', label: '集計', icon: '📊' },
  { to: '/members', label: 'メンバー', icon: '👥' },
  { to: '/settings', label: '設定', icon: '⚙️' },
];

export default function Layout() {
  const { isUpdater, logoutUpdater } = useData();
  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">TO当番</span>
        {api.demo && <span className="demo-badge">デモ</span>}
        <span className="grow" />
        {isUpdater && (
          <button className="chip" onClick={logoutUpdater} title="更新モードを終了">
            🔓 更新中
          </button>
        )}
      </header>
      <main className="content">
        <Outlet />
      </main>
      <nav className="bottomnav">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? 'active' : '')}>
            <span className="icon">{n.icon}</span>
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
