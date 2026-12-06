---
title: "Building My Personal Website"
date: "2026-09-14"
tags: ["Life", "Gadget"]
---

最近、**Amazon Fire HD 10（第11世代・2021年モデル / コードネーム `trona`）** を手に入れました。  
せっかく手に入れたので Fire OS のまま使うのではなく、ブートローダーをアンロックして、素の Android に近いカスタム ROM **「LineageOS 24.0（Android 17 ベース / UNOFFICIAL）」** と Google アプリ群 **「MindTheGApps」** を入れてみることにしました！

実際にやってみたところ、タブレット側の操作以上に **Windows PC 側のドライバー構築や PowerShell の制限、ADB/Fastboot の認識まわりで何度もつまずき**、ひとつずつ原因を切り分けながら進めることになりました。

同じように「最近 Fire タブレットを手に入れたからカスタム ROM を焼いてみたい」「Windows で `fastboot` や `adb sideload` が通らなくて止まっている」という方の参考になるよう、**実体験をベースにした細かい手順とハマりポイントの対処法**をすべてまとめました。

> **⚠️ 実行前の重要な注意事項（必ずお読みください）**
>
> - **対応機種限定:** 以下の手順は **第11世代 Fire HD 10 / Fire HD 10 Plus（2021年モデル / コードネーム `trona`）専用** です。他世代・他機種では絶対に使用しないでください。
> - **Fire OS バージョンと OTA 更新の警告:** 最新の **Fire OS 7.3.3.1（PS7331/4494）** では、一時 root 取得に使うカーネル脆弱性（GhostLock）が修正されています（一部スレッドでは 7.3.3.1 `PS7331.4463N` での成功報告もありますが、対策済みビルドに当たるとソフトウェア経由でのアンロックが塞がれます）。初期設定時に Wi-Fi へ繋いで自動 OTA アップデートを走らせないよう注意してください。
> - **重要パーティション・再ロックの厳禁:** `LK`、`Preloader`、`TZ`（TrustZone）、`TEE` などの低レベルパーティションに対して手動で書き込み（`fastboot flash`）を行わないでください。また、カスタム ROM / リカバリ導入状態で **`fastboot oem relock` を実行すると永久的な文鎮化（ハードブリック）** の原因になります。純正ファームウェア（`.bin`）を戻す場合も、必ず拡張子を `.zip` にリネームした上で TWRP 経由で導入します。
> - **バッテリー残量:** ブートローダー（Fastboot）モードやリカバリモード中は充電回路が動かず充電されません。作業前に **バッテリー残量を 80% 以上** に充電しておくことを強く推奨します。
> - **自己責任:** ブートローダー改変やカスタム ROM 導入には文鎮化のリスクが伴います。LineageOS 24.0 はベータ版（UNOFFICIAL）であり、`trona` は端末リビジョンによる個体差（タッチ操作の不具合など）が報告されている点も理解した上で進めてください。

---

## 0. 事前に用意するもの・ファイル一式

まずは Windows PC（Windows 10 / 11 64bit）側に必要なツールとファイルを集めます。  
※ **Windows 標準の環境で完結させる手順** です。USB ケーブルは必ず **データ通信対応の USB Type-C ケーブル**（認識が不安定な場合は PC 本体の黒い USB 2.0 ポートや USB-A to Type-C ケーブル推奨）を用意してください。

### ダウンロードしておくもの

1. **一時 root 取得パッケージ（GhostLock）**
   - XDA の Rortiz2 氏による `[Temp ROOT] Fire HD 10 / Fire HD 10 Plus - 11th Gen (trona/trona_plus)` スレッドから入手
   - 例：`ghostlock-trona-v1.0.1.zip`（または `v1.0.0`）※解凍して使う
2. **ブートローダーアンロックパッケージ（amonet）**
   - XDA の `[UNLOCK][ROOT][TWRP][UNBRICK] Amazon Fire HD 10 / HD 10 Plus 11th Gen 2021 (trona)` スレッド（ID: `4805805`）から入手
   - ファイル：`amonet-trona-v1.2.0.zip`（LineageOS 24.0 の動作には **v1.2.0 への更新が必須**）
3. **Kindle Fire drivers（Windows 環境でのアンロック用）**
   - アンロックガイドの事前要件として案内されているドライバー
