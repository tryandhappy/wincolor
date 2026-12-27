# wincolor 共通仕様

## 目的

同一アプリの複数ウィンドウを、色で一目で見分けられるようにする。
代表ユースケース: 複数サーバへの SSH 端末、本番/検証など複数環境の同一アプリ。

## 機能(全OS共通の目標)

1. 常駐アプリ(タスクトレイ / メニューバー)として動作する
2. 対象ウィンドウのタイトルバー上の操作で色メニューを表示する
   - Windows: **普通の右クリック**。標準のシステムメニューを複製した自前メニューの
     末尾に色を並べる(他プロセスのシステムメニューに項目を差し込んでも選択結果を受け取れない
     ため、複製方式にした。標準項目は `WM_SYSCOMMAND` を対象窓に送って実行)
   - macOS: **Ctrl+右クリック**(通常の右クリックは横取りしない)
   - Linux: mutter のウィンドウメニュー(**Super+右クリック**、`Super+C`、Alt+Space、
     SSD 窓のタイトルバー右クリック)に色を並べる。Chrome 等の CSD 窓は **タイトルバー(タブ列)の
     普通の右クリック**で、アプリ自前のメニューの脇に色パレットを添える。
     **Dock アイコンの右クリック**でも窓ごとに選べる
   - トレイ/メニューバーのメニューからウィンドウ一覧で選ぶ方式も併設する
3. 色メニューの内容
   - 色プリセット(shared/colors.json 参照。Windows / macOS は色系ごとのサブメニュー)
   - カスタム色(カラーピッカー)
   - 既定に戻す
4. 色の適用対象(OSの制約内で可能な範囲)
   - 枠(ボーダー)
   - タイトルバー背景
   - タイトルバー文字色
5. 設定はウィンドウ生存中のみ有効
6. 自動ルール (rules.json): タイトル/実行ファイル名の正規表現に一致する新規ウィンドウへ自動着色
   (全 OS で実装済み。手動操作したウィンドウには適用しない)
   - Linux 版のみ: ルールに `"size": "幅x高さ"` を書くと、一致した新規ウィンドウをその大きさで開く
     (`color` と併記でも `size` だけでも可)。Windows / macOS 版は `size` を読み飛ばし、
     `color` の無いルールはスキップする。値を配列ではなく文字列にしているのは、Windows 版の
     読み込みが最初の `]` で `rules` 配列を打ち切るため
7. ランチャーモード: `run <色> <コマンド>` 引数でアプリを起動し、そのウィンドウに着色
   (全 OS で実装済み。Windows は常駐インスタンスへ WM_COPYDATA、Linux は拡張へ D-Bus `TagPid`、
   macOS は常駐へ CFMessagePort `tagpid` で依頼)

## OS別の制約

### Windows (windows/)
- `DwmSetWindowAttribute` (Windows 11 build 22000+)
  - `DWMWA_BORDER_COLOR` (34) / `DWMWA_CAPTION_COLOR` (35) / `DWMWA_TEXT_COLOR` (36)
  - COLORREF は 0x00BBGGRR。0xFFFFFFFE=枠非表示、0xFFFFFFFF=既定
- HWND 単位で適用できる。ただし**タイトルバー自前描画のアプリでは
  タイトルバー色が自前描画に覆われて見えない**(実測: Explorer / 新メモ帳 /
  Windows Terminal / Chrome。標準タイトルバーの winver 等では色が維持される)
- このため DWM 色に加えて**オーバーレイ色枠**(クリック透過・50ms 追従)を常に併用する。
  最大化時は枠を内側に描く
- 実装言語: AutoHotkey v2
- タイトルバー右クリックの判定は `WM_NCHITTEST` = HTCAPTION だが、**シェルの窓もこれを返す**
  (実測: Windows 11 build 26100 でサブモニタのタスクバー `Shell_SecondaryTrayWnd` は全域で
  HTCAPTION、主モニタの `Shell_TrayWnd` は HTCLIENT)。そのままだと右クリックを横取りして
  色だけのメニューが出るため、Progman / WorkerW / Shell_TrayWnd / Shell_SecondaryTrayWnd は
  クラス名で除外する

#### オーバーレイ枠の実装上の要点(実測で判明した3つの落とし穴)
1. **四隅の隙間**: Win11 の窓は角丸(半径約8px)。枠のリージョンも角丸にしないと
   四隅に三日月状の隙間が出る
2. **右・下の1px隙間**: GDI リージョンの右・下端座標は排他的。内側くり抜きに +1 すると
   右・下に 1px の隙間が出る(外周側の +1 は枠幅を左右で揃えるために必要)
3. **影と半透明境界**: 枠を対象の「直下」の Z オーダーに置くと対象自身の DWM 影が枠に落ち、
   アクティブ時に枠が黒ずんで隙間に見える → 枠は対象の**直上**(GW_HWNDPREV の後ろ)に置く。
   さらに Electron 系アプリは最外周 1px が半透明(角丸AA用)で背景が透けるため、
   枠を 1px 窓の内側に重ねて覆う

#### Alt+Tab 一覧への反映(実測: Windows 11 24H2, build 26100)
- Alt+Tab のサムネイルは DWM が対象窓だけを縮小描画するため、別窓のオーバーレイ枠は写らない。
  DWM のキャプション色はサムネイルにも出るが、自前描画アプリでは元々効かない
