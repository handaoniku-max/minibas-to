import type { Level } from './types';

/** アンケート1人分の1行（係：記号） */
export interface ParsedSkill {
  line: number; // 1始まり
  raw: string;
  roleText: string;
  /** 既知の係名に一致した場合のその係名。未知なら null */
  roleName: string | null;
  level: Level | null;
}

export interface ParsedEntry {
  name: string;
  line: number;
  skills: ParsedSkill[];
}

export interface UnreadLine {
  line: number;
  raw: string;
  reason: string;
}

export interface ParseResult {
  entries: ParsedEntry[];
  unread: UnreadLine[];
}

/** 記号のゆれを吸収する。読めなければ null */
export function normalizeLevel(text: string): Level | null {
  const t = text
    .normalize('NFKC')
    .replace(/[︎️\s]/g, '')
    .trim();
  if (t === '') return null;
  if (/^[✖×✕xX╳]$/.test(t)) return 'x';
  if (/^[◯○〇]$/.test(t)) return 'ok';
  if (/^[△]$/.test(t)) return 'tri';
  return null;
}

/** 係名の比較用キー: 長音・中黒・空白・ハイフン類を除く */
export function roleKey(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[ー\-‐‑–—−~〜・･\s]/g, '')
    .toLowerCase();
}

const BULLET = /^[・･•]/;
const COLON = /[:：]/;

/**
 * アンケートのテキストを読み取る。
 * - `--` の行より前（凡例・記入例）は読み飛ばす（`--` が無ければ全体を読む）
 * - 「・」で始まり「：」を含まない行がメンバー名、続く「・係名：記号」がスキル
 * - 空行で次のメンバーへ
 */
export function parseSurvey(text: string, roleNames: string[]): ParseResult {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const roleMap = new Map(roleNames.map((n) => [roleKey(n), n]));

  let start = 0;
  const sep = lines.findIndex((l) => /^\s*[-－ー―]{2,}\s*$/.test(l.normalize('NFKC')));
  if (sep >= 0) start = sep + 1;

  const entries: ParsedEntry[] = [];
  const unread: UnreadLine[] = [];
  let current: ParsedEntry | null = null;

  for (let i = start; i < lines.length; i++) {
    const raw = lines[i];
    const lineNo = i + 1;
    const t = raw.replace(/　/g, ' ').trim();
    if (t === '') {
      current = null;
      continue;
    }
    if (!BULLET.test(t)) {
      unread.push({ line: lineNo, raw, reason: '「・」で始まっていない行' });
      continue;
    }
    const body = t.replace(BULLET, '').trim();
    const m = body.match(COLON);
    if (!m || m.index === undefined) {
      const name = body.replace(/\s+/g, ' ').trim();
      if (name === '') {
        unread.push({ line: lineNo, raw, reason: '名前が空' });
        continue;
      }
      current = { name, line: lineNo, skills: [] };
      entries.push(current);
      continue;
    }
    const roleText = body.slice(0, m.index).trim();
    const levelText = body.slice(m.index + 1).trim();
    if (!current) {
      unread.push({ line: lineNo, raw, reason: 'メンバー名の前にある係の行' });
      continue;
    }
    current.skills.push({
      line: lineNo,
      raw,
      roleText,
      roleName: roleMap.get(roleKey(roleText)) ?? null,
      level: normalizeLevel(levelText),
    });
  }
  return { entries, unread };
}
