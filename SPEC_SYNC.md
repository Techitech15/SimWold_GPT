# SPEC_SYNC — 仕様⇔実装 共有台帳

仕様変更を1回だけ言語化して、実装側と検証側で共有するための台帳。
真実の源はこのファイル。各ツールは「自分が担当する欄・状態」だけを書く。

## 約束ごと

- **欄の所有権**
  - 仕様・検証側(Claude): `変更内容` / `受け入れ基準` / `差分チェック結果`
  - 実装側(Codex 等): `実装ステータス`(status の implemented化, commit)
- **状態遷移**: `spec-updated` → `implemented` → `verified` / `needs-fix`
- **CHG-ID** は連番。エントリは append 優先。差し替えは新 CHG を足し、旧 CHG に `superseded-by:` を1行。
- **section** は仕様書側の安定したアンカーID(例 `#weapon`)。突合の範囲を一意にするための鍵。仕様書本体は `docs/DESIGN.md`。
- コミットメッセージに該当 `CHG-ID` を含めると台帳⇔git が追跡できる。

---

## 凡例（エントリの型）

```
## CHG-NNNN  (YYYY-MM-DD)  section: #xxxx
status: spec-updated | implemented | verified | needs-fix

### 変更内容（仕様側）
- 何を・どう変えたか（旧→新）

### 受け入れ基準（仕様側 / できる限りテスト可能に）
- [ ] 機械検証可能な条件1
- [ ] （手動確認）定量化しづらい体感・演出。確認観点を明記

### 実装ステータス（実装側）
- status: implemented
- commit: <hash>

### 差分チェック結果（検証側）
- result: OK (YYYY-MM-DD)   ／   result: NG — どの基準が・どう違うか・file:line
```

---

# エントリ

## CHG-0015  (2026-07-30)  section: `#11-フェーズ2以降のロードマップ`, `#4-データモデル`, `#6-ジョブシステム詳細`
status: spec-updated

### 変更内容（仕様側）
- **MVP（Week 1〜7）完了を受け、DESIGN.md 11章「フェーズ2: 魔力インフラ」に着手する。**
- 11章は積む順序を「魔力インフラ→物語生成→防衛」と定め、「この依存順を崩さない」と明記している。したがってフェーズ2を先に完成させ、フェーズ3・4はその後にする。
- 11章がフェーズ2に挙げている要素:
  - 新規アイテム `ManaCrystal`（`ResourceType` に追加）
  - 新規建築 `ManaFurnace`（マナ結晶を消費してマナを産出）、`ManaConsumer` 系の共通インターフェース
  - 新規の型 `ManaNetwork`（隣接する魔力対応建築をグラフ接続する送電網相当）、`ManaGrid`（ネットワークごとの供給・消費バランス）
  - 既存 `Building` 型への `manaConsumption` / `manaOutput` の追加
  - マナ結晶の採掘（既存 `mine` ジョブの対象拡張で対応可能か検討）

**11章が答えていない設計判断（検証側で確定させる）**

1. **マナ結晶の産出元 = 新地形 `manaVein`。** `TerrainType` に `manaVein` を追加する。`stone` と同様 `walkable === false` で、**既存の `mine` ジョブの対象を拡張**して採掘する（11章の「既存の mine ジョブの対象拡張で対応可能か検討」への回答）。新しい JobType は追加しない。採掘完了で `grass` になり `manaCrystal` アイテムを産出する。
2. **`manaConduit`（導管）を追加する。** 11章の「隣接する魔力対応建築をグラフとして接続する**送電網相当**の構造」を成立させるには、離れた建築を繋ぐ導管が要る。導管が無いと物理的に隣接した建築しか繋がらず「網」にならない。導管は `walkable === true`（床と同じく通行可能）とする。
3. **接続判定は 4 方向の隣接によるフラッドフィル。** マナ対応建築（炉・導管・消費建築）が上下左右で接する場合に同一 `ManaNetwork` に属する。斜めは繋がらない（7章の A* が4方向であることと揃える）。
4. **`ManaNetwork` / `ManaGrid` は `GameState` の外に置く派生キャッシュとする。** `PathIndex`（7章）と同じ扱い。理由: `buildings` から毎回再構築でき、セーブに含めると建築のたびに整合性を保つ責務が増える。ロード後の最初の tick で再構築する。
5. **供給不足時の挙動**: `ManaGrid` の供給 < 消費のとき、そのネットワークの消費建築を **`manaConsumption` の大きい順に停止**して収支を合わせる。停止中の建築は機能せず、描画で区別できるようにする。理由: 全停止（ブラックアウト）より段階的縮退の方が最適化パズルとして読みやすい。
6. **フェーズ2の消費建築は 2 種のみ**: `manaLamp`（照明。ゲーム的効果は持たず、稼働/停止の可視化とマナ収支の負荷としてのみ機能する）、`manaMiner`（自動採掘。隣接する `stone` / `manaVein` を入植者なしで採掘する）。11章が挙げる温度管理・自動防衛タレットは、それぞれフェーズ3以降・フェーズ4の依存があるため**ここでは実装しない**。
   - 理由: `manaMiner` は既存の生産チェーンに直接効くため、11章の「最適化パズル（コアの魅力1）を発展させる」に合致する。

### 受け入れ基準（仕様側）
- [ ] `TerrainType` に `manaVein` が追加され、初期マップに出現し、`walkable === false` である（テスト）
- [ ] `ResourceType` に `manaCrystal` が追加されている（テスト）
- [ ] **`JobType` が 5 種のまま**で、マナ結晶採掘が既存 `mine` ジョブの対象拡張として実装されている（テスト）
- [ ] `manaVein` の採掘完了で `grass` になり `walkable === true` になり `manaCrystal` アイテムを産出する（テスト）
- [ ] `Building` に `manaConsumption` / `manaOutput` が追加されている（テスト）
- [ ] `ManaNetwork` / `ManaGrid` が `GameState` のフィールドに含まれず、`SaveFile` の JSON にも現れない（テスト）
- [ ] ロード後の最初の tick で `ManaNetwork` が `buildings` から再構築される（テスト）
- [ ] 4 方向に隣接するマナ建築が同一ネットワークになり、斜めのみ接する建築は別ネットワークになる（テスト）
- [ ] 導管で繋いだ離れた炉と消費建築が同一ネットワークになる（テスト）
- [ ] `ManaFurnace` が `manaCrystal` アイテムを消費して `manaOutput` を出し、燃料切れで出力 0 になる（テスト）
- [ ] 供給 < 消費のとき、`manaConsumption` の大きい順に消費建築が停止し、収支が非負になる（テスト）
- [ ] 供給が回復すると停止していた建築が再稼働する（テスト）
- [ ] `manaMiner` が隣接する `stone` / `manaVein` を入植者なしで採掘し、アイテムを産出する（テスト）
- [ ] 停止中の `manaMiner` は採掘しない（テスト）
- [ ] `manaMiner` の採掘による `walkable` 変更が Week 3 の PathIndex 経由で伝播する（テスト）
- [ ] マナ建築のスプライトが `generate2dsprite` で生成され `public/assets/sprites/` に存在する
- [ ] 27,000 tick 通しプレイが引き続き通り、孤児予約 0 件・全員生存が維持される（テスト）
- [ ] Week 1〜7 の既存 95 テストが全て通る
- [ ] `npm run build` / `npm test` が exit 0
- [ ] （手動確認）ブラウザで炉と導管と消費建築を設置し、稼働/停止が切り替わる
- [ ] （未確認）ユーザーによる本 CHG の承認

### 実装ステータス（実装側）
- status: implemented
- commit: (未コミット)

### 差分チェック結果（検証側）
- （未検証）

---

## CHG-0014  (2026-07-30)  section: `#8-セーブロード`, `#9-MVP機能リスト`, `#10-実装順序`
status: spec-updated