- **不採用案: UI Automation でサムネイル位置を取り、一覧の上に枠を重ねる**。
  スイッチャー窓(class `XamlExplorerHostIslandWindow`、title「タスクの切り替え」、
  explorer.exe)は UIA で `ListView`(AutomationId `SwitchItemListControl`)と、窓タイトルを
  Name に持つ `ListViewItem` + 矩形を公開する **が、explorer 起動後の最初の表示のときだけ**。
  2 回目以降は子が `Windows.UI.Input.InputSite.WindowClass` 1 つになり、FindAll /
  RawViewWalker / ElementFromPoint / GetFocusedElement のいずれでも項目に届かない
  (UIA イベント購読中のクライアントがいても、実キー入力でも同じ)。
  表示/非表示自体は `EVENT_OBJECT_SHOW/HIDE`(SetWinEventHook)で確実に取れる
- **採用: ウィンドウアイコンの差し替え**。`WM_SETICON`(ICON_BIG / ICON_SMALL)で
  「色タイル + 元アイコン縮小」の HICON を設定すると、Alt+Tab の各項目のアイコンが変わる。
  Explorer / Windows Terminal(パッケージアプリ)/ Chrome / Electron(Typora)で反映を確認。
  他プロセスの窓に自プロセスの HICON を渡してよい(USER オブジェクトはセッション内で共有)が、
  自プロセス終了で無効になるため、終了・既定に戻す時に元の HICON(`WM_GETICON` の値、無ければ 0)
  を戻す。置き換え起動時は旧常駐に WM_APP+0x57 を送って自ら終了させ、OnExit で戻させる
- タイルは 4 倍の作業解像度に描いてから HALFTONE で縮小(ギザギザ防止)。元アイコンは
  `WM_GETICON` → クラスアイコン → exe のアイコン(`PrivateExtractIconsW`)→ IDI_APPLICATION の順
- `WM_GETICON` に自前応答して差し替えを無視するアプリは、設定直後の読み戻しで検出して諦める

### macOS (macos/)
- 他アプリのタイトルバー色を変える公開 API はない
- **Swift のメニューバー常駐アプリ + CLI** として実装(単一バイナリ `wincolor`。引数なしで常駐、
  引数付きで CLI。常駐 ⇄ CLI は `CFMessagePort` `tryandhappy.wincolor`)
- 対象窓に追従する**クリック透過のオーバーレイ窓**(枠 3pt・角丸 11pt、上端 28pt に半透明の色帯)を
  `CGWindowListCopyWindowInfo` の 50ms ポーリングで追従させ、`NSWindow.order(.above, relativeTo:)` で
  対象の直上に置く。画面上に無い窓(最小化・別 Space)ではオーバーレイを隠す
- トリガー: タイトルバー領域の **Ctrl+右クリック**(`CGEventTap` で横取りして色メニュー。Windows 版と同じ)、
  メニューバーのアイコンからウィンドウ一覧、CLI
- タイトルは Accessibility API(`AXUIElement` + `_AXUIElementGetWindow`)で取る。**Accessibility 権限が必要**
  (画面収録は不要)。無い場合はタイトル空・Ctrl+右クリック不可だが、メニューバーと CLI(ID 指定)は動く
- 自動ルール(rules.json)は共通形式。`exe` は実行ファイル名・アプリ名・バンドル ID に照合。
  ランチャー(`run`)は Linux 版と同じ PID/子孫/フォールバック判定(常駐に `tagpid` で依頼し、CLI が結果をポーリング)
- 設定ファイルの探索順: `~/.config/wincolor/` → `~/.local/share/wincolor/` → 実行ファイルのディレクトリ → リポジトリの `shared/`
- 初版は実機未確認(手元に macOS が無いため、CI の macOS ランナーでコンパイルと CLI 起動のみ検証)

### Linux (linux/)
- Wayland ネイティブウィンドウは外部プロセスから直接装飾できないため、
  **GNOME Shell 拡張**(`window-color-tag@tryandhappy`)として実装し、mutter 内部の
  `window_group` に枠(St.Widget + CSS border)とタイトルバー相当の色タイントを重ね、
  `position-changed` / `size-changed` に追従させる方式で実装済み(GNOME 限定)
- 拡張は D-Bus (`tryandhappy.WindowColorTag`) で `Set` / `Clear` / `ClearAll` / `List` を公開し、
  CLI ラッパー `wincolor`(bash + `gdbus`)から操作する
- CSD(クライアント側装飾)アプリはタイトルバー右クリックが効かないため、
  mutter キーバインド(既定 `Super+C` でメニュー表示、`Super+X` で色を順送り)で代替。
  mutter 標準の **Super+右クリック**(`mouse-button-modifier` + 右ボタン。`resize-with-right-button`
  が false の既定時)でも窓のどこからでも同じウィンドウメニューが開く
