# TO当番アプリ

ミニバスチームの「テーブルオフィシャル（TO）」と「モップ」の当番を全員で均等に回すためのウェブアプリです。仕様は [SPEC.md](SPEC.md) にあります。

- フロント: Vite + React + TypeScript（HashRouter）→ GitHub Pages
- データ: Supabase（Postgres）。読み書きはすべて RPC（SECURITY DEFINER）経由で、関数の先頭でパスワードを検証します
- Supabase を設定しないで起動すると **デモモード**（データはブラウザ内だけに保存、架空の17人入り。合言葉・更新パスワードはどちらも `demo`）

## 決定事項（SPEC 10章「未決事項」への回答）

| 項目 | 決定 |
| --- | --- |
| 係 | 初期値の5つ（スコア・アロー／タイマー／旗／24秒／モップ）。設定画面から追加・削除・並べ替えができる |
| 付き添いの重なり | **その試合で担当（TO・モップ・ほかの付き添い）がある子は付き添いにしない**。○の子が見つからなければ「未定」として赤く示し、コーチ・保護者の名前を手で入れる |
| 共有URL | **閲覧にも合言葉が必要**。合言葉（または更新パスワード）を入れた端末だけが見られる。一度入れた合言葉は端末に保存される |
| 今季の区切り | 初期値は 2026-04-01（年度）。設定画面から変更できる |
| 更新パスワードの共有方法・変更タイミング | 運用で決める（アプリには変更画面だけを用意） |

## セットアップ

### 1. Supabase