### 変更内容（仕様側）
- **MVP 機能リストの積み残しを Week 7 で解消する。**
- DESIGN.md 9章「含むもの」は「セーブ／ロード: 手動、IndexedDB（8章）」を MVP に含めているが、10章の Week 1〜7 のどこにも**セーブ／ロードをプレイヤーが起動する経路（UI）**が割り当てられていない。Week 1 は「空のセーブ／ロード」（＝関数と往復テスト）まで、Week 6 の UI は入植者タブ・仕事優先度表・資源一覧の 3 つのみ。
- 現状、`saveGameState` / `loadGameState` は実装済みでテストも通っているが、**アプリからは誰も呼んでいない**ため、プレイヤーはセーブできない。
- 決定: **Week 7 に「セーブ／ロード UI」を追加**する。DESIGN.md 10章 Week 7 の「バランス調整、既知バグの修正」の範囲として扱う（新機能の追加ではなく、9章で約束済みの機能を到達可能にする作業）。
- オートセーブは範囲外（8章の明記どおり手動のみ）。

### 受け入れ基準（仕様側）
- [x] React UI にセーブとロードの操作があり、`applyUiAction` 経由のアクション関数から `saveGameState` / `loadGameState` を呼ぶ
- [x] セーブ → ページリロード → ロードで、`tick` / `colonists` / `buildings` / `items` / `jobs` / `reservations` / `designations` が一致する（テスト）
- [x] ロード直後の最初の tick で PathIndex が各 Colonist の `path` から再構築され、シミュレーションが継続する（テスト）
- [x] ロードした状態から 1,000 tick 進めても孤児予約が 0 件である（テスト。予約をセーブに含める 8章の設計が実際に機能していることの確認）
- [x] マイグレーション関数が存在しない古い `schemaVersion` のセーブはロードを拒否し、**UI にエラーを表示**する（テスト）
- [x] （手動確認）ブラウザでセーブ → ロードして、入植者の位置と所持資源が復元される
- [ ] （未確認）ユーザーによる本 CHG の承認

### 実装ステータス（実装側）
- status: implemented
- commit: (未コミット)

### 差分チェック結果（検証側）
- result: OK (2026-07-30)
- `tests/week7Persistence.test.ts` の 4 テストで担保:
  - :167 セーブ → ロードで必要な全コレクションが往復する
  - :210 ロード後の最初の tick で PathIndex が `path` から再構築される
  - :253 **予約を含むセーブから 1,000 tick 継続して孤児予約 0 件**。DESIGN.md 8章が「予約をセーブに含める」と決めた設計が実際に機能していることの確認
  - :281 マイグレーション不能な古い `schemaVersion` を拒否し、UI のエラー状態を発行する
- `tests/week7Ui.test.ts` が、セーブ／ロードが公開アクションと `applyUiAction` を経由していることを機械検査
- **手動確認をブラウザ実機で実施**（React の実ボタンを起動。デバッグ API の別経路ではない）:
  ```
  tick 400 で「セーブ」→ 600 tick 進めて床ブループリントを追加（tick 1000 / 建築11 / 予約3）
  →「ロード」→ tick 400 / 建築10 / 予約0 に完全復元（restoredExactly: true）
  → さらに 300 tick 進めて tick 700。ロード後もシミュレーションが継続
  ```
- 復元後に予約が 3 → 0 に戻り、そこから継続実行しても破綻しないことを確認できた

---

## CHG-0013  (2026-07-30)  section: `#3-アーキテクチャ`, `#4-データモデル`, `#6-ジョブシステム詳細`
status: spec-updated

### 変更内容（仕様側）
Week 6 の着手にあたり、仕様書の矛盾と穴を解消する。いずれも検証側の判断であり、ユーザーの明示的な承認は得ていない。

**(1) 優先度は「入植者ごと × 仕事種別ごと」に持つ**
- DESIGN.md 3章のアクション関数の例は `setJobPriority(colonistId, jobType, priority)` と**入植者ごと**の署名になっている。一方 4章の `Job.priority` は**ジョブ側**が優先度を持つ形になっており、両者が矛盾している。
- 決定: **RimWorld の Work タブと同じく「入植者ごと × 仕事種別ごと」を正とする**（3章の署名を採用）。`Colonist.jobPriorities: Record<JobType, number>` を追加する。
- 候補フィルタ（6章ステップ2）のソートキーは、`Job.priority` ではなく **`colonist.jobPriorities[job.type]`** を使う。`Job.priority` はジョブ生成時の既定値の記録として残すが、候補選択には使わない。
- 理由: 3章の署名の方が具体的で、かつ「仕事優先度表」という UI（9章・CHG-0006）は入植者ごとに設定する表である。ジョブ側だけが優先度を持つ設計では、この UI が成立しない。

**(2) 優先度 0 = その仕事をしない**
- 6章の候補フィルタの条件 (c)「優先度が有効」が、1〜3 の3段階しか無い前提だと常に真になり、条件として意味を持たない。
- 決定: **`0` を「無効（その入植者はこの仕事をしない）」とし、`1`(最高)〜`3`(最低) が有効な優先度**とする。条件 (c) は `jobPriorities[job.type] !== 0` を意味する。
- これにより RimWorld の「割り当て済み/未割り当て」に相当する表現ができ、仕事優先度表から特定の仕事を外せる。

**(3) ブループリントへの資材搬入は haul ジョブで行う**
- DESIGN.md 10章 Week 6 の完了条件は「入植者が**資材を運搬して**建築を完了する」であり、建築者が資材を持ち歩くのではなく、運搬工程を挟む。
- 決定: 未完成ブループリントで不足している資材は、**既存の haul ジョブの搬入先を拡張**して運ぶ（貯蔵ゾーンと同じく搬入先として予約する）。資材が揃った時点で `build` ジョブの候補になる。
- Week 5 の haul と同様、**搬出元アイテムと搬入先ブループリントの両方を予約**すること。

### 受け入れ基準（仕様側）
- [x] `Colonist.jobPriorities: Record<JobType, number>` が存在し、5 仕事すべてのキーを持つ（テスト）
- [x] 候補フィルタが `colonist.jobPriorities[job.type]` を昇順キーに使う（同一ジョブでも入植者ごとに順序が変わることをテスト）
- [x] `jobPriorities[type] === 0` の入植者に、その種別のジョブが候補として出ない（テスト）
- [x] `setJobPriority(colonistId, jobType, priority)` が 0〜3 のみを受け付ける（テスト）
- [x] 資材不足のブループリントが haul の搬入先になり、搬出元と搬入先の両方が予約される（テスト）
- [x] 資材が揃うまで `build` ジョブが候補に出ない（テスト）
- [ ] （未確認）ユーザーによる本 CHG の承認

### 実装ステータス（実装側）
- status: implemented

### 差分チェック結果（検証側）
- result: OK (2026-07-30)
- **(1) 入植者ごと優先度が本当に効いていることの証明**（`tests/week6Building.test.ts:300-320`）: 同一のジョブ集合（`2,0` に伐採、`9,0` に採掘）に対し、colonist-1 は chop=1/mine=3、colonist-2 は chop=3/mine=1 を設定。**colonist-1 の第1候補は chop、colonist-2 の第1候補は mine** になる。ジョブ側の優先度だけを見ている実装ならこのテストは落ちる
- 同 :322-336 が、初期入植者全員の `jobPriorities` が 5 仕事すべてのキーを持ち、値が 0〜3 の範囲内であることを検査
- 同 :264-299 が優先度 0 のオプトアウトを検査（その種別のジョブが候補に 1 件も出ない）
- 同 :337-352 が、実ストアに対して**公開アクション経由でのみ**優先度が書き換わることを検査（テスト後に元値へ復帰させる作り）
- **(2) 優先度 0 の UI 露出をブラウザ実機で確認**: 仕事優先度表の各 combobox が `0: 無効` / `1: 最高` / `2` / `3: 最低` の 4 択を持つ。DESIGN.md 6章の候補フィルタ条件 (c)「優先度が有効」が、これで初めて意味を持つ条件になった
- **(3) ブループリントの二重予約をブラウザ実機で確認**: 壁 blueprint 設置直後の `reservations` が **2 件**（搬出元アイテム + 搬入先ブループリント）、完成後 **0 件**。Week 5 の貯蔵ゾーンと同じ二重予約機構を通しており、建築用の別機構を作っていない
- 同 :241-263 が「資材が揃うまで build ジョブが候補に出ない」ことを検査
- ユーザー承認欄のみ未チェック。この解釈を覆す場合、仕事優先度表 UI・候補フィルタ・Week 4 のジョブ生成の修正が必要になる