- CSD 窓(Chrome 等)のタイトルバー(タブ列)の普通の右クリックでは、アプリ自前のメニューの
  すぐ下(メニューが上向きに開いたときは上、入らなければ横)に色パレットを添える。
  Chrome のメニューはそのまま使え、パレットで色を選ぶと Escape を送って Chrome のメニューも閉じる
  - 判定: `window-created` で DROPDOWN_MENU / POPUP_MENU 型の窓が、CSD(`decorated` が false)の
    通常窓を親として開き、開いた瞬間のポインタが親の上端から 40px の帯の中にあり、かつポインタが
    メニュー窓の縁の上にある(右クリックのメニューはポインタ起点に開き、画面端では反転または
    画面内へずらされる)。ボタンに揃えて開くメニュー(⋮ など)、ページ本文の右クリック、
    タブのホバーカードでは出ないことを確認
  - パレットは Shell の UI(`Main.uiGroup`)。見た目は `popup-menu popup-menu-content` クラスで
    Shell のメニューに合わせ、スウォッチは他のメニューと同じく 6 個ずつ折り返す(1 行 = 1 色系)
  - 実測(GNOME Shell 50.1 ヘッドレス + Chrome 153 Wayland、使い捨てプロファイル):
    - フォーカス済みの Wayland 窓へのクリックは、拡張の `Clutter.Event.add_filter` にも来ない
      (未フォーカス窓への最初のクリックだけ見える)。そのためクリックではなくメニュー窓の出現で判定する
    - `global.get_pointer()` のボタン状態は、仮想入力では押下中でも立たないため判定に使っていない
    - Chrome のメニューを開いたまま Shell の UI は押せる。押しても Chrome のメニューは閉じない
    - メニュー窓に `MetaWindow.delete()` を呼ぶと GNOME Shell が SIGSEGV で落ちる。閉じるには
      仮想キーボード(`seat.create_virtual_device`)から Escape を送る。パレットのスウォッチは
      `can_focus: false` にしてキーフォーカスを Chrome 側に残す
  - 不採用にした案:
    - Chrome の「システムのタイトルバーと枠線を使用」: Wayland では GNOME がサーバー側装飾に
      対応していないため無視され、タブ列のままになる(実測)
    - Chrome を X11(`--ozone-platform=x11`)+ システムのタイトルバーで動かす: mutter が
      タイトルバーを描き、普通の右クリックでウィンドウメニュー(色付き)が出ることは実測で確認したが、
      Wayland のまま使う方針のため採らない
    - タブ列の右クリックの横取り: タブの上か空き部分かを判定できず、Chrome のタブメニューが使えなくなる
