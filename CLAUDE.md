# wincolor

ウィンドウ単位で色を付けて見分けるクロスプラットフォームツール。
全体像は README.md、OS共通仕様は docs/spec.md を参照。

## 運用ルール

- **変更を加えたら、毎回自動的に git commit まで行うこと**(ユーザーへの確認は不要)。
  コミットメッセージは変更内容に合わせて Claude が適切に作成する。
- push は指示があったときのみ。

## バージョン管理とリリース

- **バージョンは OS ごとに独立**して管理する。タグは OS プレフィックス付き:
  `windows-v1.0.0` / `macos-v0.1.0` / `linux-v0.1.0`
- タグを push すると GitHub Actions (.github/workflows/release.yml) が Release を自動作成する。
  Windows は Ahk2Exe で単体 exe にコンパイルし **MSI (WiX) とポータブル zip** を添付、
  Linux は拡張 zip(`gnome-extensions install` 用)と **install.sh 付きバンドル zip** を添付、
  macOS は macos-latest ランナーで `swift build -c release` し **バイナリ + install.sh + shared の zip** を添付
- リリース手順(Windows 版):
  1. `windows/wincolor.ahk` の `WINCOLOR_VERSION` を更新してコミット
  2. `git tag windows-vX.Y.Z && git push origin main --tags`(push は指示があったときのみ)
- リリース手順(Linux 版):
  1. `linux/gnome-extension/metadata.json` の `version-name` と `linux/bin/wincolor` の
     `WINCOLOR_VERSION` を **両方** 更新してコミット(ワークフローがタグと一致するか検査し、
     不一致なら失敗する)
  2. `git tag linux-vX.Y.Z && git push origin main --tags`(push は指示があったときのみ)
  - ワークフローは jq / bash -n / node --check / glib-compile-schemas --strict で検証し、
    一時 HOME で install.sh のスモークテストまで行う
- リリース手順(macOS 版):
  1. `macos/Sources/wincolor/Version.swift` の `WINCOLOR_VERSION` を更新してコミット(タグ不一致で失敗)
  2. `git tag macos-vX.Y.Z && git push origin main --tags`(push は指示があったときのみ)
  - 手元に Swift が無いため、コンパイル確認は `.github/workflows/macos-build.yml`(main への push で
    macos/** が変わると走る)に頼る。push 前に構文を目で確認すること
- MSI の注意:
  - バージョンは数値3組 (X.Y.Z) のみ。`-rc1` 等のサフィックスは MSI では使えない
  - WiX は **5.0.2 に固定**(v6 以降は OSMF 同意が必要になったため)
  - wxs は windows/installer/wincolor.wxs。ユーザー単位インストール
    (%LocalAppData%\Programs\wincolor)、スタートメニューとスタートアップに
    ショートカット作成、UpgradeCode 固定でメジャーアップグレード対応
  - ローカル検証: `wix build windows/installer/wincolor.wxs -d ProductVersion=X.Y.Z -d SourceDir=<exeとcolors.jsonのある場所> -o out.msi`

## 構成

- `windows/` — AutoHotkey v2 実装(現在の主開発対象)
- `linux/` — GNOME Shell 拡張 + D-Bus CLI(`install.sh` で配置。詳細は linux/README.md)
- `macos/` — Swift のメニューバー常駐 + CLI(オーバーレイ枠方式、CFMessagePort で通信。詳細は macos/README.md)
- `shared/colors.json` — 全OS共通の色プリセット
- `docs/spec.md` — OS共通仕様と、OSごとの制約・実測結果

## Windows版の開発メモ

- 構文チェック: `AutoHotkey64.exe /ErrorStdOut /validate windows\wincolor.ahk`(exit 0 で成功)
  - AutoHotkey の起動は **PowerShell から**行う。Git Bash は `/ErrorStdOut` 等のスイッチを
    パスに変換してしまい、AutoHotkey がスクリプト名と誤認してダイアログを出したまま止まる
- Windows が手元に無いときは、wine を入れた使い捨てコンテナ(Debian + wine + Xvfb)と AutoHotkey の zip で、
  `/validate` とメニューの表示・着色まで確認できる(DWM の色と Windows 11 の見た目は確認できない)
- 実窓を巻き込む検証(Alt+Tab の送信など)は、必ず `OnExit` で修飾キーを離す・数秒で自動終了する
  安全弁を入れた使い捨てスクリプトで行う(固まると Alt が押下されたままになる)
- Alt+Tab 一覧のサムネイルにはオーバーレイ枠は写らない。一覧上での識別はウィンドウアイコンの
  差し替え(WM_SETICON)で行う。UIA でサムネイル位置を取る案は不成立(詳細は docs/spec.md)
- 動作確認は実ウィンドウに適用し、境界ピクセルの実測(GetPixel)で検証してきた。
  勘に頼らず必ず実測すること(隙間問題は「影」「リージョン排他座標」「アプリの半透明1px境界」
  の3要因が重なっていた。詳細は docs/spec.md)
- 本体はタスクトレイ常駐。再起動は同スクリプトの再実行(ReplaceExistingResident が旧常駐に
  WM_APP+0x57 を送って終了させる。応じない旧版は強制終了)。
  再起動するとオーバーレイ枠は消えるため、ユーザーに再着色を依頼する
- ローカルで exe 版を作って自動起動に使う手順(MSI を使わずに開発機へ配置する場合):
  1. 一時ディレクトリに `windows/wincolor.ahk`、`shared/colors.json`、`shared/rules.json` をコピー
  2. `"C:\Program Files\AutoHotkey\Compiler\Ahk2Exe.exe" /silent verbose /in <一時>\wincolor.ahk /out <一時>\wincolor.exe /base "C:\Program Files\AutoHotkey\v2\AutoHotkey64.exe"`
     でコンパイル(exit 0 と wincolor.exe の生成を確認)
  3. 常駐中の wincolor(AutoHotkey64.exe でソース実行中のものや旧 exe)を終了してから、
     exe と colors.json、rules.json を MSI と同じ `%LocalAppData%\Programs\wincolor` にコピー
  4. スタートアップフォルダ(`shell:startup`)に `wincolor.lnk` を作成し、参照先を上記 exe、
     作業フォルダを同ディレクトリにする(トレイメニュー「ログオン時に自動起動」はこの lnk の有無を見る)
  5. exe を起動し、`Get-Process wincolor` で動作を確認。ソースを更新したら同じ手順で exe を上書きする
