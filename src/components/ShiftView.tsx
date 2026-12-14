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
  toRoles,
} from '../lib/domain';
import type { AllData } from '../lib/types';

/** 試合日のシフト（閲覧用）。共有画面とホームで使う */
export default function ShiftView({ data, dayId, showLearnList = true }: { data: AllData; dayId: string; showLearnList?: boolean }) {
  const games = gamesOfDay(data, dayId);
  const slots = buildSlots(data, dayId);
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
                      {guide ? (
                        <a className="learn-role learn-link" href={guide} target="_blank" rel="noopener">
                          🔰 {it.role}
                          <small>（{it.game}）</small>
                        </a>
                      ) : (
                        <span className="learn-role">
                          {it.role}
                          <small>（{it.game}）</small>
                        </span>
                      )}
                      {hb && (
                        <a className="learn-hb" href={hb} target="_blank" rel="noopener">
                          📖P.{handbookPage(it.role)}
                        </a>
                      )}
                    </span>
                  );
                })}
              </li>
            ))}
          </ul>
          <p className="muted small">
            △・×の係は、当日は付き添いのもとでやります。それまでにやり方を覚えておこう。🔰 の係名をタップすると「TOかんたんガイド」が開きます。まずそれで全体をつかみ、細かいところは○の子に教わるか、📖 のTOハンドブック（正式版）で確かめよう。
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
                            <>
                              <span className={lv !== 'ok' ? 'learn-name' : ''}>{memberName(data, s.member_id)}</span>{' '}
                              {lv && <LevelMark level={lv} />}
                              {absent && <span className="tag tag-red">不参加</span>}
                              {s.changed_after_confirm && <span className="tag tag-change">変更</span>}
                              {lv && lv !== 'ok' && (
                                <div className="support-line">
                                  付き添い：
                                  {s.supporter_member_id
                                    ? memberName(data, s.supporter_member_id)
                                    : s.supporter_name
                                      ? `${s.supporter_name}（大人）`
                                      : <span className="error">未定</span>}
                                </div>
                              )}
                            </>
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
