import { Link } from 'react-router-dom';
import { activeMembers, activeRoles, formatDate, makeLevelOf, seasonCounts } from '../lib/domain';
import { useData } from '../state/DataContext';

export default function Stats() {
  const { data } = useData();
  const members = activeMembers(data);
  const roles = activeRoles(data);
  const toRoles = roles.filter((r) => r.kind === 'to');
  const mop = roles.find((r) => r.kind === 'mop');
  const c = seasonCounts(data);
  const levelOf = makeLevelOf(data);

  const toTotals = members.map((m) => c.toTotal[m.id] ?? 0);
  const minTo = Math.min(...toTotals, Infinity);
  const maxTo = Math.max(...toTotals, -Infinity);
  const mopTotals = members.map((m) => c.mop[m.id] ?? 0);
  const minMop = Math.min(...mopTotals, Infinity);
  const maxMop = Math.max(...mopTotals, -Infinity);
  const low = (v: number, min: number, max: number) => max > min && v === min;

  return (
    <div className="stack">
      <h1>集計</h1>
      <p className="muted small">
        今季（{formatDate(data.settings.season_start)}〜）の実施回数。<span className="low-sample">色付き</span>は回数が少ない子。名前をタップで個人画面。
      </p>

      <section className="card">
        <h3>係ごとの○の人数</h3>
        <div className="ok-counts">
          {toRoles.map((r) => (
            <div key={r.id} className="ok-count">
              <span className="small">{r.name}</span>
              <strong>{members.filter((m) => levelOf(m.id, r.id) === 'ok').length}人</strong>
            </div>
          ))}
        </div>
      </section>

      <div className="table-wrap">
        <table className="stats-table">
          <thead>
            <tr>
              <th className="sticky">名前</th>
              {toRoles.map((r) => (
                <th key={r.id}>{r.name}</th>
              ))}
              <th>TO計</th>
              <th>付き添い</th>
              {mop && <th>{mop.name}</th>}
              <th>未実施</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => {
              const to = c.toTotal[m.id] ?? 0;
              const mp = c.mop[m.id] ?? 0;
              return (
                <tr key={m.id}>
                  <th className="sticky">
                    <Link to={`/stats/${m.id}`}>{m.display_name}</Link>
                  </th>
                  {toRoles.map((r) => (
                    <td key={r.id}>{c.byRole[m.id]?.[r.id] ?? 0}</td>
                  ))}
                  <td className={`strong ${low(to, minTo, maxTo) ? 'low' : ''}`}>{to}</td>
                  <td>{c.support[m.id] ?? 0}</td>
                  {mop && <td className={low(mp, minMop, maxMop) ? 'low' : ''}>{mp}</td>}
                  <td className={(c.notDone[m.id] ?? 0) > 0 ? 'nd' : ''}>{c.notDone[m.id] ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {members.length === 0 && <p className="muted">メンバーが登録されていません。</p>}
    </div>
  );
}