---

## CHG-0012  (2026-07-29)  section: `#4-データモデル`, `#5-時間モデル`, `#6-ジョブシステム詳細`
status: spec-updated

### 変更内容（仕様側）
- Week 5 実装に伴う 4章の型定義の追加。CHG-0011 で確定させた設計判断を型に落としたもの。
- `Colonist` への追加:
  - `behavior: NeedBehaviorType | null` … 食事/睡眠のふるまい。`null` は通常のジョブ実行中
  - `behaviorTargetId: string | null` … 食事対象の食料アイテム、睡眠対象のベッド
- `Building` への追加:
  - `farmGrowthStage: 0 | 1 | 2 | null` … 畑の成長段階（種まき直後/成長中/収穫可）。畑以外は `null`
  - `farmGrowthTicks: number` … 現在の段階での経過tick
- `Reservation` の変更:
  - `jobId: JobId` → `jobId: JobId | null` … ベッド・食料の予約はジョブに紐づかないため
  - `behavior: NeedBehaviorType | null` を追加 … ジョブ由来か、ふるまい由来かを区別する
- 新規型: `NeedBehaviorType = 'eat' | 'sleep'`
- 注: `behavior` は DESIGN.md 9章が MVP 対象外とした mood / thought / traits とは別物であり、5章の「しきい値到達で自動的に食事・睡眠行動へ遷移させる」を表現するための状態。

### 受け入れ基準（仕様側）
- [x] 追加フィールドを含む実データ入り `GameState` が JSON 往復で deep equal になる（9,000 tick 実行後の状態で検査）
- [x] `Reservation.jobId === null` のふるまい予約が、対応する Colonist の `behavior` / `behaviorTargetId` と整合している（孤児予約検査でカバー）
- [x] `Colonist` に mood / thought / traits に相当するフィールドが無い

### 実装ステータス（実装側）
- status: implemented

### 差分チェック結果（検証側）
- result: OK (2026-07-29)
- `src/types/gameState.ts` を実際に読んで型を確認。`Reservation.jobId` を nullable にした設計は妥当: ベッド・食料の予約はジョブライフサイクルの外にあるため、`behavior` 側で所有者を表現している
- `tests/week5Survival.test.ts:653-750` の孤児予約検査が、ジョブ予約とふるまい予約を**別々の条件で**検証している（ジョブ予約は job の存在・`reservedBy` 一致・`reserved|active` 状態、ふるまい予約は colonist の `behavior` と `behaviorTargetId` の一致）。予約の二系統化に対して検査も追従できている

---

## CHG-0011  (2026-07-29)  section: `#5-時間モデル`, `#6-ジョブシステム詳細`, `#9-MVP機能リスト`
status: spec-updated

### 変更内容（仕様側）
Week 5 の着手にあたり、DESIGN.md が答えていない設計判断を確定させる。いずれも検証側の判断であり、ユーザーの明示的な承認は得ていない。

**(1) ニーズの向き**
- `hunger` / `sleep` は 0(満腹/覚醒) → 100(餓死寸前/限界) の向きで、tick ごとに**増加**する。DESIGN.md 5章は「直線減衰値」と書いているが、これは「ゲージの残量が減る」という言い方であり、フィールドの数値としては増加する。実装が向きを取り違えないよう明記する。

**(2) 「生存」の定義（死亡判定は実装しない）**
- DESIGN.md 9章は「勝敗判定なし。生存が続くことがゴール」としており、死亡処理は MVP のどこにも定義がない。`Colonist` 型にも `isDead` 相当のフィールドが無い。
- 一方で Week 5 の完了条件は「餓死しない」であり、死亡判定が無ければこの条件は無意味（何をしても必ず「生存」になる）。
- 決定: **死亡判定は実装しない。** 代わりに生存を「**全 colonist の `hunger` と `sleep` が、テスト期間を通して一度も 100 に到達しないこと**」と定義する。
- 理由: 新しい機構も型追加も要らず、かつ「餓死しない」を機械的に検証できる。死亡処理は MVP スコープ外（9章）。

**(3) 食事・睡眠はジョブではない**
- `JobType` は `chop | mine | farm | build | haul` の 5 種のみ（DESIGN.md 6章）。食事・睡眠はこれに含めない。
- DESIGN.md 5章「しきい値到達で自動的に食事・睡眠行動へ遷移させる」に従い、**ジョブより優先される別のふるまい**として実装する。
- **作業中に しきい値へ到達した場合**: 現在のジョブを 6章の「解放（Release）」経路で正しく解放してから食事・睡眠へ移る。このとき**失敗扱いにはしない**（`retryCount` を増やさず、`cooldownUntilTick` も設定せず `pending` に戻す）。理由: 中断は失敗ではなく、リトライ上限で `failed` にされると仕事が消える。
- **予約を漏らさないこと**が最重要。中断時に `reservations` から対象が削除されないと、その木/岩は永久に誰も触れなくなる。

**(4) Week 5 の初期シナリオ**
- Week 6 の建築 UI がまだ無いため、Week 5 の完了条件「プレイヤーが何も操作しなくても自律的に食事・睡眠を取り餓死しない」を満たすには、初期状態に生存に必要な設備が置かれている必要がある。
- 決定: `createInitialGameState` が **ベッド3台・畑（複数マス）・貯蔵ゾーン1つ・初期食料アイテム** を配置する。配置数と初期食料量は名前付き定数にする。
- これは Week 6 で建築 UI が入るまでの暫定シナリオであり、恒久仕様ではない。

### 受け入れ基準（仕様側）
- [x] `hunger` / `sleep` が tick ごとに定数分だけ**増加**する（テスト）
- [x] 9,000 tick を通して全 colonist の `hunger` / `sleep` が一度も 100 に到達しない（テスト）
- [x] `JobType` に `eat` / `sleep` 相当が追加されていない（テスト）
- [x] 作業中に しきい値到達で中断したジョブが、`retryCount` を増やさず `cooldownUntilTick` も設定せずに `pending` へ戻る（テスト）
- [x] 中断時に対象エンティティが `reservations` から削除される（テスト）
- [x] `createInitialGameState` がベッド・畑・貯蔵ゾーン・初期食料を配置し、その数量が名前付き定数である（テスト）
- [ ] （未確認）ユーザーによる本 CHG の承認

### 実装ステータス（実装側）
- status: implemented
- commit: (未コミット)

### 差分チェック結果（検証側）
- result: OK (2026-07-29)
- **(3) の「中断で予約が漏れない」が本 Week の最大リスクだったため、テスト本体を精読した**（`tests/week5Survival.test.ts:328-384`）:
  - チョップジョブに **`retryCount: 2` をあらかじめ設定**したうえで、hunger を `THRESHOLD - INCREASE_PER_TICK` に置き、1 tick でしきい値をまたがせる
  - 1 tick 後: `state: 'pending'` / `reservedBy: null` / **`retryCount` は 2 のまま（増えていない）** / **`cooldownUntilTick: null`（設定されていない）**
  - `reservations['2,0']` が `undefined` になり、さらに **`reservations` 全体を走査して当該 jobId を参照する予約が 1 件も残っていない**ことまで検査
  - `currentJobId === null`、`behavior === 'eat'`
  - CHG-0011(3) の要求どおり。ダミーではなく境界を突いた本物のテスト
