# wincolor (Linux版)

GNOME Shell (Wayland/X11) 上でウィンドウ単位に色枠＋タイトルバー色タグを付けるための
GNOME Shell 拡張機能 + CLI ラッパー。

## 構成

- `gnome-extension/` — GNOME Shell 拡張本体 (`window-color-tag@tryandhappy`)。
  D-Bus (`tryandhappy.WindowColorTag`) でウィンドウの色付けを公開する。
- `bin/wincolor` — 上記 D-Bus を叩く CLI ラッパー(bash + `gdbus`)。
- 色プリセットはリポジトリ共通の `shared/colors.json` を使う(`install.sh` が拡張ディレクトリに
  コピーする。リポジトリから直接読み込ませる場合は `../../shared/colors.json` も探索する)。

## 方式

Wayland ネイティブウィンドウは外部プロセスから直接ウィンドウを装飾できないため、
GNOME Shell 拡張として動かし、mutter 内部の `window_group` に

- 枠(`St.Widget` + CSS border、幅4px。ウィンドウの内側に重ねる。上端の角丸は既定 14px、
  Chrome の窓は 8px。下端は直角)
- タイトルバー相当の色タイント(半透明。上端 40px が既定)

を重ねて表示し、`position-changed` / `size-changed` に追従させている。

表示倍率が 125% などの端数のときは、枠の位置を物理ピクセルで計算する。論理ピクセルのままだと
丸めの違いで窓の右端・下端が枠の外に 1〜2px はみ出すため、端数は枠が広がる向きに丸めて
窓の端を必ず覆う(枠が窓の外に出ても 1px。モニタの端に合わせた窓では、隣のモニタに出ないよう
モニタの端で止める。計算と実測は `docs/spec.md`)。

色タイントの高さは、タイトルバーの高さが分かる窓だけ既定の 40px から変える。

- mutter が枠を描く窓(X11 アプリなど): フレームとクライアント領域の差(xterm で 37px)
- Chrome でインストールしたアプリの窓: 26px / Chrome を `--app=URL` で開いた窓: 23px
  (WM_CLASS で見分けて実測値を当てる。Chrome の更新で高さが変わったら `extension.js` の
  `CHROME_WINDOWS` を直す。角丸の 8px も同じ表)

CSD(クライアント側装飾)アプリはタイトルバー右クリックが効かないため、
`Super+C` で mutter ネイティブのキーバインドからウィンドウメニューを開けるようにしてある。
mutter 標準の Super+右クリック(窓のどこでも)でも同じメニューが開く。

Chrome などの CSD 窓は、タイトルバー(タブ列)の普通の右クリックでアプリ自前のメニューを出す。
このメニューには項目を足せないため、タイトルバー帯で開いたメニュー窓を検知し、すぐ脇に
色パレット(Shell の UI)を添える。判定方法と実測結果は docs/spec.md を参照。

Dock(ubuntu-dock / dash-to-dock)と GNOME 標準 Dash のアイコン右クリックメニューにも
「wincolor」欄を足している。ubuntu-dock のメニュークラスは export されていないため、
`PopupMenu.open` を包んで、アプリアイコンのメニュー(`app-menu` クラス)が開く直前に欄を差し込む。