- 色枠は幅 4px で、ウィンドウの内側(フレーム矩形ちょうど)に重ねる。以前は外側に付けていたが、
  最大化した窓では枠が画面の外に出て見えなかった。内側なら最大化しても四辺に出る
  - 角を丸めるのは上端だけ(既定 14px。`CORNER_RADIUS`)。窓の角の丸みの実測(窓アクターのアルファ値。
    Yaru-dark。Chrome は「GTK」テーマ):
    上端は Chrome 通常窓 / PWA 窓 / xterm / 電卓が 14px、gedit が 16px。下端は Chrome 通常窓 /
    PWA 窓 / xterm / gedit が直角、電卓(libadwaita)が 15px
  - Chrome の窓(通常窓・PWA 窓・`--app=URL` 窓)だけ 8px にする(`CHROME_WINDOWS` の `radius`。
    WM_CLASS で見分ける。色タイントの高さと同じ表)
    - きっかけ: 実機で、Chrome のアプリ窓の左上・右上の角が枠の外にはみ出していた。
      通常窓は v0.4.4 まで 14px のままにしていたが、実機で同じはみ出しが目立ったので 8px にした
    - 原因: Chrome の窓の角丸は、Chrome のテーマ設定で変わる(通常窓・PWA 窓・`--app=URL` 窓とも同じ形)
      - 「GTK」(`extensions.theme.system_theme` が 1。テスト環境の新規プロファイルはこれ): 14px
      - 「クラシック」やテーマ拡張(同 0。実機はこれ): 8px
      - 上の 14px は GTK テーマでの実測で、実機の設定と違っていた
    - 14px の枠を 8px の窓に重ねると、窓の角が枠の弧の外に出る。出るのはタイトルバーの色なので、
      タイトルバーが明るいアプリ(PWA は `theme-color` で塗られる)で目立ち、暗いと影に紛れる
    - 実測(GNOME Shell 50.1 ヘッドレス、Chrome 159、クラシックテーマ、`--app=URL` 窓):
      - 方法: 背景を白・黒にして 2 枚撮り、画素ごとの不透明度を出す。色なしの窓と、窓を透明にした
        枠だけを別々に撮り、角の中で行ごと・列ごとに外側から見て不透明度 0.5 を越える位置を比べる
      - 値は物理ピクセル。「窓」= 窓が枠の外に出る幅の最大、「枠」= 枠が窓の外に出る幅の最大

        | 倍率 | 14px | 9px | 8px | 7px |
        |---|---|---|---|---|
        | 100% | 窓 5.2 | 窓 0.9 | 窓 0.2 / 枠 0 | 枠 0.7 |
        | 125% | 窓 6.1 | 窓 0.7 | 窓 0.2 / 枠 0.9 | 枠 1.6 |
        | 150% | 窓 8.1 | 窓 1.5 | 窓 0.2 / 枠 0 | 枠 1.0 |
        | 200% | 窓 10.6 | 窓 1.8 | 窓 0.2 / 枠 0 | 枠 1.5 |

      - 125% の「枠 0.9」は上端の 1px(Chrome が窓を 1px 下から描く)で、半径によらない
      - PWA 窓と通常窓も 125% で同じ値(14px で窓 6.1、8px で窓 0.2)
      - 修正後の拡張で確認: `--app=URL` 窓と PWA 窓は 8px(窓 0.2)、xterm は 14px のまま。
        最大化で 0px、元に戻すと 8px
      - 通常窓も修正前後を実測(左上・右上とも): 100% で窓 5.2 → 0.2、125% で窓 6.1 → 0.2。
        最大化で 0px、元に戻すと 8px
    - 制限
      - Chrome のテーマは見分けていない。GTK テーマの Chrome(14px)では、枠の角が窓の外に出る
        (125% の行方向で最大約 7px。出るのは枠の色だけ)
      - 見分けるなら影の幅(バッファ矩形とフレーム矩形の差)が使えそう: GTK は左右 12 / 下 15、
        クラシックは左右 16 / 下 32。経験則になるので採っていない
      - 通常窓は WM_CLASS が `google-chrome` の窓だけ。Chromium / Edge / Brave や Chrome の Beta 版は
        既定の 14px のまま
  - 下端も丸めると、下端が直角の窓(Chrome など)で窓の角が枠の外にはみ出して見える。直角にすると
    libadwaita の窓で枠の角が窓の外に少し出るが、出るのは枠の色だけなので直角にした(画像で比較)
  - 最大化・全画面の窓は四隅とも直角(色タイントの角も同じ)。タイル(画面半分)の窓は判定して
    おらず、上端が丸いまま
  - 枠の 4px 分は窓の中身の端(スクロールバーなど)に重なる
  - 端数倍率(125% など)では、枠を置く矩形を物理ピクセルで計算する(`_borderRect`)。整数倍率は
    フレーム矩形そのまま
    - 経緯: フレーム矩形(論理ピクセル)のまま置いていた v0.3.3 までは、125% の実機で窓の右端・下端が
      枠の外にはみ出していた(Chrome は約 2px = 窓の中身 1px + Chrome 自身の暗い輪郭線 1px、
      X11 で動く Typora は約 1px)
    - 原因: 論理 → 物理の丸め方が、窓と枠で違う
      - mutter は Wayland 窓のサーフェス(影を含むバッファ矩形)の左上を、モニタ左上から数えた
        物理ピクセルに四捨五入して置き、大きさも四捨五入する(mutter 50.1 の
        `surface_container_apply_transform` / `meta_surface_actor_wayland_apply_transform`)
      - Chrome はサーフェスを切り上げた大きさで作り(`ScaleToEnclosingRect`)、中の窓は原点と
        大きさを別々に丸めて描く。影の幅の丸めも倍率で違う(下の影 15 が 125% で 19px、150% で 22px)
      - 枠(St ウィジェット)は論理座標のまま置かれ、画素の中心が入るかどうかで塗られる
    - 計算(Wayland 窓): 影の幅(論理)= バッファ矩形とフレーム矩形の差。サーフェスの左上 =
      `roundf((バッファ左上 − モニタ左上) × 倍率)`。左・上 = それ + `floor(影の幅 × 倍率)`、
      右・下 = それ + `ceil(サーフェスの大きさ × 倍率) − floor(影の幅 × 倍率)`。ただし
      `roundf(サーフェスの大きさ × 倍率)` は超えない(影の無い最大化した窓で、隣のモニタに出さない)
    - 計算(X11 窓): mutter は物理ピクセルに合わせず拡大縮小して描く(端の画素は窓の外と混ざる)。
      フレーム矩形 × 倍率を、左・上は `floor`、右・下は `ceil`
    - 端数は枠が広がる向きに丸めるので、枠が窓の端より最大 1px 外に出る(影や輪郭線の上に乗るだけ)。
      Chrome の 125% では左右がぴったり、上下は Chrome の輪郭線 1px を覆う
    - 倍率やモニタ構成が変わったら、全タグの位置を取り直す(`monitors-changed`)
    - 実測(GNOME Shell 50.1 ヘッドレス、仮想モニタ 2160x3840、Chrome 159。中身を単色にした窓を
      位置・大きさ 16 通りに動かし、色付けの前後で四辺の画素を比べる):
      - 修正前 125%: Chrome アプリ窓は 16 通り中 12 通りで右か下が 1px はみ出し(右 10 / 下 6)、
        xterm(X11)は 4 通りで 1px 足りない
      - 修正後 125% / 150%: Chrome アプリ窓・通常窓・xterm とも、はみ出し 0(枠が外に出るのは 0〜1px)。
        最大化した窓の枠は画面の端ちょうど。125% の gedit(GTK3)・電卓(GTK4)も、枠の外に残るのは
        窓自身の暗い輪郭線だけ
      - 100% / 200% は修正前と同じ(ずれ 0)
      - 2 モニタ構成(どちらも 125%)の 2 台目でも同じ結果。最大化した窓の枠は隣のモニタに出ない
      - 色を付けたまま倍率を 125% → 150% → 125% → 200% → 125% と変えても、枠は付け直しなしで追従
        (最後の切り替えだけ、下記の Chrome の食い違いで右端が 1px 残った)
    - 残る制限
      - 割り切れない倍率(175% を選ぶと実際は約 1.667 倍になる場合など): Chrome 内部の小数の誤差で、
        アプリ窓は 16 通り中 4 通りで下端が 1px 残る(通常窓と xterm は 0)
      - 倍率を切り替えた直後に、Chrome が申告する影の幅と実際の描画が食い違うことがある
        (右の影が 12 のはずが 13)。その間は右端が 1px 残り、窓を別の大きさにすると直る。
        ふだんのサイズ変更(1px 広げて戻すなど)では再現しない
      - 倍率の違うモニタにまたがる窓は、窓の主モニタ(`get_monitor()`)の倍率で計算する
      - 未確認: 実機(3 台とも 125%・縦置き)での目視、回転したモニタ、Electron の Wayland 窓、タイルした窓