4. **Android SDK Platform-Tools（Windows 版）**
   - `adb.exe` と `fastboot.exe` が含まれる Google 公式の軽量ツール群（重い Android Studio を丸ごと入れる必要はありません）
5. **Fastboot 用ドライバー構築スクリプト（`winusb-fastboot`）**
   - `make-signing-cert.ps1`、`build-and-install.ps1`、`.inf` ファイル等（5ファイル一式）
   - ※ Windows で `fastboot devices` が反応しない場合に使用します
6. **Windows SDK インストーラー**
   - `winusb-fastboot` 内でドライバーのカタログ署名（`makecat.exe`）を行うために使用
7. **LineageOS 24.0 関連ファイル**
   - XDA の LineageOS 24.0 スレッド（ID: `4808519`）および GitHub リリース（`lineage-24-trona-v0.1`）から入手
   - リカバリイメージ：`recovery.img`
   - ROM 本体：`lineage-24.0-20261112-UNOFFICIAL-trona.zip`（**⚠️解凍しない**）
   - Google アプリ：`MindTheGApps-17.0.0-arm64-20260915_222140.zip`（**⚠️解凍しない**）

> **💡 ポイント：ROM と GApps の `.zip` は絶対に解凍しない！**  
> カスタム ROM や GApps のパッケージはアーカイブ（`.zip`）のままリカバリへ流し込む（サイドロードする）仕組みです。うっかり解凍しないよう注意してください。

---

## 1. 一時 root 取得（GhostLock）とブートローダーアンロック（amonet-trona）

まずは Fire OS の制限を外し、カスタムブートローダーとカスタムリカバリ（TWRP）が動く状態にします。

### ステップ 1-1：端末側の ADB デバッグを有効化

1. Fire OS の **「設定」＞「デバイスオプション」＞「タブレット情報」** を開きます。
2. **「シリアル番号」を 7 回タップ** して「開発者オプション」を有効化します。
3. 「開発者オプション」内の **USB デバッグ** をオンにします。
4. PC と USB ケーブルで接続し、端末画面に「USB デバッグを許可しますか？」が出たら「常に許可する」にチェックを入れて **OK** を押します。

### ステップ 1-2：GhostLock で一時 root シェルを取得する

`ghostlock-trona-v1.0.1.zip` を PC 上の任意のフォルダに展開し、中の **`root.bat`**（Linux/macOS の場合は `root.sh`）を実行します。  
※ セキュリティソフトやブラウザが誤検知する場合がありますが、XDA スレッド上では Exploit ツールの特性による誤検知と案内されています。

実行するとクリーンな起動状態を作るために端末が再起動し、コンソールに次のように表示されます。

```text
Attempt 1/15
Rooting now -- do not touch the device.
```

> **🔥 ここで絶対に守ること（実体験の注意点）**  
> Exploit の処理中、タブレット側で **ロック画面（スワイプ画面）が立ち上がりました**。思わずスワイプしてロック解除したくなりますが、**絶対に画面やボタンに触れず、USB ケーブルも抜かずにそのまま放置** してください！  
> GhostLock はカーネルのヒープ操作（heap grooming）を利用しているため、途中で端末に触れると高確率でクラッシュします。成功までの目安は平均 15 秒ほどですが、不安定なため数分や複数回の再試行（`Attempt 2/15〜`）が入ることもあります。

しばらく待つと、PC 側のプロンプトが以下のように変化します。

```text
trona:/ #
```

これで **一時的な root 権限（`uid=0`）のシェル取得に成功** です！  
（※ もし `su` が見つからない場合でも、端末内で root バインドシェルが待機しているため `adb shell -t "nc 127.0.0.1 9999"` で接続できます。また、もし `[-] profile rejected` や `[-] mm solve failed` が出た場合は再試行やビルド／OS 環境の確認が必要です。）

### ステップ 1-3：amonet でブートローダーをアンロックする

**⚠️ 重要：** 一時 root は再起動すると消えるため、**端末を操作せず・再起動せず・ロック画面のまま** 次の手順へ進みます。

1. `amonet-trona-v1.2.0.zip` を PC 上のフォルダに解凍します。
2. フォルダ内の **`unlock.bat`**（Linux/macOS は `./unlock.sh`）を実行します。
3. 免責事項（disclaimer）の確認が出たら `y` を入力して Enter を押します。

