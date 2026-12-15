import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import DayHeader from '../components/DayHeader';
import LevelMark from '../components/LevelMark';
import Sheet from '../components/Sheet';
import { api } from '../lib/api';
import { autoAssign, pickSupporter } from '../lib/autoAssign';
import {
  attendeesOf,
  buildSlots,
  gameLabel,
  gamesOfDay,
  isAttending,
  isDayConfirmed,
  makeLevelOf,
  memberName,
  mopRole,
  planningCounts,
  shareUrl,
  shiftText,
  toRoles,
  type Slot,
} from '../lib/domain';
import type { AllData } from '../lib/types';
import { useData } from '../state/DataContext';

type Picking = { key: string; kind: 'main' | 'support' } | null;

/** その試合で担当（TO・モップ・付き添い）がある子 */
function busyInGame(slots: Slot[], gameId: string, except?: { key: string; part: 'main' | 'support' }): Set<string> {
  const set = new Set<string>();
  for (const s of slots) {
    if (s.game_id !== gameId) continue;
    const skipMain = except && except.key === s.key && except.part === 'main';
    const skipSup = except && except.key === s.key && except.part === 'support';
    if (s.member_id && !skipMain) set.add(s.member_id);
    if (s.supporter_member_id && !skipSup) set.add(s.supporter_member_id);
  }
  return set;
}