- 色タイントの高さは既定 40px(`TINT_HEIGHT`。Chrome 通常窓のタブ列の高さ)。タイトルバーの高さが
  分かる窓だけ変える(全部 40px だと Chrome の PWA 窓で中身に 14px はみ出していた)
  - SSD 窓(`decorated` が true。X11 アプリなど): `get_client_content_rect().y - get_frame_rect().y`
    がタイトルバーの高さ(xterm で 37。画素の実測と一致)
  - Chrome のアプリ窓: WM_CLASS(app-id)で見分けて実測値を当てる(`CHROME_WINDOWS` の `tintHeight`)。
    インストールした PWA 窓 `chrome-<アプリ ID 32 文字>-<プロファイル>` は 26px、`--app=URL` 窓
    `chrome-<ホスト>__<パス>-<プロファイル>` は 23px。通常窓は `google-chrome` で既定のまま
    - 値は論理ピクセル。拡大表示でも同じ値で合う(200% で 26 / 23。125% は PWA の実際の下端が 26.4)
    - `--app=URL` 窓はクラシックテーマでも 23px(125% で 29 物理ピクセル)。PWA 窓のクラシックテーマは未確認
    - Chrome の更新やフォントの大きさで高さが変わると合わなくなる(そのときは表の値を直す)。
      `--app=URL` 窓は最大化すると 24px になり、1px 足りない
    - 未確認: X11 で動かした Chrome、Chromium / Edge / Brave などのアプリ窓
  - それ以外の CSD 窓は 40px のまま。CSD 窓は `get_client_content_rect()` がフレーム矩形と同じ値を
    返し、サーフェスも 1 枚(Chrome はサブサーフェスを使わない)で、コンポジタ側に高さの情報が無い
  - 実測(GNOME Shell 50.1 ヘッドレス、スケール 100%、Yaru / Yaru-dark、Chrome 159 Wayland。
    窓を画像化して上端から走査): Chrome 通常窓のタブ列 40px / PWA 窓 26px / `--app=URL` 窓 23px /
    電卓(GTK4)47px / gedit(GTK3)47px / xterm 37px。GTK の 2 つは下端の区切り線 1px を含み、
    40px だと 7px 足りない(はみ出しはしない)
  - 採らなかった案
    - 画素から推定する: 一度実装して上の 7 種で動くことは確認した(コミット 2f0bb2d)が、取りやめた。
      `MetaWindowActor.paint_to_content(clip)` で窓の上端を描き、`Shell.Screenshot.composite_to_stream`
      が返す GdkPixbuf から「窓を横切る境界線」を探す方式。閾値が経験則で、ヘッダーバーと中身が同色の
      窓(Nautilus)では境界が出ず、中身側の線を拾えば逆にはみ出しが増えうる。アニメーション中と
      写っていない窓を避ける待ち合わせも要り、高さ 1 つのために約 200 行になった
      - 再挑戦するときの注意: clip はステージ座標(アクター座標だと null)。開く・最大化の
        アニメーション中はアクターに拡大縮小が掛かり、開いた瞬間は不透明度 0 で何も写らない。
        写っていない窓を描くと `notify::mapped` が出るので、その通知の中で描くと連鎖して Shell が固まる
    - AT-SPI で読む: Chrome は `--force-renderer-accessibility` 付きなら「document web」の窓内 y から
      26px と読めるが、フラグ無しではフレームの子が公開されない。GTK4 は公開するが役割が
      grouping / panel だけでヘッダーバーを特定しにくい
  - CSD 窓の右クリックで色パレットを添える判定の帯(上端 40px)は固定のまま
  - 実測: 上記 7 種の窓で、手動の色付け・自動ルール(開いた瞬間から正しい高さ)・最大化・
    色を消す・窓を閉じる・拡張の無効化と再有効化を確認
- 色付きの窓を閉じるとき、アクターが `unmanaged` より先に破棄されることがある(アニメーション無効時に
  実測)。破棄済みのアクターからハンドラを外そうとして警告が出ていたので、アクターの `destroy` で
  タグを片付ける
- Dock(ubuntu-dock / dash-to-dock)と GNOME 標準 Dash のアイコン右クリックメニューにも、
  「終了」の上に色タグ欄を足す。窓が 1 つならスウォッチ行を直接、複数なら窓タイトルごとの
  折りたたみ項目(現在色ドット付き、タイトルは 40 文字で省略)を並べる。窓一覧は Dock の
  `getInterestingWindows()`(モニタ/ワークスペースの絞り込み設定を反映)があればそれを使う
  - ubuntu-dock の `DockAppIconMenu` は export されていないため、`PopupMenu.PopupMenu.prototype.open`
    を包み、`app-menu` クラスかつ `sourceActor.app`(標準 AppMenu は `_app`)を持つメニューだけを対象にする
  - Dock は開いたままのメニューに再度 `popup()` すると中身を作り直す(色タグ欄も消える)ため、
    開いていても欄が無くなっていれば足し直す。標準 AppMenu は作り直さないので、開くたびに前回分を外して作る
  - `disable()` で、標準 AppMenu に残っている欄も破棄する
  - 実測: GNOME Shell 50.1 をヘッドレス(`--headless --virtual-monitor`、隔離した HOME と D-Bus)で起動し、
    gedit 3 窓 + 電卓 1 窓で、欄の位置・重複なし・色の反映・「消す」・表示中に閉じた窓の項目削除・
    無効化と再有効化を確認。GNOME 51 では未確認(依存: `PopupMenu.open`、`_getMenuItems`、
    標準 AppMenu の `_app` / `_quitItem`、Dock の `_quitMenuItem` / `getInterestingWindows`。
    「終了」が見つからなければ末尾に足し、例外は握りつぶしてメニュー自体は開く)
