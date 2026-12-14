import LevelMark from './LevelMark';
import { guideLink, handbookLink, handbookPage } from '../lib/handbook';
import {
  buildSlots,
  gameLabel,
  gamesOfDay,
  isAttending,
  isDayConfirmed,
  makeLevelOf,
  memberName,
  mopRole,
  recordsOfGame,
  toRoles,
} from '../lib/domain';
import type { AllData } from '../lib/types';

/**
 * 試合日のシフト（閲覧用）。共有画面とホームで使う。
 * hideRecorded: 実績が登録済みの試合（終わった試合）を出さない
 */
export default function ShiftView({
  data,
  dayId,
  showLearnList = true,
  hideRecorded = false,
}: {
  data: AllData;
  dayId: string;
  showLearnList?: boolean;
  hideRecorded?: boolean;
}) {
  const games = gamesOfDay(data, dayId).filter((g) => !hideRecorded || recordsOfGame(data, g.id).length === 0);
  const gameIds = new Set(games.map((g) => g.id));
  const slots = buildSlots(data, dayId).filter((s) => gameIds.has(s.game_id));
  const levelOf = makeLevelOf(data);
  const tRoles = toRoles(data);
  const mop = mopRole(data);
  const roleName = (id: string) => data.roles.find((r) => r.id === id)?.name ?? '';
  const confirmed = isDayConfirmed(data, dayId);

  if (!confirmed) {
    return <p className="muted">シフトはまだ確定していません。</p>;
  }

  // △・×の子が「この試合までに覚えること」
  const learn = new Map<string, { role: string; game: string }[]>();
  for (const s of slots) {
    if (!s.member_id || mop?.id === s.role_id) continue;
    if (levelOf(s.member_id, s.role_id) === 'ok') continue;
    const g = games.find((x) => x.id === s.game_id)!;
    const list = learn.get(s.member_id) ?? [];
    list.push({ role: roleName(s.role_id), game: `第${g.game_no}試合` });
    learn.set(s.member_id, list);
  }

  return (
    <div className="stack">
      {showLearnList && learn.size > 0 && (
        <section className="card learn-card">
          <h3>📝 この試合までに覚えること</h3>
          <ul className="learn-list">
            {[...learn.entries()].map(([m, items]) => (
              <li key={m}>
                <strong>{memberName(data, m)}</strong>：
                {items.map((it, i) => {
                  const guide = guideLink(it.role);
                  const hb = handbookLink(it.role);
                  return (
                    <span key={i} className="learn-item">
                      <span className="learn-role">
                        {it.role}
                        <small>（{it.game}）</small>
                      </span>
                      <span className="learn-guides">
                      {guide && (
                        <a className="learn-guide" href={guide} target="_blank" rel="noopener">
                          🔰簡単ガイド
                        </a>
                      )}
                      {hb && (
                        <a className="learn-guide learn-guide-official" href={hb} target="_blank" rel="noopener">
                          📖公式ガイド<small>P.{handbookPage(it.role)}</small>
                        </a>
                      )}
                      </span>
                    </span>
                  );
                })}
              </li>
            ))}
          </ul>
          <p className="muted small">
            △・×の係は、当日は付き添いがつくので安心してね。
            <br />
            <strong className="learn-must">だけど事前に「🔰簡単ガイド」だけは必ず読んで、流れをイメージしておこう。</strong>
            <br />
            「📖公式ガイド」（TOハンドブック）は全部覚えなくても大丈夫。
            <br />
            でも、一度は目を通しておこう。印刷して手元に置いておくと、当日も心強いよ。
          </p>
        </section>
      )}

      {games.map((g) => {
        const gs = slots.filter((s) => s.game_id === g.id);
        const mopSlots = gs.filter((s) => s.role_id === mop?.id);
        return (
          <section key={g.id} className="card">
            <h3>{gameLabel(g)}</h3>
            {!g.has_to && !g.has_mop && <p className="muted">当番なし</p>}
            {g.has_to && (
              <table className="shift-table">
                <tbody>
                  {tRoles.map((r) => {
                    const s = gs.find((x) => x.role_id === r.id);
                    if (!s) return null;
                    const lv = s.member_id ? levelOf(s.member_id, r.id) : null;
                    const absent = s.member_id && !isAttending(data, dayId, s.member_id);
                    return (
                      <tr key={r.id} className={!s.member_id || absent ? 'empty-row' : ''}>
                        <th>{r.name}</th>
                        <td>
                          {s.member_id ? (
                            <div className="assignee">
                              <div className="assignee-main">
                                <span className={lv !== 'ok' ? 'learn-name' : ''}>{memberName(data, s.member_id)}</span>{' '}
                                {lv && <LevelMark level={lv} />}
                                {absent && <span className="tag tag-red">不参加</span>}
                                {s.changed_after_confirm && <span className="tag tag-change">変更</span>}
                              </div>
                              {lv && lv !== 'ok' && (
                                <div className={`support-box ${!s.supporter_member_id && !s.supporter_name ? 'support-none' : ''}`}>
                                  <span className="support-label">付き添い</span>
                                  <span className="support-name">
                                    {s.supporter_member_id
                                      ? memberName(data, s.supporter_member_id)
                                      : s.supporter_name
                                        ? `${s.supporter_name}（大人）`
                                        : '未定'}
                                  </span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="error">空き</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {g.has_mop && mop && (
              <div className="mop-line">
                <strong>{mop.name}：</strong>
                {mopSlots.map((s) => (
                  <span key={s.key} className="mop-name">
                    {s.member_id ? memberName(data, s.member_id) : <span className="error">空き</span>}
                    {s.member_id && !isAttending(data, dayId, s.member_id) && <span className="tag tag-red">不参加</span>}
                    {s.changed_after_confirm && <span className="tag tag-change">変更</span>}
                  </span>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