```text
Amazon Fire HD 10 / Fire HD 10 Plus (11th Gen) unlock @ by R0rt1z2 & bengris32
This procedure carries a real chance of bricking the device. You accept that risk, the developer takes no responsibility. Do you want to continue? [y/N] y
Waiting for device...
```

今回、私の環境で `unlock.bat` を実行したところ、そのまま以下のメッセージが表示されました。

```text
Device is in TWRP, it is already unlocked.
続行するには何かキーを押してください . . .
```

実は端末側がすでに TWRP に入り、アンロック済みの状態として認識されていました！（※ もし未アンロック状態から通常通り進んだ場合は、処理完了後に自動で再起動し、`=> HACKED FASTBOOT mode` の表示を経て TWRP が起動します。）

> **💡 覚えておきたいアンロック後のボタン割り当てと TWRP での事前確認**
>
> - **TWRP へ入る：** 電源接続／起動時に **音量大（Volume Up）** を押し続ける（または `adb reboot recovery`）
> - **Hacked Fastboot に入る：** 電源接続／起動時に **音量小（Volume Down）** を押し続ける
> - **すでに古いバージョンの `amonet` でアンロック済みだった場合：** LineageOS 24.0 を使うには **`amonet-trona-v1.2.0.zip` が必須** です。すでに TWRP が起動している場合でも、未適用の可能性があるなら、先に TWRP の **Install** から `amonet-trona-v1.2.0.zip` をフラッシュして最新化しておきましょう。

---

## 2. 導入する ROM の選択と PC 側フォルダの整理

TWRP まで入れたところで、次の選択肢がありました。

- **Fire OS + Magisk（root 化）**：純正環境を残したままカスタマイズする
- **LineageOS 18.1（Android 11 ベース）**：安定感重視のカスタム ROM
- **LineageOS 24.0（Android 17 ベース / UNOFFICIAL）**：最新のカスタム ROM

今回はせっかくなので最新の **LineageOS 24.0** を入れ、Google Play ストアなどもすぐ使えるよう **MindTheGApps も初回起動前に一緒に入れる** 方針に決めました（初回起動後に後から GApps を入れると、セットアップウィザードや Google Play 開発者サービスの不整合で再度データ初期化が必要になるケースがあるため）。

### LineageOS 24.0 は TWRP から直接焼かない点に注意！

XDA の LineageOS 24.0 スレッド（`4808519`）の手順では、TWRP から ROM ZIP を直接焼くのではなく、以下の流れが指定されています。

1. Fastboot モードで LineageOS 専用の **`recovery.img`** を焼く
2. LineageOS リカバリでデータをフォーマットする（LineageOS 24.0 はストレージ暗号化が強制されるため必須）
3. PC から **`adb sideload`** で ROM 本体と MindTheGApps を流し込む

### PC 側のフォルダを整理する（`platform-tools` と `winusb-fastboot` は分ける）

私のように PC に `adb` や `fastboot` をまだ入れていない場合は、**Android SDK Platform-Tools** をダウンロードして解凍します。  
後のコマンド入力をシンプルにするため、作業フォルダは以下のように **2 つに分けて整理** しておくのがベストです。

- **`C:\Users\<ユーザー名>\Downloads\platform-tools`**（ADB / Fastboot と焼くファイルをまとめる場所）
  - `adb.exe`、`fastboot.exe`、`AdbWinApi.dll`、`AdbWinUsbApi.dll`
  - `recovery.img`
  - `lineage-24.0-20261112-UNOFFICIAL-trona.zip`（ZIPのまま）
  - `MindTheGApps-17.0.0-arm64-20260915_222140.zip`（ZIPのまま）
- **`C:\Users\<ユーザー名>\Downloads\winusb-fastboot`**（Fastboot ドライバー導入スクリプト専用）
  - `make-signing-cert.ps1`、`build-and-install.ps1`、同梱の `.inf` 等

---

## 3. 【最大の山場】Windows の Fastboot ドライバー構築でハマった全記録

ここからが今回一番ハマったフェーズです。

まず TWRP 画面から **Reboot ＞ Bootloader**（または PC から `adb reboot bootloader`）を実行してタブレットをブートローダー（Fastboot）モードに入れ、`platform-tools` フォルダで `fastboot` コマンドを打ちました。

