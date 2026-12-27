# wincolor

ウィンドウ単位で色を付けて見分けるためのツール。
同じアプリの複数ウィンドウ(SSH端末、業務アプリの複数環境など)を、枠やタイトルバーの色で識別できるようにする。

## 構成

```
wincolor/
├── README.md
├── docs/
│   └── spec.md        # OS共通の仕様(機能・メニュー構成・挙動)
├── shared/
│   └── colors.json    # 色プリセット定義(全OS共通)
├── windows/           # Windows 実装 (AutoHotkey v2 / PowerShell)
├── macos/             # macOS 実装 (Swift: メニューバー常駐 + CLI)
└── linux/             # Linux 実装 (GNOME Shell 拡張 + D-Bus CLI)
```

- OS 間でコードは共有せず、**仕様(docs/spec.md)と色定義(shared/colors.json)だけを共有**する。
- 各 OS ディレクトリは自己完結。ビルド方法・依存はそれぞれの README に書く。

## OS ごとの実現方式

| OS | 方式 | 変えられるもの |
|---|---|---|
| Windows | DWM API (`DwmSetWindowAttribute`) | 枠・タイトルバー背景・タイトル文字色 |
| macOS | オーバーレイ枠(公開APIでは他アプリのタイトルバー色変更不可) | ウィンドウ周囲の色枠 |
| Linux | GNOME Shell 拡張(mutter の `window_group` にオーバーレイ枠+タイトルタイントを重畳、D-Bus 経由で CLI から操作) | 枠・タイトルバー相当の色タイント |

## 対応環境 (Linux 版)

Linux 版は GNOME Shell 拡張として実装しているため、**対応可否はディストリビューションではなく
GNOME Shell のバージョンで決まる**。GNOME Shell 50 / 51 が入っていればディストリを問わず動作する。

| 区分 | GNOME Shell | ディストリビューション例 | 状態 |
|---|---|---|---|
| 対応 | 50 | Ubuntu 26.04 LTS、Fedora 44、Debian 14、Arch Linux / openSUSE Tumbleweed (GNOME 50 系) | 動作確認済み (Ubuntu 26.04 / GNOME Shell 50.1 / Wayland) |
| 対応 (実機未確認) | 51 | Ubuntu 26.10、Fedora 45、Arch Linux / openSUSE Tumbleweed (GNOME 51 系、2026 年 9 月〜) | `shell-version` に追加済み。51.rc のソースで依存 API (`WindowMenu._buildMenu`、`Main.wm._windowMenuManager.showWindowMenuForWindow`、`addKeybinding`、`St.BoxLayout.orientation`、`global.window_group`、`MetaWindow.get_pid` 等) が不変であることを確認。51 で削除された `St.BoxLayout.vertical` は使っていない |
| 未確認 | 45〜49 | Ubuntu 24.04 LTS (46)、Fedora 42/43、Debian 13 (48) | コードは動く見込みだが `linux/gnome-extension/metadata.json` の `shell-version` が `50` 固定のため無効化される。追記して実機確認すれば対応可 |
| 非対応 | 44 以前 | Ubuntu 22.04 LTS (42)、Debian 12 (43)、RHEL 9 系 (40) | 拡張が ESM 形式 (GNOME 45 で導入) のため読み込み不可 |
| 非対応 | 52 以降 | (今後のリリース、2027 年 3 月〜) | `shell-version` 不一致で無効化。非公開 API (`Main.wm._windowMenuManager` 等) に依存しているため、リリースごとにソースを確認して追従する |

- セッションは **Wayland / X11 の両方に対応**。mutter 内部に描画するため、Wayland ネイティブ窓
  (Chrome 等の CSD アプリ) にも枠が付く。
- 追加の依存は `gdbus` (glib2 系) のみ。GNOME 環境なら標準で入っている。
- **GNOME Shell 以外のデスクトップは非対応**: KDE Plasma (KWin)、Xfce、Cinnamon、MATE、Budgie、
  COSMIC、Sway、Hyprland、i3、LXQt など。GNOME 派生でも GNOME Shell の拡張 API を持たない環境では動かない。
- インストール手順と使い方は `linux/README.md` を参照。

## リリース

バージョンは OS ごとに独立して管理する。OS プレフィックス付きタグ
(`windows-v1.0.0` / `linux-v0.1.0` など)を push すると、GitHub Actions が該当 OS の
成果物を添付した Release を自動作成する。

| OS | 添付物 |
|---|---|
| Windows | MSI インストーラ、ポータブル zip (exe + colors.json + ソース) |
| Linux | `wincolor-linux-vX.Y.Z.zip` (install.sh + 拡張 + CLI + shared)、`wincolor-linux-vX.Y.Z-extension.zip` (`gnome-extensions install` 用)。ワンライナー: `curl -fsSL https://raw.githubusercontent.com/tryandhappy/wincolor/main/linux/get.sh \| bash` |
| macOS | `wincolor-macos-vX.Y.Z.zip` (バイナリ + install.sh + shared)。macos-latest ランナーで `swift build` |

```sh
git tag linux-v0.1.0
git push origin main --tags
```

## ステータス

- [x] Windows 版 v1.2.0(AutoHotkey v2 / DWM + オーバーレイ枠。MSI 配布、自動ルール、ランチャー、自動起動トグル、タイトルバー右クリックで標準メニューの下に色プリセット、Alt+Tab 一覧で見分けるためのアイコン色タイル)
- [ ] macOS 版(Swift 実装を作成済み、CI ビルドのみ。実機での動作確認とリリースが未了。詳細は macos/README.md)
- [x] Linux 版 v0.4.10(GNOME Shell 50 / 51 拡張 + D-Bus CLI。colors.json 連携、自動ルール(色と、開いた時のウィンドウの大きさ)、ランチャー、ワンライナーインストーラ、Alt+Tab・オーバービュー・ワークスペースサムネイルへの色反映、Dock 右クリックの色タグ欄、Chrome 等のタイトルバー右クリックの色パレット、アプリごと・タイトルごとに色を保存するボタン、色名と HEX のツールチップ、54 色のパレット(1 行 1 色系、6 色 x 9 行)、画面の消灯・ロック後も色を保持。v0.2.3 までは GNOME Shell 50.1 実機で確認済み。Dock 右クリックとタイトルバー右クリックのパレットはヘッドレスの GNOME Shell 50.1 で確認。消灯・ロック後の色保持もヘッドレスで確認。詳細は linux/README.md)
