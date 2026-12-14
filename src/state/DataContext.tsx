import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, errorMessage, InvalidPasswordError } from '../lib/api';
import {
  clearUpdatePassword,
  clearViewPassword,
  getUpdatePassword,
  getViewPassword,
  setUpdatePassword,
  setViewPassword,
} from '../lib/auth';
import type { AllData } from '../lib/types';

interface DataCtx {
  data: AllData;
  /** DB から読み直す。読めたら最新のデータを返す */
  reload(): Promise<AllData | null>;
  /** ローカルの表示だけ先に変える（楽観的更新） */
  patch(fn: (d: AllData) => AllData): void;
  /**
   * 更新系の操作。必要なら更新パスワードを尋ね、fn(pw) を実行して再読み込みする。
   * キャンセル・失敗時は undefined（失敗はトーストで知らせる）。
   */
  update<T>(fn: (pw: string) => Promise<T>, opts?: { reload?: boolean; done?: string }): Promise<T | undefined>;
  toast(msg: string, kind?: 'ok' | 'error'): void;
  isUpdater: boolean;
  logoutUpdater(): void;
}

const Ctx = createContext<DataCtx | null>(null);

export function useData(): DataCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('DataProvider が必要です');
  return c;
}

type PwRequest = { resolve: (pw: string | null) => void };

export function DataProvider({ children }: { children: ReactNode }) {
  const [viewPw, setViewPw] = useState<string | null>(() => getViewPassword());
  const [data, setData] = useState<AllData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pwRequest, setPwRequest] = useState<PwRequest | null>(null);
  const [toastMsg, setToastMsg] = useState<{ msg: string; kind: 'ok' | 'error' } | null>(null);
  const [isUpdater, setIsUpdater] = useState(() => !!getUpdatePassword());
  const toastTimer = useRef<number>(undefined);

  const toast = useCallback((msg: string, kind: 'ok' | 'error' = 'ok') => {
    setToastMsg({ msg, kind });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), kind === 'error' ? 5000 : 2200);
  }, []);

  const reload = useCallback(async (): Promise<AllData | null> => {
    const pw = getViewPassword() ?? getUpdatePassword();
    if (!pw) return null;
    try {
      const d = await api.getAll(pw);
      setData(d);
      setLoadError(null);
      return d;
    } catch (e) {
      if (e instanceof InvalidPasswordError) {
        clearViewPassword();
        setViewPw(null);
        setData(null);
      } else {
        setLoadError(errorMessage(e));
      }
      return null;
    }
  }, []);

  useEffect(() => {
    if (viewPw) reload();
  }, [viewPw, reload]);

  // 他の人の更新を取りこぼさないよう、アプリに戻ってきたときも読み直す
  useEffect(() => {
    if (!viewPw) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [viewPw, reload]);

  const requestPassword = useCallback(
    () => new Promise<string | null>((resolve) => setPwRequest({ resolve })),
    [],
  );

  const update = useCallback(
    async <T,>(fn: (pw: string) => Promise<T>, opts?: { reload?: boolean; done?: string }) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        let pw = getUpdatePassword();
        if (!pw) {
          pw = await requestPassword();
          if (!pw) {
            await reload(); // 先に変えた表示を DB の状態に戻す
            return undefined;
          }
        }
        try {
          const r = await fn(pw);
          if (opts?.reload !== false) await reload();
          if (opts?.done) toast(opts.done);
          return r;
        } catch (e) {
          if (e instanceof InvalidPasswordError) {
            clearUpdatePassword();
            setIsUpdater(false);
            continue; // パスワードが変わっていた → もう一度尋ねる
          }
          toast(errorMessage(e), 'error');
          await reload();
          return undefined;
        }
      }
      return undefined;
    },
    [reload, requestPassword, toast],
  );

  const patch = useCallback((fn: (d: AllData) => AllData) => setData((d) => (d ? fn(d) : d)), []);

  const logoutUpdater = useCallback(() => {
    clearUpdatePassword();
    setIsUpdater(false);
    toast('更新モードを終了しました');
  }, [toast]);

  if (!viewPw) {
    return (
      <Gate
        onOk={(pw) => {
          setViewPassword(pw);
          setViewPw(pw);
        }}
      />
    );
  }

  if (!data) {
    return (
      <div className="center-screen">
        {loadError ? (
          <>
            <p className="error">{loadError}</p>
            <button className="btn" onClick={reload}>
              再読み込み
            </button>
          </>
        ) : (
          <p className="muted">読み込み中…</p>
        )}
      </div>
    );
  }

  return (
    <Ctx.Provider value={{ data, reload, patch, update, toast, isUpdater, logoutUpdater }}>
      {children}
      {pwRequest && (
        <UpdatePasswordDialog
          onClose={(pw) => {
            if (pw) {
              setUpdatePassword(pw);
              setIsUpdater(true);
            }
            pwRequest.resolve(pw);
            setPwRequest(null);
          }}
        />
      )}
      {toastMsg && <div className={`toast toast-${toastMsg.kind}`}>{toastMsg.msg}</div>}
    </Ctx.Provider>
  );
}

function Gate({ onOk }: { onOk: (pw: string) => void }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pw) return;
    setBusy(true);
    setErr(null);
    try {
      if (await api.checkViewPassword(pw)) onOk(pw);
      else setErr('合言葉が違います');
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="center-screen">
      <form className="card gate" onSubmit={submit}>
        <h1>TO当番</h1>
        <p className="muted">チームの合言葉を入力してください</p>
        {api.demo && <p className="demo-note">デモモード: 合言葉は「demo」</p>}
        <input
          className="input"
          type="password"
          autoComplete="current-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          placeholder="合言葉"
          autoFocus
        />
        {err && <p className="error">{err}</p>}
        <button className="btn btn-primary btn-block" disabled={busy || !pw}>
          {busy ? '確認中…' : '開く'}
        </button>
      </form>
    </div>
  );
}

function UpdatePasswordDialog({ onClose }: { onClose: (pw: string | null) => void }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pw) return;
    setBusy(true);
    setErr(null);
    try {
      if (await api.checkUpdatePassword(pw)) onClose(pw);
      else setErr('パスワードが違います');
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="overlay" onClick={() => onClose(null)}>
      <form className="dialog" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>更新パスワード</h2>
        <p className="muted small">変更するには、チームの更新パスワードが必要です。24時間は再入力不要です。</p>
        {api.demo && <p className="demo-note">デモモード: パスワードは「demo」</p>}
        <input
          className="input"
          type="password"
          autoComplete="current-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          placeholder="更新パスワード"
          autoFocus
        />
        {err && <p className="error">{err}</p>}
        <div className="row gap">
          <button type="button" className="btn" onClick={() => onClose(null)}>
            やめる
          </button>
          <button className="btn btn-primary grow" disabled={busy || !pw}>
            {busy ? '確認中…' : 'OK'}
          </button>
        </div>
      </form>
    </div>
  );
}