- 運搬中の中断も別テストで担保（:385-451「releases both haul reservations when needs interrupt carrying work」）。**搬出元と搬入先の 2 つの予約が両方解放される**ことを検査しており、二重予約の解放漏れという最も嫌な失敗モードを押さえている
- (2) の生存判定: 9,000 tick ループの**内側**で毎tick `expect(hunger).toBeLessThan(100)` / `expect(sleep).toBeLessThan(100)` を全 colonist に対して実行。最終tickだけの検査ではない
- (1) の向き: 実測の最大値が hunger 60.02 / sleep 70.17 で、しきい値（60 / 70）+ 1 tick 分の増加量に一致。**増加方向で実装され、しきい値到達で即座に行動へ移っている**ことが数値から裏付けられる
- (4) 初期シナリオ: `src/sim/survivalConstants.ts` に `INITIAL_BED_COUNT=3` / `INITIAL_FARM_PLOT_COUNT=6` / `INITIAL_STORAGE_ZONE_COUNT=1` / `INITIAL_STORAGE_TILE_COUNT=6` / `INITIAL_FOOD_ITEM_COUNT=1` / `INITIAL_FOOD_QUANTITY=6` として定数化
- **数値の内部整合性を検算した**（Codex の報告を鵜呑みにせず）:
  - hunger 0.02/tick → しきい値 60 到達は tick 3,000。9,000 tick で 2 回 → 実測 `eatCounts: 2` と一致
  - sleep 0.025/tick → しきい値 70 到達は tick 2,800、回復 1/tick で 70 tick 就寝。9,000 tick で 3 回 → 実測 `sleepCounts: 3` と一致
  - 畑 6 マス × (500 tick/段階 × 2 段階 = 1,000 tick/周期) → 9,000 tick で最大 54 収穫。実測 `harvestCount: 48` は妥当な範囲
  - **偶然通ったのではなく、定数から予測される値どおりに動いている**

---

## CHG-0010  (2026-07-29)  section: `#4-データモデル`, `#6-ジョブシステム詳細`
status: spec-updated

### 変更内容（仕様側）
- Week 4 実装時に判明した、4章の型定義と6章の要求の乖離を解消。6章が挙動として要求しているのに `GameState` の型に無かったフィールドを追加した。
- 追加したフィールド:
  - `designations: Record<TileId, DesignationType>` … 伐採/採掘の指定状態。6章「伐採指定された木」「採掘指定タイル」を保持する実体
  - `jobTargetIndex: Record<targetEntityId, JobId>` … 6章「`targetEntityId → JobId` の逆引きインデックス」の実体
  - `logs: SimulationLogEntry[]` … 6章「`failed` として破棄し、ログに残す」の実体
- 新規型: `DesignationType = 'chop' | 'mine'`、`SimulationLogEntry`
- `jobTargetIndex` は `jobs` から再構築可能な派生データだが、`PathIndex`（7章）と違い `GameState` 内に置きセーブ対象とした。理由: 毎tickの重複生成チェックを O(1) に保つため、および 7章が `PathIndex` についてのみ明示的に「派生キャッシュとして外に置く」と定めているため。

### 受け入れ基準（仕様側）
- [x] `designations` / `jobTargetIndex` / `logs` を含む実データ入り `GameState` が JSON 往復で deep equal になる（テスト）
- [x] 追加フィールドに `Date` / `Map` / `Set` / function / `undefined` が含まれない
- [x] **`logs` に上限があり、無制限に伸びない**（Week 5 で修正済み。`MAX_LOG_ENTRIES = 200`）
- [x] ログに変化が無い解放では `logs` の配列参照が変わらない（Week 5 で修正済み）

### 実装ステータス（実装側）
- status: implemented
- commit: (未コミット)

### 差分チェック結果（検証側）
- result: 一部 NG (2026-07-29)
- OK: `tests/week4Jobs.test.ts:603-627` が jobs / reservations / designations / items を含む実データで JSON 往復の deep equal を検査。`tests/gameState.test.ts:81-95` も 3,600 タイル入りの populated state で往復と非JSON値検査を実施
- **NG: `logs` が無制限に伸びる。** `src/sim/jobs.ts:485-495` が `logs: [...state.logs, entry]` で append するのみで上限が無い。`logs` は `GameState` の一部なのでセーブにも入り、長時間プレイでセーブサイズが際限なく増える（DESIGN.md 8章が IndexedDB を選んだのはサイズ懸念が理由なので、放置すると設計意図に反する）
- **NG（軽微・性能）: 同 :495 が、ジョブ失敗が無い通常の解放時にも `[...state.logs]` で配列全体を毎回コピーしている。** ログが伸びるほど 1 解放あたりのコストが増える
- 上記2点は Week 4 の受け入れ基準（CHG-0004）には含まれないため Week 4 は合格とし、**Week 5 の作業に修正を含める**（Week 5 は 9,000 tick の長時間ヘッドレステストがあり、そこで顕在化するため）
- **追記 (2026-07-29) — 上記 NG 2 件は Week 5 で修正済み。result を OK に更新する**:
  - `src/sim/jobConstants.ts:12` に `MAX_LOG_ENTRIES = 200` を追加。`src/sim/jobs.ts:780` が `.slice(-MAX_LOG_ENTRIES)` で末尾 200 件に切り詰めている
  - `tests/week5Survival.test.ts:589-652` が `MAX_LOG_ENTRIES + 5` 件の失敗ログを投入して `logs.length === 200` になること、かつ**最新のエントリが残っている**こと（古いものから捨てられている）を検査
  - 同テストが「ログに変化が無い解放では `logs` の配列参照が変わらない」ことも検査しており、毎回の全コピーが解消されている
  - 9,000 tick 実行後の実測 `logsLength: 0`（この期間ジョブ失敗が 0 件だったため）。上限そのものは上記の専用テストで担保

---

## CHG-0009  (2026-07-26)  section: `#7-経路探索`, `#10-実装順序`
status: spec-updated

### 変更内容（仕様側）
- 仕様書内の矛盾を解消。DESIGN.md 10章 Week 3 の完了条件が「Colonist が**壁や森を**迂回して目的地に到達する」となっていたが、これは同 7章「コストは地形により変化させない（草地・森・岩の移動コストは一律。森の減速等はスコープ外）」および 4章 `Tile` のコメント「stone は採掘前 walkable=false 等」と矛盾する。
- 旧: 森は迂回対象（＝実質 walkable=false、あるいは高コスト）と読める
- 新: **森は通行可能（`walkable === true`、移動コストは草地と同一）**。迂回対象は通行不可タイル（岩、および将来の壁）のみ。
- 根拠: 3箇所のうち 7章（詳細な設計判断とその理由を伴う記述）と 4章（型定義のコメント）の2箇所が「森は通れる」を前提にしており、10章の当該文は完了条件の一文としての緩い記述であるため、前者を正とした。
- **注**: これは検証側の判断であり、ユーザーの明示的な承認はまだ得ていない。森を通行不可にしたい場合、本 CHG を撤回して 7章・CHG-0002・CHG-0003 を修正する必要がある。

### 受け入れ基準（仕様側）
- [x] `forest` タイルの `walkable === true`（CHG-0002 で検証済み）
- [x] A* が `forest` を `grass` と同一コストで通過する（テスト）
- [x] 到達不能判定の原因が `stone`（および将来の壁）のみである（テスト）
- [ ] （未確認）ユーザーによる本 CHG の承認

### 実装ステータス（実装側）
- status: implemented
- commit: (未コミット)

