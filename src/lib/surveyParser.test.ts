import { describe, expect, it } from 'vitest';
import { normalizeLevel, parseSurvey, roleKey } from './surveyParser';

const ROLES = ['スコア・アロー', 'タイマー', '旗', '24秒', 'モップ'];

// SPEC 5.1 の入力例（架空の名前）
const SAMPLE = `◯自信がある
△ まあまあできる
× ちょっと不安・自信がない

・名前を入力
・スコア・アロー：◯△×
・タイマー：◯△×
・旗：◯△×
・24秒：◯△×
--
・はなこ
・スコア・アロー：◯
・タイマー：△
・旗：◯
・24秒：✖️

・山田みく
・スコアーアロー：✖️
・タイマー：◯
・旗　：◯
・24秒:△
`;

describe('parseSurvey', () => {
  it('SPEC 5.1 の入力例を正しく読む', () => {
    const r = parseSurvey(SAMPLE, ROLES);
    expect(r.unread).toEqual([]);
    expect(r.entries.map((e) => e.name)).toEqual(['はなこ', '山田みく']);

    const simple = r.entries.map((e) => e.skills.map((s) => [s.roleName, s.level]));
    expect(simple[0]).toEqual([
      ['スコア・アロー', 'ok'],
      ['タイマー', 'tri'],
      ['旗', 'ok'],
      ['24秒', 'x'],
    ]);
    expect(simple[1]).toEqual([
      ['スコア・アロー', 'x'],
      ['タイマー', 'ok'],
      ['旗', 'ok'],
      ['24秒', 'tri'],
    ]);
  });

  it('`--` が無ければ全体を読む', () => {
    const r = parseSurvey('・たろう\n・旗：○', ROLES);
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0].skills[0]).toMatchObject({ roleName: '旗', level: 'ok' });
  });

  it('未知の係名・読めない記号・余計な行を報告する', () => {
    const r = parseSurvey('--\n・じろう\n・ボール係：○\n・旗：？\nよろしくお願いします\n', ROLES);
    expect(r.entries[0].skills[0]).toMatchObject({ roleText: 'ボール係', roleName: null, level: 'ok' });
    expect(r.entries[0].skills[1]).toMatchObject({ roleName: '旗', level: null });
    expect(r.unread).toHaveLength(1);
    expect(r.unread[0].line).toBe(5);
  });

  it('空行で次のメンバーへ。名前の前の係行はエラー', () => {
    const r = parseSurvey('--\n・旗：○\n\n・さぶろう\n・タイマー：△\n', ROLES);
    expect(r.unread).toHaveLength(1);
    expect(r.entries.map((e) => e.name)).toEqual(['さぶろう']);
  });

  it('CRLF と全角スペースを扱える', () => {
    const r = parseSurvey('--\r\n・　しろう\r\n・２４秒　：　〇\r\n', ROLES);
    expect(r.entries[0].name).toBe('しろう');
    expect(r.entries[0].skills[0]).toMatchObject({ roleName: '24秒', level: 'ok' });
  });
});

describe('normalizeLevel', () => {
  it.each([
    ['✖️', 'x'],
    ['✖', 'x'],
    ['×', 'x'],
    ['✕', 'x'],
    ['x', 'x'],
    ['◯', 'ok'],
    ['○', 'ok'],
    ['〇', 'ok'],
    ['△', 'tri'],
    ['', null],
    ['◯△×', null],
  ])('%s → %s', (input, expected) => {
    expect(normalizeLevel(input)).toBe(expected);
  });
});

describe('roleKey', () => {
  it('長音・中黒・空白を除いて比較する', () => {
    expect(roleKey('スコアーアロー')).toBe(roleKey('スコア・アロー'));
    expect(roleKey('旗　')).toBe(roleKey('旗'));
  });
});