```text
C:\Users\<ユーザー名>\Downloads\platform-tools>adb reboot bootloader
C:\Users\<ユーザー名>\Downloads\platform-tools>fastboot devices
C:\Users\<ユーザー名>\Downloads\platform-tools>fastboot flash recovery recovery.img
< waiting for any device >
```

**`adb` は普通に通っていたのに、`fastboot devices` は無反応で `< waiting for any device >` のまま止まってしまいました。**  
これはカスタムブートローダーが提示する USB デバイス記述子に対し、Windows 10 / 11 標準のドライバーが自動割り当てされないためです。

そこで、XDA スレッド内でも共有されていた **`winusb-fastboot`** を使って署名付き WinUSB ドライバーを導入することにしました。ところが、ここで Windows 特有の罠に 4 連続で引っかかりました。

### ハマりポイント①：`.\build-and-install.ps1` を打つとメモ帳が開く

コマンドプロンプト（`cmd.exe`）のまま `.\build-and-install.ps1` と打ったところ、実行されずにメモ帳（Notepad）が立ち上がってしまいました。  
`.ps1` ファイルの Windows 上の既定アプリがメモ帳になっているためです。**PowerShell 上で実行する**のが大前提でした。

### ハマりポイント②：`cmd.exe` のまま `Set-ExecutionPolicy` を打ってエラー

続いてそのまま `Set-ExecutionPolicy -ExecutionPolicy Unrestricted -Scope Process` を打ちましたが、以下のエラーに。

```text
'Set-ExecutionPolicy' は、内部コマンドまたは外部コマンド、
操作可能なプログラムまたはバッチ ファイルとして認識されていません。
```

プロンプトが `C:\...>` のままで、まだ `cmd.exe` の中にいたのが原因です。`Set-ExecutionPolicy` は PowerShell 専用コマンドなので、スタートメニューから「Windows PowerShell」を検索し、右クリックして **「管理者として実行」**（プロンプトの先頭が `PS C:\...>` になる）で開き直す必要がありました。

### ハマりポイント③：`PSSecurityException` で実行がブロックされる

PowerShell を開いて実行したところ、今度はセキュリティエラーが出ました。

```text
.\build-and-install.ps1 : ファイル ... はデジタル署名されていません。
このスクリプトは現在のシステムでは実行できません。
+ CategoryInfo : セキュリティ エラー: (: ) []、PSSecurityException
```

ネットからダウンロードしたファイルに付与されるブロック属性（Zone.Identifier）と、PowerShell の実行ポリシー制限によるブロックです。`Unblock-File` とプロセス限定の実行ポリシー緩和を先に行うことで突破できました。

### ハマりポイント④：`makecat.exe` が見つからないエラー

自己署名証明書を作る `.\make-signing-cert.ps1` までは無事に通り、`Subject : CN=Local Fastboot WinUSB Signing` の証明書が作られました。  
しかし、続く `.\build-and-install.ps1` でまた停止！

```text
makecat.exe not found under 'Windows Kits\10\bin\*\x64'. Install the Windows SDK.
```

Windows のドライバー署名強制を通過するため、ドライバーパッケージの `.cat`（カタログ）ファイルを作って署名する **`makecat.exe`** が PC に入っていませんでした。

**対処法：** Microsoft 公式から **Windows SDK インストーラー** をダウンロードして起動し、容量節約のために不要なチェックはすべて外して **「Windows SDK Signing Tools for Desktop Apps」だけにチェックを入れてインストール** しました。

### 最終的に成功したドライバー導入コマンド

`Windows SDK Signing Tools for Desktop Apps` のインストール後、**管理者権限の Windows PowerShell** から以下を順番に実行し、ようやくドライバー導入を完走できました！

```powershell
# 1. winusb-fastboot 専用フォルダへ移動（platform-tools とは分ける）
cd "C:\Users\<ユーザー名>\Downloads\winusb-fastboot"

# 2. ダウンロードファイルのブロック解除と、このウィンドウ限定の実行ポリシー緩和
Get-ChildItem -File | Unblock-File
Set-ExecutionPolicy -ExecutionPolicy Bypass -Scope Process -Force

# 3. 自己署名コードサイニング証明書の作成
.\make-signing-cert.ps1

# 4. ドライバーのビルドとインストール（途中で UAC の昇格確認が出たら「はい」で許可）
.\build-and-install.ps1
```

これで Fastboot モード中のタブレットが Windows に正しく認識されるようになりました！