- Alt+Tab の切り替え一覧にも反映する。`switcherPopup.SwitcherList.addItem` を包み、
  項目ウィジェットに色枠を付ける(1 アプリに複数色の窓がある場合は色ドットを並べる)。
  アプリ切り替え(`AppIcon.cachedWindows`)・ウィンドウ切り替え(`WindowIcon.window`)・
  窓サムネイル一覧(`ThumbnailSwitcher._windows`)の 3 経路に対応
- オーバービュー(Super)のウィンドウプレビューにも反映する。`windowPreview.WindowPreview.prototype._init`
  を包んで枠ウィジェットを子に足し、`window_container` の割り当てに `BindConstraint`(ALL)で追従させ、
  オーバービュー出入りの拡大縮小に合わせて `scale-x` / `scale-y` も束縛する。
  プレビューはオーバービューを開いている間だけ存在するため、生きているプレビューを Set で持ち、
  色の変更 (`_addTag` / `_removeTag`) で張り替える
- ワークスペースサムネイル内の小さな窓にも反映する。`workspaceThumbnail.WindowClone.prototype._init`
  を包んで枠を子に足す。クローンの中身は実ウィンドウの座標系のままで `_viewport` ごと縮小されるため、
  枠の太さは縮小率で割った値を CSS に入れる (画面上で常に約 3px に見せる)。縮小率は
  `WorkspaceThumbnail.prototype.setScale` を包んで受け取り、そのたびに枠の位置・大きさも取り直す
- 色パレットは `shared/colors.json` を読む(拡張ディレクトリ直下 → リポジトリの `../../shared/`
  の順に探索。install.sh とリリース zip は拡張ディレクトリに同梱する。読めなければ組み込み既定)。
  D-Bus `Set` はプリセット名 / ラベル / `#RRGGBB` を受け付け、`Palette` で一覧を返す。
  `textHex` はタイトル文字をアプリや mutter が描く Linux では使わない(タイントは半透明の重ね描き)
- 自動ルール (rules.json) は `~/.config/wincolor/rules.json`(→ 拡張ディレクトリ → `../../shared/`)
  から読む。`window-created` とタイトル/WM_CLASS の変化で照合し、一度色を確定した窓
  (ルール適用済み・手動操作済み)には再適用しない。Linux では `exe` をプロセス名
  (`/proc/<pid>/exe`、無理なら `comm`)と WM_CLASS(Wayland の app-id)の両方に照合する。
  ファイルは Gio.FileMonitor で監視し保存時に自動再読み込み(D-Bus `Reload` / `Rules` もある)
- 自動ルールの照合は WM_CLASS が付くまで待つ(Wayland。色・`size` とも)
  - Wayland の窓は「生成 → タイトル → WM_CLASS」の順に情報が届くことがある(実測: gnome-calculator)。
    v0.4.0 まではタイトルの時点で照合していたため、上にある WM_CLASS のルール(SAVE ボタンが書く形)を
    飛ばして、下にあるプロセス名やタイトルのルールに決まっていた
  - 待つのは最初の描画まで(それまでフレーム矩形は 0x0)。app-id を名乗らないアプリの窓は、
    表示された時(`shown`)に WM_CLASS 無しで照合する
  - 実測(GNOME Shell 50.1 ヘッドレス): 電卓と、app-id を付けない・表示後に付ける最小の Wayland
    クライアントで、ルールの上下どおりに決まることを確認。X11 の窓は生成時点で WM_CLASS があり対象外
