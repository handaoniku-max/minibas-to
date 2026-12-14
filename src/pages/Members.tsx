import { useState } from 'react';
import { Link } from 'react-router-dom';
import LevelMark from '../components/LevelMark';
import Sheet from '../components/Sheet';
import { api, type SurveyImportEntry } from '../lib/api';
import { activeMembers, hasSkill, makeLevelOf, toRoles } from '../lib/domain';
import { parseSurvey, type UnreadLine } from '../lib/surveyParser';
import { LEVEL_SYMBOL, type Level, type Member } from '../lib/types';
import { useData } from '../state/DataContext';

type Tab = 'skills' | 'members' | 'import';

export default function Members() {
  const [tab, setTab] = useState<Tab>('skills');
  return (
    <div className="stack">
      <h1>メンバー・スキル</h1>
      <div className="segmented">
        <button className={tab === 'skills' ? 'on' : ''} onClick={() => setTab('skills')}>
          ×△○ 表
        </button>
        <button className={tab === 'members' ? 'on' : ''} onClick={() => setTab('members')}>
          メンバー
        </button>
        <button className={tab === 'import' ? 'on' : ''} onClick={() => setTab('import')}>
          アンケート取込
        </button>
      </div>
      {tab === 'skills' && <SkillMatrix />}
      {tab === 'members' && <MemberList />}
      {tab === 'import' && <SurveyImport onDone={() => setTab('skills')} />}
    </div>
  );
}

const NEXT: Record<Level, Level> = { x: 'tri', tri: 'ok', ok: 'x' };

