import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { setUpdatePassword, setViewPassword } from '../lib/auth';
import { resetDemo } from '../lib/demoApi';
import type { Role, RoleKind, Settings } from '../lib/types';
import { useData } from '../state/DataContext';

const FIELDS: { key: keyof Settings; label: string; hint?: string }[] = [
  { key: 'ok_min', label: '○の子（最小）', hint: '1試合の組に入れる、その係が○の子の人数' },
  { key: 'ok_max', label: '○の子（最大）' },
  { key: 'other_min', label: '△・×の子（最小）' },
  { key: 'other_max', label: '△・×の子（最大）' },
  { key: 'daily_limit', label: '1日の TO 担当上限（試合）' },
  { key: 'mop_count', label: 'モップの人数（1試合）' },
  { key: 'weight_total', label: '重み：今季の TO 総回数', hint: '大きいほど総回数の少ない子を優先' },
  { key: 'weight_role', label: '重み：その係の回数', hint: '大きいほどその係の経験が少ない子を優先' },
];

export default function SettingsPage() {
  const { data, update } = useData();
  const [s, setS] = useState<Settings>(data.settings);
  useEffect(() => setS(data.settings), [data.settings]);
  const dirty = JSON.stringify(s) !== JSON.stringify(data.settings);

  const validate = (): string | null => {
    if (s.ok_min > s.ok_max) return '○の子の最小が最大より大きくなっています';
    if (s.other_min > s.other_max) return '△・×の子の最小が最大より大きくなっています';
    if (Object.values(s).some((v) => typeof v === 'number' && (v < 0 || !Number.isFinite(v)))) return '0以上の数を入れてください';
    return null;
  };
  const err = validate();

  return (
    <div className="stack">
      <h1>設定</h1>

      <section className="card">
        <h3>割り当てのルール</h3>
        <div className="settings-grid">
          {FIELDS.map((f) => (
            <label key={f.key} className="field">
              {f.label}
              <input
                className="input"
                type="number"
                min={0}
                value={s[f.key] as number}
                onChange={(e) => setS({ ...s, [f.key]: Number(e.target.value) })}
              />
              {f.hint && <small className="muted">{f.hint}</small>}
            </label>
          ))}
          <label className="field">
            今季の開始日
            <input className="input" type="date" value={s.season_start} onChange={(e) => setS({ ...s, season_start: e.target.value })} />
            <small className="muted">この日以降の実績で回数を数えます</small>
          </label>
        </div>
        {err && <p className="error">{err}</p>}
        <button
          className="btn btn-primary btn-block"
          disabled={!dirty || !!err}
          onClick={() => update((pw) => api.updateSettings(pw, s), { done: '設定を保存しました' })}
        >
          保存
        </button>
      </section>

      <RolesEditor />
      <PasswordChange />

      {api.demo && (
        <section className="card">
          <h3>デモデータ</h3>
          <p className="muted small">デモモードのデータはこの端末のブラウザにだけ保存されています。</p>
          <button
            className="btn btn-danger btn-block"
            onClick={() => {
              if (!confirm('デモデータを初期状態に戻します。よろしいですか？')) return;
              resetDemo();
              location.reload();
            }}
          >
            デモデータを初期化
          </button>
        </section>
      )}
    </div>
  );
}

function RolesEditor() {
  const { data, update } = useData();
  const roles = [...data.roles].sort((a, b) => a.sort_order - b.sort_order);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<RoleKind>('to');

  const move = (i: number, dir: -1 | 1) => {
    const ids = roles.map((r) => r.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    update((pw) => api.reorderRoles(pw, ids));
  };
  const remove = (r: Role) => {
    if (!confirm(`「${r.name}」を削除します（担当・実績がある場合は無効にします）。よろしいですか？`)) return;
    update((pw) => api.deleteRole(pw, r.id), { done: '削除しました' });
  };
  const toggle = (r: Role) => update((pw) => api.upsertRole(pw, { id: r.id, name: r.name, kind: r.kind, active: !r.active }));
  const rename = (r: Role) => {
    const n = prompt('係名', r.name);
    if (n && n.trim() && n !== r.name) update((pw) => api.upsertRole(pw, { id: r.id, name: n, kind: r.kind, active: r.active }));
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = await update((pw) => api.upsertRole(pw, { id: null, name, kind, active: true }), { done: '係を追加しました' });
    if (id) setName('');
  };

  return (
    <section className="card">
      <h3>係</h3>
      <p className="muted small">TO の係は1試合に1人ずつ割り当てます。モップは「モップ」種別の最初の1つを使います。</p>
      <ul className="role-list">
        {roles.map((r, i) => (
          <li key={r.id} className={r.active ? '' : 'inactive'}>
            <button className="link-btn grow" onClick={() => rename(r)}>
              {r.name} <small className="muted">{r.kind === 'to' ? 'TO' : 'モップ'}</small>
              {!r.active && <span className="tag">無効</span>}
            </button>
            <button className="btn btn-small" onClick={() => move(i, -1)} disabled={i === 0} aria-label="上へ">
              ↑
            </button>
            <button className="btn btn-small" onClick={() => move(i, 1)} disabled={i === roles.length - 1} aria-label="下へ">
              ↓
            </button>
            <button className="btn btn-small" onClick={() => toggle(r)}>
              {r.active ? '無効に' : '有効に'}
            </button>
            <button className="btn btn-small btn-danger" onClick={() => remove(r)}>
              削除
            </button>
          </li>
        ))}
      </ul>
      <form className="row gap" onSubmit={add}>
        <input className="input grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="新しい係名" />
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value as RoleKind)}>
          <option value="to">TO</option>
          <option value="mop">モップ</option>
        </select>
        <button className="btn btn-primary" disabled={!name.trim()}>
          追加
        </button>
      </form>
    </section>
  );
}

function PasswordChange() {
  const { update, toast } = useData();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [next2, setNext2] = useState('');
  const [view, setView] = useState('');

  const changeUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== next2) return toast('新しいパスワードが一致しません', 'error');
    try {
      await api.changePassword(cur, next);
      setUpdatePassword(next);
      setCur('');
      setNext('');
      setNext2('');
      toast('更新パスワードを変更しました');
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const changeView = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await update((pw) => api.changeViewPassword(pw, view).then(() => true), {
      reload: false,
      done: '閲覧の合言葉を変更しました。チームに新しい合言葉を伝えてください',
    });
    if (ok) {
      setViewPassword(view);
      setView('');
    }
  };

  return (
    <>
      <section className="card">
        <h3>更新パスワードの変更</h3>
        <form className="stack-s" onSubmit={changeUpdate}>
          <input className="input" type="password" value={cur} onChange={(e) => setCur(e.target.value)} placeholder="今のパスワード" autoComplete="current-password" />
          <input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} placeholder="新しいパスワード（4文字以上）" autoComplete="new-password" />
          <input className="input" type="password" value={next2} onChange={(e) => setNext2(e.target.value)} placeholder="新しいパスワード（もう一度）" autoComplete="new-password" />
          <button className="btn btn-block" disabled={!cur || next.length < 4}>
            変更
          </button>
        </form>
      </section>
      <section className="card">
        <h3>閲覧の合言葉の変更</h3>
        <p className="muted small">変更すると、全員が次に開いたとき新しい合言葉の入力が必要になります。</p>
        <form className="row gap" onSubmit={changeView}>
          <input className="input grow" value={view} onChange={(e) => setView(e.target.value)} placeholder="新しい合言葉（4文字以上）" />
          <button className="btn" disabled={view.length < 4}>
            変更
          </button>
        </form>
      </section>
    </>
  );
}
