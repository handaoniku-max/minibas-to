import { Link, useParams } from 'react-router-dom';
import LevelMark from '../components/LevelMark';
import { activeRoles, formatDate, hasSkill, makeLevelOf, seasonCounts, todayStr } from '../lib/domain';
import { LEVEL_LABEL } from '../lib/types';
import { useData } from '../state/DataContext';

export default function MemberDetail() {
  const { memberId = '' } = useParams();
  const { data } = useData();
  const m = data.members.find((x) => x.id === memberId);
  if (!m) return <p className="muted">メンバーが見つかりません。</p>;
  const roles = activeRoles(data);
  const levelOf = makeLevelOf(data);
  const c = seasonCounts(data);
  const roleName = (id: string) => data.roles.find((r) => r.id === id)?.name ?? '';
  const gameById = new Map(data.games.map((g) => [g.id, g]));
  const dayById = new Map(data.game_days.map((d) => [d.id, d]));

  const history = data.records
    .filter((r) => r.member_id === m.id)
    .map((r) => {
      const g = gameById.get(r.game_id);
      const d = g ? dayById.get(g.game_day_id) : undefined;
      return { r, g, d };
    })
    .filter((x) => x.g && x.d)
    .sort((a, b) => b.d!.date.localeCompare(a.d!.date) || b.g!.game_no - a.g!.game_no)
    .slice(0, 20);

  // 直近の予定（確定シフト）
  const today = todayStr();
  const upcoming = data.assignments
    .filter((a) => a.confirmed && (a.member_id === m.id || a.supporter_member_id === m.id))
    .map((a) => ({ a, g: gameById.get(a.game_id) }))
    .map((x) => ({ ...x, d: x.g ? dayById.get(x.g.game_day_id) : undefined }))
    .filter((x) => x.d && x.d.date >= today)
    .sort((a, b) => a.d!.date.localeCompare(b.d!.date) || a.g!.game_no - b.g!.game_no);

  return (
    <div className="stack">
      <Link to="/stats" className="back">← 集計</Link>
      <h1>
        {m.display_name} {m.grade ? <small className="muted">{m.grade}年</small> : null}
        {!m.active && <span className="tag">在籍していない</span>}
      </h1>

      <section className="card">
        <h3>係ごとのスキルと担当回数（今季）</h3>
        <table className="detail-table">
          <tbody>
            {roles.map((r) => (
              <tr key={r.id}>
                <th>{r.name}</th>
                <td>
                  {r.kind === 'to' ? (
                    <>
                      <LevelMark level={levelOf(m.id, r.id)} faded={!hasSkill(data, m.id, r.id)} />{' '}
                      <small className="muted">{hasSkill(data, m.id, r.id) ? LEVEL_LABEL[levelOf(m.id, r.id)] : '未登録'}</small>
                    </>
                  ) : (
                    <small className="muted">—</small>
                  )}
                </td>
                <td className="num">{c.byRole[m.id]?.[r.id] ?? 0}回</td>
              </tr>
            ))}
            <tr>
              <th>TO 合計</th>
              <td />
              <td className="num strong">{c.toTotal[m.id] ?? 0}回</td>
            </tr>
            <tr>
              <th>付き添い</th>
              <td />
              <td className="num">{c.support[m.id] ?? 0}回</td>
            </tr>
            <tr>
              <th>未実施</th>
              <td />
              <td className="num">{c.notDone[m.id] ?? 0}回</td>
            </tr>
          </tbody>
        </table>
      </section>

      {upcoming.length > 0 && (
        <section className="card">
          <h3>これからの担当</h3>
          <ul className="history">
            {upcoming.map(({ a, g, d }) => (
              <li key={`${a.game_id}${a.role_id}${a.slot}`}>
                <Link to={`/share/${d!.id}`}>{formatDate(d!.date)} 第{g!.game_no}試合</Link>　{roleName(a.role_id)}
                {a.supporter_member_id === m.id && '（付き添い）'}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h3>直近の担当履歴</h3>
        {history.length === 0 && <p className="muted">まだありません。</p>}
        <ul className="history">
          {history.map(({ r, g, d }) => (
            <li key={r.id ?? `${r.game_id}${r.role_id}${r.position}`} className={r.status === 'not_done' ? 'not-done' : ''}>
              {formatDate(d!.date)} 第{g!.game_no}試合　{roleName(r.role_id)}
              {r.position === 'support' && '（付き添い）'}
              {r.status === 'not_done' && <span className="tag tag-red">未実施</span>}
              {r.memo && <small className="muted">　{r.memo}</small>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
