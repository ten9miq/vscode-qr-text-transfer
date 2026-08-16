# Codex Implementation Instructions — vscode-qr-text-transfer

## Repository name

`vscode-qr-text-transfer`

Marketplace / display name:

`QR Text Transfer`

## Goal

VS Code 上で選択したテキストを、ネットワークを使わずに QR コード経由で別環境へ移送できる拡張機能を実装する。

対象テキストには日本語、英語、改行、タブ、記号、ソースコード、JSON 等を含む。

転送効率を上げるため、QR 化の前にテキストを圧縮し、QR の Alphanumeric mode を利用しやすい形式へ変換する。

基本パイプラインは以下とする。

```text
Text
  ↓ UTF-8
Buffer
  ↓ Brotli
Compressed Buffer
  ↓ chunk split
Chunk[]
  ↓ Base45
Packet strings
  ↓ QR Code / Alphanumeric mode
QR images
```

復元は完全に逆順で行い、元テキストと 1 byte 単位で一致すること。

```text
QR scan results
  ↓ packet parse
  ↓ sequence sort
  ↓ Base45 decode
  ↓ Buffer.concat()
  ↓ Brotli decompress
  ↓ UTF-8 decode
Original text
```

---

# Important constraints

- すべてローカルで処理すること。
- 外部 API、外部 Web サービス、クラウドストレージ、テレメトリを使用しないこと。
- QR に変換するテキストをネットワークへ送信しないこと。
- VS Code Extension API と Node.js の標準 API を優先すること。
- QR 生成には npm package `qrcode`（soldair/node-qrcode）を使用すること。
- QR 生成ロジックを独自実装しないこと。
- `Ceelog/text2qrcode` のソースコードをコピーしないこと。
  - 参考にしてよいのは UI/挙動の考え方のみ。
  - QR 生成は `qrcode` package を直接利用する。
- TypeScript で実装すること。
- 最初から Marketplace 公開可能な一般的な VS Code 拡張構成にすること。
- Windows / macOS / Linux の VS Code で動作可能な実装を優先すること。

---

# Main features

最低限、以下の 2 コマンドを実装する。

## 1. Encode Selection to QR

Command Palette:

```text
QR Text Transfer: Encode Selection to QR
```

動作:

1. Active Editor の選択範囲を取得する。
2. 選択されていない場合は、現在のドキュメント全体を対象にするか確認する。
3. UTF-8 の `Buffer` に変換する。
4. Brotli で圧縮する。
5. 圧縮結果を適切なサイズで chunk に分割する。
6. 各 chunk を Base45 encode する。
7. Packet header を付与する。
8. QR Code を生成する。
9. WebView で表示する。

### Brotli

Node.js 標準の `zlib.brotliCompressSync` / `brotliDecompressSync` を使用する。

初期値:

```ts
BROTLI_PARAM_QUALITY = 11
```

ただしコード上は将来的に設定変更可能な構造にする。

短い入力では Brotli header 等により非圧縮より大きくなる可能性があるため、

```text
raw UTF-8
brotli compressed
```

を比較し、小さい方を自動採用すること。

Packet header に compression type を保持すること。

---

## 2. Decode QR Transfer

Command Palette:

```text
QR Text Transfer: Decode QR Transfer
```

最低限、以下の入力方法をサポートする。

### A. 選択テキストから復元

複数の QR 読取結果がエディタに貼り付けられている状態で、選択範囲から packet を抽出する。

例:

```text
QRT1:...
QRT1:...
QRT1:...
```

順番が入れ替わっていても復元できること。

空行が含まれていてもよい。

### B. Clipboard から復元

Clipboard 内の文字列から packet を抽出するコマンドまたは選択肢を提供してもよい。

復元成功後は、

- 新しい Untitled Editor に元テキストを開く
- または Clipboard にコピー

の少なくとも一方を実装する。

初期実装では「新しい Untitled Editor に開く」を優先する。

---

# Base45

Base45 を実装または十分に信頼できる小さな依存パッケージを利用する。

ただし依存を増やさず実装可能なら内部実装を優先する。

Base45 alphabet は RFC 9285 に準拠すること。

```text
0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:
```

Base45 encode 後のデータは QR の Alphanumeric mode に収まる文字だけで構成されること。

Base45 encode/decode の unit test を作成すること。

---

# QR generation

npm package:

```text
qrcode
```

を使用する。

QR 生成では文字列を単純に渡して自動判定に任せるのではなく、可能なら明示的に Alphanumeric segment として渡す。

イメージ:

