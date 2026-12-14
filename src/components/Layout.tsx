import { useEffect, useRef } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { GUIDE_URL } from '../lib/handbook';
import { useData } from '../state/DataContext';

const NAV: { to?: string; href?: string; label: string; icon: string; end?: boolean }[] = [
  { to: '/', label: 'ホーム', icon: '🏠', end: true },
  { to: '/days', label: '試合・シフト', icon: '📅' },
  { to: '/stats', label: '集計', icon: '📊' },
  { to: '/members', label: 'メンバー', icon: '👥' },
  // TOかんたんガイドはアプリの外の1枚のページ（合言葉なしで開ける）
  { href: GUIDE_URL, label: 'ガイド', icon: '🔰' },
  { to: '/settings', label: '設定', icon: '⚙️' },
];

export default function Layout() {
  const { isUpdater, logoutUpdater, reload } = useData();
  const { pathname } = useLocation();
  const first = useRef(true);

  // 画面を移るたびに DB から読み直す（最初の表示は DataProvider が読み込み済み）
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    reload();
  }, [pathname, reload]);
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
        {NAV.map((n) =>
          n.href ? (
            <a key={n.href} href={n.href}>
              <span className="icon">{n.icon}</span>
              <span>{n.label}</span>
            </a>
          ) : (
            <NavLink key={n.to} to={n.to!} end={n.end} className={({ isActive }) => (isActive ? 'active' : '')}>
              <span className="icon">{n.icon}</span>
              <span>{n.label}</span>
            </NavLink>
          ),
        )}
      </nav>
    </div>
  );
}