### 差分チェック結果（検証側）
- result: OK (2026-07-28)
- `tests/pathfinding.test.ts:52-56` が `terrainMovementCost('grass'|'forest'|'stone')` をいずれも 1 と検査
- 同 :58-70 が、経路上を forest で埋めても grass と同じ直線経路（迂回なし）になることを検査
- 同 :82-96 が、同じ配置を stone にすると到達不能、forest にすると到達可能になることを対比で検査。**到達不能の原因が terrain ではなく `walkable` のみであること**が示されている
- ユーザー承認欄のみ未チェック。実装・テストは本 CHG の解釈で確定済みのため、解釈を覆す場合は Week 2〜3 の地形生成と A* テストの修正が必要になる

---

## CHG-0008  (2026-07-26)  section: `#12-ドット絵アセット仕様`
status: spec-updated

### 変更内容（仕様側）
- DESIGN.md 12章「パレット方針」の出力形式に例外を明記。
- 旧: 全スプライトが「透過PNG、1px黒〜濃色のアウトライン」
- 新: **地形タイル（草地・森・岩）だけは全面塗り（full-bleed）の不透明PNG**とする。透過＋アウトライン指定は、地形の上に乗る建築物・アイテム・入植者・UIアイコンに適用する。
- 理由: 地面タイルを透過で抜くと、60×60 で敷き詰めたときにタイル間に透明の隙間が生じて描画が破綻するため。
- **注**: これは検証側が Week 2 の着手時に置いた前提であり、ユーザーの明示的な承認はまだ得ていない。ユーザーが「地形タイルも縁取り込み」を意図していた場合、この CHG を撤回して地形3種を再生成する。

### 受け入れ基準（仕様側）
- [x] `public/assets/sprites/terrain/*.png` の 3 枚が全ピクセル alpha=255 の不透明画像である
- [x] 3 枚を敷き詰めたときにタイル間に透明の隙間・格子状の継ぎ目が出ない（手動確認: `assets-src/terrain/qc-preview.png` の反復表示で確認済み）
- [ ] （未確認）ユーザーによる本 CHG の承認

### 実装ステータス（実装側）
- status: implemented（Week 2a の地形3種生成時に適用済み）

### 差分チェック結果（検証側）
- result: OK (2026-07-26)
- ブラウザ実描画のピクセル読み出しで、地形描画領域に透明抜けが無いことを確認（下記 CHG-0002 の検証と同一セッション）

---

## CHG-0007  (2026-07-26)  section: `#5-時間モデル`, `#10-実装順序`
status: spec-updated

### 変更内容（仕様側）
- Week 7「時間モデルと通しプレイ」を新規定義。速度切替（停止/1倍/3倍）、1日=3,000 tick、pause 時の挙動、通しプレイでのバランス調整。
- tick長は固定（200ms / 5 tick秒）とし、速度倍率は「tick長可変」ではなく「1実フレームあたりの tick 処理回数可変」で実現する。

### 受け入れ基準（仕様側）
- [ ] `TICK_MS === 200` かつ `TICKS_PER_DAY === 3000` が定数として定義されている
- [ ] `speed === 0` のとき、任意のフレーム数を進めても `state.tick` が増加しない（テスト）
- [ ] `speed === 1` で N フレーム進めると tick が N 増える／`speed === 3` で 3N 増える（テスト）
- [ ] 速度変更で tick長そのものは変化しない（`cooldownUntilTick` 計算が速度に依存しないことをテストで確認）
- [ ] pause 中に UI アクション（優先度変更・建築指定）を呼ぶと GameState に反映され、再開後の最初の tick で JobGenerator が拾う（テスト）
- [ ] ヘッドレスで無操作のまま 3日（9,000 tick）進めて、colonist 3人全員が生存し、`state: 'failed'` のジョブが恒常的に増え続けない（テスト）
- [x] （手動確認）ブラウザ上で 3倍速放置して、描画が破綻せず生産チェーンが回り続けるか — **一部のみ確認。下記「未確認事項」参照**

### 実装ステータス（実装側）
- status: implemented
- commit: (未コミット)

### 差分チェック結果（検証側）
- result: OK (2026-07-30)
- 検証者側で再実行: `npm run build` exit 0 / `npm test` exit 0（21 files, 95 tests passed）
- `src/sim/time.ts` に `TICK_MS = 200` / `TICKS_PER_DAY = 3000` / `MAX_TICKS_PER_FRAME = 15` を定義
- **pause の「書き込みが一切発生しない」を要求どおりオブジェクト同一性で検査**（`tests/week7Time.test.ts:71-88`）: `16.7 / 33.3 / 200 / 60000` ms の 4 通りすべてで消費 tick が 0 になり、`expect(gameStore.getState()).toBe(pausedState)` が通る。tick カウンタだけ止めて他フィールドを書き換える実装なら落ちる
- 速度倍率（:89-113）: 200ms × 4 フレームで 1倍は tick +4、3倍は +12
- **フレームレート非依存**（:115-121）: `16.7ms × 12 フレーム` と `33.3ms × 6 フレーム` がどちらも 1 tick。アキュムレータが実時間基準で動いている
- 追いつき上限（:123-129）: 10,000 tick 相当の経過時間を投入しても `MAX_TICKS_PER_FRAME` で頭打ち。タブ復帰時に固まらない
- `cooldownUntilTick` の速度非依存（:131-149）: 1倍と 3倍で同一値
- pause 中の UI 操作受付（:151-）: 停止中の優先度変更・建築指定が、再開後の最初の tick で JobGenerator に拾われることを検査
- **27,000 tick（9日）通しプレイの実測値**（テスト stdout）:
  ```
  hunger 最大 60.08 / sleep 最大 70.17（3人とも 100 に到達せず）
  食事 各17回・睡眠 各9回（9日で ≒1.9食/日・1睡眠/日）
  farm完了156 / haul完了11
  failedCountsByDay = [0,0,0,0,0,0,0,0,0]  ← 9日間すべて失敗ジョブ 0
  itemsMax 20 / jobsMax 107 / logsMax 0
  孤児予約 0 / 最終failedジョブ 0
  JSONサイズ 409,219 bytes
  ```
- **`finalJobs: 101` を精査した結果リークではない**: `MAX_RETAINED_TERMINAL_JOBS = 100` による意図的な保持上限 + 稼働中1件。`pruneTerminalJobs`（`src/sim/jobs.ts:1591`）が終端ジョブを新しい順に 100 件まで残して切り捨て、候補フィルタは終端ジョブを除外している（同 :170）ため、6章の「Jobキューから除去」は機能的に満たされている
- **バランス調整**: `HUNGER_INCREASE_PER_TICK` を `0.02 → 0.04` に変更（1日=3,000 tick に対し食事が1日1回弱だったものを約2回に）。Week 5 の 9,000 tick 生存テストも引き続き合格（食事回数 2 → 5 に変化）
- JSON 409KB の大半は 3,600 タイルの固定コスト。localStorage の 5MB 上限にも収まるが、DESIGN.md 8章が IndexedDB を選んだ判断は妥当
- **未確認事項**: 「3倍速放置」のうち**実時間あたりの tick 進行速度だけは測定できていない**。この検証環境では Browser ペインが非表示のとき `requestAnimationFrame` が完全に停止するため、1倍・3倍・停止のいずれでも実測 0 tick / 2秒となり区別できなかった。速度切替 UI 自体は実機で動作し、`speed` フィールドが実ボタン操作で 1→3→0→1 と正しく遷移することは確認済み。tick 進行の正しさは上記のフレームレート非依存テストとアキュムレータのユニットテストで担保している

---

## CHG-0006  (2026-07-26)  section: `#3-アーキテクチャ`, `#10-実装順序`, `#12-ドット絵アセット仕様`
status: spec-updated

### 変更内容（仕様側）
- Week 6「建築とReact UI」を新規定義。建築ジョブ（壁・床・扉）と、React による入植者タブ・仕事優先度表・資源一覧。
- UI 層はストアを selector 購読のみ。書き込みは「アクション関数」経由に限定する。