```ts
QRCode.toDataURL(
  [
    {
      data: packet,
      mode: 'alphanumeric'
    }
  ],
  {
    errorCorrectionLevel: 'L'
  }
)
```

誤り訂正レベルの初期値:

```text
L
```

設定した最大Version以下で、ライブラリの自動選択を使用する。

将来的に settings で以下を変更可能な構造にしておく。

```text
qrTextTransfer.errorCorrectionLevel
qrTextTransfer.maxQrVersion
qrTextTransfer.brotliQuality
```

初期リリースで settings UI まで実装する必要はないが、magic number を各所へ散在させないこと。

---

# Maximum QR version

最大容量ぎりぎりまで詰め込むことを目的にしない。

QR Version 40 は高密度で、画面をスマートフォンで読み取る際に認識性が下がる可能性がある。

実機確認では、Version 27はiPhoneとAndroidの両方で読み取りやすく、Version 40はAndroidでやや読み取りにくかった。

容量とのバランスを取るため、最大Versionの初期値として30を採用する。

小さいデータでは30へ固定せず、30以下の最小Versionをライブラリに自動選択させる。

QTXT1モードでは、最大Versionと誤り訂正レベルから、packet headerを含む最大Alphanumeric packet lengthを計算する。

plainモードでは、最大Versionに収まる最長のUnicodeコードポイント列で分割する。

定数としてまとめる。

```ts
DEFAULT_MAX_QR_VERSION = 30
```

設定可能範囲は、QTXT1ヘッダーと最小ペイロードを全誤り訂正レベルで格納できるVersion 4から、規格上限のVersion 40までとする。

---

# Packet format

独自フォーマットには version を必ず持たせる。

初期 version:

```text
QRT1
```

QR Alphanumeric mode を維持するため、header では小文字を使用しない。

推奨形式:

```text
QRT1:<ID>:<SEQ>:<TOTAL>:<TYPE>:<CRC>:<DATA>
```

例:

```text
QRT1:7F3A91C2:001:004:B:89ABCDEF:<BASE45_DATA>
```

フィールド:

| Field | Meaning |
|---|---|
| `QRT1` | protocol version |
| `ID` | transfer ID |
| `SEQ` | 1-based chunk number |
| `TOTAL` | total chunks |
| `TYPE` | `B` = Brotli, `N` = no compression |
| `CRC` | complete binary payload checksum |
| `DATA` | Base45 encoded chunk |

### Transfer ID

ランダムな 32-bit 程度の ID を uppercase hexadecimal で生成する。

例:

```text
7F3A91C2
```

異なる転送データの packet が混ざった場合に検出できるようにする。

### Sequence

`SEQ` / `TOTAL` は固定桁にしてもよい。

例:

```text
001:004
```

将来的に chunk 数が 999 を超える可能性は低いが、実装上は不正値として明示的に扱う。

### CRC

圧縮後または raw の「Base45 前の全 binary payload」に対する CRC32 を保持する。

全 packet に同じ CRC を含める。

復元時に、

1. chunk を結合
2. CRC を再計算
3. 一致確認
4. decompression

の順に行う。

CRC 不一致の場合は復元せず、明確なエラーを表示する。

CRC32 の依存を避けたい場合は Node.js 標準の `crypto` による SHA-256 の短縮値を使ってもよい。

その場合は CRC という名称を `HASH` に変更する。

安全性ではなく転送エラー検出が目的なので、実装の単純さを優先する。

---

# Packet parsing rules

Decoder は多少の貼り付けノイズに耐えること。

以下を許容する。

```text
QRT1:...
QRT1:...

QRT1:...
```

または前後に通常文字列が存在するケース。

Packet prefix:

```text
QRT1:
```

を基準に packet を抽出する。

以下はエラーにする。

- 異なる transfer ID が混在
- TOTAL が一致しない
- SEQ 重複かつ内容が異なる
- chunk が不足
- TYPE が一致しない
- checksum mismatch
- Base45 decode error
- Brotli decompression error
- unsupported protocol version

同一 packet が重複して貼り付けられているだけなら、内容が同一であれば重複を除去して復元してよい。

エラーメッセージでは、

```text
3 / 5 packets found.
Missing: 2, 4
```

のように不足番号を表示する。

---

# WebView UI

Encode 時には QR を WebView で表示する。

最低限必要な UI:

```text
QR Text Transfer

[ Previous ]   1 / 4   [ Next ]

      QR CODE

Compressed: 10.5 KB → 3.8 KB
Packet: 1 / 4
```

必要条件:

