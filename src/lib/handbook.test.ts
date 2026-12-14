import { describe, expect, it } from 'vitest';
import { guideLink, handbookLink, handbookPage } from './handbook';

describe('handbook', () => {
  it('係ごとの開始ページ', () => {
    expect(handbookPage('スコア・アロー')).toBe(3);
    expect(handbookPage('旗')).toBe(7);
    expect(handbookPage('タイマー')).toBe(8);
    expect(handbookPage('24秒')).toBe(9);
  });
  it('係名のゆれを吸収し、無い係は null', () => {
    expect(handbookPage('スコアーアロー')).toBe(3);
    expect(handbookPage('モップ')).toBeNull();
    expect(handbookLink('モップ')).toBeNull();
    expect(handbookLink('旗')).toMatch(/U12_TO-Manual_handbook_20260406\.pdf#page=7$/);
  });
});

describe('guide', () => {
  it('係ごとにかんたんガイドの見出しへ飛ぶ', () => {
    expect(guideLink('スコアーアロー')).toBe('guide.html#score');
    expect(guideLink('旗')).toBe('guide.html#flag');
    expect(guideLink('タイマー')).toBe('guide.html#timer');
    expect(guideLink('24秒')).toBe('guide.html#shot');
    expect(guideLink('モップ')).toBeNull();
  });
});