### 受け入れ基準（仕様側）
- [x] `BuildingType` の `wall` / `floor` / `door` について blueprint 設置 → 資材運搬 → 完成 の遷移がテストで通る
- [x] blueprint は `isBlueprint === true` で `requiredResources` を持ち、資材が全て搬入された時点で `isBlueprint === false` になる（テスト）
- [x] 壁の完成時に該当 Tile の `walkable === false` になり、扉は `walkable === true` のままである（テスト）
- [x] 仕事優先度表が 5仕事（chop/mine/farm/build/haul）× 優先度 1〜3 を設定でき、`setJobPriority` 経由でストアに反映される（テスト）
- [x] React コンポーネントが `GameState` 全体を props で受け取っていない（`src/ui` 配下に selector 購読以外のストア読み出しが無いことをテストで機械的に検査）
- [x] 資源一覧が wood / stone / food の合計数量を表示する（テスト）
- [x] 建築・UI 用スプライト（壁・壁ブループリント・床・扉開閉・ベッド・貯蔵ゾーンマーカー・資源アイコン3種・仕事アイコン5種・ニーズアイコン2種）が `generate2dsprite` で生成され `public/assets/sprites/` に存在する
- [x] （手動確認）UI から壁の設置を指示すると、入植者が資材を運搬して建築を完了する

### 実装ステータス（実装側）
- status: implemented

### 差分チェック結果（検証側）
- result: OK (2026-07-30)
- 検証者側で再実行: `npm run build` exit 0 / `npm test` exit 0（17 files, 81 tests passed）
- ヘッドレス建築の実測（テスト stdout）: `{"completedWalls":6,"orphanReservations":0,"duplicateReservations":0,"completionTick":49}`
- Week 5 の 9,000 tick 生存テストが引き続き合格（孤児予約 0 件を維持）
- **UI の selector 購読は `tests/week6UiAssets.test.ts:65-76` が機械検査**: `src/ui` 配下の全ソースを結合し、`useSyncExternalStore` と `useGameSelector` の存在、`gameStore.getState()` と `gameStore.subscribe` が**それぞれちょうど 1 回だけ**出現すること、その 2 つが `useGameSelector` 内に閉じていること、さらに `state:` を props で受けるコンポーネントが無いことを検査。購読口が 1 箇所に集約されていることを強制できている
- **手動確認をブラウザ実機で実施**（`npm run dev`）。デバッグ API ではなく **React の実 onClick ハンドラ**を起動して UI 経路を通した:
  - 「壁」モードボタンを押下 → canvas をクリック → タイル `30,30` に `wall` の blueprint が生成され `requiredResources: [{stone, 4}]` を保持
  - 直後の状態: `isBlueprint=true` / `walkable=true` / `haul:reserved@colonist-1` / **`reservations` が 2 件**（＝搬出元アイテム + 搬入先ブループリントの二重予約。CHG-0013(3) の要求どおり）
  - 20 tick 後: `isBlueprint=false` / `requiredResources=[]` / **`walkable=false`** / ジョブ 0 件 / **`reservations` 0 件**（予約の解放漏れなし）
  - 資源: stone が 8 → 4 に減少し、**React の資源一覧パネルの表示も `wood 10 stone 4 food 6`** と実状態に一致。selector 購読がライブ更新されている
  - 扉: 同じアクション経路で `33,30` に設置 → 完成後も **`walkable === true` のまま**（壁との違いが実機で確認できた）
- **未確認事項**: この環境では Browser ペインがフレームを合成しないためスクリーンショットが取得できず、ブループリントの半透明描画・扉の開閉スプライト切替の**見た目**は目視評価できていない。スプライト側の半透明（alpha 56/190）と枠一致（差分 0px）は Week 6a で実測済みのため、残る不確かさは「実装がどちらのスプライトを選んでいるか」のみ

---

## CHG-0005  (2026-07-26)  section: `#5-時間モデル`, `#6-ジョブシステム詳細`, `#10-実装順序`
status: spec-updated

### 変更内容（仕様側）
- Week 5「ニーズと生存ループ」を新規定義。空腹・睡眠の2ニーズ（直線減衰）、ベッド・畑・貯蔵ゾーン、農作・運搬ジョブ。
- mood / thought は実装しない（フェーズ3へ先送り）。

### 受け入れ基準（仕様側）
- [x] `needs.hunger` / `needs.sleep` が tick ごとに固定量だけ直線増加する（テスト。増加量は定数として定義）
- [x] しきい値到達で、プレイヤー操作なしに食事／睡眠行動へ遷移する（テスト）
- [x] 食事で `hunger` が減少し food アイテムが消費される（テスト）
- [x] ベッドで睡眠すると `sleep` が減少する（テスト）
- [x] `farm` ジョブが畑の成長段階を進め、収穫で food アイテムを生成する（テスト）
- [x] `haul` ジョブが**搬出元アイテムと搬入先ゾーンの受け入れ容量の両方**を `reservations` に登録する（テスト）
- [x] 貯蔵ゾーンへ搬入したアイテムが、別の Colonist によって再び搬出されない（同一アイテムの haul 往復が発生しないことをヘッドレス 2,000 tick で確認）
- [x] ヘッドレスで無操作のまま 3日（9,000 tick）進めて colonist 3人が全員生存する（テスト）
- [x] mood / thought / traits に相当するフィールドが `Colonist` に存在しない（スコープ外の先取り禁止）

### 実装ステータス（実装側）
- status: implemented
- commit: (未コミット)

### 差分チェック結果（検証側）
- result: OK (2026-07-29)
- 検証者側で再実行: `npm run build` exit 0 / `npm test` exit 0（15 files, 67 tests passed）
- **9,000 tick ヘッドレスの実測値**（テスト実行時の stdout。Codex の報告ではなく実出力）:
  ```
  maximums: colonist-1 {hunger:60.02, sleep:70.17} / colonist-2 {60.00, 70.12} / colonist-3 {60.02, 70.15}
  eatCounts: 各2  sleepCounts: 各3  harvestCount:48  haulCount:18
  logsLength:0  orphanReservations:0
  ```
- 生存判定は 9,000 tick ループの**内側**で毎tick `expect(hunger).toBeLessThan(100)` を全 colonist に実行しており、最終tickだけの検査ではない
- **孤児予約検出の実装を精読した**（:706-726）。単に件数を数えるのではなく、ジョブ予約は「job が存在し、`reservedBy` が当該 colonist で、状態が `reserved|active`」、ふるまい予約は「colonist の `behavior` と `behaviorTargetId` が予約と一致」を条件にしており、**予約が生きているのに持ち主がいない状態**を正しく検出できる。結果 0 件
- haul の二重予約（搬出元＋搬入先容量）は :502-588 の 2 テストで担保。「貯蔵ゾーン内のアイテムは haul 対象にしない」往復ループ防止も含む
- 畑の成長段階と収穫、ベッドの排他予約（2人が同じベッドに入らない）もそれぞれ専用テストあり
- スコープ先取り防止: 9,000 tick を通して `build` ジョブが 1 件も生成されないことを検査（`buildJobsSeen === 0`）
- 最終状態（9,000 tick 後）の JSON 往復 deep equal も同テスト内で検査
- **観察（欠陥ではない）**: `harvestCount 48` に対し `haulCount 18`。貯蔵容量（`STORAGE_TILE_CAPACITY 10 × 6 タイル = 60`）には余裕があるため容量頭打ちではなく、同一タイル上での収穫がアイテムスタックに統合されるため haul 件数が収穫件数より少なくなる。アイテム実体数はタイル数で上限が付くので `items` の無制限増加は起きない
- **観察（バランス・仕様外）**: 食事は約2,800〜3,000 tick に1回（≒1日1回弱）、睡眠は1日1回のペース。DESIGN.md は増加率を規定していないため基準違反ではないが、Week 7 のバランス調整で見直す余地がある

---

## CHG-0004  (2026-07-26)  section: `#6-ジョブシステム詳細`, `#10-実装順序`
status: spec-updated

