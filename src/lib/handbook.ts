import { roleKey } from './surveyParser';

/**
 * U12 TOマニュアル ハンドブック（2026年4月、（公財）日本バスケットボール協会 TO委員会）。
 * 協会の資料なのでリポジトリには置かず、公式サイトの PDF に直接リンクする。
 * 新しい版が出たらここを差し替え、ページ番号（PDF の何枚目か）も確認すること。
 */
export const HANDBOOK_URL = 'https://www.japanbasketball.jp/wp-content/uploads/U12_TO-Manual_handbook_20260406.pdf';

/** 係ごとの開始ページ。係名のゆれ（長音・中黒・空白）は吸収する */
const ROLE_PAGES: Record<string, number> = {
  'スコア・アロー': 3,
  旗: 7,
  タイマー: 8,
  '24秒': 9,
};

export function handbookPage(roleName: string): number | null {
  const key = roleKey(roleName);
  const hit = Object.entries(ROLE_PAGES).find(([name]) => roleKey(name) === key);
  return hit ? hit[1] : null;
}

/** その係のページを開くURL（対応するページが無い係は null） */
export function handbookLink(roleName: string): string | null {
  const page = handbookPage(roleName);
  return page ? `${HANDBOOK_URL}#page=${page}` : null;
}