- 自動ルールの `size`(開いた時のウィンドウの大きさ。v0.4.0)
  - きっかけ: Chrome のアプリ窓(`--app=URL`)を毎回同じ大きさで開きたい。Chrome 側では固定できない
    - `--window-size` は、Chrome を最初に起動したプロセスの引数だけが読まれる。すでに起動している
      Chrome には効かず、逆にその引数付きで Chrome を起動すると、以後のすべての窓がその大きさになる
      (実測: Chrome 159。起動中に 900x700 を指定しても既定の大きさで開き、使い捨てプロファイルの
      1 枚目に付けると引数無しで開いた 2 枚目も 900x700 になった)
    - Chrome が覚えている大きさ(`Preferences` の `browser.app_window_placement`)は、窓を
      閉じた時の大きさで上書きされる。起動中の Chrome は書き換えを受け付けない
  - 大きさはフレーム矩形(`get_frame_rect()`。タイトルバーを含み影を含まない)の論理ピクセル。
    Chrome が言う大きさ(`window.outerWidth`、`--window-size`、保存値)はバッファ矩形(影を含む)で、
    同じ窓でも大きい(実測: ヘッドレスの既定テーマで枠 1026x761 のとき 1050x786。実機では
    `outerWidth` が `innerWidth` より 32 大きかった)
  - 当てるのは `window-created` で見つけた新しい窓だけ。拡張の有効化や `rules.json` の再読み込みの
    時点で開いていた窓には当てない。1 度当てたら監視をやめる(その後に手で変えた大きさに干渉しない)
  - 色のルールとは別に照合する(`size` を持つルールのうち最初に一致したもの)。手動で色を付けた窓や
    `wincolor run` で開いた窓にも当てる
  - 対象は通常の窓(`Meta.WindowType.NORMAL`)で、親を持たず、タスクバーに出るものだけ。
    通常の窓でないもの(メニュー、ツールチップなど)は、生成時点で監視の対象から外す
  - 当て方
    - Wayland の窓: `notify::wm-class` / `notify::title` の時点(最初の描画より前。フレーム矩形は
      0x0)で `move_resize_frame(false, 0, 0, 幅, 高さ)` を呼ぶ。大きさが最初の configure に乗り、
      アプリは最初のバッファからその大きさで描く。位置は mutter がその大きさで決める
      (渡した 0,0 は使われない)
    - `window-created` の中では呼ばない。生成の途中の窓を configure させるのを避けるため
      (この中で呼んで安全かどうかは確かめていない。mutter が落ちるとセッションごと失うので、
      実測した「通知の中」と「アイドル」からだけ呼ぶ)。X11 の窓は生成時点でタイトルもクラスも
      付いていて通知が来ないので、アイドルでも 1 度照合する
    - 表示された後(`shown`)に大きさを確かめ、違っていれば窓の中心を保ったまま直す(作業領域から
      はみ出すなら中へ寄せる)。X11 の窓、表示後にタイトルが一致した窓、描画前の指示に従わなかった窓が
      ここで直る。試すのは 1 度だけ
    - X11 の窓は表示前に大きさを変えても、表示の時にアプリの求めた大きさへ戻される
      (実測: xterm。998x597 にした 90ms 後に 242x176 へ戻った)ので、表示を待つ
    - 最大化・全画面で開いた窓はそのままにする
    - `title` を見るルールは、タイトルが空の間は保留し、窓ができてから 10 秒(`SIZE_RULE_WINDOW_MS`)
      だけ照合を続ける。それより後のタイトルの変化では大きさを変えない
  - 実測(GNOME Shell 50.1 ヘッドレス、仮想モニタ 2160x3840 を 2 台、125%、アニメーション有効、
    Chrome 159 Wayland の使い捨てプロファイル。窓のイベントを時刻付きで記録)
    - Chrome の `--app=URL` 窓: 生成の約 1ms 後に app-id が付き、約 20〜100ms 後の最初の描画が
      すでに 1500x1100。位置は作業領域の中央(ルール無しの窓と同じ決まり方)
    - 2 台構成では、ポインタのあるモニタの中央に開く(ルール無しの窓と同じモニタ)。
      `center-new-windows` が false でも mutter の配置に従う
    - `size` だけのルール(色なし)、`color` と併記のルール、表示後にタイトルが一致するルール
      (1.7 秒後に中心を保って 1200x800)、どれにも一致しない窓(既定のまま)を確認
    - 開いた後に手で 1000x600 にした窓は、`rules.json` の保存・`Reload` の後もそのまま。
      閉じて開き直すと 1500x1100
    - `--start-maximized` で開いた窓は最大化のまま
    - 電卓(GTK4)700x900、gedit(GTK3)1000x800 も最初の描画から指定の大きさ。
      xterm(X11)は表示の直後に 998x596(文字セル単位なので近い値)
    - `wincolor run red gedit` で開いた窓は、色が red、大きさが 1000x800
    - 拡張を無効にしている間は当てない。再有効化しても開いていた窓は変えず、その後に開いた窓には当てる。
      照合中の窓がある状態で無効化しても、監視は残らない
    - 実際の URL(`https://gemini.google.com/app`、`--profile-directory="Profile 1"` の
      `https://claude.ai/new`)でも、最初の描画から 1500x1100
    - 100% でも同じ。200%(作業領域 1080x1888)では 1500x1100 で開いた直後に、mutter が
      作業領域いっぱい(1080x1888)に広げた
    - 上のどの場合も、Shell のログに警告やエラーは出ない(xterm を開くと pixman の
      `Invalid rectangle passed` が出るが、拡張を無効にしても同じ数だけ出る)
  - 残る制限 / 未確認
    - Chrome のアプリ窓のページが `window.open("…", "_blank", "popup,width=500,height=600")` で開く
      ポップアップにも当たる(実測: 500x600 のはずが 1500x1100)。ポップアップは元の窓と app-id が
      同じで、親子関係(`get_transient_for()`)が無く、型も NORMAL、最初のタイトルも元の窓と同じ
      (アプリ名。その後ページのタイトルに変わる)ため、描画前には見分けられない
    - 作業領域より大きい値の扱いは mutter 任せ
    - 未確認: 実機(3 台とも 125%・縦置き)、GNOME 51、Electron の Wayland 窓、
      Chrome が最大化の状態を覚えていて最大化で開き直す場合(`--start-maximized` でのみ確認)
  - テスト環境の作り方の覚え書き
    - Shell の中の値(フレーム矩形など)は `org.gnome.Shell.Eval` で読む。そのために
      `global.context.unsafe_mode = true` にするだけの補助拡張を、隔離した HOME にだけ入れる
    - テスト用のプロセスは PID を記録して止める。`pkill -f` は、同じ語をコマンド文字列に含む
      呼び出し元のシェルまで止める