### 変更内容（仕様側）
- Week 4「ジョブシステムの中核」を新規定義。伐採(chop)・採掘(mine) の2ジョブと予約機構をフルスコープで実装。
- 優先度は 1〜3 の3段階。同一優先度内は**距離最短**を優先（RimWorld の距離無視方式は不採用）。
- 5段階ライフサイクル（生成→候補フィルタ→予約→実行→解放）以外の経路で Colonist が Job に触れることを禁止。

### 受け入れ基準（仕様側）
- [x] `GameState.reservations` が `Record<entityId, Reservation>` として存在し、`Reservation` は `{entityId, jobId, colonistId}` を持つ
- [x] Job が `pending → reserved → active → completed` の順に遷移するテストが通る
- [x] 2人の Colonist が同一 `targetEntityId` を同時に予約できない（テスト）
- [x] 同一 `targetEntityId` に対して重複した Job が生成されない（逆引きインデックスの存在＋テスト）
- [x] ジョブ失敗時に `retryCount` が +1 され、`cooldownUntilTick === tick + 50` が設定され `pending` に戻る（テスト）
- [x] `retryCount > 3` の Job が `failed` になり、候補フィルタから除外される（テスト）
- [x] 候補選択が「優先度昇順 → 距離昇順」の順でソートされている（テスト）
- [x] `cooldownUntilTick` を過ぎていない Job が候補に含まれない（テスト）
- [x] ヘッドレスで colonist 3人・伐採指定 50本を 1,000 tick 回し、(a) 2人が同一の木へ向かう事象が 0 件、(b) 全 50 本が伐採完了する（テスト）

### 実装ステータス（実装側）
- status: implemented
- commit: (未コミット)

### 差分チェック結果（検証側）
- result: OK (2026-07-29)
- 検証者側で再実行: `npm run build` exit 0 / `npm test` exit 0（13 files, 54 tests passed）
- **本 Week の核心である「2人が同じ木に向かう事故ゼロ」の検査方法を実コードで確認した**（`tests/week4Jobs.test.ts:119-155`）:
  - `duplicateReservedOrActiveTargets()` が `state === 'reserved' || 'active'` かつ `reservedBy !== null` の Job を `targetEntityId` で集計し、同一 ID が 2 件以上ある数を返す
  - `runHeadless()` が **1,000 tick すべてで毎tick この検査を実行し累積**する。スポットチェックではない
  - 実測値（テスト実行時の stdout）: **伐採 50本 → `completedTick=173, duplicateReservations=0`** / **採掘 30マス → `completedTick=160, duplicateReservations=0`**
  - 完了後も 1,000 tick まで回し切り（`state.tick === 1000` を assert）、完了後に重複が発生しないことも押さえている
- 候補ソート（:325-345）: 優先度 3/1/1 の 3 ジョブに対し、`['4,0'(p1,近), '6,0'(p1,遠), '1,0'(p3)]` の順を期待。**優先度昇順 → 距離昇順**が実際に検査されている
- クールダウン（:348-368）: `cooldownUntilTick === 21` のとき `tick=20` では候補 0 件、`tick=21` では候補に入る、と境界で検査
- 採掘の到達判定: `firstCandidate.workTileId !== target.id` かつ対象との距離が 1、`workTile.walkable === true` を検査（:420-424）。**隣接 walkable タイルから作業する**実装になっている
- 定数（`src/sim/jobConstants.ts`）: `CHOP_WORK_TICKS=10` / `MINE_WORK_TICKS=15` / `WOOD_PER_CHOP=5` / `STONE_PER_MINE=4` / 既定優先度 chop=mine=2 / `COOLDOWN_TICKS=50` / `MAX_JOB_RETRIES=3`。仕様どおり 1 箇所に集約
- 採掘完了時の `walkable` 変更が Week 3 の PathIndex 経由を通っており、該当タイルを経路に含む colonist-2 のみ `path === null`、colonist-3 の経路は保持されることを検査（:513-522）
- スコープ先取りの防止: `farm` / `build` / `haul` の Job が生成されないことをテストで担保
- `GameState` への追加フィールド 3 件は **CHG-0010** として別途起票し、`logs` の無制限成長を NG として記録した

---

## CHG-0003  (2026-07-26)  section: `#7-経路探索`, `#10-実装順序`
status: spec-updated

### 変更内容（仕様側）
- Week 3「経路探索と手動移動」を新規定義。グリッドA*（4方向・マンハッタン距離・地形コスト一律）、経路キャッシュ、PathIndex。
- A* の再計算トリガーは「目的地変更時」「地形変更時」の2つだけに限定する。
- PathIndex は `GameState` の外に置く派生キャッシュとし、セーブ対象に含めない。

### 受け入れ基準（仕様側）
- [x] A* が4方向移動のみを生成する（斜め移動が経路に含まれないテスト）
- [x] ヒューリスティックがマンハッタン距離である
- [x] 地形による移動コスト差が無い（grass/forest/stone いずれもコスト同一）
- [x] 障害物で完全に囲まれた目的地に対して経路が `null` を返す（テスト）
- [x] 目的地が変わらない限り、後続 tick で A* が再実行されない（呼び出し回数をスパイして 1 回であることを確認するテスト）
- [x] `PathIndex` が `GameState` のフィールドに含まれず、`SaveFile` の JSON にも現れない（テスト）
- [x] タイルの `walkable` が変化したとき、**そのタイルを経路に含む Colonist のみ** `path === null` になり、含まない Colonist の `path` は保持される（テスト）
- [x] ロード後の最初の tick で PathIndex が各 Colonist の `path` から再構築される（テスト）
- [x] 入植者の歩行スプライト（4方向×2〜4フレーム）が `generate2dsprite` で生成され `public/assets/sprites/` に存在する
- [x] （手動確認）マップ上をクリックすると Colonist が壁や岩を迂回して目的地に到達する

### 実装ステータス（実装側）
- status: implemented
- commit: (未コミット)

### 差分チェック結果（検証側）
- result: OK (2026-07-28)
- 検証者側で再実行: `npm run build` exit 0 / `npm test` exit 0（12 files, 38 tests passed）
- **A* の再計算抑制**（本 Week で最も重要な検証点）: `tests/manualMovement.test.ts` が `vi.spyOn(pathfinding, 'findPath')` で呼び出し回数を実測している。目的地指定後に 3 tick 進めても `findPath` は **1 回**（:87）。到達不能な目的地でも毎tick再試行せず **1 回**（:111）。地形変更で無効化された後に再計算されて **通算 2 回**（:172）。毎tick A* を回す実装ではテストが落ちる作りになっている
- **選択的無効化**: `changeTileWalkability('1,0')` で、そのタイルを経路に含む `affected` のみ `path === null`、含まない `retained` は経路を保持（:142-146）。`pendingRepaths === ['affected']` で PathIndex 経由の絞り込みも確認
- **PathIndex の隔離**: `tests/week3State.test.ts:34-35` が `'pathIndex' in state === false` と、セーブ JSON に `pathindex` 文字列が現れないことの両方を検査。実体は `src/sim/pathIndex.ts` + `createMovementRuntime()` が保持する `GameState` 外のランタイム
- **ロード後の再構築**: 経路を持つ状態を投入して1 tick 進めると `runtime.pathIndex` が `{'2,0':['first'],'2,2':['second']}` に再構築される（:202-205）
- A* 実装（`src/sim/pathfinding.ts`）を読み、近傍生成が上下左右の 4 件のみ（:100-105）、ヒューリスティックがマンハッタン距離（:17-22）、`terrainMovementCost` が地形に依らず常に 1（:24-26）であることを確認
- `rg 'setState|applyUiAction|applyTick' src/render/` → 0 件、`rg '\bclass\s' src/` → 0 件
- **スコープ先取りの防止**: `state.jobs` / `state.reservations` が空であることをテストで担保（`week3State.test.ts:24-25`）。ブラウザ実機でも `jobs:0 / reservations:0` を確認
- **手動確認（`npm run dev` + ブラウザ実機、`window.__SIMWORLD_DEBUG__` 経由）**:
  - 入植者3人（Ari / Bryn / Cora）が (30,30) (30,29) (29,30) に配置。地形分布 grass 2,425 / forest 811 / stone 364 = 3,600
  - **岩の迂回を実証**: colonist-2 を (30,29) から、直線上を岩 (30,33) に塞がれた目標 (30,34) へ移動指示。マンハッタン距離 5 に対し経路長 7（迂回 +2 歩）
  - 実際の移動軌跡: `30,29 → 30,30 → 30,31 → 30,32 → 29,32 → 29,33 → 29,34 → 30,34` で **7 tick で到達**。岩 (30,33) を x=29 側へ回避している
  - 経路の全ステップを検査し、非単位ステップ（＝斜め移動）0 件、通行不可タイル通過 0 件、stone 通過 0 件