---

## 4. LineageOS リカバリ（`recovery.img`）の書き込み

ドライバーが通ったら、元の `platform-tools` フォルダに戻って LineageOS 用のカスタムリカバリを書き込みます。

タブレットをブートローダー（Fastboot）モードにした状態で PC と接続し、PowerShell（またはコマンドプロンプト）から 1 行ずつ実行します。

```powershell
# platform-tools フォルダへ移動
cd "C:\Users\<ユーザー名>\Downloads\platform-tools"

# 1. Fastboot で端末が認識されているか確認（シリアルIDのような文字列が出ればOK）
.\fastboot.exe devices

# 2. recovery パーティションへ LineageOS リカバリを書き込む
.\fastboot.exe flash recovery recovery.img

# 3. LineageOS リカバリへ再起動
.\fastboot.exe reboot recovery
```

端末が再起動し、紫〜青系のシンプルな UI の **LineageOS Recovery** が立ち上がれば成功です！

---

## 5. データ初期化と `adb sideload` で ROM・GApps を導入する

ここからは、LineageOS リカバリの画面操作と PC 側の `adb sideload` コマンドを交互に使っていきます。  
（※ 先ほど書いた通り、リカバリ中は充電されないためバッテリー残量に注意してください。）

### ステップ 5-1：ファクトリーリセット（データフォーマット）

LineageOS 24.0 はストレージの暗号化（FBE）を強制するため、以前の Fire OS や別 ROM のデータ領域が残っていると起動ループ（ブートループ）になります。必ず先に初期化します。

1. LineageOS リカバリのメニューで **ファクトリーリセット（Factory Reset）** をタップ（または音量ボタンで移動・電源ボタンで決定）。
2. **データのフォーマット/ファクトリーリセット（Format data / factory reset）** を選択し、確認画面で **データをフォーマット（Format data）** を実行します。
3. 画面下部に `Data wipe complete.` と表示されたら、左上の「←」矢印でメインメニューへ戻ります。

### ステップ 5-2：LineageOS 24.0 本体のサイドロード

1. タブレット側のメインメニューから **アップデートを適用（Apply update） ＞ ADBから適用（Apply from ADB）** を選択し、サイドロード待機画面にします。
   - 画面下部に `Now send the package you want to apply to the device with "adb sideload <filename>"...` と表示されれば待機 OK です。
2. PC 側（`platform-tools` フォルダ）から、**ZIP を解凍せずそのまま** 送信します。

```powershell
.\adb.exe sideload lineage-24.0-20261112-UNOFFICIAL-trona.zip
```

PC 側で `serving: ... (~XX%)` と進み、完了時に `Total xfer: 1.00x`（または `2.00x`）と表示されて端末側がメインメニューに戻れば、ROM 本体の書き込み完了です。

> **⚠️ `adb sideload` 実行時に私が遭遇したエラーと対処**
>
> - **`no devices/emulators found` が出たとき：**  
>   タブレット側でまだ **「アップデートを適用 ＞ ADBから適用」** の待機画面を開いていないか、USB ポート／ケーブル相性の問題です。待機画面にしてから再実行し、ダメなら USB 2.0 ポートや別ケーブルを試します。
> - **`device unauthorized` が出たとき：**  
>   PC からの ADB 接続がタブレット側で未承認の状態です。タブレット画面に「USB デバッグを許可しますか？」ダイアログが出ていないか確認して許可し、改善しない場合は PC 側で ADB サーバーを再起動します。
>   ```powershell
>   .\adb.exe kill-server
>   .\adb.exe start-server
>   .\adb.exe devices
>   ```
>   ※ ちなみに `adb devices` を打って `List of devices attached` の下が空欄のときは、端末が ADB モード（「ADBから適用」待機画面など）ではなく Fastboot モード等に切り替わっている状態です。

### ステップ 5-3：MindTheGApps のサイドロード

ROM 本体が入ったら、**再起動せずにそのまま続けて** MindTheGApps を入れます。

1. 再度、タブレットのリカバリ画面で **アップデートを適用（Apply update） ＞ ADBから適用（Apply from ADB）** を選択して待機状態にします。
2. PC 側から MindTheGApps の ZIP をそのまま送信します。

```powershell
.\adb.exe sideload MindTheGApps-17.0.0-arm64-20260915_222140.zip
```