- ランチャーモード (`wincolor run <色> <コマンド...>`): CLI がコマンドをバックグラウンド起動して
  PID を取り、拡張の D-Bus `TagPid(pid, color, timeoutMs)` に依頼して結果を待つ(非同期メソッド)。
  拡張は `window-created` で pid 一致または pid の子孫プロセス(`/proc/<pid>/stat` の PPid を遡る。
  Flatpak / Snap / ラッパースクリプト対応)の窓を探す。PID を引き継がないアプリ(gnome-terminal の
  クライアント/サーバ型、既存インスタンスに委譲するブラウザ等)向けに、不一致の新規窓が出たら
  1.5 秒だけ一致を待ってからその窓に付ける。既定 10 秒(`WINCOLOR_RUN_TIMEOUT`)で諦める
- 画面の消灯・ロックで色が消えないよう、`metadata.json` の `session-modes` に `unlock-dialog` を入れている
  - GNOME Shell は無操作で画面が暗転すると、ロックが無効(`lock-enabled` false)でも
    `ScreenShield.activate()` で `unlock-dialog` モードに入り、`session-modes` に無い拡張を `disable()` する
    (50.1 のソースで確認)。色の記録はメモリ上だけなので、復帰後の `enable()` では空になっていた
  - ロック中は CSD 窓の色パレットを出さず、開いていれば閉じる(`Main.uiGroup` の最上位に置くので
    ロック画面より上に出てしまう)。キーバインドは `ActionMode.NORMAL` なのでロック中は効かない
  - 実測: ヘッドレス GNOME Shell 50.1 + gedit で `org.gnome.ScreenSaver.SetActive true/false` の前後を比較。
    修正前は消灯中に拡張が無効(state 2)になり、復帰後は色が消え枠色(#C42B1C)のピクセルが 0。
    修正後は有効のままで、復帰後も枠が残る
- KDE 等 GNOME 以外のコンポジタ、および X11 専用の代替実装は未着手
- 詳細は `linux/README.md` を参照

## 色プリセット

`shared/colors.json` に定義。名前・表示ラベル・HEX 値・タイトル文字色を持つ。
メニューに出すのは 54 色。灰を含む 9 色系 x 6 段階で、各色系は薄い(明るい)順に並べる。

- 並び順: 赤 / 橙 / 黄 / 緑 / 水 / 青 / 紫 / 桃 / 灰。Linux 版は 6 個ずつ折り返し、1 行 1 色系で 9 行。
  消すと SAVE は最後の行(灰)の右に続ける
  - 1 行に 2 色系を並べた形(8 個ずつ、5 行)は、見づらかったのでやめた
- 色系の中は OKLCH の明度 L をほぼ等間隔に下げ、色相はほぼ固定(橙だけは濃い側を茶に寄せる)。
  色を変えるときも、色系の中で明度と色相が飛ばないようにする
- 色の名前は `rules.json` に保存されるので、消さない・変えない(色の値は変えてよい)。
  メニューから外す色は消さずに `"hidden": true` を付ける(省略可)
  - `hidden` の色は、メニュー・`wincolor colors`・色の順送り(next / prev)に出ない。
    名前・ラベルでの指定と、保存済みのルールは今までどおり効く
  - 灰以外の 8 色系は 8 色のうち 6 色を出し、2 色ずつ計 16 色を隠す。隠すのは、赤・緑・水が 2・6 番目、
    他が 3・7 番目(red / blue などの基本の色名が残るように)。灰は 6 色すべて出す
  - 出す 6 色の値は、両端の色を固定し、元の 8 色の間を OKLab で補間して明度を等間隔にしたもの。
    隣の色との差は ΔE(OKLab x 100)で約 10〜14。隠した色の値は元のまま
  - 経緯: 8 段階は隣の色との差が小さく(ΔE 約 7〜11)、枠では見分けにくかった。4 段階も試したが、6 段階にした
- `group` は色系の名前(省略可)。Windows / macOS のメニューは `group` ごとのサブメニューに分ける
  - 縦 1 列では画面に収まらないため(36 色でも、Windows は概算で約 1000px)。
    `group` の無い色はサブメニューに入れず直接並べる
  - 見出しのアイコンはその色系の 2 番目の色
  - 実測(Windows 版。wine + AutoHotkey 2.0.27、1366x768): 各サブメニューは 6 色(灰で確認)でも画面内に収まる。
    サブメニューの「青」を押すと #2487F7 が付き、`rules.json` に書いた隠した色(salmon)も付く。
    Windows 実機と macOS では未確認
- Linux 版のウィンドウメニューは高さ 731px あり、窓が画面の中ほどだと下にも上にも入らないことがある。
  そのときは横に開かせる(`_keepMenuOnScreen`)
  - GNOME の BoxPointer は、上下に開くと縦位置を直さずはみ出し、横に開くと作業領域内へ寄せる
  - 高さは開いた直後に測る。開く前はスウォッチの行間が未適用で、小さく測れる
  - 実測(GNOME Shell 50.1 ヘッドレス、100%、電卓): 1920x1080 と 1366x768 で起点を 10 箇所ずつ変え、
    すべて作業領域内。右クリックで開き、色・「消す」・SAVE を押せることも確認
  - 同じ 9 行の格子は、1366x768 の Dock のメニュー(高さ 644px)と Chrome のパレット(318px)でも作業領域内
- 名前とラベルは色の指定に使うので、どちらも重複させない
- 変更したら、各 OS の組み込み既定パレット(`extension.js` / `wincolor.ahk` / `Palette.swift`)も同じ内容にする