export default function ShiftEdit() {
  const { dayId = '' } = useParams();
  const { data, update, reload, toast } = useData();
  const [picking, setPicking] = useState<Picking>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const day = data.game_days.find((d) => d.id === dayId);
  if (!day) return <p className="muted">試合日が見つかりません。</p>;

  const games = gamesOfDay(data, day.id);
  const slots = buildSlots(data, day.id);
  const confirmed = isDayConfirmed(data, day.id);
  const levelOf = makeLevelOf(data);
  const tRoles = toRoles(data);
  const mop = mopRole(data);
  const counts = planningCounts(data, day.id);
  const attendees = attendeesOf(data, day.id);
  const hasAny = slots.some((s) => s.member_id);

  /**
   * 枠を保存（その日の全枠を置き換え）。
   * 他の人の変更を上書きしないよう、保存の直前に DB から読み直し、その最新の枠に変更を当ててから保存する。
   */
  const save = async (
    build: (d: AllData) => Slot[] | null,
    opts: { confirm?: boolean; done?: string } = {},
  ) => {
    let saved = false;
    await update(
      async (pw) => {
        const d = await reload();
        if (!d) throw new Error('最新のシフトを読み込めませんでした。もう一度お試しください');
        const next = build(d);
        if (!next) return;
        const isConfirmed = opts.confirm ?? isDayConfirmed(d, day.id);
        const rows = next.map((s) => ({
          game_id: s.game_id,
          role_id: s.role_id,
          slot: s.slot,
          member_id: s.member_id,
          supporter_member_id: s.supporter_member_id,
          supporter_name: s.supporter_name,
          confirmed: isConfirmed,
          changed_after_confirm: opts.confirm ? false : s.changed_after_confirm,
        }));
        await api.saveDayAssignments(pw, day.id, rows);
        saved = true;
      },
      { done: opts.done },
    );
    return saved;
  };

  const runAuto = async () => {
    if (confirmed && !confirm('確定済みのシフトを作り直します（確定は解除されます）。よろしいですか？')) return;
    if (hasAny && !confirmed && !confirm('今の案を捨てて、自動割り当てをやり直します。よろしいですか？')) return;
    await save(
      (d) => {
        const dGames = gamesOfDay(d, day.id);
        const dMop = mopRole(d);
        const result = autoAssign({
          games: dGames.map((g) => ({ id: g.id, has_to: g.has_to, has_mop: g.has_mop })),
          attendees: attendeesOf(d, day.id).map((m) => m.id),
          toRoleIds: toRoles(d).map((r) => r.id),
          mopRoleId: dMop?.id ?? null,
          levelOf: makeLevelOf(d),
          counts: planningCounts(d, day.id),
          settings: d.settings,
        });
        const plan = new Map(result.slots.map((p) => [`${p.game_id}:${p.role_id}:${p.slot}`, p]));
        const rn = (id: string) => d.roles.find((r) => r.id === id)?.name ?? '';
        setWarnings(
          result.warnings.map((w) => {
            const g = dGames.find((x) => x.id === w.game_id);
            return `第${g?.game_no}試合${w.role_id ? ` ${rn(w.role_id)}` : ''}: ${w.message}`;
          }),
        );
        return buildSlots(d, day.id).map((s) => {
          const p = plan.get(s.key);
          return {
            ...s,
            member_id: p?.member_id ?? null,
            supporter_member_id: p?.supporter_member_id ?? null,
            supporter_name: null,
            changed_after_confirm: false,
          };
        });
      },
      { confirm: false, done: '自動割り当ての案を作りました' },
    );
  };

  const doConfirm = async () => {
    const ok = await save((d) => buildSlots(d, day.id), { confirm: true, done: 'シフトを確定しました' });
    if (ok) setWarnings([]);
  };

  const changeSlot = (key: string, changes: Partial<Slot>) => {
    setPicking(null);
    save(
      (d) => {
        const dConfirmed = isDayConfirmed(d, day.id);
        return buildSlots(d, day.id).map((s) =>
          s.key === key ? { ...s, ...changes, changed_after_confirm: dConfirmed ? true : s.changed_after_confirm } : s,
        );
      },
      { done: confirmed ? '変更しました（共有URLに反映）' : undefined },
    );
  };

  /** 枠をタップしたら、候補を最新の状態で出すために読み直す */
  const openPicker = (p: Picking) => {
    setPicking(p);
    reload();
  };

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl(day.id));
      toast('URLをコピーしました');
    } catch {
      prompt('このURLをコピーしてください', shareUrl(day.id));
    }
  };

  const text = confirmed ? shiftText(data, day.id, shareUrl(day.id)) : '';
  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast('担当一覧をコピーしました');
    } catch {
      // アプリ内ブラウザなどで拒否されたときは、文章を選択して昔ながらの方法でコピーする
      textRef.current?.select();
      if (document.execCommand('copy')) toast('担当一覧をコピーしました');
      else toast('コピーできませんでした。選択された文章を長押ししてコピーしてください', 'error');
    }
  };

  const issues = collectIssues(data, day.id, slots);
  const pickingSlot = picking ? slots.find((s) => s.key === picking.key) : undefined;

  return (
    <div className="stack">
      <DayHeader day={day} />
      <p className="muted small">
        参加 {attendees.length} 人・{games.length} 試合
        <Link to={`/days/${day.id}`}>参加・不参加を変更</Link>
      </p>

      {games.length === 0 ? (
        <p className="card muted">
          試合が登録されていません。<Link to={`/days/${day.id}`}>試合を登録</Link>
        </p>
      ) : (
        <>
          <div className="grid-2">
            <button className="btn" onClick={runAuto}>
              🎲 自動割り当て
            </button>
            {confirmed ? (
              <span className="btn btn-done">✔ 確定済み</span>
            ) : (
              <button className="btn btn-primary" onClick={doConfirm} disabled={!hasAny}>
                確定
              </button>
            )}
          </div>

          {confirmed && (
            <section className="card share-card">
              <h3>LINE・BAND で知らせる</h3>
              <p className="muted small">担当一覧とURLをまとめてコピーします。子どもの名前が載るので、チームのグループにだけ貼ってください。</p>
              <textarea
                ref={textRef}
                className="input share-text"
                readOnly
                rows={8}
                value={text}
                aria-label="LINE・BAND に貼る文章"
              />
              <button className="btn btn-primary btn-block" onClick={copyText}>
                📋 担当一覧をコピー
              </button>
              <p className="muted small">URLだけ送るとき。変更しても URL は同じで、開けば最新のシフトが見えます（閲覧には合言葉が必要）。貼った文章は変わらないので、変更後はもう一度コピーして送ってください。</p>
              <div className="row gap">
                <input className="input grow" readOnly value={shareUrl(day.id)} onFocus={(e) => e.target.select()} />
                <button className="btn" onClick={copyUrl}>
                  URLをコピー
                </button>
              </div>
              <Link to={`/share/${day.id}`} className="small">共有画面を開く →</Link>
            </section>
          )}

          {(issues.length > 0 || warnings.length > 0) && (
            <section className="card warn-card">
              <h3>⚠️ 確認が必要な枠</h3>
              <ul className="small">
                {issues.map((w, i) => (
                  <li key={`i${i}`}>{w}</li>
                ))}
                {warnings
                  .filter((w) => !issues.includes(w))
                  .map((w, i) => (
                    <li key={`w${i}`} className="muted">
                      {w}
                    </li>
                  ))}
              </ul>
            </section>
          )}

          {games.map((g) => {
            const gs = slots.filter((s) => s.game_id === g.id);
            return (
              <section key={g.id} className="card">
                <h3>{gameLabel(g)}</h3>
                {!g.has_to && !g.has_mop && <p className="muted">当番なし</p>}
                {g.has_to && (
                  <div className="slot-list">
                    {tRoles.map((r) => {
                      const s = gs.find((x) => x.role_id === r.id);
                      if (!s) return null;
                      const lv = s.member_id ? levelOf(s.member_id, r.id) : null;
                      const absent = !!s.member_id && !isAttending(data, day.id, s.member_id);
                      const needSup = lv !== null && lv !== 'ok';
                      const supAbsent = !!s.supporter_member_id && !isAttending(data, day.id, s.supporter_member_id);
                      return (
                        <div key={s.key} className="slot">
                          <div className="slot-role">{r.name}</div>
                          <button
                            className={`slot-btn ${!s.member_id || absent ? 'slot-empty' : ''}`}
                            onClick={() => openPicker({ key: s.key, kind: 'main' })}
                          >
                            {s.member_id ? (
                              <>
                                {memberName(data, s.member_id)} {lv && <LevelMark level={lv} />}
                                {absent && <span className="tag tag-red">不参加</span>}
                              </>
                            ) : (
                              '空き（タップして選ぶ）'
                            )}
                            {s.changed_after_confirm && <span className="tag tag-change">変更</span>}
                          </button>
                          {needSup && (
                            <button
                              className={`slot-btn slot-sup ${(!s.supporter_member_id && !s.supporter_name) || supAbsent ? 'slot-empty' : ''}`}
                              onClick={() => openPicker({ key: s.key, kind: 'support' })}
                            >
                              付き添い：
                              {s.supporter_member_id
                                ? memberName(data, s.supporter_member_id)
                                : s.supporter_name
                                  ? `${s.supporter_name}（大人）`
                                  : '未定'}
                              {supAbsent && <span className="tag tag-red">不参加</span>}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                {g.has_mop && mop && (
                  <div className="slot">
                    <div className="slot-role">{mop.name}</div>
                    <div className="mop-grid">
                      {gs
                        .filter((s) => s.role_id === mop.id)
                        .map((s) => {
                          const absent = !!s.member_id && !isAttending(data, day.id, s.member_id);
                          return (
                            <button
                              key={s.key}
                              className={`slot-btn ${!s.member_id || absent ? 'slot-empty' : ''}`}
                              onClick={() => openPicker({ key: s.key, kind: 'main' })}
                            >
                              {s.member_id ? memberName(data, s.member_id) : '空き'}
                              {absent && <span className="tag tag-red">不参加</span>}
                              {s.changed_after_confirm && <span className="tag tag-change">変更</span>}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </>
      )}

      {picking && pickingSlot && (
        <Picker
          data={data}
          dayId={day.id}
          slots={slots}
          slot={pickingSlot}
          kind={picking.kind}
          counts={counts}
          onClose={() => setPicking(null)}
          onPick={(changes) => changeSlot(pickingSlot.key, changes)}
        />
      )}
    </div>
  );
}

/** 画面に出す注意（空き・不参加・付き添い未定・○不足） */
function collectIssues(data: AllData, dayId: string, slots: Slot[]): string[] {
  if (!slots.some((s) => s.member_id)) return [];
  const levelOf = makeLevelOf(data);
  const mop = mopRole(data);
  const roleName = (id: string) => data.roles.find((r) => r.id === id)?.name ?? '';
  const out: string[] = [];
  for (const g of gamesOfDay(data, dayId)) {
    const gs = slots.filter((s) => s.game_id === g.id);
    const label = `第${g.game_no}試合`;
    const to = gs.filter((s) => s.role_id !== mop?.id);
    if (g.has_to && to.length) {
      const ok = to.filter((s) => s.member_id && levelOf(s.member_id, s.role_id) === 'ok').length;
      if (ok < data.settings.ok_min) out.push(`${label}: ○の子が${data.settings.ok_min}人そろっていません`);
    }
    for (const s of gs) {
      const rn = roleName(s.role_id);
      if (!s.member_id) out.push(`${label} ${rn}: 空き`);
      else if (!isAttending(data, dayId, s.member_id)) out.push(`${label} ${rn}: ${memberName(data, s.member_id)}さんが不参加`);
      if (s.member_id && s.role_id !== mop?.id && levelOf(s.member_id, s.role_id) !== 'ok') {
        if (!s.supporter_member_id && !s.supporter_name) out.push(`${label} ${rn}: 付き添いが未定`);
        else if (s.supporter_member_id && !isAttending(data, dayId, s.supporter_member_id))
          out.push(`${label} ${rn}: 付き添いの${memberName(data, s.supporter_member_id)}さんが不参加`);
      }
    }
  }
  return out;
}

function Picker({
  data,
  dayId,
  slots,
  slot,
  kind,
  counts,
  onClose,
  onPick,
}: {
  data: AllData;
  dayId: string;
  slots: Slot[];
  slot: Slot;
  kind: 'main' | 'support';
  counts: ReturnType<typeof planningCounts>;
  onClose: () => void;
  onPick: (changes: Partial<Slot>) => void;
}) {
  const [adult, setAdult] = useState(slot.supporter_name ?? '');
  const levelOf = makeLevelOf(data);
  const role = data.roles.find((r) => r.id === slot.role_id)!;
  const isMop = role.kind === 'mop';
  const game = data.games.find((g) => g.id === slot.game_id)!;
  const attendees = attendeesOf(data, dayId);
  const busy = busyInGame(slots, slot.game_id, { key: slot.key, part: kind });
  const todayCount = (m: string) => slots.filter((s) => s.member_id === m && data.roles.find((r) => r.id === s.role_id)?.kind === 'to').length;
  const current = kind === 'main' ? slot.member_id : slot.supporter_member_id;
  const absentNote =
    current && !isAttending(data, dayId, current) ? `${memberName(data, current)}さんは不参加です。代わりを選んでください。` : null;

  if (kind === 'support') {
    const cands = attendees
      .filter((m) => levelOf(m.id, role.id) === 'ok' && m.id !== slot.member_id)
      .sort((a, b) => (counts.support[a.id] ?? 0) - (counts.support[b.id] ?? 0));
    return (
      <Sheet title={`第${game.game_no}試合 ${role.name} の付き添い`} onClose={onClose}>
        {absentNote && <p className="error">{absentNote}</p>}
        <p className="muted small">その係が○の子（学年不問）。回数には、ほかの日の確定済みの予定も含みます。この試合で担当がある子は選べません。</p>
        <ul className="pick-list">
          {cands.map((m) => {
            const isBusy = busy.has(m.id);
            return (
              <li key={m.id}>
                <button
                  className={`pick ${current === m.id ? 'pick-current' : ''}`}
                  disabled={isBusy}
                  onClick={() => onPick({ supporter_member_id: m.id, supporter_name: null })}
                >
                  <span className="pick-name">
                    {m.display_name} <LevelMark level="ok" />
                  </span>
                  <span className="pick-meta">
                    {isBusy ? 'この試合で担当あり' : `付き添い${counts.support[m.id] ?? 0}回`}
                  </span>
                </button>
              </li>
            );
          })}
          {cands.length === 0 && <li className="muted">参加者に、この係が○の子がいません。</li>}
        </ul>
        <div className="card-inner">
          <label className="field">
            コーチ・保護者（名前を入力）
            <div className="row gap">
              <input className="input grow" value={adult} onChange={(e) => setAdult(e.target.value)} placeholder="例: 〇〇コーチ" />
              <button
                className="btn btn-primary"
                disabled={!adult.trim()}
                onClick={() => onPick({ supporter_member_id: null, supporter_name: adult.trim() })}
              >
                決定
              </button>
            </div>
          </label>
        </div>
        <button className="btn btn-block" onClick={() => onPick({ supporter_member_id: null, supporter_name: null })}>
          付き添いを未定にする
        </button>
      </Sheet>
    );
  }

  const count = (m: string) => (isMop ? counts.mop[m] ?? 0 : counts.toTotal[m] ?? 0);
  const cands = [...attendees].sort(
    (a, b) =>
      Number(busy.has(a.id)) - Number(busy.has(b.id)) ||
      count(a.id) - count(b.id) ||
      todayCount(a.id) - todayCount(b.id) ||
      (counts.byRole[a.id]?.[role.id] ?? 0) - (counts.byRole[b.id]?.[role.id] ?? 0),
  );

  const pickMain = (memberId: string | null) => {
    if (!memberId || isMop) return onPick({ member_id: memberId, supporter_member_id: null, supporter_name: null });
    if (levelOf(memberId, role.id) === 'ok') return onPick({ member_id: memberId, supporter_member_id: null, supporter_name: null });
    // △・×: 今の付き添いが使えれば残し、無ければ候補から自動で選ぶ
    const busyAfter = busyInGame(slots, slot.game_id, { key: slot.key, part: 'main' });
    busyAfter.delete(slot.supporter_member_id ?? '');
    busyAfter.add(memberId);
    const keep =
      slot.supporter_member_id &&
      slot.supporter_member_id !== memberId &&
      levelOf(slot.supporter_member_id, role.id) === 'ok' &&
      isAttending(data, dayId, slot.supporter_member_id);
    if (keep || slot.supporter_name) return onPick({ member_id: memberId });
    const sup = pickSupporter(
      role.id,
      attendees.map((m) => m.id),
      busyAfter,
      levelOf,
      (m) => counts.support[m] ?? 0,
      () => 0,
    );
    onPick({ member_id: memberId, supporter_member_id: sup, supporter_name: null });
  };

  return (
    <Sheet title={`第${game.game_no}試合 ${role.name}`} onClose={onClose}>
      {absentNote && <p className="error">{absentNote}</p>}
      <p className="muted small">
        回数の少ない順（今季の{isMop ? 'モップ' : 'TO'}回数。ほかの日の確定済みの予定も含む）。{!isMop && '△・×の子には付き添いが付きます。'}
      </p>
      <ul className="pick-list">
        {cands.map((m) => {
          const lv = levelOf(m.id, role.id);
          const isBusy = busy.has(m.id);
          return (
            <li key={m.id}>
              <button className={`pick ${current === m.id ? 'pick-current' : ''} ${isBusy ? 'pick-busy' : ''}`} onClick={() => pickMain(m.id)}>
                <span className="pick-name">
                  {m.display_name}
                  {m.grade ? <small className="muted"> {m.grade}年</small> : null} {!isMop && <LevelMark level={lv} />}
                </span>
                <span className="pick-meta">
                  {isMop ? `モップ${count(m.id)}回` : `TO${count(m.id)}回・${role.name}${counts.byRole[m.id]?.[role.id] ?? 0}回`}
                  {!isMop && (lv === 'ok' ? '・一人でOK' : '・付き添い要')}
                  {isBusy && '・この試合で担当あり'}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button className="btn btn-block" onClick={() => pickMain(null)}>
        空きにする
      </button>
    </Sheet>
  );
}