3. 転送直後にタブレット画面へ **`Signature verification failed. Install anyway?`（署名検証に失敗しました。続行しますか？）** という警告が出ますが、カスタム ROM 用の GApps パッケージでは仕様通りの正常な挙動です。画面上の **「はい（Yes）」** を選んで続行してください。

### ステップ 5-4：システムの再起動と初期セットアップ

1. 両方のサイドロードが完了してメインメニューに戻ったら、**今すぐシステムを再起動（Reboot system now）** を選択します。
2. LineageOS のブートアニメーションが表示され、初回起動処理（暗号化の初期化や DEX 最適化）が走ります。**初回起動には 2〜5 分ほどかかる** ので、電源を切らずに待ちます。
3. 言語選択（日本語）や Wi-Fi 設定、Google アカウントのログイン画面が表示されれば、クリーンインストールはすべて完了です！

---

## 6. 今回遭遇したエラー・トラブルシューティング早見表

今回の作業で実際に踏んだエラー・現象と、その解決策をまとめました。

| フェーズ         | 発生した現象・エラー                                          | 原因                                                  | 解決策                                                                                                              |
| :--------------- | :------------------------------------------------------------ | :---------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| 一時 root        | `Attempt 1/15` の最中にスワイプ画面が出た                     | Exploit 実行中の再起動・描画                          | **絶対に触らず、ケーブルも抜かずに待機**して `trona:/ #` を待つ                                                     |
| ドライバー構築   | `.\build-and-install.ps1` でメモ帳が開く                      | `cmd.exe` 上で `.ps1` を直接呼び出した                | **管理者権限の Windows PowerShell** を開いて実行する                                                                |
| ドライバー構築   | `'Set-ExecutionPolicy' は認識されていません`                  | `cmd.exe` のまま PowerShell コマンドを打った          | プロンプトが `PS C:\...>` の **PowerShell** に切り替える                                                            |
| ドライバー構築   | `PSSecurityException`（デジタル署名されていない）             | ダウンロード属性のブロックと実行ポリシー制限          | `Get-ChildItem -File \| Unblock-File` と `Set-ExecutionPolicy -ExecutionPolicy Bypass -Scope Process -Force` を実行 |
| ドライバー構築   | `makecat.exe not found under 'Windows Kits\10\bin\*\x64'`     | カタログ署名ツールが PC に未導入                      | Windows SDK から **「Windows SDK Signing Tools for Desktop Apps」** をインストール                                  |
| Fastboot         | `fastboot devices` 無反応 / `< waiting for any device >`      | Windows 標準ドライバーが Fastboot 機器を認識しない    | `winusb-fastboot` を専用フォルダで実行し署名付き WinUSB ドライバーを導入                                            |
| ADB サイドロード | `adb: sideload connection failed: no devices/emulators found` | リカバリが「ADBから適用」待機画面でない／USB相性      | **「アップデートを適用 ＞ ADBから適用」** 画面を開いてから実行（USB 2.0 ポート・ケーブル変更も有効）                |
| ADB サイドロード | `adb: sideload connection failed: device unauthorized`        | 端末側での ADB 接続許可が未完了／認証キャッシュ不整合 | 端末側の許可ダイアログを承認し、PC 側で `adb kill-server` → `adb start-server` を実行                               |

---

## 7. まとめ・やってみた感想

Fire HD 10（第11世代・`trona`）に LineageOS 24.0 を導入する一連の作業を振り返ってみると、ROM や GApps を書き込む作業そのものよりも、**「Windows 環境で PowerShell のポリシーや署名ツール（Windows SDK）、Fastboot / ADB の認識状態をひとつずつ切り分けていく時間」** が一番の山場でした。

しかし、一度 `platform-tools` と `winusb-fastboot` の環境を整えてしまえば、あとはコマンド通りスムーズに LineageOS リカバリの書き込みから `adb sideload` まで進めることができました。

<!--
ここに、実際に LineageOS 24.0 を起動して触ってみた動作感、
UNOFFICIAL ベータ版で気になった点（タッチ挙動・アプリ動作・バッテリーなど）、
今後の活用方法などを追記して仕上げる！
-->

これから Fire HD 10（2021）にカスタム ROM を入れてみたい方、特に Windows 環境の Fastboot や PowerShell でつまずいている方の参考になればうれしいです！