1. [Supabase](https://supabase.com/) でプロジェクトを作る
2. SQL Editor で [`supabase/migrations/20261213000000_init.sql`](supabase/migrations/20261213000000_init.sql) の中身を実行する（Supabase CLI を使うなら `supabase db push` でも可）
3. 同じく SQL Editor で、初期パスワードを設定する（`'…'` の中を自分たちのものに変える。このSQLはリポジトリに保存しないこと）

   ```sql
   insert into public.settings (id, password_hash, view_password_hash)
   values (
     1,
     extensions.crypt('更新パスワード', extensions.gen_salt('bf')),
     extensions.crypt('閲覧の合言葉', extensions.gen_salt('bf'))
   )
   on conflict (id) do update
     set password_hash = excluded.password_hash,
         view_password_hash = excluded.view_password_hash;
   ```

   - **更新パスワード**: コーチ・TO係の保護者・付き添い保護者が使う。登録・シフト作成・変更・実績入力ができる
   - **閲覧の合言葉**: チーム全員に伝える。シフト・実績・集計を見られる

   以後の変更はアプリの「設定」画面からできます。

4. SQL Editor で [`supabase/migrations/20261214000000_auto_complete_records.sql`](supabase/migrations/20261214000000_auto_complete_records.sql) の中身を実行する（実績の自動登録。下の「実績の自動登録」を参照）
5. Project Settings → API で **Project URL** と **anon public key** を控える

### 2. GitHub Pages

1. このフォルダを GitHub のリポジトリに push する（メンバーの実名やアンケート結果はリポジトリに入れない。データは画面から登録する）
2. Settings → Secrets and variables → Actions に次の2つを登録
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Settings → Pages → Source を **GitHub Actions** にする
4. `main` に push すると [.github/workflows/deploy.yml](.github/workflows/deploy.yml) がテスト → ビルド → デプロイします

### 3. ローカルで動かす

Node.js 20 以上:

```powershell
npm install
```

```powershell
npm run dev
```

Supabase につなぐ場合は `.env.example` を `.env.local` にコピーして値を入れる。入れなければデモモードで起動します。

テストとビルド:

```powershell
npm test
```

```powershell
npm run build
```

Node.js の代わりに Deno 2 でも `deno install` → `deno task dev` / `deno task test` / `deno task build` で動きます。

## 使い方の流れ

1. **メンバー** → 「アンケート取込」に回答テキストを貼る（またはファイルを選ぶ）→ 確認画面で赤い所を直して登録。×△○ 表のセルをタップでも変更できる
2. **試合・シフト** → 試合日を追加 → 試合（試合番号・対戦カード・TO/モップの有無）を追加 → 来ない子のチェックを外す
3. **シフト編集** → 「自動割り当て」→ 枠をタップして手直し → 「確定」→「担当一覧をコピー」で担当と共有URLの文章をコピーし、LINE・BAND に貼る（URLだけのコピーもできる）
4. 当日の入れ替えは、シフト編集で枠をタップ → 回数の少ない順の候補から選ぶ（共有URLには「変更」の印が出る）
5. 試合後 → ホームの「実績が未入力の試合」→ 予定どおりなら「予定どおり完了」を1回タップ
6. **集計** で回数の偏り、未実施の回数、係ごとの○の人数を見る

## 実績の自動登録（毎日21時）

実績を入力しなくても、試合の日の 21 時（日本時間）に「予定どおり完了」として自動で登録します。

- Supabase の **pg_cron**（定期実行）が毎日 12:00 UTC（= 21:00 日本時間）に `auto_complete_records()` を呼ぶ
- 対象: 試合日が今日以前（今日の分は21時以降）・当番あり・シフト確定済み・実績が1件もない試合。前日までに漏れた試合もまとめて登録する
- 確定シフトの担当と付き添い（子ども）を「実施」で記録する。その日「不参加」になっている子は「未実施」。メモに「21時に自動で「予定どおり完了」」と入る
- 手で入力した実績は上書きしない。「未入力に戻す」をした試合は、次の21時に再び自動登録される
- アプリ（anon キー）からは呼べない。定期実行の状態は Supabase の Integrations → Cron（または `select * from cron.job_run_details order by start_time desc limit 10;`）で確認できる
- 止めるとき: `select cron.unschedule('auto-complete-records');`
- 規則はアプリ側にも同じものがある（[src/lib/autoComplete.ts](src/lib/autoComplete.ts)）。デモモードでは、データを読み込むたびにこれで自動登録する
- 注意: Supabase の無料プランは、しばらく使われないとプロジェクトが一時停止し、その間は定期実行も止まる。再開後の最初の21時に、漏れた試合がまとめて登録される

## 自動割り当て（SPEC 6章）の実装メモ

[src/lib/autoAssign.ts](src/lib/autoAssign.ts)（純粋関数、テストは [autoAssign.test.ts](src/lib/autoAssign.test.ts)）

- 1試合の TO（4枠）は、組み合わせ枠（○の子 `ok_min`〜`ok_max` 人、△・×の子 `other_min`〜`other_max` 人）を守る組を全探索し、`weight_total × 今季TO回数 + weight_role × その係の回数` の合計が最小の組を選ぶ。同点はランダム。係ごと・区分ごとに上位の候補だけを調べるので一瞬で終わる
  - 最初は「○の子を先に入れてから残りを埋める」順番どおりの貪欲法にしたが、○の子を2人入れたせいで回数が最少の子が入れなくなる場合があり、回数の差が2になった。そのため全探索にした
- 同じ日の前の試合で入った子は、後の試合で後回しになる。1日の TO 担当上限（`daily_limit`）を超える子は外す
- 付き添い → モップの順に決める。モップは TO・付き添いの子を外し、足りなければ TO の子と兼務させる
- 回数は「今季の確定済み実績（実施）」＋「ほかの試合日の、確定済みでまだ実績が無い担当」で数える（`planningCounts`）。先の試合日のシフトを続けて作っても偏らない。未確定の案は数えないので、1日ずつ確定してから次の日を作る。集計画面の回数は実績だけ。休みが多かった子は次に来た日に優先して入る
- テスト: 参加者17人・TO4係・1日1〜3試合を30日分くり返し、5通りの乱数で TO 回数の差がずっと1以内に収まることを確かめている

## データモデルの補足（SPEC 7章との違い）

- `assignments` は「1行 = 1枠」。`slot` 列でモップの何人目かを表す。付き添い（`supporter_member_id` / `supporter_name`）は担当の行に持たせるので、`position` 列は持たない
- `records` は付き添いの子も `position = 'support'` で記録する（大人の付き添いは記録しない）
- `settings` に `view_password_hash`（閲覧の合言葉）を追加した
- `attendances` に行が無い子は「参加」として扱う

## セキュリティ

- 全テーブルで RLS を有効にし、ポリシーは作っていない。anon キーではテーブルの読み書きが直接できず、合言葉・パスワードを検証する RPC しか通らない
- anon キーは公開されても問題ない値（フロントに埋め込まれる）。漏れて困るのはパスワードと合言葉だけ
- パスワードは bcrypt（pgcrypto の `crypt`）で保存。端末側では localStorage に、合言葉は無期限、更新パスワードは 24 時間保持する
- 総当たり攻撃を防ぐ回数制限は入れていない。パスワードは長めのものにすること
