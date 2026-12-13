/** 端末に保持するパスワード（閲覧の合言葉・更新パスワード） */

const VIEW_KEY = 'to-app-view-pw';
const UPDATE_KEY = 'to-app-update-pw';
/** 更新パスワードを再入力不要にする時間 */
export const UPDATE_PW_TTL_MS = 24 * 60 * 60 * 1000;

export function getViewPassword(): string | null {
  return localStorage.getItem(VIEW_KEY);
}
export function setViewPassword(pw: string) {
  localStorage.setItem(VIEW_KEY, pw);
}
export function clearViewPassword() {
  localStorage.removeItem(VIEW_KEY);
}

export function getUpdatePassword(): string | null {
  const raw = localStorage.getItem(UPDATE_KEY);
  if (!raw) return null;
  try {
    const { pw, at } = JSON.parse(raw) as { pw: string; at: number };
    if (Date.now() - at > UPDATE_PW_TTL_MS) {
      localStorage.removeItem(UPDATE_KEY);
      return null;
    }
    return pw;
  } catch {
    localStorage.removeItem(UPDATE_KEY);
    return null;
  }
}
export function setUpdatePassword(pw: string) {
  localStorage.setItem(UPDATE_KEY, JSON.stringify({ pw, at: Date.now() }));
}
export function clearUpdatePassword() {
  localStorage.removeItem(UPDATE_KEY);
}