function SkillMatrix() {
  const { data, update, patch } = useData();
  const members = activeMembers(data);
  const roles = toRoles(data);
  const levelOf = makeLevelOf(data);

  const tap = (memberId: string, roleId: string) => {
    const next = NEXT[levelOf(memberId, roleId)];
    patch((d) => ({
      ...d,
      skills: [
        ...d.skills.filter((s) => !(s.member_id === memberId && s.role_id === roleId)),
        { member_id: memberId, role_id: roleId, level: next },
      ],
    }));
    // 成功・失敗どちらでも DB から読み直し、他の人の変更も反映する
    update((pw) => api.setSkill(pw, memberId, roleId, next));
  };

  if (members.length === 0) return <p className="muted">メンバーがいません。「メンバー」か「アンケート取込」から登録してください。</p>;

  return (
    <>
      <p className="muted small">セルをタップすると × → △ → ○ と切り替わります。薄い×は未登録（×として扱う）。</p>
      <div className="table-wrap">
        <table className="skill-table">
          <thead>
            <tr>
              <th className="sticky">名前</th>
              {roles.map((r) => (
                <th key={r.id}>{r.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.id}>
                <th className="sticky">
                  <Link to={`/stats/${m.id}`}>{m.display_name}</Link>
                  {m.grade ? <small className="muted"> {m.grade}年</small> : null}
                </th>
                {roles.map((r) => (
                  <td key={r.id}>
                    <button className="skill-cell" onClick={() => tap(m.id, r.id)} aria-label={`${m.display_name} ${r.name}`}>
                      <LevelMark level={levelOf(m.id, r.id)} faded={!hasSkill(data, m.id, r.id)} />
                    </button>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th className="sticky">○の人数</th>
              {roles.map((r) => (
                <td key={r.id}>{members.filter((m) => levelOf(m.id, r.id) === 'ok').length}</td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

function MemberList() {
  const { data } = useData();
  const [editing, setEditing] = useState<Member | 'new' | null>(null);
  const members = [...data.members].sort(
    (a, b) => Number(b.active) - Number(a.active) || (b.grade ?? 0) - (a.grade ?? 0) || a.display_name.localeCompare(b.display_name, 'ja'),
  );
  return (
    <>
      <button className="btn btn-primary btn-block" onClick={() => setEditing('new')}>
        ＋ メンバーを追加
      </button>
      <ul className="plain-list">
        {members.map((m) => (
          <li key={m.id}>
            <button className={`list-item ${m.active ? '' : 'inactive'}`} onClick={() => setEditing(m)}>
              <span>
                {m.display_name}
                {m.grade ? <small className="muted"> {m.grade}年</small> : null}
              </span>
              {!m.active && <span className="tag">在籍していない</span>}
            </button>
          </li>
        ))}
      </ul>
      {editing && <MemberForm member={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function MemberForm({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const { update } = useData();
  const [name, setName] = useState(member?.display_name ?? '');
  const [grade, setGrade] = useState(member?.grade?.toString() ?? '');
  const [active, setActive] = useState(member?.active ?? true);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = await update(
      (pw) => api.upsertMember(pw, { id: member?.id ?? null, display_name: name, grade: grade ? Number(grade) : null, active }),
      { done: '保存しました' },
    );
    if (id) onClose();
  };
  return (
    <Sheet title={member ? 'メンバーを編集' : 'メンバーを追加'} onClose={onClose}>
      <form className="stack-s" onSubmit={submit}>
        <label className="field">
          表示名（同名の子は名字付きで）
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </label>
        <label className="field">
          学年
          <select className="input" value={grade} onChange={(e) => setGrade(e.target.value)}>
            <option value="">未設定</option>
            {[1, 2, 3, 4, 5, 6].map((g) => (
              <option key={g} value={g}>
                {g}年
              </option>
            ))}
          </select>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> 在籍（外すと割り当て・集計の対象外）
        </label>
        <button className="btn btn-primary btn-block" disabled={!name.trim()}>
          保存
        </button>
      </form>
    </Sheet>
  );
}

interface DraftSkill {
  line: number;
  raw: string;
  roleText: string;
  roleId: string; // '' = 未選択, 'ignore' = 無視
  level: Level | null;
}
interface DraftEntry {
  name: string;
  grade: string;
  include: boolean;
  skills: DraftSkill[];
}

function SurveyImport({ onDone }: { onDone: () => void }) {
  const { data, update } = useData();
  const roles = toRoles(data);
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState<DraftEntry[] | null>(null);
  const [unread, setUnread] = useState<UnreadLine[]>([]);

  const readFile = async (f: File | undefined) => {
    if (!f) return;
    setText(await f.text());
    setDrafts(null);
  };

  const parse = () => {
    const r = parseSurvey(text, roles.map((x) => x.name));
    const idByName = new Map(roles.map((x) => [x.name, x.id]));
    setUnread(r.unread);
    setDrafts(
      r.entries.map((e) => {
        const existing = data.members.find((m) => m.display_name === e.name);
        return {
          name: e.name,
          grade: existing?.grade?.toString() ?? '',
          include: true,
          skills: e.skills.map((s) => ({
            line: s.line,
            raw: s.raw,
            roleText: s.roleText,
            roleId: s.roleName ? idByName.get(s.roleName)! : '',
            level: s.level,
          })),
        };
      }),
    );
  };

  const setDraft = (i: number, changes: Partial<DraftEntry>) =>
    setDrafts((d) => d!.map((x, j) => (j === i ? { ...x, ...changes } : x)));
  const setSkill = (i: number, k: number, changes: Partial<DraftSkill>) =>
    setDrafts((d) => d!.map((x, j) => (j === i ? { ...x, skills: x.skills.map((s, l) => (l === k ? { ...s, ...changes } : s)) } : x)));

  const problems = (drafts ?? [])
    .filter((d) => d.include)
    .reduce((n, d) => n + (d.name.trim() ? 0 : 1) + d.skills.filter((s) => s.roleId !== 'ignore' && (!s.roleId || !s.level)).length, 0);

  const register = async () => {
    if (!drafts) return;
    const entries: SurveyImportEntry[] = drafts
      .filter((d) => d.include && d.name.trim())
      .map((d) => ({
        display_name: d.name.trim(),
        grade: d.grade ? Number(d.grade) : null,
        skills: d.skills.filter((s) => s.roleId && s.roleId !== 'ignore' && s.level).map((s) => ({ role_id: s.roleId, level: s.level! })),
      }));
    const n = await update((pw) => api.importSurvey(pw, entries), { done: `${entries.length}人分を登録しました` });
    if (n !== undefined) {
      setDrafts(null);
      setText('');
      onDone();
    }
  };

  return (
    <div className="stack">
      <section className="card">
        <p className="muted small">
          アンケートの回答テキストを貼り付けるか、テキストファイルを選んでください。「--」の行より前（凡例と記入例）は読み飛ばします。
        </p>
        <textarea
          className="input textarea"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setDrafts(null);
          }}
          placeholder={'--\n・なまえ\n・スコア・アロー：◯\n・タイマー：△\n・旗：×\n・24秒：◯'}
          rows={10}
        />
        <div className="row gap">
          <label className="btn grow file-btn">
            📄 ファイルを選ぶ
            <input type="file" accept=".txt,text/plain" onChange={(e) => readFile(e.target.files?.[0])} hidden />
          </label>
          <button className="btn btn-primary grow" onClick={parse} disabled={!text.trim()}>
            読み取る
          </button>
        </div>
      </section>

      {drafts && (
        <section className="stack">
          <h3>読み取り結果の確認（{drafts.length}人）</h3>
          {unread.length > 0 && (
            <div className="card error-card">
              <p className="strong">読み取れなかった行（テキストを直して読み直すか、無視してください）</p>
              <ul className="small">
                {unread.map((u) => (
                  <li key={u.line}>
                    {u.line}行目：<code>{u.raw}</code>（{u.reason}）
                  </li>
                ))}
              </ul>
            </div>
          )}
          {drafts.map((d, i) => {
            const exists = data.members.some((m) => m.display_name === d.name.trim());
            return (
              <div key={i} className={`card ${d.include ? '' : 'inactive'}`}>
                <div className="row gap center">
                  <input className="input grow" value={d.name} onChange={(e) => setDraft(i, { name: e.target.value })} />
                  <span className={`tag ${exists ? 'tag-blue' : 'tag-ok'}`}>{exists ? '更新' : '新規'}</span>
                </div>
                <div className="row gap center">
                  <select className="input" value={d.grade} onChange={(e) => setDraft(i, { grade: e.target.value })}>
                    <option value="">学年 未設定</option>
                    {[1, 2, 3, 4, 5, 6].map((g) => (
                      <option key={g} value={g}>
                        {g}年
                      </option>
                    ))}
                  </select>
                  <label className="toggle">
                    <input type="checkbox" checked={d.include} onChange={(e) => setDraft(i, { include: e.target.checked })} /> 登録する
                  </label>
                </div>
                <ul className="import-skills">
                  {d.skills.map((s, k) => {
                    const bad = s.roleId !== 'ignore' && (!s.roleId || !s.level);
                    return (
                      <li key={k} className={bad ? 'bad' : ''}>
                        <select className="input" value={s.roleId} onChange={(e) => setSkill(i, k, { roleId: e.target.value })}>
                          <option value="">「{s.roleText}」→ 係を選ぶ</option>
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                          <option value="ignore">（この行は無視）</option>
                        </select>
                        <div className="level-pick">
                          {(['x', 'tri', 'ok'] as Level[]).map((lv) => (
                            <button
                              key={lv}
                              className={`lvbtn ${s.level === lv ? 'on' : ''}`}
                              onClick={() => setSkill(i, k, { level: lv })}
                            >
                              {LEVEL_SYMBOL[lv]}
                            </button>
                          ))}
                        </div>
                        {bad && <small className="error">{s.line}行目：{s.raw.trim()}</small>}
                      </li>
                    );
                  })}
                  {d.skills.length === 0 && <li className="bad small">係の行がありません</li>}
                </ul>
              </div>
            );
          })}
          <button className="btn btn-primary btn-block btn-big" disabled={problems > 0 || drafts.every((d) => !d.include)} onClick={register}>
            {problems > 0 ? `赤い所を直してください（${problems}件）` : '登録する'}
          </button>
        </section>
      )}
    </div>
  );
}