- **未確認事項**: この環境では Browser ペインがフレームを合成しないためスクリーンショットが取得できず、歩行アニメーションの見た目（4方向の切り替わり・停止時の静止フレーム）だけは目視評価できていない。スプライトシート側の QC（16セルの整列・向き）は Week 3a で実測済み

---

## CHG-0002  (2026-07-26)  section: `#4-データモデル`, `#10-実装順序`, `#12-ドット絵アセット仕様`
status: spec-updated

### 変更内容（仕様側）
- Week 2「マップと描画」を新規定義。60×60 タイルマップ生成（草地／森／岩）、PixiJS 描画、カメラのパン／ズーム。
- 地形スプライトは 32×32px・透過PNG・32色以内・1pxアウトライン（DESIGN.md 12章）。

### 受け入れ基準（仕様側）
- [x] マップ生成が 60×60 = 3,600 件の Tile を生成し、`id === \`${x},${y}\`` の形式である（テスト）
- [x] `terrain` が `grass` / `forest` / `stone` の3種のみで、3種すべてが1枚のマップに出現する（テスト）
- [x] `stone` タイルは初期状態で `walkable === false`、`grass` / `forest` は `walkable === true`（テスト）
- [x] 地形3種のスプライトが `generate2dsprite` で生成され、`public/assets/sprites/terrain/` に 32×32 の PNG として存在する（※不透明である点は CHG-0008 で明確化）
- [x] `src/render` 配下がストアへ書き込んでいない（set / setState 相当の呼び出しが無いことを grep で確認）
- [x] （手動確認）60×60 マップがブラウザ上に表示され、マウスドラッグでパン・ホイールでズームできる

### 実装ステータス（実装側）
- status: implemented
- commit: (未コミット)

### 差分チェック結果（検証側）
- result: OK (2026-07-26)
- 検証者側で再実行: `npm run build` exit 0 / `npm test` exit 0（6 files, 18 tests passed）
- `tests/mapGeneration.test.ts` を読み、3,600件・id形式・3地形の網羅・`walkable === (terrain !== 'stone')` がいずれも実データに対して検査されていることを確認。生成はシード指定の決定的関数（`generateTileMap(DEFAULT_MAP_SEED)` の二重呼び出しが deep equal）
- `rg 'setState|applyUiAction|applyTick' src/render/` → 0 件
- 地形PNG 3枚の IHDR を直接読み、いずれも 32×32 であることを確認
- **手動確認（`npm run dev` + ブラウザ実測）**:
  - canvas が `#pixi-root` と同寸（1280×675）で生成され、ウィンドウリサイズ時も `resizeTo` により追従することを確認
  - WebGL の `readPixels` で全画面をサンプリング（37,518点）し、草地系の明緑 17,331 / 森系の暗緑 6,103 / 岩系のグレー 2,664 を検出。**地形3種がすべて実画面に描画されている**
  - ホイールイベント投入前後で中央部のピクセルが変化 → ズーム動作を確認
  - pointerdown → pointermove → pointerup 投入前後でピクセルが変化 → ドラッグパン動作を確認
- **未確認事項**: この環境では Browser ペインがフレームを合成しないためスクリーンショットが取得できず、「絵として破綻していないか」の目視評価だけは行えていない。ピクセル分布による代替検証で置き換えている
- **観察（欠陥ではない / 仕様外）**: カメラのパンに範囲制限が無く、マップを画面外まで送れる。Week 2 の受け入れ基準には含まれないため修正指示は出していない

---

## CHG-0001  (2026-07-26)  section: `#2-技術スタックと採用理由`, `#3-アーキテクチャ`, `#4-データモデル`, `#8-セーブロード`
status: spec-updated

### 変更内容（仕様側）
- `docs/DESIGN.md` を新規作成（SimWorld MVP 設計方針・全12章）。
- Week 1「基盤とデータ設計」を定義: Vite + TypeScript + PixiJS + React の雛形、`GameState` の型定義、状態ストア（zustand）の導入、空のセーブ／ロード（IndexedDB）。
- 設計原則として「エンティティはプレーンデータ・クラス禁止・ID参照のみ・JSON往復可能」を確定。

### 受け入れ基準（仕様側）
- [x] `npm run build` が exit 0
- [x] `npm test`（Vitest）が exit 0
- [x] `src/types/` に `Tile` / `Item` / `Colonist` / `ColonistNeeds` / `Building` / `Job` / `Zone` / `Reservation` / `GameState` が DESIGN.md 4章・6章と同じフィールド名・型で定義されている
- [x] `src/` 配下に `class ` 宣言が 0 件（grep で確認）
- [x] 空の `GameState` を `JSON.stringify` → `JSON.parse` した結果が元と deep equal である（テスト）
- [x] `GameState` を再帰走査して `Date` / `Map` / `Set` / function / `undefined` 値が 1 件も含まれないことを検査するテストが通る
- [x] zustand ストアが `GameState` を保持し、UI アクション関数と tick 処理の 2 経路以外に書き込み口が無い
- [x] `SaveFile` が `{ schemaVersion, savedAtTick, savedAtRealTime, state }` の形で、`savedAtRealTime` が ISO8601 **文字列**である（テスト）
- [x] `schemaVersion === 1` から始まり、`migrations: Record<number, (old: unknown) => unknown>` 相当のテーブルが存在する
- [x] マイグレーション関数が存在しない古い `schemaVersion` のセーブはロードを拒否してエラーを返す（テスト）
- [x] IndexedDB への保存 → 読込 の往復で `GameState` が一致する（fake-indexeddb 等を使ったテスト）
- [x] `src/sim/` 配下のファイルが `pixi.js` / `react` / DOM API を import していない（テストまたは lint ルールで検査）

### 実装ステータス（実装側）
- status: implemented
- commit: (未コミット)

### 差分チェック結果（検証側）
- result: OK (2026-07-26)
- 検証者側で再実行: `npm run build` exit 0 / `npm test` exit 0（4 files, 11 tests passed）
- `src/types/gameState.ts` を DESIGN.md 4章・6章と 1 対 1 照合し、フィールド名・型・ユニオン値の差異なしを確認
- `rg '\bclass\s' src/` → 0 件
- 書き込み口: `src/state/gameStore.ts:15` の `writableStore` はモジュール private、公開 `gameStore` は `getState` / `getInitialState` / `subscribe` のみ。`setState` 呼び出しは `applyUiAction`(:25) と `applyTick`(:29) の 2 箇所のみ
- **残る弱点（Week 2 以降で強化すべき点。今回の基準自体は満たしている）**:
  - JSON 往復テストと非JSON値検査が **空の `GameState` のみ**を対象にしており、エンティティが入った状態は未検証。Week 2 でタイル 3,600 件を生成した時点で、実データ入りの fixture に対する同テストへ拡張すること
  - `tests/architecture.test.ts` の禁止語検査が正規表現ベースのため、コメントや文字列中の `window` / `class ` でも誤検知しうる