- QR を十分大きく表示する。
- 背景は白。
- QR 周囲の quiet zone を削らない。
- QR 画像を CSS でぼかさない。
- bitmap を不自然な中間倍率で拡大しない。
- Previous / Next で packet を切り替えられる。
- ArrowLeft / ArrowRight でも切り替えられる。
- 現在位置 `1 / N` を表示する。
- 最大QRバージョンをVersion 4から40まで動的に変更できるスライダーを表示する。
- スライダーの初期値には`qrTextTransfer.maxQrVersion`を使用するが、変更は現在のWebViewだけに適用し、VS Codeの設定値は書き換えない。
- スライダー操作は短時間debounceし、モードと最大Versionの組み合わせごとに生成結果をキャッシュする。
- 設定した最大Versionと、表示中のQRが実際に使用しているVersionを表示する。
- packet 本文そのものを画面に常時表示する必要はない。

可能なら追加:

```text
[ First ] [ Previous ] [ Next ] [ Last ]
```

QR の自動切り替えは初期版では不要。

## Localization

- `package.json`のコマンド名、設定名、説明は`package.nls.json`と`package.nls.ja.json`で管理する。
- 実行時の通知、確認、エラー、WebViewの文字列は`vscode.l10n.t()`と`l10n/bundle.l10n.ja.json`で管理する。
- VS Codeの表示言語が日本語の場合は日本語を使用し、翻訳がない言語では英語へフォールバックする。
- QTXT1パケット、設定ID、コマンドIDなどの機械処理用文字列は翻訳しない。

---

# QR rendering quality

`Ceelog/text2qrcode` での読み取りが安定していたため、表示方式はその考え方に寄せる。

- `qrcode` package で Data URL または SVG を生成
- VS Code WebView 内で中央表示
- ECC = L
- Version = auto

ただし `Ceelog/text2qrcode` のコードをコピーしないこと。

SVG の方が WebView の拡大縮小時に module boundary を保ちやすい場合は SVG を優先してよい。

QR の module がアンチエイリアスでぼけないよう注意する。

---

# Compression statistics

Encode WebView に以下を表示する。

```text
Original:
29,950 bytes

Encoded payload:
10,777 bytes

Compression:
36.0%

QR count:
4
```

`Encoded payload` は Base45 後の文字数ではなく、Brotli/raw 選択後の binary size を優先表示する。

必要なら追加で:

```text
Base45:
16,166 chars
```

も表示する。

---

# File structure

一例:

```text
vscode-qr-text-transfer/
├─ src/
│  ├─ extension.ts
│  ├─ codec/
│  │  ├─ base45.ts
│  │  ├─ compression.ts
│  │  └─ checksum.ts
│  ├─ protocol/
│  │  ├─ packet.ts
│  │  └─ transfer.ts
│  ├─ qr/
│  │  └─ generator.ts
│  └─ webview/
│     └─ encodeView.ts
├─ test/
│  ├─ base45.test.ts
│  ├─ compression.test.ts
│  ├─ packet.test.ts
│  └─ roundtrip.test.ts
├─ package.json
├─ tsconfig.json
├─ README.md
├─ LICENSE
└─ .gitignore
```

厳密にこの構造へ従う必要はないが、codec / protocol / UI を分離すること。

---

# Tests

以下は必須。

## Round-trip

次の文字列を、

```text
encode
→ packet split
→ packet shuffle
→ packet parse
→ concat
→ decode
```

して元データと完全一致すること。

### Japanese

```text
これは日本語を含むQRコード転送テストです。
改行もそのまま維持します。
```

### Source code

```ts
function hello(name: string): string {
    return `こんにちは、${name}`;
}
```

### JSON

```json
{
  "name": "テスト",
  "enabled": true,
  "items": [1, 2, 3]
}
```

### whitespace

- LF
- CRLF
- tab
- trailing spaces
- empty lines

すべて保持すること。

### large data

最低 100 KB 程度の日本語混在テキストでも round-trip 可能であること。

---

# Edge cases

以下をテストする。

- empty string
- 1 character
- ASCII only
- Japanese only
- emoji
- surrogate pair
- null byte を含む Buffer 相当データは今回は対象外
- very long line
- large text
- already highly compressed / random-like text
- duplicate packet
- missing packet
- corrupted packet
- mixed transfer IDs

空文字の場合は QR を生成せず警告でよい。

---

# Security / privacy

README に明記する。

```text
All encoding, compression, QR generation, and decoding are performed locally.
This extension does not upload transferred text to any external service.
```

ネットワークアクセスを必要とするコードを追加しない。