Alt+Tab の切り替え一覧にも色を反映する。GNOME の switcher は
`switcherPopup.SwitcherList.addItem` を通って項目を作るので、そこを包んで
項目ウィジェットに色枠(単色)または色ドット(1 アプリに複数色の窓があるとき)を足している。
既定の Alt+Tab(アプリ単位)、Alt+\`(同一アプリのウィンドウ単位)、
アプリを選んだときに出る窓サムネイル一覧の 3 つすべてが対象。

オーバービュー(Super キー)のウィンドウプレビューにも枠を重ねる。`WindowPreview` の子として
`window_container` の割り当てと拡大率に追従させているので、オーバービューの出入りのアニメーションにも
そのまま付いてくる。

オーバービュー上部のワークスペースサムネイル内の小さなウィンドウにも枠を重ねる。サムネイルの中身は
実ウィンドウの座標系のまま縮小表示されるので、枠の太さは縮小率で割って画面上で一定 (約 3px) に見えるよう
補正している。

画面の消灯・ロック中も拡張は有効のまま動く(`metadata.json` の `session-modes` に `unlock-dialog`)。
GNOME はロックが無効でも消灯時に拡張を一旦無効化するため、これが無いと復帰時に色がすべて消える。

## 要件

- GNOME Shell 50 または 51(`metadata.json` の `shell-version` は `50` と `51`)。
  50 は実機確認済み、51 は 51.rc のソースで依存 API の不変を確認したのみ(実機未確認)。
  GNOME 45〜49 は未確認、44 以前は ESM 非対応のため不可。
  対応ディストリビューションの一覧はリポジトリ直下の README.md「対応環境 (Linux 版)」を参照
- `gdbus`(通常 `glib2` 系パッケージに含まれる)
- KDE / Xfce など GNOME Shell 以外のデスクトップは非対応

## インストール(ワンライナー)

```sh
curl -fsSL https://raw.githubusercontent.com/tryandhappy/wincolor/main/linux/get.sh | bash
```

`get.sh` が GitHub Releases から最新の Linux 版バンドル zip を取得し、`install.sh` を実行する
(拡張の配置・gschema コンパイル・CLI の `~/.local/bin` 配置・自動ルール雛形の配置・拡張の有効化)。
終わったら GNOME Shell を再起動する(X11: Alt+F2 → r / Wayland: ログアウト → ログイン)。

```sh
# バージョンを指定
curl -fsSL https://raw.githubusercontent.com/tryandhappy/wincolor/main/linux/get.sh | WINCOLOR_VERSION=0.2.2 bash
# アンインストール (~/.config/wincolor は残る)
curl -fsSL https://raw.githubusercontent.com/tryandhappy/wincolor/main/linux/get.sh | bash -s -- --uninstall
# CLI の配置先を変更
curl -fsSL https://raw.githubusercontent.com/tryandhappy/wincolor/main/linux/get.sh | PREFIX=/usr/local/bin bash
```

必要なもの: `curl`(または `wget`)、`unzip`、GNOME Shell 50 / 51。

### 2026-09-28 より前に入れた環境からの更新

拡張の UUID を `window-color-tag@tryandhappy` に変更したため、古い版は上書きされず別の拡張として残る
(両方が動くと Super+C / Super+X が競合し、枠も二重になる)。先に古い方を外してから入れ直す。

```sh
gnome-extensions list | grep '^window-color-tag@'   # window-color-tag@tryandhappy 以外が古い版
gnome-extensions uninstall <古い版の UUID>
# その後にインストールし、ログアウト → ログイン
```

## インストール(リリース zip から)

[Releases](../../../releases) の `wincolor-linux-vX.Y.Z.zip` を展開して `install.sh` を実行する
(上のワンライナーが内部で行っているのと同じ手順)。
拡張の配置・gschema コンパイル・CLI の `~/.local/bin` 配置・拡張の有効化までを行う。

```sh
unzip wincolor-linux-vX.Y.Z.zip && cd wincolor
./install.sh                # PREFIX=/path で CLI の配置先変更可
# GNOME Shell を再起動 (X11: Alt+F2 -> r / Wayland: ログアウト -> ログイン)
./install.sh --uninstall    # アンインストール
```

拡張だけ入れる場合は `wincolor-linux-vX.Y.Z-extension.zip` を
`gnome-extensions install <zip>` で導入し、`bin/wincolor` を手動で PATH に置く。

ソースツリーの `linux/install.sh` を直接実行しても同じ結果になる。

## インストール(手動 / ソースから)

```sh
# 1. 拡張機能を配置
mkdir -p ~/.local/share/gnome-shell/extensions/window-color-tag@tryandhappy
cp -r linux/gnome-extension/* ~/.local/share/gnome-shell/extensions/window-color-tag@tryandhappy/

# 2. 色プリセットを同梱し、gschema をコンパイル
cp shared/colors.json ~/.local/share/gnome-shell/extensions/window-color-tag@tryandhappy/
glib-compile-schemas ~/.local/share/gnome-shell/extensions/window-color-tag@tryandhappy/schemas/

# 3. 拡張を有効化
gnome-extensions enable window-color-tag@tryandhappy
# X11 なら Alt+F2 -> r -> Enter でシェル再起動、Wayland ならログアウト/ログイン

# 4. CLI ラッパーを PATH に配置
mkdir -p ~/.local/bin
cp linux/bin/wincolor ~/.local/bin/wincolor
chmod +x ~/.local/bin/wincolor
```

## 使い方

```sh
wincolor list                 # ウィンドウ一覧 (ID / クラス / 現在の色 / タイトル)
wincolor colors               # 使える色プリセット一覧 (名前 / ラベル / HEX)
wincolor <ID> <色>            # 指定ウィンドウに色を付ける (プリセット名 red, 青 など、または #RRGGBB)
wincolor <ID> off             # 指定ウィンドウの色を消す
wincolor focused <色>         # フォーカス中のウィンドウに色 (キーバインド向け)
wincolor focused next|prev    # パレットを順送り/逆送り (末尾の次は色なし)
wincolor focused off
wincolor clear-all            # 全部消す
wincolor run <色> <コマンド...>  # コマンドを起動し、そのウィンドウに色を付ける (ランチャー)
wincolor rules                # 読み込み済みの自動ルール一覧 (title / exe / color / size)
wincolor reload               # colors.json / rules.json を再読み込み
```

キーバインド(拡張が mutter に登録、Wayland ネイティブ窓でも効く):

- `Super+C` — フォーカス中ウィンドウのウィンドウメニューを開く(CSD 窓向け。色スウォッチ付き)
- `Super+X` — 色タグを順送り

タイトルバーが自前描画でないウィンドウは、タイトルバー右クリック(または Alt+Space)の
ウィンドウメニューにも色スウォッチの行が追加される。メニューが下にも上にも入らない位置では、横に開く。

マウス操作:

- Chrome 等のタイトルバー(タブ列)を右クリック — Chrome のメニューのすぐ下(上向きに開いたときは上)に
  色パレットが出る。色を選ぶと Chrome のメニューも閉じる
- `Super+右クリック` — 窓のどこでもウィンドウメニューを開く(mutter 標準。Chrome 等の CSD 窓でも効く)
- Dock のアイコンを右クリック — 「終了」の上に「wincolor」欄が出る
  - 窓が 1 つ: 色をそのまま選ぶ
  - 窓が複数: 窓タイトル(左の丸が現在の色)を開いて色を選ぶ
- 色スウォッチにマウスを乗せる — 色の英語名と HEX がツールチップで出る(例 `rose #FA67B4`)
- 色スウォッチの右の列はボタン — 上から「アプリ名で保存」「タイトル名で保存」(次項)「色を消す」。
  マウスを乗せると右横に説明が出る(画面の右端で入らなければ左横)

### 色を保存する(保存ボタン 2 種)

次からも同じ色で開くようにする。`rules.json` を手で書かなくてよい。

| ボタン(ツールチップ) | 単位 | 使いどころ |
|---|---|---|
| 上: アプリ名で保存 | アプリごと(WM_CLASS) | 電卓はいつも緑 |
| 下: タイトル名で保存 | タイトルごと(アプリ + ウィンドウタイトル) | フォルダ・ファイル・ページごとに色分け |

- 保存: 色を選ぶ(メニューが閉じる)→ メニューを開き直して保存ボタンを押す
- 色の変更: 別の色を選び直して、もう一度同じ保存ボタンを押す
- 保存を消す: 「色を消す」を押す → メニューを開き直して、消したい方の保存ボタンを押す
- ボタンの見た目: アイコンは 2 つとも書類。違いはマウスを乗せると出る。保存済みなら保存した色で塗られる。薄いときは押せない(色も保存も無い窓)
- 結果は通知で出る

動作:

- `~/.config/wincolor/rules.json` に次の形で書く(WM_CLASS は `wincolor list` の 2 列目)。
  書いた後はファイル全体が 2 文字の字下げに整形される
  - アプリごと: `{ "exe": "^<WM_CLASS>$", "color": "<色>" }`
  - タイトルごと: `{ "exe": "^<WM_CLASS>$", "title": "^<タイトル>$", "color": "<色>" }`
- 両方あれば、タイトルごとの色が優先
- 保存した窓の色は、以後タイトルに追従する。フォルダの移動やタブの切り替えでタイトルが変わると、
  そのタイトルの色 → アプリの色 → 色なし の順で決まる
- 手で色を付けた・消しただけで保存していない窓は、タイトルが変わってもそのまま
- 同じアプリの他の窓にも、手で色を決めていなければすぐ反映する
- Chrome でインストールしたアプリの窓は WM_CLASS が別なので、通常の Chrome とは別に保存できる
- 手書きのルールとの優先順: タイトルごと > `title` を持つ手書きのルール(「本番は赤」など)> アプリごと
- 手書きのルールは書き換えない。保存を消した後も、一致する手書きのルールがあればその色で開く
- `rules.json` が JSON として読めないときは保存せず、通知で知らせる

タイトルごとの制約:

- タイトルは完全一致。件数「(3) 受信トレイ」、未保存の印「●」、端末の進捗表示のように
  変わり続けるタイトルでは、変わった時に色が外れる。その場合は `rules.json` の `title` を
  変わらない部分だけに書き換える(例 `"title": "受信トレイ"`)
- 見ているのはタイトルだけ。別の場所にある同じ名前のフォルダは、タイトルにパスが出ないアプリでは区別できない

## 自動ルール

`~/.config/wincolor/rules.json`(`install.sh` が雛形を置く。形式は Windows 版と共通の
`shared/rules.json`)にルールを書くと、条件に合う新しいウィンドウへ自動で色が付く。
`size` を書くと、その大きさで開く:

```json
{
  "rules": [
    { "title": "本番|prod", "color": "red" },
    { "exe": "keepass", "color": "purple" },
    { "title": "ステージング", "exe": "chrome|firefox", "color": "orange" },
    { "exe": "chrome-gemini\\.google\\.com__app-Default", "color": "green", "size": "1500x1100" },
    { "exe": "gnome-calculator", "size": "700x900" }
  ]
}
```

- `title` / `exe` は正規表現(大文字小文字無視)。片方だけでも可。両方書いた場合は両方一致で適用。上のルールが優先
- `exe` はプロセス名(`/proc/<pid>/exe` の basename、読めなければ `comm`)と WM_CLASS
  (Wayland の app-id。`wincolor list` の 2 列目)のどちらかに一致すればよい
- `color` はプリセット名 / ラベル / `#RRGGBB`
- `color` と `size` は片方だけでも可。別々に照合し、それぞれを持つルールのうち最初に一致したものを使う
- ルールで付いた色はタイトルに追従する。タイトルが変わると照合し直し、一致するルールが無くなれば色を消す
- 手動で色を付けた・消したウィンドウには適用しない(保存ボタンで保存すると、またルールに従う)
- ファイルを保存すると自動で再読み込みされ、開いているウィンドウの色にも反映する(`wincolor reload` で明示的にも可)。
  JSON として読めない間は、前のルールのまま動く。
  読み込み元と件数は `wincolor rules` で確認できる。不正な正規表現や未知の色のルールは
  スキップされ、`journalctl --user -f -o cat /usr/bin/gnome-shell` に警告が出る
- 探索順は `~/.config/wincolor/rules.json` → 拡張ディレクトリ → リポジトリの `shared/rules.json`

### 開いた時のウィンドウの大きさ(`size`)

`"size": "幅x高さ"`(例 `"1500x1100"`)を書くと、条件に合う新しいウィンドウをその大きさで開く。
アプリが前回の大きさを覚えていても、開くたびに指定の大きさに戻る。

- 大きさはウィンドウの見えている枠(タイトルバーを含み、影は含まない)の論理ピクセル。
  表示倍率 125% の画面では、物理ピクセルはその 1.25 倍になる
  - Chrome が覚えている大きさ(`Preferences` の `app_window_placement`、`--window-size`、
    `window.outerWidth`)は影を含むので、同じ窓でも枠より大きい値になる
- 当てるのは新しく開いたウィンドウだけで、開いた時の 1 度だけ。その後に手で変えた大きさには干渉しない。
  拡張を有効にした時点や `rules.json` を保存した時点で開いていたウィンドウは変えない
- Wayland のアプリは、最初の描画の前に大きさを伝えるので、開いた瞬間から指定の大きさになる
  (位置は GNOME がその大きさで決める)。X11 のアプリは、表示された直後に大きさが変わる
- 対象はアプリ本体のウィンドウだけ(ダイアログやメニューは対象外)。最大化・全画面で開いた
  ウィンドウはそのままにする
- Chrome のアプリ窓(`--app=URL`)のページが `window.open` で開くポップアップ(ログイン画面など)は、
  元の窓と同じ WM_CLASS の独立したウィンドウなので見分けられず、同じ大きさで開く
- `title` で指定した場合は、開いてから 10 秒以内にタイトルが一致した時に当てる
  (それより後にタイトルが変わっても大きさは変えない)
- 色の付け方とは独立している。手動で色を付けたウィンドウや `wincolor run` で開いたウィンドウにも当たる
- 値は文字列で書く(`[1500, 1100]` のような配列は不可。Windows 版が `rules.json` を読むとき、
  最初の `]` でルールの並びを打ち切るため)。`size` は Linux 版だけの項目で、他の OS は読み飛ばす
- 文字セル単位でしか大きさが変わらないアプリ(xterm など)は、近い大きさになる。
  作業領域より大きい値を書いた場合の扱いは GNOME 任せ(画面いっぱいに広げられることがある)

## ショートカットから色付きで起動(ランチャー)

```sh
wincolor run red ssh-terminal user@prod-server
wincolor run 青 firefox --new-window https://staging.example.com
```

コマンドをバックグラウンドで起動し、そのウィンドウが現れたら色を付けて終了する
(結果は標準出力に出る)。`.desktop` ファイルに書けばアプリ一覧やドックからも使える:

```ini
[Desktop Entry]
Type=Application
Name=Firefox (本番)
Exec=wincolor run red firefox --new-window https://prod.example.com
Icon=firefox
```

- 対象ウィンドウの判定は「起動したプロセスの PID と一致」または「その子孫プロセス」
  (Flatpak / Snap / ラッパースクリプト経由でも追える)
- PID を引き継がないアプリ(gnome-terminal のように既存サーバに窓を作らせるもの、
  既に起動中の Chrome / Firefox など)は、起動後に現れた最初の新規ウィンドウに付ける
  (一致する窓を 1.5 秒待ってから)。同時に別のウィンドウが開くと取り違えることがある
- 既定 10 秒待って窓が出なければ諦める(`WINCOLOR_RUN_TIMEOUT=30 wincolor run ...` で変更)
- ランチャーで付けた色は手動操作扱いとなり、自動ルールで上書きされない

## 既知の制約 / 未対応

- 色は `shared/colors.json` のプリセット(名前・ラベル)か `#RRGGBB` のみ受け付ける。
  CSS 色名(`tomato` 等)は使えない。`#RRGGBB` がプリセットと一致すればその名前で表示される。
- 色スウォッチは 1 行に 1 色系(6 色)ずつ、9 行で表示する(54 色。2 つの保存ボタンと消すボタンは、その右に縦に並べる)。
- `colors.json` で `"hidden": true` の色はパレットと `wincolor colors` に出ないが、名前では指定できる。
- KDE / Wayland 他コンポジタは未対応(`docs/spec.md` の想定どおり GNOME 拡張前提)。
- 割り切れない表示倍率(約 167% など)では、Chrome の窓の下端が 1px だけ枠の外に残ることがある。
  125% / 150% では残らない(`docs/spec.md`)。
- 端数倍率で Chrome の窓をモニタの右端・下端に合わせると、幅や高さによっては窓自身が隣のモニタに
  1px 出る(色を付けなくても同じ。枠は出ない)。
- gschema のコンパイル済みバイナリ (`schemas/gschemas.compiled`) はリポジトリに含めていない。
  `install.sh` またはインストール手順の `glib-compile-schemas` で生成すること
  (リリースの拡張 zip には同梱済み)。

## リリース

1. `gnome-extension/metadata.json` の `version-name` と `bin/wincolor` の `WINCOLOR_VERSION` を更新
2. `git tag linux-vX.Y.Z && git push origin main --tags`

GitHub Actions が検証(構文チェック・gschema コンパイル・install.sh のスモークテスト)を行い、
上記 2 種類の zip を添付した Release を作成する。バージョンがタグと一致しないと失敗する。
