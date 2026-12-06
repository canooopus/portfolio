---
title: "Building My Personal Website"
date: "2026-09-14"
tags: ["Life", "Gadget"]
---

最近、Amazon Fire HD 10（第11世代・2021年モデル）を手に入れました。

![Amazon Fire HD 10 11th](https://monosukiblog.com/wp-content/uploads/2021/05/fire-hd10-2021-3.jpg)

Fire OS のまま使うのではなく、ブートローダーをアンロックして、素の Android に近いカスタム ROM「LineageOS 24.0（Android 17 ベース）」と Google アプリ群「MindTheGApps」を入れてみました。

実際にやってみると、タブレット側の操作よりも Windows PC 側のドライバー構築や PowerShell の実行制限、ADB / Fastboot の認識まわりで何度もつまずきました。  
同じように Windows で `fastboot` や `adb sideload` が通らず止まっている方の参考になればと思い、実際に通った手順とつまずいた箇所の対処法をまとめておきます。

> [!WARNING]
> **対象機種・OS バージョン・バッテリーの注意**
>
> - **対応機種限定:** この手順は第11世代 Fire HD 10 / Fire HD 10 Plus（2021年モデル / コードネーム `trona`）専用です。他世代・他機種では使えません。
> - **Fire OS バージョンと OTA 更新:** 最新の Fire OS 7.3.3.1（`PS7331/4494`）では、一時 root 取得に使うカーネル脆弱性（GhostLock）が修正されています[^ota]。初期設定時に Wi-Fi へつないで自動 OTA アップデートが走らないよう気をつけてください。
> - **バッテリー残量:** Fastboot モードやリカバリモード中は充電されません。作業前に **80% 以上** 充電しておくのが安全です。

> [!CAUTION]
> **文鎮化（ハードブリック）を防ぐための厳守事項**
>
> - `LK`、`Preloader`、`TZ`（TrustZone）、`TEE` などの低レベルパーティションへ手動で `fastboot flash` を実行しないでください。
> - カスタム ROM やカスタムリカバリを入れた状態で **`fastboot oem relock` を実行すると永久的な文鎮化** の原因になります。純正ファームウェア（`.bin`）へ戻す場合も、拡張子を `.zip` にリネームした上で TWRP 経由で導入します。
> - ブートローダー改変やカスタム ROM 導入は自己責任です。LineageOS 24.0 はベータ版（UNOFFICIAL）であり、`trona` は端末リビジョンによる個体差（タッチ操作の不具合など）も報告されています[^revision]。

## 全体の流れ

全体の流れは次のとおりです。Windows 環境では、特に「4. Fastboot ドライバー構築」でつまずきやすいです。

```mermaid
flowchart TD
    A[1. 事前準備・ファイル配置] --> B[2. GhostLock で一時 root 取得]
    B --> C[3. amonet でアンロック & TWRP 導入]
    C --> D[4. Windows Fastboot ドライバー構築]
    D --> E[5. LineageOS Recovery 書き込み]
    E --> F[6. データ初期化 & adb sideload]
    F --> G[再起動・初期セットアップ完了]
```

## 1. 事前に用意するもの・フォルダ構成

作業は Windows 10 / 11（64bit）標準の環境で行います。USB ケーブルはデータ通信対応の USB Type-C ケーブルを用意してください。認識が不安定な場合は、PC 本体の黒い USB 2.0 ポートや USB-A to Type-C ケーブルを試すと安定しやすいです。

### ダウンロードチェックリスト

- [ ] **一時 root 取得パッケージ（GhostLock）**  
       XDA の `[Temp ROOT] Fire HD 10 / Fire HD 10 Plus - 11th Gen (trona/trona_plus)` スレッドから`ghostlock-trona-v1.0.1.zip`を入手
      [card](https://xdaforums.com/t/temp-root-fire-fire-hd-10-fire-hd-10-plus-11th-gen-trona-trona_plus.4805804/)
- [ ] **ブートローダーアンロックパッケージ（amonet）**  
       XDA の `[UNLOCK][ROOT][TWRP][UNBRICK] Amazon Fire HD 10 / HD 10 Plus 11th Gen 2021 (trona)` スレッドから `amonet-trona-v1.2.0.zip` を入手
      [card](https://xdaforums.com/t/unlock-root-twrp-unbrick-amazon-fire-hd-10-hd-10-plus-11th-gen-2021-trona.4805805/)
      （LineageOS 24.0 には v1.2.0 への更新が必須）
- [ ] **Kindle Fire drivers**  
       アンロックガイドの事前要件として案内されているドライバー
      [card](https://developer.amazon.com/ja/docs/fire-tablets/connecting-adb-to-device.html#install_usb_driver)
- [ ] **Android SDK Platform-Tools（Windows 版）**  
       `adb.exe` と `fastboot.exe` を含む Google 公式の軽量ツール群（Android Studio 本体は不要）
      [card](https://developer.android.com/tools/releases/platform-tools?hl=ja)
- [ ] **Fastboot 用ドライバー構築スクリプト（`winusb-fastboot`）**  
       `make-signing-cert.ps1`、`build-and-install.ps1`、`.inf` ファイル等の 5 ファイル一式（`fastboot devices` が無反応な場合に使用）
      [card](https://github.com/wjdob/firehd11g-unlock-public/tree/main/stage3-recovery/host/winusb-fastboot)
- [ ] **Windows SDK インストーラー**  
       `winusb-fastboot` 内でドライバーのカタログ署名（`makecat.exe`）を行うために使用
      [card](https://learn.microsoft.com/ja-jp/windows/apps/windows-sdk/downloads)
- [ ] **LineageOS 24.0 関連ファイル**  
       XDA スレッド（ID: `4808519`）および GitHub リリース（`lineage-24-trona-v0.1`）から以下を入手
      [card](https://github.com/amazon-oss/releases/releases/tag/lineage-24-trona-v0.1)
      [card](https://github.com/MindTheGapps/17.0.0-arm64/releases/tag/MindTheGapps-17.0.0-arm64-20261127_104311)
  - リカバリイメージ：`recovery.img`
  - ROM 本体：`lineage-24.0-20261112-UNOFFICIAL-trona.zip`
  - Google アプリ：`MindTheGApps-17.0.0-arm64-20260915_222140.zip`

> [!IMPORTANT]
> **ROM と GApps の `.zip` は解凍しない**  
> カスタム ROM と GApps は `.zip` アーカイブのままリカバリへ流し込む（`adb sideload`）仕組みです。うっかり展開しないよう注意してください。

### PC 側の作業フォルダ構成

コマンド入力を短く済ませるため、作業フォルダは次の 2 つに分けておきます。

`C:\Users\<ユーザー名>\Downloads\platform-tools`
: ADB / Fastboot 本体と端末に焼くファイルをまとめるフォルダ（`adb.exe`、`fastboot.exe`、`AdbWinApi.dll`、`AdbWinUsbApi.dll`、`recovery.img`、ROM と GApps の `.zip` 2 つ）

`C:\Users\<ユーザー名>\Downloads\winusb-fastboot`
: Fastboot ドライバー導入スクリプト専用のフォルダ（`make-signing-cert.ps1`、`build-and-install.ps1`、同梱の `.inf` 等）

## 2. 一時 root 取得とブートローダーアンロック

まず Fire OS の制限を外し、カスタムブートローダーとカスタムリカバリ（TWRP）が動く状態にします。

### ステップ 1：端末側の ADB デバッグを有効化

1. Fire OS の **「設定」＞「デバイスオプション」＞「タブレット情報」** を開きます。
2. **「シリアル番号」を 7 回タップ** して「開発者オプション」を有効にします。
3. 「開発者オプション」内の **USB デバッグ** をオンにします。
4. PC と USB 接続し、端末画面に「USB デバッグを許可しますか？」が出たら「常に許可する」にチェックを入れて **OK** を押します。

### ステップ 2：GhostLock で一時 root シェルを取得する

`ghostlock-trona-v1.0.1.zip` を任意のフォルダに展開し、中の `root.bat`（Linux/macOS は `root.sh`）を実行します[^av]。  
実行すると端末が一度再起動し、コンソールに `Attempt 1/15` と表示されて処理が始まります。

> [!CAUTION]
> **Exploit 実行中は端末に触れない**  
> 処理中にタブレット側でロック画面（スワイプ画面）が立ち上がりますが、スワイプしたりボタンを押したりせず、USB ケーブルも抜かずにそのまま放置してください。  
> GhostLock はカーネルのヒープ操作（heap grooming）を利用しているため、途中で触れると高確率でクラッシュします。成功までの目安は平均 15 秒ほどですが、不安定なため数分や複数回の再試行（`Attempt 2/15〜`）が入ることもあります。

しばらく待って PC 側のプロンプトが `trona:/ #` に変われば、一時的な root 権限（`uid=0`）のシェルが取れています。

コンソール出力の例は次のとおりです。

```text
Attempt 1/15
Rooting now -- do not touch the device.
```

成功すると、プロンプトが次のように切り替わります。

```text
trona:/ #
```

### ステップ 3：amonet でブートローダーをアンロックする

> [!WARNING]
> 一時 root は再起動すると消えます。**端末を操作せず、再起動せず、ロック画面のまま** 続けて実行してください。

1. `amonet-trona-v1.2.0.zip` を任意のフォルダに解凍します。
2. フォルダ内の `unlock.bat`（Linux/macOS は `./unlock.sh`）を実行します。
3. 免責事項の確認が出たら <kbd>y</kbd> を入力して <kbd>Enter</kbd> を押します。
4. `Device is in TWRP, it is already unlocked.` と表示されれば、端末側に TWRP が入りアンロック完了です。

実行時のコンソール出力は次のようになります。

```text
Amazon Fire HD 10 / Fire HD 10 Plus (11th Gen) unlock @ by R0rt1z2 & bengris32
This procedure carries a real chance of bricking the device. You accept that risk, the developer takes no responsibility. Do you want to continue? [y/N] y
Waiting for device...
```

完了すると次のように表示されます。

```text
Device is in TWRP, it is already unlocked.
続行するには何かキーを押してください . . .
```

## 3. 導入する ROM の選択と手順の概要

TWRP を入れたあと、OS は次の 3 つから選べました。

Fire OS + Magisk（root 化）
: 純正環境を残したままカスタマイズする構成

LineageOS 18.1（Android 11 ベース）
: 安定感重視のカスタム ROM

LineageOS 24.0（Android 17 ベース / UNOFFICIAL）
: 最新のカスタム ROM（今回はこちらを選択）

今回は最新の LineageOS 24.0 を入れ、Google Play ストアなどもすぐ使えるよう MindTheGApps も初回起動前に一緒に入れることにしました。

> [!NOTE]
> **GApps を先に入れる理由と TWRP を使わない理由**
>
> - **GApps の導入タイミング:** 初回起動後に後から GApps を入れると、セットアップウィザードや Google Play 開発者サービスの不整合で再度データ初期化が必要になるケースがあるため、ROM と連続で導入します。
> - **LineageOS リカバリを使う理由:** XDA スレッド（`4808519`）の指定手順では、TWRP から ROM ZIP を直接焼くのではなく、① Fastboot で専用の `recovery.img` を焼く → ② LineageOS リカバリでデータフォーマット（暗号化対応のため必須） → ③ `adb sideload` で ROM と GApps を送信、という流れになります。

## 4. Windows の Fastboot ドライバー構築

TWRP 画面から **Reboot ＞ Bootloader**（または `adb reboot bootloader`）でタブレットを Fastboot モードへ入れ、`platform-tools` フォルダから `fastboot` を実行したところ、ここで止まりました。

```text
C:\Users\<ユーザー名>\Downloads\platform-tools>fastboot devices
C:\Users\<ユーザー名>\Downloads\platform-tools>fastboot flash recovery recovery.img
< waiting for any device >
```

`adb` は通っていたのに、`fastboot devices` は無反応で `< waiting for any device >` のまま進みません。カスタムブートローダーが提示する USB デバイス記述子に対して、Windows 標準のドライバーが自動割り当てされないためです。

そこで `winusb-fastboot` を使って署名付き WinUSB ドライバーを入れることにしましたが、Windows 側の仕様や環境まわりで 4 つ続けてつまずきました。

### つまずいた 4 つのポイントと原因

1. **`.\build-and-install.ps1` を打つとメモ帳が開く**  
   コマンドプロンプト（`cmd.exe`）上で実行したため、`.ps1` の既定アプリであるメモ帳が起動してしまいました。PowerShell 上で実行する必要があります。
2. **`cmd.exe` のまま `Set-ExecutionPolicy` を打ってエラー**  
   `Set-ExecutionPolicy` は PowerShell 専用コマンドです。スタートメニューから「Windows PowerShell」を検索し、右クリックで **「管理者として実行」**（プロンプト先頭が `PS C:\...>`）して開き直す必要がありました。
3. **`PSSecurityException` でスクリプト実行がブロックされる**  
   ネットからダウンロードしたファイルに付くブロック属性（Zone.Identifier）と、PowerShell の実行ポリシー制限によるブロックです。`Unblock-File` とプロセス限定の実行ポリシー緩和で実行できるようになります。
4. **`makecat.exe` が見つからないエラー**  
   `.\make-signing-cert.ps1` で自己署名証明書（`CN=Local Fastboot WinUSB Signing`）を作ったあと、`.\build-and-install.ps1` で止まりました。ドライバーの `.cat` ファイルに署名する `makecat.exe` が PC に入っていなかったためです。

#### 実際に発生したエラーメッセージ

- **②（`cmd.exe` で PowerShell コマンドを実行）:**
  ```text
  'Set-ExecutionPolicy' は、内部コマンドまたは外部コマンド、
  操作可能なプログラムまたはバッチ ファイルとして認識されていません。
  ```
- **③（署名なしスクリプトのブロック）:**
  ```text
  .\build-and-install.ps1 : ファイル ... はデジタル署名されていません。
  このスクリプトは現在のシステムでは実行できません。
  + CategoryInfo : セキュリティ エラー: (: ) []、PSSecurityException
  ```
- **④（`makecat.exe` 未導入）:**
  ```text
  makecat.exe not found under 'Windows Kits\10\bin\*\x64'. Install the Windows SDK.
  ```

> [!TIP]
> **Windows SDK は署名ツールだけ入れれば足りる**  
> Microsoft 公式から Windows SDK インストーラーをダウンロードして起動したら、容量節約のため不要なチェックをすべて外し、**「Windows SDK Signing Tools for Desktop Apps」だけ** にチェックを入れてインストールします。

### 成功したドライバー導入コマンド

SDK インストール後、**管理者権限の Windows PowerShell** から以下を順番に実行してドライバーを入れられました。

```powershell
# 1. winusb-fastboot 専用フォルダへ移動（platform-tools とは分ける）
cd "C:\Users\<ユーザー名>\Downloads\winusb-fastboot"

# 2. ダウンロードファイルのブロック解除と、このウィンドウ限定の実行ポリシー緩和
Get-ChildItem -File | Unblock-File
Set-ExecutionPolicy -ExecutionPolicy Bypass -Scope Process -Force

# 3. 自己署名コードサイニング証明書の作成
.\make-signing-cert.ps1

# 4. ドライバーのビルドとインストール（UAC 確認が出たら「はい」で許可）
.\build-and-install.ps1
```

## 5. LineageOS リカバリの書き込み

Windows が Fastboot 状態の端末を認識できるようになったら `platform-tools` フォルダへ戻り、タブレットを Fastboot モードにした状態で LineageOS 用のカスタムリカバリを書き込みます。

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

端末が再起動し、紫〜青系のシンプルな UI の LineageOS Recovery が立ち上がれば成功です。

## 6. データ初期化と `adb sideload` による導入

ここからは LineageOS リカバリの画面操作と PC 側の `adb sideload` を交互に使います。

> [!WARNING]
> リカバリモード中は充電されません。バッテリー残量に注意しながら進めてください。

### ステップ 1：ファクトリーリセット（データフォーマット）

LineageOS 24.0 はストレージ暗号化（FBE）を強制するため、以前の Fire OS 等のデータ領域が残っていると起動ループになります。必ず先に初期化します。

1. リカバリメニューで **ファクトリーリセット（Factory Reset）** をタップ（または <kbd>音量</kbd> ボタンで移動・<kbd>電源</kbd> ボタンで決定）。
2. **データのフォーマット/ファクトリーリセット（Format data / factory reset）** を選択し、確認画面で **データをフォーマット（Format data）** を実行。
3. 画面下部に `Data wipe complete.` と出たら、左上の「←」でメインメニューへ戻ります。

### ステップ 2：LineageOS 24.0 本体のサイドロード

1. 端末のメインメニューから **アップデートを適用（Apply update） ＞ ADBから適用（Apply from ADB）** を選択します。  
   画面下部に `Now send the package you want to apply to the device with "adb sideload <filename>"...` と出れば待機 OK です。
2. PC 側（`platform-tools` フォルダ）から **ZIP を解凍せずそのまま** 送信します。

```powershell
.\adb.exe sideload lineage-24.0-20261112-UNOFFICIAL-trona.zip
```

PC 側で `serving: ... (~XX%)` と進み、完了時に `Total xfer: 1.00x`（または `2.00x`）と表示されて端末がメインメニューに戻れば完了です。

#### `adb sideload` でエラーが出たときの対処法

- **`no devices/emulators found` が出たとき:**  
  端末側が「アップデートを適用 ＞ ADBから適用」の待機画面になっていないか、USB ポート／ケーブル相性の問題です。待機画面にしてから再実行し、ダメなら USB 2.0 ポートや別ケーブルを試します[^adb-empty]。
- **`device unauthorized` が出たとき:**  
  ADB 接続が未承認の状態です。端末画面の許可ダイアログを承認し、改善しない場合は PC 側で ADB サーバーを再起動します。
  ```powershell
  .\adb.exe kill-server
  .\adb.exe start-server
  .\adb.exe devices
  ```

### ステップ 3：MindTheGApps のサイドロード

ROM 本体が入ったら、再起動せずにそのまま続けて MindTheGApps を入れます。

1. 再度、端末のリカバリ画面で **アップデートを適用（Apply update） ＞ ADBから適用（Apply from ADB）** を選択して待機状態にします。
2. PC 側から MindTheGApps の ZIP をそのまま送信します。

```powershell
.\adb.exe sideload MindTheGApps-17.0.0-arm64-20260915_222140.zip
```

> [!NOTE]
> 転送直後に端末画面へ `Signature verification failed. Install anyway?`（署名検証に失敗しました。続行しますか？）という警告が出ますが、カスタム ROM 用の GApps では仕様どおりの動きです。画面上の **「はい（Yes）」** を選んで続行してください。

### ステップ 4：再起動と初期セットアップ

1. 両方のサイドロードが完了してメインメニューに戻ったら、**今すぐシステムを再起動（Reboot system now）** を選択します。
2. LineageOS のブートアニメーションが表示され、初回起動処理（暗号化の初期化や DEX 最適化）が走ります。初回起動には **2〜5 分ほど** かかるため、電源を切らずに待ちます。
3. 言語選択や Wi-Fi 設定、Google アカウントのログイン画面が表示されれば、クリーンインストールはすべて完了です！

## トラブルシューティング早見表

今回の作業で実際に遭遇したエラーと解決策を、フェーズごとにまとめました。

### 一時 root

`Attempt 1/15` の最中にスワイプ画面が出た
: Exploit 実行中の再起動・描画によるものです。画面に触らず、USB ケーブルも抜かずに `trona:/ #` が出るまで待機します。

### ドライバー構築・Fastboot

`.\build-and-install.ps1` でメモ帳が開く
: `cmd.exe` 上で `.ps1` を直接呼び出したことが原因です。管理者権限の Windows PowerShell を開いて実行します。

`'Set-ExecutionPolicy' は認識されていません`
: `cmd.exe` のまま PowerShell コマンドを打ったことが原因です。プロンプトが `PS C:\...>` の PowerShell に切り替えてから実行します。

`PSSecurityException`（デジタル署名されていない）
: ダウンロード属性のブロックと実行ポリシー制限が原因です。`Get-ChildItem -File | Unblock-File` と `Set-ExecutionPolicy -ExecutionPolicy Bypass -Scope Process -Force` を実行します。

`makecat.exe not found under 'Windows Kits\10\bin\*\x64'`
: カタログ署名ツールが PC に未導入のため発生します。Windows SDK から「Windows SDK Signing Tools for Desktop Apps」をインストールします。

`fastboot devices` 無反応 / `< waiting for any device >`
: Windows 標準ドライバーが Fastboot 機器を認識しないため発生します。`winusb-fastboot` を専用フォルダで実行し、署名付き WinUSB ドライバーを導入します。

### ADB サイドロード

`adb: sideload connection failed: no devices/emulators found`
: リカバリが「ADBから適用」待機画面でないか、USB 相性が原因です。「アップデートを適用 ＞ ADBから適用」画面を開いてから実行し、改善しない場合は USB 2.0 ポートや別ケーブルを試します。

`adb: sideload connection failed: device unauthorized`
: 端末側での ADB 接続許可が未完了、または認証キャッシュの不整合が原因です。端末側の許可ダイアログを承認し、PC 側で `adb kill-server` → `adb start-server` を実行します。

## まとめ・やってみた感想

ROM や GApps を焼く作業そのものより、Windows 側で PowerShell の実行ポリシーや署名ツール（Windows SDK）、Fastboot / ADB の認識まわりを整えるところに一番時間がかかりました。  
環境が整ってしまえば、あとはコマンドどおりに LineageOS リカバリの書き込みから `adb sideload` まで進みます。

初めて、カスタムROMを使ってみましたが普通のandroidと大差なく使いやすかったです。初期アプリはカメラとファイル以外は使いにくいのでplay storeでgoogleが出しているアプリを入れるといいと思います。

<figure>
  <img src="/images/blog/list_of_markdown_expressions/home.png" alt="ホーム画面" />
  <figcaption>ホーム画面</figcaption>
</figure>

<figure>
  <img src="/images/blog/list_of_markdown_expressions/lock.png" alt="ロック画面" />
  <figcaption>ロック画面</figcaption>
</figure>

これから Fire HD 10（2021）にカスタム ROM を入れてみたい方、特に Windows 環境の Fastboot や PowerShell でつまずいている方の参考になればうれしいです！

[^ota]: 一部スレッドでは 7.3.3.1 `PS7331.4463N` での成功報告もありますが、対策済みビルドに当たるとソフトウェア経由でのアンロックが塞がれます。

[^revision]: 端末リビジョンによってはタッチ操作の不具合などが報告されています。

[^av]: セキュリティソフトやブラウザが誤検知する場合がありますが、XDA スレッド上では Exploit ツールの特性による誤検知と案内されています。

[^adb-empty]: `adb devices` を打って `List of devices attached` の下が空欄のときは、端末が ADB モード（「ADBから適用」待機画面など）ではなく Fastboot モード等に切り替わっている状態です。