analytics / telemetry を追加しない。

---

# Marketplace readiness

以下を用意する。

- `displayName`
- `description`
- commands
- icon placeholder もしくはアイコンなし
- repository field
- license
- README
- CHANGELOG
- `.vscodeignore`

初期 version:

```text
0.1.0
```

PublisherにはGitHubリポジトリの所有者と同じ`ten9miq`を使用する。

```json
"publisher": "ten9miq"
```

Repository URLには次を使用する。

```json
"url": "https://github.com/ten9miq/vscode-qr-text-transfer.git"
```

Marketplace公開前に、公開に使用するアカウントからpublisher IDの`ten9miq`を利用できることを確認するようREADMEに記載する。

---

# License

この新規 repository 自体は MIT License を使用する。

利用する dependency の license も確認すること。

特に `qrcode` package は dependency として利用し、第三者拡張のソースをコピーしない。

---

# README contents

README には最低限以下を書く。

1. What this extension does
2. Encode usage
3. Decode usage
4. Privacy
5. Protocol overview
6. Known limitations
7. Development
8. Building VSIX

例:

```bash
npm install
npm run compile
npx @vscode/vsce package
```

正確な script 名は実装に合わせる。

---

# VS Code commands

推奨 command IDs:

```text
qrTextTransfer.encodeSelection
qrTextTransfer.decodeSelection
```

表示名:

```text
QR Text Transfer: Encode Selection to QR
QR Text Transfer: Decode QR Transfer
```

Editor context menu には Encode を追加してよい。

Decode は最初は Command Palette のみでもよい。

---

# Implementation priorities

優先順位:

## P0

- 日本語テキストの完全 round-trip
- Brotli
- Base45
- packet split / merge
- checksum
- QR generation
- Previous / Next UI
- decode from pasted/selected packets
- tests

## P1

- compression statistics
- keyboard navigation
- duplicate packet handling
- useful error messages
- Marketplace-ready README

## P2

初期実装では不要:

- camera QR scanner
- QR recognition
- animated QR
- automatic slide timer
- encryption
- password protection
- cloud sync
- network communication
- Structured Append
- Reed-Solomon の独自実装

---

# Important design decision

この extension は QR scanner を実装しない。

QR の読み取りは iPhone 等の別手段で行い、その読み取り結果の文字列を VS Code に持ち込む前提とする。

この repository が担当するのは、

```text
VS Code text
↕
compressed packet strings
↕
QR images
```

まで。

これにより QR 読取環境への依存を避ける。

---

# Acceptance criteria

以下をすべて満たしたら初期版完成とする。

- [ ] VS Code 上で日本語を含む選択テキストを QR 化できる
- [ ] Brotli が raw より有利な場合だけ自動的に Brotli を使用する
- [ ] Base45 を使用する
- [ ] QR は `qrcode` package を使用して生成する
- [ ] QR は Alphanumeric mode を明示的に使用する
- [ ] ECC L を使用する
- [ ] 長文は複数 QR に自動分割される
- [ ] WebView で QR を Previous / Next 切り替えできる
- [ ] QR 順序が入れ替わっても復元できる
- [ ] 同一 QR の重複を許容する
- [ ] 欠落 QR 番号を検出できる
- [ ] checksum error を検出できる
- [ ] 日本語・改行・tab・emoji が完全復元される
- [ ] 100 KB 程度のテキストで round-trip test が通る
- [ ] 外部通信を行わない
- [ ] `npm install` → build → VSIX package が成功する
- [ ] README に利用方法と privacy を記載する

---

# Codex workflow

実装時は、最初に repository を確認してから以下の順で進めること。

1. VS Code extension の scaffold を作る。
2. codec / protocol の pure functions を先に実装する。
3. unit tests と round-trip tests を通す。
4. QR generator を実装する。
5. VS Code commands を実装する。
6. WebView を実装する。
7. VSIX packaging を確認する。
8. README / CHANGELOG / LICENSE を整備する。

途中で仕様上の軽微な判断が必要な場合は、上記 Goal と Acceptance criteria を優先し、合理的なデフォルトを選んで実装を継続すること。

重大な設計変更が必要な場合のみ理由を明記する。

---

# Final verification

完了時に以下を実行・確認し、結果を報告すること。

```text
npm install
npm test
npm run compile
VSIX package
```

加えて、最終報告では以下を示す。

- 実装した主要ファイル
- 使用した dependency と理由
- test results
- VSIX filename
- 未実装の P2 項目
- 手動で確認すべき QR 読取テスト項目
