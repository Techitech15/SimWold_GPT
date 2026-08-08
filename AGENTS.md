# SimWorld プロジェクト規約

## 正典

- 設計の真実の源は [docs/DESIGN.md](docs/DESIGN.md)。作業前に必ず該当章を読む。
- 実装は週単位（DESIGN.md 10章）で進める。**指示された週の範囲を超えて実装しない**。
- 週ごとの受け入れ基準は `SPEC_SYNC.md` に記録される。完了報告はそこの基準に対して行う。

## 絶対に守る設計制約

1. **エンティティはプレーンデータ。** `class` を使わない。メソッドを持たせない。ロジックは全部外部関数。
2. **`GameState` は JSON 往復可能。** `Date` / `Map` / `Set` / 関数 / `undefined` をフィールドに入れない。`Record<Id, T>` と配列とプリミティブのみ。
3. **相互参照は ID 文字列で行う。** オブジェクト参照を持たせない（循環参照になるため）。
4. **依存の向きを固定する。** Simulation 層は DOM / PixiJS / React に一切依存しない（import もしない）。Rendering 層と UI 層はストアを購読するだけで、ストアへの書き込みは「tick 処理」と「UI アクション関数」の 2 経路のみ。
5. **派生キャッシュ（PathIndex 等）は `GameState` の外に置く。** セーブ対象に含めない。

## ディレクトリ方針

```
src/
  sim/        Simulation層（純粋関数のみ。DOM/Pixi/React を import しない）
  state/      ストア定義とアクション関数
  render/     PixiJS 描画層
  ui/         React コンポーネント
  save/       セーブ／ロード（IndexedDB）
  types/      GameState 等の型定義
public/assets/sprites/   ドット絵アセット
tests/        Vitest テスト
```

## アセット

- ドット絵は **必ず `generate2dsprite` スキル（`image_gen`）で生成する**。Canvas / SVG / PIL / コード描画のプレースホルダで代替してはいけない。
- 仕様は DESIGN.md 12章。32×32px、透過PNG、32色以内、1pxアウトライン。
- 生成物は `public/assets/sprites/` に配置する。

## 検証

- テストは Vitest。`npm test` が exit 0 になることを完了条件に含める。
- `npm run build`（tsc + vite build）が exit 0 になること。
- 完了報告には「実行したコマンドと戻り値」を必ず含める。「動くはず」は書かない。

## Git

- コミットメッセージはプレフィックス英語・本文日本語（Conventional Commits）。
- ブランチ名とタグは英語。

## 禁止

- 依頼されていない「ついで改善」。気づいた改善点は実装せず、報告に列挙するだけにする。
- MVP スコープ外（DESIGN.md 9章「含まないもの」）の先取り実装。
