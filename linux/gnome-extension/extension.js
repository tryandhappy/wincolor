import St from 'gi://St';
import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Mtk from 'gi://Mtk';
import Shell from 'gi://Shell';
import Clutter from 'gi://Clutter';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as WindowMenu from 'resource:///org/gnome/shell/ui/windowMenu.js';
import * as SwitcherPopup from 'resource:///org/gnome/shell/ui/switcherPopup.js';
import * as WindowPreview from 'resource:///org/gnome/shell/ui/windowPreview.js';
import * as WorkspaceThumbnail from 'resource:///org/gnome/shell/ui/workspaceThumbnail.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';

const BORDER_WIDTH = 4;       // 枠はウィンドウの内側に重ねる (最大化しても画面の外に出ない)
const CORNER_RADIUS = 14;     // 枠の外周と色タイントの、上端の角丸の既定値 (ウィンドウ上端の角に合わせる)
const TINT_HEIGHT = 40;      // 色タイントの高さの既定値 (Chrome 通常窓のタブ列の高さ)
const TINT_OPACITY = 80;     // 0-255
const PIXEL_EPSILON = 0.01;  // 物理ピクセルの丸めで許す誤差 (倍率は float 由来で、整数になるはずの積に誤差が乗る)

// Chrome の窓は、既定の寸法では合わない。アプリが自前で描く窓 (CSD) の寸法をコンポジタから
// 知る手段は無いので、WM_CLASS (Wayland の app-id) で見分けて実測値を当てる。値は Chrome 159 での
// 実測 (論理ピクセル。docs/spec.md 参照)。Chrome の更新で寸法が変わったら、ここを直す
//   tintHeight: タイトルバーの高さ。アプリ窓は通常窓のタブ列より低く、既定の高さでは中身にはみ出す
//               (通常窓は既定の高さで合うので書かない)
//   radius:     上端の角丸。Chrome のテーマが「クラシック」(GTK テーマを使わない) だと窓の角は 8px で、
//               既定の 14px では窓の角が枠の外にはみ出す (タイトルバーが明るい色だと目立つ)。
//               「GTK」テーマの Chrome は 14px だが、8px でも外に出るのは枠の色だけ
const CHROME_WINDOWS = [
    // 通常のブラウザ窓
    {re: /^google-chrome$/, radius: 8},
    // インストールしたアプリ (PWA): chrome-<アプリ ID>-<プロファイル>
    {re: /^chrome-[a-p]{32}-/, tintHeight: 26, radius: 8},
    // --app=URL で開いた窓: chrome-<ホスト>__<パス>-<プロファイル>
    {re: /^chrome-.+__.*-/,    tintHeight: 23, radius: 8},
];

const SWATCH_SIZE = 24;
const SWATCHES_PER_ROW = 6;        // 1 行 = 1 色系 (6 段階)
const SWATCH_ROW_GAP = 6;          // 行の間隔。右のボタンの列も同じにして、行と高さをそろえる
const SWATCH_BUTTONS_GAP = 14;     // 色の格子と、右のボタンの列の間隔

const APP_MENU_DOT_SIZE = 12;      // Dock 右クリックの窓一覧に付ける現在色ドット
const APP_MENU_TITLE_MAX = 40;     // 同上の窓タイトルの最大文字数 (超えたら … で切る)
const SAVE_TIP_TARGET_MAX = 40;    // 保存ボタンのツールチップに出すアプリ名・タイトルの最大文字数

// CSD 窓 (Chrome 等) のタイトルバー右クリックで開くアプリ自前のメニューに、色パレットを添える
const CSD_TITLEBAR_BAND = 40;      // 窓の上端からこの高さまでをタイトルバー (タブ列) とみなす
const POPUP_POINTER_SLOP = 4;      // メニュー窓の角がポインタからこの距離以内なら、右クリックで開いたとみなす
const CSD_PALETTE_GAP = 6;         // メニュー窓とパレットの間隔
const CSD_PALETTE_PADDING = 12;    // パレットの内側余白

const SWITCHER_BORDER_WIDTH = 3;   // Alt+Tab 項目の枠
const SWITCHER_RADIUS = 6;
const SWITCHER_DOT_SIZE = 8;       // 1 アプリに複数色の窓があるときの色ドット

const PREVIEW_BORDER_WIDTH = 5;    // オーバービューのウィンドウプレビューの枠
const PREVIEW_RADIUS = 6;

// ワークスペースサムネイル内の枠。中身は実ウィンドウの座標系のまま _viewport ごと
// 縮小されるので、画面上でこの太さに見えるようスケールで割った値を CSS に入れる
const WS_THUMB_BORDER_PX = 3;
const WS_THUMB_RADIUS_PX = 4;

// 組み込み既定パレット。shared/colors.json が読めない場合のみ使用する
// (内容は shared/colors.json と同一に保つ。Windows 版の DefaultPresets() と同じ。
// group は Windows / macOS のメニューだけが使うので、ここには書かない)。
// hidden の色はパレット・一覧・順送りに出さないが、名前では指定できる (保存済みのルールを切らないため)
const DEFAULT_PRESETS = [
    {name: 'lightred',    label: '薄赤',       hex: '#FCBBB8', textHex: '#000000'},
    {name: 'salmon',      label: '鮭',         hex: '#FB9692', textHex: '#000000', hidden: true},
    {name: 'coral',       label: '珊瑚',       hex: '#FB8682', textHex: '#000000'},
    {name: 'scarlet',     label: '緋',         hex: '#F2474B', textHex: '#000000'},
    {name: 'red',         label: '赤',         hex: '#CD1E2A', textHex: '#FFFFFF'},
    {name: 'crimson',     label: '紅',         hex: '#B01821', textHex: '#FFFFFF', hidden: true},
    {name: 'darkred',     label: '深紅',       hex: '#9B141A', textHex: '#FFFFFF'},
    {name: 'maroon',      label: '海老茶',     hex: '#6C0A0C', textHex: '#FFFFFF'},
    {name: 'beige',       label: '砂',         hex: '#FDD39C', textHex: '#000000'},
    {name: 'peach',       label: '薄橙',       hex: '#F9A14B', textHex: '#000000'},
    {name: 'apricot',     label: '杏',         hex: '#F58A26', textHex: '#000000', hidden: true},
    {name: 'orange',      label: '橙',         hex: '#E47120', textHex: '#000000'},
    {name: 'persimmon',   label: '柿',         hex: '#BA5418', textHex: '#FFFFFF'},
    {name: 'rust',        label: '錆',         hex: '#88400E', textHex: '#FFFFFF'},
    {name: 'brown',       label: '茶',         hex: '#7A3B0C', textHex: '#FFFFFF', hidden: true},
    {name: 'darkbrown',   label: '焦茶',       hex: '#592E07', textHex: '#FFFFFF'},
    {name: 'lightyellow', label: '薄黄',       hex: '#FEF380', textHex: '#000000'},
    {name: 'yellow',      label: '黄',         hex: '#DFCE31', textHex: '#000000'},
    {name: 'gold',        label: '金',         hex: '#CFBE2C', textHex: '#000000', hidden: true},
    {name: 'mustard',     label: '芥子',       hex: '#BAAA26', textHex: '#000000'},
    {name: 'ochre',       label: '黄土',       hex: '#97871D', textHex: '#000000'},
    {name: 'khaki',       label: 'カーキ',     hex: '#746613', textHex: '#FFFFFF'},
    {name: 'olive',       label: 'オリーブ',   hex: '#6A5D11', textHex: '#FFFFFF', hidden: true},
    {name: 'darkolive',   label: '暗オリーブ', hex: '#53480A', textHex: '#FFFFFF'},
    {name: 'mint',        label: '薄緑',       hex: '#B4F0B7', textHex: '#000000'},
    {name: 'lime',        label: '黄緑',       hex: '#72E17E', textHex: '#000000', hidden: true},
    {name: 'emerald',     label: '翠',         hex: '#61D770', textHex: '#000000'},
    {name: 'grass',       label: '草',         hex: '#2DB447', textHex: '#000000'},
    {name: 'green',       label: '緑',         hex: '#1C8D34', textHex: '#000000'},
    {name: 'moss',        label: '苔',         hex: '#16772A', textHex: '#FFFFFF', hidden: true},
    {name: 'darkgreen',   label: '深緑',       hex: '#126723', textHex: '#FFFFFF'},
    {name: 'forest',      label: '常盤',       hex: '#084415', textHex: '#FFFFFF'},
    {name: 'lightcyan',   label: '薄水',       hex: '#B4EEF0', textHex: '#000000'},
    {name: 'aqua',        label: '青磁',       hex: '#5EDDE3', textHex: '#000000', hidden: true},
    {name: 'cyan',        label: '水',         hex: '#51D2D9', textHex: '#000000'},
    {name: 'turquoise',   label: '浅葱',       hex: '#2BACB3', textHex: '#000000'},
    {name: 'teal',        label: '青緑',       hex: '#1C878C', textHex: '#000000'},
    {name: 'peacock',     label: '孔雀',       hex: '#167176', textHex: '#FFFFFF', hidden: true},
    {name: 'darkteal',    label: '深青緑',     hex: '#126266', textHex: '#FFFFFF'},
    {name: 'deepsea',     label: '深海',       hex: '#084043', textHex: '#FFFFFF'},
    {name: 'lightblue',   label: '薄青',       hex: '#B0D5FC', textHex: '#000000'},
    {name: 'sky',         label: '空',         hex: '#74B3FA', textHex: '#000000'},
    {name: 'azure',       label: '瑠璃',       hex: '#59A3F9', textHex: '#000000', hidden: true},
    {name: 'blue',        label: '青',         hex: '#318DF8', textHex: '#000000'},
    {name: 'cobalt',      label: '群青',       hex: '#1669D2', textHex: '#FFFFFF'},
    {name: 'indigo',      label: '藍',         hex: '#0C49A4', textHex: '#FFFFFF'},
    {name: 'navy',        label: '紺',         hex: '#094097', textHex: '#FFFFFF', hidden: true},
    {name: 'midnight',    label: '濃紺',       hex: '#042A78', textHex: '#FFFFFF'},
    {name: 'lavender',    label: '薄紫',       hex: '#DAC6FC', textHex: '#000000'},
    {name: 'wisteria',    label: '藤',         hex: '#BF98FA', textHex: '#000000'},
    {name: 'amethyst',    label: '紫水晶',     hex: '#B483F9', textHex: '#000000', hidden: true},
    {name: 'iris',        label: '菖蒲',       hex: '#A664F6', textHex: '#000000'},
    {name: 'violet',      label: '菫',         hex: '#863ED6', textHex: '#FFFFFF'},
    {name: 'purple',      label: '紫',         hex: '#651AAB', textHex: '#FFFFFF'},
    {name: 'eggplant',    label: '茄子',       hex: '#5B129D', textHex: '#FFFFFF', hidden: true},
    {name: 'darkpurple',  label: '深紫',       hex: '#420A75', textHex: '#FFFFFF'},
    {name: 'sakura',      label: '桜',         hex: '#FCC0DB', textHex: '#000000'},
    {name: 'lightpink',   label: '薄桃',       hex: '#FB85BF', textHex: '#000000'},
    {name: 'rose',        label: '薔薇',       hex: '#FA67B4', textHex: '#000000', hidden: true},
    {name: 'pink',        label: '桃',         hex: '#EC46A2', textHex: '#000000'},
    {name: 'fuchsia',     label: 'つつじ',     hex: '#C51E81', textHex: '#FFFFFF'},
    {name: 'magenta',     label: '紅紫',       hex: '#94135E', textHex: '#FFFFFF'},
    {name: 'raspberry',   label: '木苺',       hex: '#861055', textHex: '#FFFFFF', hidden: true},
    {name: 'wine',        label: '葡萄',       hex: '#65093F', textHex: '#FFFFFF'},
    {name: 'silver',      label: '銀',         hex: '#DCDEE1', textHex: '#000000'},
    {name: 'lightgray',   label: '薄灰',       hex: '#B4B6B8', textHex: '#000000'},
    {name: 'gray',        label: '灰',         hex: '#8D8F91', textHex: '#000000'},
    {name: 'slate',       label: '青灰',       hex: '#686A6C', textHex: '#FFFFFF'},
    {name: 'darkgray',    label: '暗灰',       hex: '#454749', textHex: '#FFFFFF'},
    {name: 'black',       label: '黒',         hex: '#252728', textHex: '#FFFFFF'},
];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const RELOAD_DEBOUNCE_MS = 500;  // 設定ファイル変更 → 再読み込みまでの待ち
const LAUNCH_FALLBACK_GRACE_MS = 1500;  // PID 不一致の新規窓が出てから、PID 一致の窓をさらに待つ時間
const LAUNCH_MAX_TIMEOUT_MS = 120000;

// 自動ルールの size ("幅x高さ"。論理ピクセル)。配列ではなく文字列にしているのは、Windows 版の
// rules.json の読み込みが最初の "]" で rules 配列を打ち切るため
const SIZE_RE = /^\s*(\d{1,5})\s*[x×]\s*(\d{1,5})\s*$/i;
const SIZE_RULE_WINDOW_MS = 10000;  // 新しい窓に size のルールを照合し続ける時間 (タイトルは後から付くため)

// ---- 保存ボタンが rules.json に書くルール ----
//
// スウォッチ行の保存ボタンは、窓の今の色を自動ルールとして rules.json に保存する。2 種類ある:
//   アプリごと   { "exe": "^<WM_CLASS>$", "color": "<色>" }
//   タイトルごと { "exe": "^<WM_CLASS>$", "title": "^<タイトル>$", "color": "<色>" }
// アプリは WM_CLASS (Wayland の app-id) で見分け、どちらも完全一致。ボタンが作り・書き換え・消すのは
// この形のルールだけで、手書きのルールは触らない

const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g;

function exactPattern(text) {
    return `^${text.replace(REGEX_SPECIALS, '\\$&')}$`;
}

// rules.json の値が、空でない文字列ならそれを、違えば null を返す (_loadRules と同じ見方)
function ruleStr(v) {
    return typeof v === 'string' && v !== '' ? v : null;
}

// ルール r が、保存ボタンの作る key = {exe, title} (title はアプリごとなら null) の色ルールか
function isSavedRule(r, key) {
    return r !== null && typeof r === 'object' &&
           ruleStr(r.exe) === key.exe && ruleStr(r.title) === key.title && ruleStr(r.color) !== null;
}

// rules.json の rules 配列 (生の JSON) を書き換えて、key のルールに color を保存する。
// color が null なら保存を消す。配列を変えたら true を返す。
//   - 既にあれば色だけ変える (size などは残す)。消すときも size があれば色だけ外す
//   - 無ければ末尾に足す
//   - ただし上のルールが優先なので、同じ窓に一致する色ルール (competes(r) が真) が上にあると、
//     保存が効かない。その場合は、一致する最初のルールの直前に置く
function editSavedRule(list, key, color, competes) {
    const i = list.findIndex(r => isSavedRule(r, key));
    if (color === null) {
        if (i < 0)
            return false;
        for (let k = list.length - 1; k >= i; k--) {
            const r = list[k];
            if (!isSavedRule(r, key))
                continue;
            if (r.size !== undefined && r.size !== null && r.size !== '')
                delete r.color;
            else
                list.splice(k, 1);
        }
        return true;
    }
    const j = list.findIndex((r, k) => k !== i && competes(r));
    if (i >= 0 && (j < 0 || j > i)) {
        if (list[i].color === color)
            return false;
        list[i].color = color;
        return true;
    }
    // i >= 0 なら j < i (j はずれない)
    const rule = i >= 0 ? list.splice(i, 1)[0]
        : key.title === null ? {exe: key.exe} : {exe: key.exe, title: key.title};
    rule.color = color;
    list.splice(j < 0 ? list.length : j, 0, rule);
    return true;
}

// text が max 文字を超えたら、末尾を … にして収める
function ellipsize(text, max) {
    const chars = [...text];
    return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : text;
}

const DBUS_PATH = '/tryandhappy/WindowColorTag';
const DBUS_IFACE = `
<node>
  <interface name="tryandhappy.WindowColorTag">
    <method name="Set">
      <arg type="s" name="target" direction="in"/>
      <arg type="s" name="color" direction="in"/>
      <arg type="s" name="result" direction="out"/>
    </method>
    <method name="Clear">
      <arg type="s" name="target" direction="in"/>
      <arg type="s" name="result" direction="out"/>
    </method>
    <method name="ClearAll">
      <arg type="s" name="result" direction="out"/>
    </method>
    <method name="List">
      <arg type="s" name="result" direction="out"/>
    </method>
    <method name="Palette">
      <arg type="s" name="result" direction="out"/>
    </method>
    <method name="Rules">
      <arg type="s" name="result" direction="out"/>
    </method>
    <method name="Reload">
      <arg type="s" name="result" direction="out"/>
    </method>
    <method name="TagPid">
      <arg type="i" name="pid" direction="in"/>
      <arg type="s" name="color" direction="in"/>
      <arg type="i" name="timeoutMs" direction="in"/>
      <arg type="s" name="result" direction="out"/>
    </method>
  </interface>
</node>`;

export default class WindowColorTagExtension extends Extension {
    // 画面の消灯 (ロック無効でも) とロックで Shell は 'unlock-dialog' モードに入り、対応を宣言して
    // いない拡張を disable() する。色の記録はメモリ上にしか無く復帰時に消えてしまうので、
    // metadata.json の session-modes に unlock-dialog を入れて有効のまま保つ
    enable() {
        this._tags = new Map(); // MetaWindow -> {name, hex, border, tint, winIds, actorIds}
        this._presets = this._loadPresets();
        this._rules = this._loadRules();

        this._dbus = Gio.DBusExportedObject.wrapJSObject(DBUS_IFACE, this);
        this._dbus.export(Gio.DBus.session, DBUS_PATH);

        this._restackedId = global.display.connect('restacked',
            () => this._restackAll());
        // モニタの構成や倍率が変わると、枠を置く物理ピクセル (_borderRect) も変わる
        this._monitorsChangedId = Main.layoutManager.connect('monitors-changed', () => {
            for (const win of this._tags.keys())
                this._sync(win);
        });

        // ウィンドウメニュー (タイトルバー右クリック / Alt+Space) に色スウォッチ行を追加
        const ext = this;
        this._origBuildMenu = WindowMenu.WindowMenu.prototype._buildMenu;
        const origBuildMenu = this._origBuildMenu;
        WindowMenu.WindowMenu.prototype._buildMenu = function (window) {
            origBuildMenu.call(this, window);
            ext._appendColorRow(this, window);
        };

        // Dock (ubuntu-dock / dash-to-dock) と GNOME 標準 Dash のアイコン右クリックメニューにも
        // 色タグ欄を足す。ubuntu-dock のメニュークラスは export されていないので、
        // PopupMenu.open を包み、開く直前に 'app-menu' クラスのメニューかどうかで判定する。
        // Dock は開いたままのメニューに再度 popup() すると中身を作り直す (色タグ欄も消える) ので、
        // 開いていても欄が無くなっていれば足し直す
        this._appMenuSections = new Set();
        this._origMenuOpen = PopupMenu.PopupMenu.prototype.open;
        const origMenuOpen = this._origMenuOpen;
        PopupMenu.PopupMenu.prototype.open = function (...args) {
            if (!this.isOpen || !this._wincolorSection) {
                try {
                    ext._prepareAppMenu(this);
                } catch (e) {
                    console.error(e, 'wincolor: failed to add color section to app menu');
                }
            }
            const result = origMenuOpen.apply(this, args);
            if (this instanceof WindowMenu.WindowMenu) {
                try {
                    ext._keepMenuOnScreen(this);
                } catch (e) {
                    console.error(e, 'wincolor: failed to keep window menu on screen');
                }
            }
            return result;
        };

        // Alt+Tab (アプリ切り替え / ウィンドウ切り替え / サムネイル一覧) の各項目にも色を反映する
        this._origAddItem = SwitcherPopup.SwitcherList.prototype.addItem;
        const origAddItem = this._origAddItem;
        SwitcherPopup.SwitcherList.prototype.addItem = function (item, label) {
            const bbox = origAddItem.call(this, item, label);
            try {
                ext._decorateSwitcherItem(this, item);
            } catch (e) {
                console.error(e, 'wincolor: failed to decorate switcher item');
            }
            return bbox;
        };

        // オーバービューのウィンドウプレビューにも色枠を重ねる
        this._previews = new Set();
        this._origPreviewInit = WindowPreview.WindowPreview.prototype._init;
        const origPreviewInit = this._origPreviewInit;
        WindowPreview.WindowPreview.prototype._init = function (...args) {
            origPreviewInit.apply(this, args);
            try {
                ext._decorateWindowPreview(this);
            } catch (e) {
                console.error(e, 'wincolor: failed to decorate window preview');
            }
        };

        // ワークスペースサムネイル内の小さなウィンドウにも色枠を重ねる。
        // 枠の太さはサムネイルの縮小率に依存するので、setScale も包んで追従させる
        this._wsClones = new Set();
        this._origCloneInit = WorkspaceThumbnail.WindowClone.prototype._init;
        const origCloneInit = this._origCloneInit;
        WorkspaceThumbnail.WindowClone.prototype._init = function (...args) {
            origCloneInit.apply(this, args);
            try {
                ext._decorateWorkspaceClone(this);
            } catch (e) {
                console.error(e, 'wincolor: failed to decorate workspace clone');
            }
        };

        this._origSetScale = WorkspaceThumbnail.WorkspaceThumbnail.prototype.setScale;
        const origSetScale = this._origSetScale;
        WorkspaceThumbnail.WorkspaceThumbnail.prototype.setScale = function (scaleX, scaleY) {
            origSetScale.call(this, scaleX, scaleY);
            try {
                for (const clone of this._windows ?? [])
                    ext._syncWorkspaceClone(clone, scaleX);
            } catch (e) {
                console.error(e, 'wincolor: failed to rescale workspace clone border');
            }
        };

        // CSD ウィンドウ (Chrome 等) はタイトルバー右クリックが効かないため、
        // mutter ネイティブのキーバインドでメニューを開けるようにする
        this._settings = this.getSettings();
        Main.wm.addKeybinding('open-window-menu', this._settings,
            Meta.KeyBindingFlags.NONE, Shell.ActionMode.NORMAL,
            () => this._openMenuForFocused());
        Main.wm.addKeybinding('cycle-color', this._settings,
            Meta.KeyBindingFlags.NONE, Shell.ActionMode.NORMAL,
            () => this.Set('focused', 'next'));

        this._pendingLaunches = [];  // TagPid の待ち行列
        this._startRules();
        this._startConfigMonitors();
        this._startCsdMenuWatch();

        // ロック中は Shell の UI を出さない。CSD 窓のパレットはロック画面より上に重なるので閉じる
        this._sessionModeId = Main.sessionMode.connect('updated', () => {
            if (Main.sessionMode.isLocked)
                this._closeCsdPalette();
        });
    }

    disable() {
        if (this._sessionModeId) {
            Main.sessionMode.disconnect(this._sessionModeId);
            this._sessionModeId = null;
        }
        this._stopCsdMenuWatch();
        this._hideSwatchTip();
        this._stopConfigMonitors();
        this._cancelLaunches('extension disabled');
        this._stopRules();
        Main.wm.removeKeybinding('open-window-menu');
        Main.wm.removeKeybinding('cycle-color');
        this._settings = null;
        this.ClearAll();
        this._tags = null;
        this._presets = null;
        this._rules = null;
        if (this._restackedId) {
            global.display.disconnect(this._restackedId);
            this._restackedId = null;
        }
        if (this._monitorsChangedId) {
            Main.layoutManager.disconnect(this._monitorsChangedId);
            this._monitorsChangedId = null;
        }
        if (this._dbus) {
            this._dbus.unexport();
            this._dbus = null;
        }
        if (this._origBuildMenu) {
            WindowMenu.WindowMenu.prototype._buildMenu = this._origBuildMenu;
            this._origBuildMenu = null;
        }
        if (this._origMenuOpen) {
            PopupMenu.PopupMenu.prototype.open = this._origMenuOpen;
            this._origMenuOpen = null;
        }
        // 標準 AppMenu は開くたびに作り直さないので、足した色タグ欄をここで外しておく
        for (const section of [...(this._appMenuSections ?? [])])
            section.destroy();
        this._appMenuSections = null;
        if (this._origAddItem) {
            SwitcherPopup.SwitcherList.prototype.addItem = this._origAddItem;
            this._origAddItem = null;
        }
        if (this._origPreviewInit) {
            WindowPreview.WindowPreview.prototype._init = this._origPreviewInit;
            this._origPreviewInit = null;
        }
        this._previews = null;
        if (this._origCloneInit) {
            WorkspaceThumbnail.WindowClone.prototype._init = this._origCloneInit;
            this._origCloneInit = null;
        }
        if (this._origSetScale) {
            WorkspaceThumbnail.WorkspaceThumbnail.prototype.setScale = this._origSetScale;
            this._origSetScale = null;
        }
        this._wsClones = null;
    }

    // ---- palette ----

    // 設定ファイルの探索順 (colors.json / rules.json 共通):
    //   1. ユーザー設定 ~/.config/wincolor/<name> (install.sh が rules.json の雛形を置く。upgrade で消えない)
    //   2. 拡張ディレクトリ直下 (install.sh / リリース zip が colors.json を同梱する)
    //   3. リポジトリ構成 (linux/gnome-extension/ から見た ../../shared/)
    _configCandidates(name) {
        return [
            GLib.build_filenamev([GLib.get_user_config_dir(), 'wincolor', name]),
            GLib.build_filenamev([this.path, name]),
            GLib.build_filenamev([this.path, '..', '..', 'shared', name]),
        ];
    }

    // 探索順に JSON を読み、最初に読めたものを {path, data} で返す。無ければ null。
    // 読めないファイルがあれば onError(path) を呼んで、次を探す
    _readFirstJson(name, onError = null) {
        for (const path of this._configCandidates(name)) {
            const file = Gio.File.new_for_path(path);
            if (!file.query_exists(null))
                continue;
            try {
                const [, bytes] = file.load_contents(null);
                return {path, data: JSON.parse(new TextDecoder().decode(bytes))};
            } catch (e) {
                console.warn(`[window-color-tag] failed to load ${path}: ${e.message}`);
                onError?.(path);
            }
        }
        return null;
    }

    // shared/colors.json を読む。読めなければ組み込み既定 (DEFAULT_PRESETS) を使う
    _loadPresets() {
        const found = this._readFirstJson('colors.json');
        if (found) {
            const presets = (Array.isArray(found.data.presets) ? found.data.presets : [])
                .filter(p => typeof p.name === 'string' && p.name !== '' &&
                             HEX_RE.test(p.hex ?? ''))
                .map(p => ({
                    name: p.name,
                    label: typeof p.label === 'string' ? p.label : p.name,
                    hex: p.hex.toUpperCase(),
                    textHex: p.textHex ?? '',
                    hidden: p.hidden === true,
                }));
            if (presets.length > 0) {
                this._presetsPath = found.path;
                return presets;
            }
            console.warn(`[window-color-tag] ${found.path}: no valid presets, using built-in defaults`);
        }
        this._presetsPath = null;
        return DEFAULT_PRESETS;
    }

    // shared/rules.json を読む。形式は Windows 版と同じ:
    //   { "rules": [ { "title": "正規表現", "exe": "正規表現", "color": "プリセット名 or #RRGGBB",
    //                  "size": "幅x高さ" } ] }
    // title / exe は片方だけでも可 (大文字小文字無視)。Linux では exe をプロセス名と
    // WM_CLASS (Wayland の app-id) の両方に対して照合する。上のルールが優先。
    // color / size も片方だけでも可 (size は Linux 版のみ。開いた時のウィンドウの大きさ)。
    // color と size は別々に照合し、それぞれを持つルールのうち最初に一致したものを使う
    // 再読み込みのとき JSON として読めなければ、前のルールのままにする (ルールで付いた色は
    // ルールが無くなると消えるので、書きかけで保存しただけで一斉に消えてしまう)
    _loadRules() {
        this._rulesBroken = null;
        const found = this._readFirstJson('rules.json', path => (this._rulesBroken ??= path));
        if (this._rulesBroken && this._rules)
            return this._rules;
        this._rulesPath = found?.path ?? null;
        if (!found)
            return [];
        const rules = [];
        const list = Array.isArray(found.data.rules) ? found.data.rules : [];
        list.forEach((r, i) => {
            const title = typeof r.title === 'string' && r.title !== '' ? r.title : null;
            const exe = typeof r.exe === 'string' && r.exe !== '' ? r.exe : null;
            const color = typeof r.color === 'string' ? r.color : '';
            const hasSize = r.size !== undefined && r.size !== null && r.size !== '';
            const size = hasSize ? this._parseSize(r.size) : null;
            if ((!title && !exe) || (!color && !hasSize)) {
                console.warn(`[window-color-tag] rules[${i}]: needs title and/or exe, and color and/or size; skipped`);
                return;
            }
            if (color && !this._resolveColor(color)) {
                console.warn(`[window-color-tag] rules[${i}]: unknown color "${color}"; skipped`);
                return;
            }
            if (hasSize && !size) {
                console.warn(`[window-color-tag] rules[${i}]: invalid size ${JSON.stringify(r.size)} (use "WIDTHxHEIGHT", e.g. "1500x1100"); skipped`);
                return;
            }
            try {
                rules.push({
                    title: title ? new RegExp(title, 'i') : null,
                    exe: exe ? new RegExp(exe, 'i') : null,
                    titleSrc: title ?? '',
                    exeSrc: exe ?? '',
                    color: color || null,
                    size,
                    sizeSrc: size ? `${size.width}x${size.height}` : '',
                });
            } catch (e) {
                console.warn(`[window-color-tag] rules[${i}]: invalid regex (${e.message}); skipped`);
            }
        });
        return rules;
    }

    // ルールの size ("1500x1100" など) を {width, height} にする。不正なら null
    _parseSize(spec) {
        const m = typeof spec === 'string' ? SIZE_RE.exec(spec) : null;
        if (!m)
            return null;
        const width = Number(m[1]);
        const height = Number(m[2]);
        return width > 0 && height > 0 ? {width, height} : null;
    }

    // パレット・一覧・順送りに出すプリセット (hidden を除く)
    _shownPresets() {
        return this._presets.filter(p => !p.hidden);
    }

    // プリセット名 (大文字小文字無視) / ラベル / #RRGGBB を {name, hex} に解決する。hidden の色も解決する。
    // #RRGGBB がプリセットと一致すればその名前を付ける。解決できなければ null
    _resolveColor(spec) {
        const s = spec.trim();
        const lower = s.toLowerCase();
        let preset = this._presets.find(p => p.name.toLowerCase() === lower || p.label === s);
        if (!preset && HEX_RE.test(s))
            preset = this._presets.find(p => p.hex === s.toUpperCase());
        if (preset)
            return {name: preset.name, hex: preset.hex};
        if (HEX_RE.test(s))
            return {name: null, hex: s.toUpperCase()};
        return null;
    }

    _describe(tag) {
        return tag.name ? `${tag.name} (${tag.hex})` : tag.hex;
    }

    // ---- D-Bus methods ----

    Set(target, color) {
        const win = this._resolve(target);
        if (!win)
            return `no window for target: ${target}`;
        let resolved;
        if (color === 'next' || color === 'prev') {
            resolved = this._cycleColor(win, color === 'next' ? 1 : -1);
            if (!resolved) {
                this._markManual(win);
                this._removeTag(win);
                return `cleared: [${win.get_id()}]`;
            }
        } else {
            resolved = this._resolveColor(color);
            if (!resolved) {
                const names = this._shownPresets().map(p => p.name).join(', ');
                return `invalid color: ${color} (use #RRGGBB or one of: ${names})`;
            }
        }
        this._markManual(win);
        this._addTag(win, resolved);
        return `ok: [${win.get_id()}] ${win.get_wm_class() ?? '?'} "${win.get_title() ?? ''}" -> ${this._describe(resolved)}`;
    }

    Clear(target) {
        const win = this._resolve(target);
        if (!win)
            return `no window for target: ${target}`;
        this._markManual(win);   // ユーザーが消した窓を自動ルールで塗り直さない
        if (!this._tags.has(win))
            return 'not tagged';
        this._removeTag(win);
        return `cleared: [${win.get_id()}]`;
    }

    ClearAll() {
        if (!this._tags)
            return 'ok';
        for (const win of [...this._tags.keys()]) {
            this._markManual(win);
            this._removeTag(win);
        }
        return 'ok';
    }

    List() {
        const lines = [];
        for (const actor of global.get_window_actors()) {
            const w = actor.meta_window;
            if (!w || w.is_skip_taskbar())
                continue;
            const tag = this._tags.get(w);
            const color = tag ? (tag.name ?? tag.hex) : '-';
            lines.push(`${w.get_id()}\t${w.get_wm_class() ?? '?'}\t${color}\t${w.get_title() ?? ''}`);
        }
        return lines.join('\n');
    }

    // 利用可能なプリセット一覧 (name / label / hex)。先頭行に読み込み元を出す
    Palette() {
        const lines = [`# source: ${this._presetsPath ?? 'built-in defaults'}`];
        for (const p of this._shownPresets())
            lines.push(`${p.name}\t${p.label}\t${p.hex}`);
        return lines.join('\n');
    }

    // 読み込み済みの自動ルール一覧 (title / exe / color / size)。先頭行に読み込み元を出す
    Rules() {
        const lines = [`# source: ${this._rulesPath ?? 'none'}`];
        for (const r of this._rules)
            lines.push(`${r.titleSrc || '-'}\t${r.exeSrc || '-'}\t${r.color ?? '-'}\t${r.sizeSrc || '-'}`);
        return lines.join('\n');
    }

    // colors.json / rules.json を再読み込みし、手動で色を決めた窓以外へルールを当て直す
    Reload() {
        this._presets = this._loadPresets();
        this._rules = this._loadRules();
        this._startConfigMonitors();
        for (const actor of global.get_window_actors())
            this._watchWindow(actor.meta_window);
        return `presets: ${this._shownPresets().length} (${this._presetsPath ?? 'built-in defaults'})\n` +
               `rules: ${this._rules.length} (${this._rulesPath ?? 'none'})` +
               (this._rulesBroken ? ` *** failed to load ${this._rulesBroken}, kept previous rules` : '');
    }

    // ---- launcher (wincolor run) ----

    // CLI が起動したプロセス (pid) のウィンドウが現れたら色を付ける。結果が出るまで返さない
    // (GJS の DBusExportedObject は <name>Async があれば invocation 付きで呼ぶ)。
    // 判定: 窓の pid が一致、または pid の子孫プロセス。PID を引き継がないアプリ
    // (gnome-terminal のクライアント/サーバ型、既存インスタンスへ委譲するブラウザ等) のため、
    // 不一致の新規窓が出た場合も LAUNCH_FALLBACK_GRACE_MS だけ一致を待ってから、その窓に付ける
    TagPidAsync([pid, colorSpec, timeoutMs], invocation) {
        const reply = s => invocation.return_value(new GLib.Variant('(s)', [s]));
        const color = this._resolveColor(colorSpec);
        if (!color) {
            reply(`invalid color: ${colorSpec}`);
            return;
        }
        if (!Number.isInteger(pid) || pid <= 1) {
            reply(`invalid pid: ${pid}`);
            return;
        }
        const timeout = Math.min(Math.max(timeoutMs, 500), LAUNCH_MAX_TIMEOUT_MS);
        const p = {pid, color, reply, fallback: null, timeoutId: 0, graceId: 0};

        // すでに窓が出ている場合 (起動が速いアプリ)
        for (const actor of global.get_window_actors()) {
            const w = actor.meta_window;
            if (w && !w.is_skip_taskbar() && this._belongsToPid(w, pid)) {
                this._finishLaunch(p, w, 'pid');
                return;
            }
        }

        p.timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, timeout, () => {
            p.timeoutId = 0;
            this._finishLaunch(p, p.fallback, p.fallback ? 'fallback (timeout)' : null);
            return GLib.SOURCE_REMOVE;
        });
        this._pendingLaunches.push(p);
    }

    _onWindowCreatedForLaunch(win) {
        if (!this._pendingLaunches?.length || !win || win.is_skip_taskbar())
            return;
        for (const p of [...this._pendingLaunches]) {
            if (this._belongsToPid(win, p.pid)) {
                this._finishLaunch(p, win, 'pid');
            } else if (!p.fallback) {
                p.fallback = win;
                p.graceId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LAUNCH_FALLBACK_GRACE_MS, () => {
                    p.graceId = 0;
                    this._finishLaunch(p, p.fallback, 'fallback');
                    return GLib.SOURCE_REMOVE;
                });
            }
        }
    }

    _finishLaunch(p, win, how) {
        const i = this._pendingLaunches?.indexOf(p) ?? -1;
        if (i >= 0)
            this._pendingLaunches.splice(i, 1);
        if (p.timeoutId)
            GLib.source_remove(p.timeoutId);
        if (p.graceId)
            GLib.source_remove(p.graceId);
        p.timeoutId = p.graceId = 0;
        if (!win) {
            p.reply(`no window appeared for pid ${p.pid}`);
            return;
        }
        this._markManual(win);
        this._addTag(win, p.color);
        p.reply(`ok: [${win.get_id()}] ${win.get_wm_class() ?? '?'} "${win.get_title() ?? ''}" -> ${this._describe(p.color)} (matched by ${how}, pid ${win.get_pid()})`);
    }

    _cancelLaunches(reason) {
        for (const p of [...(this._pendingLaunches ?? [])]) {
            this._pendingLaunches.splice(this._pendingLaunches.indexOf(p), 1);
            if (p.timeoutId)
                GLib.source_remove(p.timeoutId);
            if (p.graceId)
                GLib.source_remove(p.graceId);
            p.reply(`cancelled: ${reason}`);
        }
        this._pendingLaunches = null;
    }

    // 窓の pid が pid と一致するか、pid の子孫プロセスか
    _belongsToPid(win, pid) {
        let cur = win.get_pid();
        for (let depth = 0; depth < 32 && cur > 1; depth++) {
            if (cur === pid)
                return true;
            cur = this._parentPid(cur);
        }
        return false;
    }

    // /proc/<pid>/stat から親 pid を読む。読めなければ 0
    _parentPid(pid) {
        try {
            const [ok, bytes] = GLib.file_get_contents(`/proc/${pid}/stat`);
            if (!ok)
                return 0;
            const stat = new TextDecoder().decode(bytes);
            // "pid (comm) S ppid ..." — comm に空白や括弧が入り得るので最後の ')' 以降を見る
            const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
            return Number(fields[1]) || 0;
        } catch {
            return 0;
        }
    }

    // ---- auto rules ----

    // 新規ウィンドウとタイトル/クラス変化を監視してルールを照合する。色は常にルールどおりにし、
    // タイトルが変われば付け替える (一致するルールが無くなれば消す)。
    // 手動で色を付けた・消した窓は対象外 (保存して今の色がルールどおりになれば、対象に戻る)
    _startRules() {
        this._manual = new WeakSet();    // MetaWindow。unmanaged 後は GC に任せる
        this._watched = new Map();       // MetaWindow -> signal ids
        this._sizeWatch = new Map();     // MetaWindow -> size のルールを照合中の新しい窓 (_watchWindowSize)
        this._windowCreatedId = global.display.connect('window-created', (_display, win) => {
            this._onWindowCreatedForLaunch(win);
            this._watchWindow(win);
            try {
                this._watchWindowSize(win);
            } catch (e) {
                console.error(e, 'wincolor: failed to watch window for size rules');
            }
        });
        for (const actor of global.get_window_actors())
            this._watchWindow(actor.meta_window);
    }

    _stopRules() {
        if (this._windowCreatedId) {
            global.display.disconnect(this._windowCreatedId);
            this._windowCreatedId = null;
        }
        if (this._watched) {
            for (const win of [...this._watched.keys()])
                this._unwatchWindow(win);
            this._watched = null;
        }
        if (this._sizeWatch) {
            for (const win of [...this._sizeWatch.keys()])
                this._unwatchWindowSize(win);
            this._sizeWatch = null;
        }
        this._manual = null;
    }

    _watchWindow(win) {
        if (!win || !this._watched || this._manual.has(win))
            return;
        if (this._watched.has(win)) {
            this._evaluateRules(win);
            return;
        }
        const ids = [
            win.connect('notify::title', () => this._evaluateRules(win)),
            win.connect('notify::wm-class', () => this._evaluateRules(win)),
            win.connect('shown', () => this._evaluateRules(win)),   // _awaitsWmClass で待った窓
            win.connect('unmanaged', () => this._unwatchWindow(win)),
        ];
        this._watched.set(win, ids);
        this._evaluateRules(win);
    }

    _unwatchWindow(win) {
        const ids = this._watched?.get(win);
        if (!ids)
            return;
        for (const id of ids)
            win.disconnect(id);
        this._watched.delete(win);
    }

    // 手動操作した窓: 以後ルールの対象外にする
    _markManual(win) {
        this._manual?.add(win);
        this._unwatchWindow(win);
    }

    // 手動操作した窓を、ルールの対象に戻す
    _unmarkManual(win) {
        this._manual?.delete(win);
        this._watchWindow(win);
    }

    _evaluateRules(win) {
        if (!this._rules || this._manual.has(win) || win.is_skip_taskbar())
            return;
        const title = win.get_title() ?? '';
        if (title === '')
            return;  // Wayland ではタイトルが後から付くので、付いてから照合する
        if (this._awaitsWmClass(win))
            return;
        const color = this._ruleColorFor(win, title);
        if (!color)
            this._removeTag(win);
        else if (this._tags.get(win)?.hex !== color.hex)
            this._addTag(win, color);
    }

    // WM_CLASS (app-id) がこれから付くかもしれない窓か。Wayland ではタイトルが先に届くことがあり、
    // その時点で照合すると、上にある WM_CLASS のルールを飛ばして、下にあるプロセス名やタイトルの
    // ルールに決まってしまう。最初の描画 (それまでフレーム矩形は 0x0) までは WM_CLASS を待つ。
    // 名乗らないアプリの窓は、表示された時 ('shown') に WM_CLASS 無しで照合する
    _awaitsWmClass(win) {
        if (win.get_wm_class() || win.get_client_type() !== Meta.WindowClientType.WAYLAND)
            return false;
        const frame = win.get_frame_rect();
        return frame.width <= 0 && frame.height <= 0;
    }

    // 窓 (タイトルは title とみなす) に一致する最初の色ルールの色 {name, hex}。無ければ null
    _ruleColorFor(win, title) {
        const ctx = {title, wmClass: win.get_wm_class() ?? '', exe: null};
        for (const r of this._rules ?? []) {
            if (!r.color || !this._ruleMatches(r, win, ctx))
                continue;
            const color = this._resolveColor(r.color);
            if (color)
                return color;
        }
        return null;
    }

    // ルール r の title / exe が窓に一致するか。ctx = {title, wmClass, exe} は 1 回の照合の間
    // 使い回す (exe は必要になった時だけ /proc を読んで埋める)
    _ruleMatches(r, win, ctx) {
        if (r.title && !r.title.test(ctx.title))
            return false;
        if (r.exe) {
            ctx.exe ??= this._processName(win);
            if (!r.exe.test(ctx.exe) && !r.exe.test(ctx.wmClass))
                return false;
        }
        return true;
    }

    // ---- size rules ----

    // ルールの size は「開いた時の大きさ」。新しく開いた窓にだけ、開いてから SIZE_RULE_WINDOW_MS の
    // 間に最初に一致したルールの大きさを 1 度だけ当てる。その後に手で変えた大きさには干渉しない。
    // 拡張の有効化や rules.json の再読み込みの時点で開いていた窓には当てない。
    // 色のルールとは別に照合する (手動で色を付けた窓、ランチャーで開いた窓にも当てる)
    _watchWindowSize(win) {
        if (!win || !this._sizeWatch || this._sizeWatch.has(win) || !this._rules?.some(r => r.size))
            return;
        // メニュー・ツールチップなど通常の窓でないものは、最初から監視しない (窓の型は生成時点で
        // 付いている。開くたびに監視を張って 10 秒後に外すだけになるのを避ける)
        if (win.get_window_type() !== Meta.WindowType.NORMAL)
            return;
        const st = {ids: [], timeoutId: 0, evalId: 0, resizeId: 0, target: null, shown: false};
        st.ids.push(win.connect('notify::title', () => this._evaluateSizeRules(win)));
        st.ids.push(win.connect('notify::wm-class', () => this._evaluateSizeRules(win)));
        st.ids.push(win.connect('shown', () => {
            st.shown = true;
            if (st.target)
                this._settleSize(win);
            else
                this._evaluateSizeRules(win);   // _awaitsWmClass で待った窓
        }));
        st.ids.push(win.connect('unmanaged', () => this._unwatchWindowSize(win)));
        st.timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SIZE_RULE_WINDOW_MS, () => {
            st.timeoutId = 0;
            this._unwatchWindowSize(win);
            return GLib.SOURCE_REMOVE;
        });
        // 'window-created' の中では窓の大きさに触らない。生成の途中の窓を configure させるのを
        // 避けるため (この中で呼んで安全かどうかは確かめていない。確かめたのは通知とアイドルから
        // 呼ぶ場合だけ)。Wayland の窓はこの後のタイトル / app-id の通知で照合する。X11 の窓は
        // 生成時点でどちらも付いていて通知が来ないので、アイドルでも 1 度照合する
        st.evalId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            st.evalId = 0;
            this._evaluateSizeRules(win);
            return GLib.SOURCE_REMOVE;
        });
        this._sizeWatch.set(win, st);
    }

    _unwatchWindowSize(win) {
        const st = this._sizeWatch?.get(win);
        if (!st)
            return;
        for (const id of st.ids)
            win.disconnect(id);
        for (const key of ['timeoutId', 'evalId', 'resizeId']) {
            if (st[key])
                GLib.source_remove(st[key]);
            st[key] = 0;
        }
        this._sizeWatch.delete(win);
    }

    _evaluateSizeRules(win) {
        const st = this._sizeWatch?.get(win);
        if (!st || st.target)
            return;
        // アプリ本体の窓だけ (ダイアログ・メニュー・タスクバーに出ない窓は対象外)
        if (win.get_window_type() !== Meta.WindowType.NORMAL || win.is_skip_taskbar() ||
            win.get_transient_for() || this._awaitsWmClass(win))
            return;
        const ctx = {title: win.get_title() ?? '', wmClass: win.get_wm_class() ?? '', exe: null};
        // タイトルが空の間は、title を見るルールを保留する (Wayland ではタイトルが後から付く)
        const rule = this._rules.find(r =>
            r.size && !(r.title && ctx.title === '') && this._ruleMatches(r, win, ctx));
        if (!rule)
            return;
        st.target = rule.size;

        if (st.shown) {
            // 表示後に一致した (タイトルが後から変わった窓)
            this._settleSize(win);
            return;
        }
        // Wayland の窓は最初の描画まで大きさを持たない。ここで指示すると最初の configure に乗り、
        // 開いた瞬間から指定の大きさになる。位置は mutter がその大きさで決める (渡した 0,0 は
        // 使われない。実測は docs/spec.md)。従ったかどうかは表示された時 (_settleSize) に確かめる。
        // X11 の窓は表示前に大きさを変えても、表示の時にアプリの求めた大きさへ戻される (実測) ので、
        // 表示を待つ
        const frame = win.get_frame_rect();
        if (win.get_client_type() === Meta.WindowClientType.WAYLAND &&
            frame.width <= 0 && frame.height <= 0 &&
            !win.is_maximized() && !win.is_fullscreen())
            win.move_resize_frame(false, 0, 0, st.target.width, st.target.height);
    }

    // size を当てる窓が表示された後。指定の大きさになっていれば監視を終える。なっていなければ
    // (X11 の窓、タイトルが表示後に一致した窓、描画前の指示に従わなかった窓) ここで直す。
    // 最大化・全画面で開いた窓はそのままにする
    _settleSize(win) {
        const st = this._sizeWatch?.get(win);
        if (!st?.target || !st.shown)
            return;
        const frame = win.get_frame_rect();
        if ((frame.width === st.target.width && frame.height === st.target.height) ||
            win.is_maximized() || win.is_fullscreen())
            this._unwatchWindowSize(win);
        else
            this._scheduleResize(win, st);
    }

    // 表示済みの窓の大きさを直す。通知の処理の途中で mutter に戻らないよう、アイドルに回す。
    // 試すのは 1 度だけで、そこで監視を終える (アプリが従わなければそのまま)
    _scheduleResize(win, st) {
        if (st.resizeId)
            return;
        st.resizeId = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            st.resizeId = 0;
            const target = st.target;
            this._unwatchWindowSize(win);
            this._resizeKeepingCenter(win, target);
            return GLib.SOURCE_REMOVE;
        });
    }

    // 窓の中心を保ったまま大きさを変える。作業領域からはみ出すなら中へ寄せる。
    // 最大化・全画面で開いた窓はそのままにする
    _resizeKeepingCenter(win, {width, height}) {
        if (win.is_maximized() || win.is_fullscreen())
            return;
        const frame = win.get_frame_rect();
        if (frame.width === width && frame.height === height)
            return;
        const area = win.get_work_area_current_monitor();
        const fit = (pos, len, lo, room) => Math.max(lo, Math.min(pos, lo + room - len));
        const x = fit(frame.x + Math.round((frame.width - width) / 2), width, area.x, area.width);
        const y = fit(frame.y + Math.round((frame.height - height) / 2), height, area.y, area.height);
        win.move_resize_frame(false, x, y, width, height);
    }

    // ウィンドウの実行ファイル名 (/proc/<pid>/exe の basename、無理なら comm)。不明なら ''
    _processName(win) {
        const pid = win.get_pid();
        if (!pid || pid <= 0)
            return '';
        try {
            return GLib.path_get_basename(GLib.file_read_link(`/proc/${pid}/exe`));
        } catch {
            // Flatpak 等で exe が読めない場合は comm にフォールバック
        }
        try {
            const [ok, bytes] = GLib.file_get_contents(`/proc/${pid}/comm`);
            return ok ? new TextDecoder().decode(bytes).trim() : '';
        } catch {
            return '';
        }
    }

    // ---- config file monitors ----

    // colors.json / rules.json の読み込み元と、ユーザー設定ディレクトリの候補を監視し、
    // 変更があれば少し待ってから Reload する (エディタの保存は複数イベントになるため)
    _startConfigMonitors() {
        this._stopConfigMonitors();
        this._monitors = [];
        const paths = new Set();
        for (const name of ['colors.json', 'rules.json']) {
            paths.add(this._configCandidates(name)[0]);  // ユーザー設定 (未作成でも監視できる)
            const loaded = name === 'colors.json' ? this._presetsPath : this._rulesPath;
            if (loaded)
                paths.add(loaded);
        }
        for (const path of paths) {
            try {
                const mon = Gio.File.new_for_path(path).monitor_file(Gio.FileMonitorFlags.NONE, null);
                mon.connect('changed', () => this._scheduleReload());
                this._monitors.push(mon);
            } catch (e) {
                console.warn(`[window-color-tag] cannot monitor ${path}: ${e.message}`);
            }
        }
    }

    _stopConfigMonitors() {
        if (this._reloadTimeoutId) {
            GLib.source_remove(this._reloadTimeoutId);
            this._reloadTimeoutId = null;
        }
        for (const mon of this._monitors ?? [])
            mon.cancel();
        this._monitors = null;
    }

    _scheduleReload() {
        if (this._reloadTimeoutId)
            GLib.source_remove(this._reloadTimeoutId);
        this._reloadTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, RELOAD_DEBOUNCE_MS, () => {
            this._reloadTimeoutId = null;
            console.log(`[window-color-tag] config changed: ${this.Reload().replace('\n', ', ')}`);
            return GLib.SOURCE_REMOVE;
        });
    }

    // ---- window menu ----

    _appendColorRow(menu, window) {
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('wincolor'));
        menu.addMenuItem(this._buildSwatchItem(window, () => menu.close()));
    }

    // ウィンドウメニューが下にも上にも入らないときは、横に開かせる。
    // 開いた直後 (描画の前) に呼ぶ。開く前は行間などのスタイルが未適用で、高さが小さく測れてしまう。
    // BoxPointer は、上下に開くメニューの縦位置を直さず画面外にはみ出させるが、
    // 横に開くメニューは作業領域に収まるよう縦にずらす (右に入らなければ左に開く)
    _keepMenuOnScreen(menu) {
        // 起点は直前に動かされたばかりで配置がまだなので、get_transformed_extents() は使えない
        const {x, y, width, height} = menu.sourceActor;
        const monitor = global.display.get_monitor_index_for_rect(
            new Mtk.Rectangle({x, y, width, height}));
        const area = Main.layoutManager.getWorkAreaForMonitor(monitor);
        const [, , , menuHeight] = menu._boxPointer.get_preferred_size();
        const fitsBelow = y + height + menuHeight <= area.y + area.height;
        const fitsAbove = menuHeight < y - area.y;
        if (!fitsBelow && !fitsAbove)
            menu._boxPointer.updateArrowSide(St.Side.LEFT);
    }

    // 色スウォッチ (プリセット + 「消す」) を並べたメニュー項目を作る。
    // 押すと window に色を付け (または消し)、onDone を呼ぶ (メニューを閉じる等)
    _buildSwatchItem(window, onDone) {
        const item = new PopupMenu.PopupBaseMenuItem({
            reactive: false,
            can_focus: false,
        });
        item.add_child(this._buildSwatchGrid(window, onDone));
        return item;
    }

    // スウォッチの格子とボタンの列 (St.BoxLayout) を作る。1 行が 1 色系 (6 段階) になるよう、
    // どこに出すときも SWATCHES_PER_ROW 個ずつ折り返す。その右に、上から「アプリ名で保存」
    // 「タイトル名で保存」「消す」を縦に並べ、「消す」が最後の行 (灰) の右に来るよう下にそろえる
    // (並び順は docs/spec.md の「色プリセット」)。
    // canFocus: false にすると押してもキーフォーカスを Shell 側に取らない
    // (Chrome のメニュー窓にキーボードを残したまま Escape を届けるため)
    _buildSwatchGrid(window, onDone, {canFocus = true} = {}) {
        const rows = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style: `spacing: ${SWATCH_ROW_GAP}px;`,
        });

        const current = this._tags.get(window)?.hex;

        let box = null;
        const addRow = () => {
            box = new St.BoxLayout({style: 'spacing: 8px;'});
            rows.add_child(box);
        };

        for (const p of this._shownPresets()) {
            const selected = p.hex === current;
            const btn = new St.Button({
                width: SWATCH_SIZE,
                height: SWATCH_SIZE,
                can_focus: canFocus,
                track_hover: true,
                accessible_name: `${p.label} (${p.name})`,
                style: `background-color: ${p.hex}; ` +
                       `border-radius: ${SWATCH_SIZE / 2}px; ` +
                       `border: 2px solid ${selected ? 'white' : 'transparent'};`,
            });
            btn.connect('clicked', () => {
                this._markManual(window);
                this._addTag(window, {name: p.name, hex: p.hex});
                onDone();
            });
            this._addSwatchTip(btn, `${p.name} ${p.hex}`);
            if (!box || box.get_n_children() >= SWATCHES_PER_ROW)
                addRow();
            box.add_child(btn);
        }

        const buttons = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            y_align: Clutter.ActorAlign.END,
            style: `spacing: ${SWATCH_ROW_GAP}px;`,
        });

        // 保存: アプリごと / タイトルごと。アイコンは同じで、違いはツールチップで示す
        const app = this._appNameOf(window);
        const title = window.get_title() ?? '';
        buttons.add_child(this._buildSaveButton(window, null, {
            unit: 'アプリ名',
            target: app,
        }, onDone, canFocus));
        buttons.add_child(this._buildSaveButton(window, title, {
            unit: 'タイトル名',
            target: title,
        }, onDone, canFocus));

        const offBtn = new St.Button({
            width: SWATCH_SIZE,
            height: SWATCH_SIZE,
            can_focus: canFocus,
            track_hover: true,
            accessible_name: '色を消す',
            style: `border-radius: ${SWATCH_SIZE / 2}px; border: 2px solid #888;`,
            child: new St.Icon({icon_name: 'edit-clear-symbolic', icon_size: 12}),
        });
        offBtn.connect('clicked', () => {
            this._markManual(window);
            this._removeTag(window);
            onDone();
        });
        this._addSwatchTip(offBtn, '色を消す', {beside: true});
        buttons.add_child(offBtn);

        const grid = new St.BoxLayout({style: `spacing: ${SWATCH_BUTTONS_GAP}px;`});
        grid.add_child(rows);
        grid.add_child(buttons);
        return grid;
    }

    // 保存ボタンを作る。押すと、窓の今の色を rules.json に保存する (色の無い窓なら保存を消す)。
    // title が null ならアプリごと、文字列ならそのタイトルだけ。色とタイトルは、メニューを出している間に
    // 変わることがある (タイトルに追従するため) ので、作った時のものを保存する。
    // 保存済みなら、その色で塗って示す。保存する色も消す保存も無ければ薄くし、押しても何もしない
    // (reactive のままにするのは、ツールチップを出すため)
    _buildSaveButton(window, title, {unit, target}, onDone, canFocus) {
        const key = this._savedRuleKey(window, title);
        const saved = key ? this._savedColor(key) : null;
        const tag = this._tags.get(window);
        const color = tag ? {name: tag.name, hex: tag.hex} : null;
        const canSave = !!key && (!!color || !!saved);

        const shortTarget = ellipsize(target, SAVE_TIP_TARGET_MAX);
        let tip;
        if (!key)
            tip = `${unit}で保存 (この窓では使えません)`;
        else if (color)
            tip = `${unit}で保存: ${shortTarget}`;
        else if (saved)
            tip = `${unit}の保存を消す: ${shortTarget}`;
        else
            tip = `${unit}で保存 (先に色を選ぶ)`;

        const icon = new St.Icon({icon_name: 'text-x-generic-symbolic', icon_size: 12});
        if (saved)
            icon.set_style(`color: ${this._textHexFor(saved.hex)};`);
        const btn = new St.Button({
            width: SWATCH_SIZE,
            height: SWATCH_SIZE,
            can_focus: canFocus && canSave,
            track_hover: true,
            opacity: canSave ? 255 : 80,
            accessible_name: tip,
            style: `border-radius: ${SWATCH_SIZE / 2}px; ` +
                   (saved ? `background-color: ${saved.hex}; border: 2px solid transparent;`
                       : 'border: 2px solid #888;'),
            child: icon,
        });
        if (canSave) {
            btn.connect('clicked', () => {
                this._saveColor(window, title, color);
                onDone();
            });
        }
        this._addSwatchTip(btn, tip, {beside: true});
        return btn;
    }

    // ---- swatch tooltip ----

    // スウォッチにマウスを乗せている間、説明 (色なら英語名と HEX) を出す。St にツールチップは無いので、
    // Dash のアイコン名と同じ見た目 (dash-label) のラベルを自前で置く。
    // beside: true なら上ではなく右横に出す (縦に並んだボタンで、1 つ上のボタンを隠さないため)
    _addSwatchTip(btn, text, {beside = false} = {}) {
        const hide = () => {
            if (this._swatchTip?.btn === btn)
                this._hideSwatchTip();
        };
        btn.connect('notify::hover', () => {
            if (btn.hover)
                this._showSwatchTip(btn, text, beside);
            else
                hide();
        });
        // 乗せたままメニューが閉じたとき
        btn.connect('notify::mapped', hide);
        btn.connect('destroy', hide);
    }

    // スウォッチのすぐ上に中央をそろえて出す。画面の上に入らなければ下に出し、左右は画面内に寄せる。
    // beside なら右横に出す。画面の右に入らなければ左横に出し、上下は画面内に寄せる
    _showSwatchTip(btn, text, beside) {
        this._hideSwatchTip();
        const monitor = Main.layoutManager.findMonitorForActor(btn);
        if (!this._tags || !btn.mapped || !monitor)
            return;
        const label = new St.Label({style_class: 'dash-label', text});
        Main.uiGroup.add_child(label);   // 最後に足すので、メニューより手前になる
        this._swatchTip = {btn, label};

        const [x, y] = btn.get_transformed_position();
        const [w, h] = btn.get_transformed_size();
        const [, width] = label.get_preferred_width(-1);
        const [, height] = label.get_preferred_height(width);
        const gap = 4;
        const maxX = monitor.x + monitor.width - width;
        const maxY = monitor.y + monitor.height - height;
        let tipX, tipY;
        if (beside) {
            const right = x + w + gap;
            tipX = right <= maxX ? right : x - gap - width;
            tipY = Math.max(monitor.y, Math.min(y + (h - height) / 2, maxY));
        } else {
            const above = y - gap - height;
            tipX = Math.max(monitor.x, Math.min(x + (w - width) / 2, maxX));
            tipY = above >= monitor.y ? above : y + h + gap;
        }
        label.set_position(Math.round(tipX), Math.round(tipY));
    }

    _hideSwatchTip() {
        this._swatchTip?.label.destroy();
        this._swatchTip = null;
    }

    // ---- save color (保存ボタン) ----

    _appNameOf(win) {
        return Shell.WindowTracker.get_default().get_window_app(win)?.get_name() ||
               win.get_wm_class() || '';
    }

    // 窓の色を保存するルールの {exe, title}。title が null ならアプリごと (WM_CLASS)、文字列なら
    // そのタイトルだけ。WM_CLASS やタイトルが空の窓は保存できないので null
    _savedRuleKey(win, title) {
        const wmClass = win.get_wm_class() ?? '';
        if (wmClass === '' || title === '')
            return null;
        return {exe: exactPattern(wmClass), title: title === null ? null : exactPattern(title)};
    }

    // key のルールで保存してある色 {name, hex} (読み込み済みのルールから探す)。無ければ null
    _savedColor(key) {
        const rule = this._rules.find(r =>
            r.color && r.exeSrc === key.exe && r.titleSrc === (key.title ?? ''));
        return rule ? this._resolveColor(rule.color) : null;
    }

    // 色 hex の上に載せるアイコンの色 (プリセットの textHex。無ければ明るさで白か黒)
    _textHexFor(hex) {
        const textHex = this._presets.find(p => p.hex === hex)?.textHex ?? '';
        if (HEX_RE.test(textHex))
            return textHex;
        const n = parseInt(hex.slice(1), 16);
        const luma = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 0xff) + 0.114 * (n & 0xff);
        return luma > 150 ? '#000000' : '#FFFFFF';
    }

    // 窓 win の色 color ({name, hex}) を、自動ルールとしてユーザー設定の rules.json に保存する
    // (title が null ならアプリごと、文字列ならそのタイトルだけ)。color が null なら、保存してある
    // ルールを消す。書いたらすぐ読み込み直すので、手動で色を決めていない他の窓にも反映される。
    // 結果は通知で知らせる
    _saveColor(win, title, color) {
        const key = this._savedRuleKey(win, title);
        if (!key)
            return;
        const userPath = this._configCandidates('rules.json')[0];
        let changed;
        try {
            const data = this._readRulesForEdit(userPath);
            // 同じ窓に一致する色ルールか (editSavedRule の competes)。アプリごとの保存では title を持つ
            // ルールを数えない (「本番は赤」やタイトルごとの保存を、アプリの色より優先するため)
            const ctx = {title: title ?? '', wmClass: win.get_wm_class() ?? '', exe: null};
            const competes = r => {
                if (r === null || typeof r !== 'object' || !ruleStr(r.color))
                    return false;
                const [t, exe] = [ruleStr(r.title), ruleStr(r.exe)];
                if ((!t && !exe) || (t && title === null))
                    return false;
                try {
                    return this._ruleMatches({
                        title: t ? new RegExp(t, 'i') : null,
                        exe: exe ? new RegExp(exe, 'i') : null,
                    }, win, ctx);
                } catch {
                    return false;   // 不正な正規表現のルールは、読み込みでも無視される
                }
            };
            changed = editSavedRule(data.rules, key, color ? color.name ?? color.hex : null, competes);
            if (changed) {
                GLib.mkdir_with_parents(GLib.path_get_dirname(userPath), 0o755);
                // 既定のフラグなら、シンボリックリンクはリンク先を書き換える (リンクは残る)
                Gio.File.new_for_path(userPath).replace_contents(
                    new TextEncoder().encode(`${JSON.stringify(data, null, 2)}\n`),
                    null, false, Gio.FileCreateFlags.NONE, null);
            }
        } catch (e) {
            console.error(e, 'wincolor: failed to save color');
            Main.notify('wincolor', `保存できませんでした (${userPath}): ${e.message}`);
            return;
        }
        if (changed)
            this.Reload();

        // この窓の色がルールどおりになったら、以後はルールに任せる (タイトルが変われば色も変わる)。
        // 違うとき (上に別のルールがある、保存を消しても別のルールが残っている) は、今の色を保つ
        const now = this._ruleColorFor(win, win.get_title() ?? '');
        if (now?.hex === this._tags.get(win)?.hex)
            this._unmarkManual(win);

        const label = c => {
            const p = this._presets.find(q => q.hex === c.hex);
            return p ? `${p.label} (${p.name})` : c.hex;
        };
        const app = this._appNameOf(win);
        const what = title === null ? `「${app}」` : `「${title}」(${app}) `;
        // 保存した色と、ルール全体がこの窓に付ける色が違えば、それも知らせる
        const effective = title === null ? now : this._ruleColorFor(win, title);
        let body;
        if (color) {
            body = `${what}を ${label(color)} で開くように保存しました`;
            if (effective && effective.hex !== color.hex)
                body += `\n今のタイトルの窓には、上にあるルールの ${label(effective)} が付きます`;
        } else {
            body = `${what}の色の保存を消しました`;
            if (effective)
                body += `\nほかのルールが残っているので、${label(effective)} で開きます`;
        }
        Main.notify('wincolor', body);
    }

    // ユーザー設定の rules.json を、書き換えるために読む。まだ無ければ、いま読み込んでいる
    // ルール (拡張に同梱・リポジトリのもの) を引き継ぐ。ユーザー設定が JSON として読めない間は
    // 例外にして、上書きで手書きの内容を消さない
    _readRulesForEdit(userPath) {
        const file = Gio.File.new_for_path(userPath);
        let data;
        if (file.query_exists(null)) {
            const [, bytes] = file.load_contents(null);
            data = JSON.parse(new TextDecoder().decode(bytes));
        } else {
            data = this._readFirstJson('rules.json')?.data ?? {};
        }
        if (data === null || typeof data !== 'object' || Array.isArray(data) ||
            (data.rules !== undefined && !Array.isArray(data.rules)))
            throw new Error('rules.json は {"rules": [...]} の形で書いてください');
        data.rules ??= [];
        return data;
    }

    // ---- dock / dash app menu ----

    // アプリアイコンの右クリックメニュー (ubuntu-dock の DockAppIconMenu、GNOME 標準の AppMenu)
    // を開く直前に呼ばれる。「終了」の上に色タグ欄を足す。
    //   窓が 1 つ   … スウォッチ行をそのまま並べる
    //   窓が複数    … 窓タイトルごとの折りたたみ項目 (現在色ドット付き)。開くとスウォッチ行
    _prepareAppMenu(menu) {
        // 前回足した欄を外す (Dock は開くたびに作り直すが、標準 AppMenu は作り直さない)
        menu._wincolorSection?.destroy();
        if (!this._tags || !menu.actor?.has_style_class_name?.('app-menu'))
            return;
        const app = menu.sourceActor?.app ?? menu._app;
        if (!app?.get_windows)
            return;
        // Dock はモニタ/ワークスペースの絞り込み設定を反映した窓一覧を持つので、あればそれに合わせる
        const all = menu.sourceActor?.getInterestingWindows?.() ?? app.get_windows();
        const windows = all.filter(w => w && !w.is_skip_taskbar());
        if (windows.length === 0)
            return;

        const done = () => menu.close(BoxPointer.PopupAnimation.FULL);
        const section = new PopupMenu.PopupMenuSection();
        section.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('wincolor'));
        if (windows.length === 1) {
            section.addMenuItem(this._buildSwatchItem(windows[0], done));
        } else {
            for (const win of windows)
                section.addMenuItem(this._buildWindowColorSubmenu(win, app, done));
        }

        // 「終了」とその直前の区切り線の上に入れる。見つからなければ末尾
        const items = menu._getMenuItems();
        let pos = items.indexOf(menu._quitMenuItem ?? menu._quitItem);
        if (pos > 0 && items[pos - 1] instanceof PopupMenu.PopupSeparatorMenuItem)
            pos--;
        menu.addMenuItem(section, pos >= 0 ? pos : undefined);

        menu._wincolorSection = section;
        this._appMenuSections.add(section);
        section.connect('destroy', () => {
            this._appMenuSections?.delete(section);
            if (menu._wincolorSection === section)
                menu._wincolorSection = null;
        });
    }

    // 窓 1 つ分の折りたたみ項目: 「● 窓タイトル ▸」、開くとその窓用のスウォッチ行
    _buildWindowColorSubmenu(win, app, onDone) {
        const title = ellipsize(win.get_title() || app.get_name() || '?', APP_MENU_TITLE_MAX);

        const sub = new PopupMenu.PopupSubMenuMenuItem(title, false);
        const hex = this._tags.get(win)?.hex;
        sub.insert_child_at_index(new St.Widget({
            width: APP_MENU_DOT_SIZE,
            height: APP_MENU_DOT_SIZE,
            y_align: Clutter.ActorAlign.CENTER,
            style: `border-radius: ${APP_MENU_DOT_SIZE / 2}px; ` +
                   (hex ? `background-color: ${hex};` : 'border: 1px solid #888;'),
        }), 0);
        sub.menu.addMenuItem(this._buildSwatchItem(win, onDone));

        // メニューを開いている間に窓が閉じたら項目も消す
        const id = win.connect('unmanaged', () => sub.destroy());
        sub.connect('destroy', () => win.disconnect(id));
        return sub;
    }

    // ---- CSD titlebar menu (Chrome 等) ----

    // Chrome などの CSD 窓は、タイトルバー (タブ列) の右クリックでアプリ自前のメニューを出す。
    // そのメニューは他プロセスが描くので項目は足せない。そこで、タイトルバー帯で開いた
    // メニュー窓 (xdg_popup) を検知し、すぐ下 (上向きに開いたときは上、入らなければ横) に
    // 色パレットを添える。
    //   - フォーカス済みの Wayland 窓へのクリックは拡張から見えない (Clutter のイベントフィルタにも
    //     来ない。実測) ため、「ポインタが縁の上にある状態で開いたメニュー窓」を右クリックで開いたと
    //     みなす。ボタンに揃えて開くメニューやホバーカードはポインタから離れているので除外される
    //   - パレットは Shell の UI なので、Chrome のメニューを開いたまま押せる (実測)
    //   - 色を選んだら Escape を送って Chrome のメニューを閉じる。メニュー窓に
    //     MetaWindow.delete() を呼ぶと GNOME Shell 50.1 が落ちる (実測) ので使わない
    _startCsdMenuWatch() {
        this._csdPalette = null;   // {actor, popup, ids: [[obj, id], ...]}
        this._csdWindowCreatedId = global.display.connect('window-created',
            (_display, win) => {
                try {
                    this._onMenuWindowCreated(win);
                } catch (e) {
                    console.error(e, 'wincolor: failed to watch app menu window');
                }
            });
    }

    _stopCsdMenuWatch() {
        if (this._csdWindowCreatedId) {
            global.display.disconnect(this._csdWindowCreatedId);
            this._csdWindowCreatedId = null;
        }
        this._closeCsdPalette();
        this._virtualKeyboard = null;
    }

    _onMenuWindowCreated(popup) {
        if (Main.sessionMode.isLocked)
            return;
        const type = popup.get_window_type();
        if (type !== Meta.WindowType.DROPDOWN_MENU && type !== Meta.WindowType.POPUP_MENU)
            return;
        const parent = popup.get_transient_for();
        if (!parent || parent.decorated || parent.is_skip_taskbar() ||
            parent.get_window_type() !== Meta.WindowType.NORMAL)
            return;

        // 開いた瞬間のポインタがタイトルバー帯の中にあるか
        const [px, py] = global.get_pointer();
        const frame = parent.get_frame_rect();
        if (px < frame.x || px >= frame.x + frame.width ||
            py < frame.y || py >= frame.y + CSD_TITLEBAR_BAND)
            return;

        // xdg_popup は 0x0 で現れ、configure 後に位置と大きさが決まる
        const ids = [];
        const stop = () => {
            for (const id of ids.splice(0))
                popup.disconnect(id);
        };
        // 右クリックのメニューはポインタ位置を起点に開き、画面端では反転するか画面内へずらされる。
        // どの場合もポインタはメニュー窓の縁の上に残るので、それで判定する
        const check = () => {
            const r = popup.get_frame_rect();
            if (r.width <= 0 || r.height <= 0)
                return;
            stop();
            const s = POPUP_POINTER_SLOP;
            const near = (a, b) => Math.abs(a - b) <= s;
            const inX = px >= r.x - s && px <= r.x + r.width + s;
            const inY = py >= r.y - s && py <= r.y + r.height + s;
            const onEdge = (inY && (near(r.x, px) || near(r.x + r.width, px))) ||
                           (inX && (near(r.y, py) || near(r.y + r.height, py)));
            if (onEdge) {
                const openedUp = near(r.y + r.height, py) && !near(r.y, py);
                this._openCsdPalette(popup, parent, r, openedUp);
            }
        };
        ids.push(popup.connect('size-changed', check));
        ids.push(popup.connect('position-changed', check));
        ids.push(popup.connect('unmanaged', stop));
        check();
    }

    // メニュー窓 popup (矩形 r) の脇に、parent 用の色パレットを出す。
    // openedUp: メニューがポインタから上向きに開いた (パレットも上側に置き、クリック位置を隠さない)
    _openCsdPalette(popup, parent, r, openedUp) {
        this._closeCsdPalette();

        // 見た目は Shell のポップアップメニューに合わせる (文字色は popup-menu、背景と角丸は -content)
        const actor = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'popup-menu popup-menu-content',
            style: `padding: ${CSD_PALETTE_PADDING}px; spacing: 8px;`,
            reactive: true,
        });
        actor.add_child(new St.Label({
            text: 'wincolor',
            style: 'font-size: 0.9em; font-weight: bold;',
        }));
        actor.add_child(this._buildSwatchGrid(parent, () => this._finishCsdPalette(),
            {canFocus: false}));

        Main.uiGroup.add_child(actor);
        Main.uiGroup.set_child_above_sibling(actor, null);

        // 置き場所: メニュー窓の下 (上向きに開いたときは上) → 反対側 → 右 → 左。
        // 作業領域からはみ出さないよう寄せる
        const [, natW] = actor.get_preferred_width(-1);
        const width = Math.max(natW, r.width);
        const [, natH] = actor.get_preferred_height(width);
        actor.set_size(width, natH);
        const monitor = popup.get_monitor() >= 0 ? popup.get_monitor() : parent.get_monitor();
        const area = Main.layoutManager.getWorkAreaForMonitor(monitor);
        const below = r.y + r.height + CSD_PALETTE_GAP;
        const above = r.y - natH - CSD_PALETTE_GAP;
        let x = r.x;
        let y = (openedUp ? [above, below] : [below, above])
            .find(cy => cy >= area.y && cy + natH <= area.y + area.height);
        if (y === undefined) {
            y = r.y;
            x = r.x + r.width + CSD_PALETTE_GAP;
            if (x + width > area.x + area.width)
                x = r.x - width - CSD_PALETTE_GAP;
        }
        x = Math.max(area.x, Math.min(x, area.x + area.width - width));
        y = Math.max(area.y, Math.min(y, area.y + area.height - natH));
        actor.set_position(Math.round(x), Math.round(y));

        // メニューが閉じた・窓が閉じたらパレットも消す
        const close = () => this._closeCsdPalette();
        this._csdPalette = {
            actor, popup,
            ids: [
                [popup, popup.connect('unmanaged', close)],
                [parent, parent.connect('unmanaged', close)],
            ],
        };
    }

    // パレットで色を選んだあと: パレットを消し、まだ開いている Chrome のメニューを Escape で閉じる
    _finishCsdPalette() {
        const popup = this._csdPalette?.popup;
        this._closeCsdPalette();
        if (!popup || !global.get_window_actors().some(a => a.meta_window === popup))
            return;
        if (!this._virtualKeyboard) {
            const seat = Clutter.get_default_backend().get_default_seat();
            this._virtualKeyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        }
        const t = GLib.get_monotonic_time();
        this._virtualKeyboard.notify_keyval(t, Clutter.KEY_Escape, Clutter.KeyState.PRESSED);
        this._virtualKeyboard.notify_keyval(t + 1, Clutter.KEY_Escape, Clutter.KeyState.RELEASED);
    }

    _closeCsdPalette() {
        const p = this._csdPalette;
        if (!p)
            return;
        this._csdPalette = null;
        for (const [obj, id] of p.ids)
            obj.disconnect(id);
        // スウォッチの clicked の最中に呼ばれることがあるので、隠すだけにして破棄は後に回す
        p.actor.hide();
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            p.actor.destroy();
            return GLib.SOURCE_REMOVE;
        });
    }

    // Alt+Tab の一覧項目に色を反映する。項目ウィジェットの種類ごとに対応する窓を割り出し、
    // 単色なら枠、1 アプリに複数色の窓があるなら色ドットを足す
    //   altTab.WindowIcon      … ウィンドウ切り替え (Alt+` など) → item.window
    //   altTab.AppIcon         … アプリ切り替え (既定の Alt+Tab) → item.cachedWindows
    //   altTab.ThumbnailSwitcher … アプリ配下の窓サムネイル → list._windows[i]
    _decorateSwitcherItem(list, item) {
        if (!this._tags || !item)
            return;

        let windows = null;
        if (item.window)
            windows = [item.window];
        else if (item.cachedWindows)
            windows = item.cachedWindows;
        else if (list._windows && list._thumbnailBins)
            windows = [list._windows[list._items.length - 1]];

        const hexes = [];
        for (const win of windows ?? []) {
            const hex = win ? this._tags.get(win)?.hex : null;
            if (hex && !hexes.includes(hex))
                hexes.push(hex);
        }
        if (hexes.length === 0)
            return;

        if (hexes.length === 1) {
            item.set_style(
                `border: ${SWITCHER_BORDER_WIDTH}px solid ${hexes[0]}; ` +
                `border-radius: ${SWITCHER_RADIUS}px; padding: 2px;`);
            return;
        }

        const dots = new St.BoxLayout({
            style: 'spacing: 3px;',
            x_align: Clutter.ActorAlign.CENTER,
        });
        for (const hex of hexes) {
            dots.add_child(new St.Widget({
                width: SWITCHER_DOT_SIZE,
                height: SWITCHER_DOT_SIZE,
                style: `background-color: ${hex}; ` +
                       `border-radius: ${SWITCHER_DOT_SIZE / 2}px;`,
            }));
        }
        item.add_child(dots);
    }

    // オーバービューのウィンドウプレビューに色枠を重ねる。
    // 枠は WindowPreview の子として window_container の割り当てに追従させる
    // (window_container はオーバービューの出入りで拡大縮小するので、倍率も束縛する)
    _decorateWindowPreview(preview) {
        if (!this._previews)
            return;
        this._previews.add(preview);
        preview.connect('destroy', () => this._previews?.delete(preview));
        this._syncPreview(preview);
    }

    _syncPreview(preview) {
        const hex = this._tags?.get(preview.metaWindow)?.hex;
        if (!hex) {
            preview._wincolorBorder?.destroy();
            preview._wincolorBorder = null;
            return;
        }

        if (!preview._wincolorBorder) {
            const container = preview.window_container;
            const border = new St.Widget({reactive: false});
            border.set_pivot_point(0.5, 0.5);   // container と同じ拡大中心
            border.add_constraint(new Clutter.BindConstraint({
                source: container,
                coordinate: Clutter.BindCoordinate.ALL,
            }));
            container.bind_property('scale-x', border, 'scale-x',
                GObject.BindingFlags.SYNC_CREATE);
            container.bind_property('scale-y', border, 'scale-y',
                GObject.BindingFlags.SYNC_CREATE);
            preview.insert_child_above(border, container);
            preview._wincolorBorder = border;
        }

        preview._wincolorBorder.set_style(
            `border: ${PREVIEW_BORDER_WIDTH}px solid ${hex}; ` +
            `border-radius: ${PREVIEW_RADIUS}px;`);
    }

    // 表示中のプレビュー (オーバービューを開いている間だけ存在する) を色の変更に追従させる
    _syncPreviewsFor(win) {
        if (!this._previews)
            return;
        for (const preview of this._previews) {
            if (preview.metaWindow === win)
                this._syncPreview(preview);
        }
    }

    // ワークスペースサムネイル (オーバービュー上部) の小さなウィンドウに色枠を重ねる
    _decorateWorkspaceClone(clone) {
        if (!this._wsClones)
            return;
        this._wsClones.add(clone);
        clone.connect('destroy', () => this._wsClones?.delete(clone));
        this._syncWorkspaceClone(clone);
    }

    // scale 省略時は前回 setScale で渡された縮小率を使う (色だけ変わったとき)
    _syncWorkspaceClone(clone, scale) {
        if (scale > 0)
            clone._wincolorScale = scale;

        const hex = this._tags?.get(clone.metaWindow)?.hex;
        if (!hex) {
            clone._wincolorBorder?.destroy();
            clone._wincolorBorder = null;
            return;
        }

        if (!clone._wincolorBorder) {
            const border = new St.Widget({reactive: false});
            clone.add_child(border);
            clone._wincolorBorder = border;
        }

        // クローンの原点はウィンドウアクタ (影を含む) の原点なので、枠はフレーム矩形に合わせる
        const actor = clone.realWindow;
        const rect = clone.metaWindow.get_frame_rect();
        clone._wincolorBorder.set_position(rect.x - actor.x, rect.y - actor.y);
        clone._wincolorBorder.set_size(rect.width, rect.height);

        const s = clone._wincolorScale > 0 ? clone._wincolorScale : 1;
        clone._wincolorBorder.set_style(
            `border: ${Math.max(1, Math.round(WS_THUMB_BORDER_PX / s))}px solid ${hex}; ` +
            `border-radius: ${Math.round(WS_THUMB_RADIUS_PX / s)}px;`);
    }

    _syncWorkspaceClonesFor(win) {
        if (!this._wsClones)
            return;
        for (const clone of this._wsClones) {
            if (clone.metaWindow === win)
                this._syncWorkspaceClone(clone);
        }
    }

    _openMenuForFocused() {
        const win = global.display.focus_window;
        if (!win || win.is_skip_taskbar())
            return;
        const mgr = Main.wm._windowMenuManager;
        if (!mgr)
            return;
        const frame = win.get_frame_rect();
        mgr.showWindowMenuForWindow(win, Meta.WindowMenuType.WM,
            {x: frame.x + 8, y: frame.y + 8, width: 1, height: 1});
    }

    // ---- internals ----

    // 無タグ → 先頭色 → … → 末尾色 → 無タグ (null) の順で循環
    _cycleColor(win, dir) {
        const presets = this._shownPresets();
        const cur = this._tags.get(win)?.hex;
        let idx = presets.findIndex(p => p.hex === cur) + dir; // 無タグ・一覧に無い色は -1 扱い
        if (idx < -1)
            idx = presets.length - 1;
        else if (idx >= presets.length)
            idx = -1;
        if (idx < 0)
            return null;
        const p = presets[idx];
        return {name: p.name, hex: p.hex};
    }

    _resolve(target) {
        if (target === 'focused')
            return global.display.focus_window;
        const id = Number(target);
        if (!Number.isFinite(id))
            return null;
        for (const actor of global.get_window_actors()) {
            if (actor.meta_window?.get_id() === id)
                return actor.meta_window;
        }
        return null;
    }

    // color: {name, hex}
    _addTag(win, color) {
        const existing = this._tags.get(win);
        if (existing) {
            existing.name = color.name;
            existing.hex = color.hex;
            this._applyStyle(existing);
            this._syncPreviewsFor(win);
            this._syncWorkspaceClonesFor(win);
            return;
        }

        const actor = win.get_compositor_private();
        if (!actor)
            return;

        const border = new St.Widget({reactive: false});
        const tint = new St.Widget({reactive: false, opacity: TINT_OPACITY});
        global.window_group.add_child(border);
        global.window_group.add_child(tint);

        const tag = {
            name: color.name, hex: color.hex, border, tint, actor, winIds: [], actorIds: [],
            radius: this._cornerRadius(win),   // 上端の角丸 (_applyStyle)
        };
        this._tags.set(win, tag);
        this._applyStyle(tag);

        const sync = () => this._sync(win);
        tag.winIds.push(win.connect('position-changed', sync));
        tag.winIds.push(win.connect('size-changed', sync));
        tag.winIds.push(win.connect('unmanaged', () => this._removeTag(win)));
        tag.actorIds.push(actor.connect('notify::visible', sync));
        // アクターが 'unmanaged' より先に破棄されることがある (破棄済みのアクターには触れない)
        tag.actorIds.push(actor.connect('destroy', () => {
            tag.actorIds = [];
            if (this._tags?.get(win) === tag)
                this._removeTag(win);
        }));

        sync();
        this._restackAll();
        this._syncPreviewsFor(win);
        this._syncWorkspaceClonesFor(win);
    }

    _removeTag(win) {
        const tag = this._tags.get(win);
        if (!tag)
            return;
        for (const id of tag.winIds)
            win.disconnect(id);
        for (const id of tag.actorIds)
            tag.actor.disconnect(id);
        tag.border.destroy();
        tag.tint.destroy();
        this._tags.delete(win);
        this._syncPreviewsFor(win);
        this._syncWorkspaceClonesFor(win);
    }

    // 角を丸めるのは上端だけ。下端は Chrome や GTK3 の窓が直角で、枠を丸めると窓の角が枠の外に
    // はみ出して見える (下端も丸い libadwaita の窓では、直角の枠の角が窓の外に少し出る)
    _applyStyle(tag) {
        const radius = tag.radius;
        tag.border.set_style(
            `border: ${BORDER_WIDTH}px solid ${tag.hex}; ` +
            `border-radius: ${radius}px ${radius}px 0 0;`);
        tag.tint.set_style(
            `background-color: ${tag.hex}; ` +
            `border-radius: ${radius}px ${radius}px 0 0;`);
    }

    _sync(win) {
        const tag = this._tags.get(win);
        if (!tag)
            return;
        const visible = tag.actor.visible;
        tag.border.visible = visible;
        tag.tint.visible = visible;
        if (!visible)
            return;
        const radius = this._cornerRadius(win);
        if (radius !== tag.radius) {
            tag.radius = radius;
            this._applyStyle(tag);
        }
        const frame = win.get_frame_rect();
        const r = this._borderRect(win, frame);
        tag.border.set_position(r.x, r.y);
        tag.border.set_size(r.width, r.height);
        tag.tint.set_position(r.x, r.y);
        tag.tint.set_size(r.width, Math.min(this._tintHeight(win, frame), r.height));
    }

    // 枠を重ねる矩形 (ステージ座標 = 論理ピクセル)。frame は win.get_frame_rect()。
    // 整数倍率ではフレーム矩形そのまま。端数倍率 (125% など) では、フレーム矩形を物理ピクセルに
    // 直すと端数が出て、アプリが実際に描く窓の端と 1〜2px ずれる (窓の右端・下端が枠の外に
    // はみ出して見えていた)。そこで物理ピクセルで計算し、端数は枠が広がる向きに丸めて、
    // 枠が必ず窓の端を覆うようにする。枠が窓の外に出ても 1px ほどで、影の上に乗るだけ
    // (根拠と実測は docs/spec.md)
    _borderRect(win, frame) {
        const monitor = win.get_monitor();
        const scale = monitor < 0 ? 1 : global.display.get_monitor_scale(monitor);
        if (Number.isInteger(scale))
            return frame;

        const mon = global.display.get_monitor_geometry(monitor);
        const roundf = v => Math.sign(v) * Math.round(Math.abs(v));   // C の roundf と同じ (0.5 は 0 から遠い側)
        const floor = v => Math.floor(v + PIXEL_EPSILON);
        const ceil = v => Math.ceil(v - PIXEL_EPSILON);
        let left, top, right, bottom;   // モニタ左上からの物理ピクセル

        if (win.get_client_type() === Meta.WindowClientType.WAYLAND) {
            // mutter はサーフェス (影を含むバッファ矩形) の左上を物理ピクセルに四捨五入して置き、
            // 大きさも四捨五入する。その中のどの画素から窓を描くかはアプリ次第 (Chrome はバッファを
            // 切り上げた大きさで作り、影の幅の丸めは倍率によって違う) なので、影の幅は切り捨て、
            // サーフェスの大きさは切り上げて見積もる。ただしサーフェスの外には出さない
            // (影の無い最大化した窓で、隣のモニタに枠が出ないように)
            const buffer = win.get_buffer_rect();
            const x0 = roundf((buffer.x - mon.x) * scale);
            const y0 = roundf((buffer.y - mon.y) * scale);
            const w = buffer.width * scale;
            const h = buffer.height * scale;
            const insetRight = buffer.x + buffer.width - frame.x - frame.width;
            const insetBottom = buffer.y + buffer.height - frame.y - frame.height;
            left = x0 + floor((frame.x - buffer.x) * scale);
            top = y0 + floor((frame.y - buffer.y) * scale);
            right = x0 + Math.min(roundf(w), ceil(w) - floor(insetRight * scale));
            bottom = y0 + Math.min(roundf(h), ceil(h) - floor(insetBottom * scale));
        } else {
            // X11 窓は物理ピクセルに合わせず拡大縮小して描かれる。端の画素は窓の外と混ざるので、
            // 少しでも窓が掛かる画素まで覆う
            left = floor((frame.x - mon.x) * scale);
            top = floor((frame.y - mon.y) * scale);
            right = ceil((frame.x + frame.width - mon.x) * scale);
            bottom = ceil((frame.y + frame.height - mon.y) * scale);
        }

        // 広げる向きに丸めた 1px が、モニタの端に合わせた窓で隣のモニタに出ないようにする。
        // 窓そのものがモニタをまたいでいる辺は、そのまま窓に合わせる
        if (frame.x >= mon.x)
            left = Math.max(left, 0);
        if (frame.y >= mon.y)
            top = Math.max(top, 0);
        if (frame.x + frame.width <= mon.x + mon.width)
            right = Math.min(right, Math.round(mon.width * scale));
        if (frame.y + frame.height <= mon.y + mon.height)
            bottom = Math.min(bottom, Math.round(mon.height * scale));
        return {
            x: mon.x + left / scale,
            y: mon.y + top / scale,
            width: (right - left) / scale,
            height: (bottom - top) / scale,
        };
    }

    // 色タイントの高さ (= タイトルバーの高さ)。frame は win.get_frame_rect()
    _tintHeight(win, frame) {
        // mutter が枠を描く窓 (SSD。X11 アプリなど) は、フレームとクライアント領域の差で正確に分かる
        if (win.decorated) {
            const h = win.get_client_content_rect().y - frame.y;
            if (h > 0)
                return h;
        }
        return this._chromeWindow(win)?.tintHeight ?? TINT_HEIGHT;
    }

    // 枠と色タイントの、上端の角丸。最大化・全画面の窓は四隅とも直角にする
    _cornerRadius(win) {
        if (win.is_maximized() || win.is_fullscreen())
            return 0;
        return this._chromeWindow(win)?.radius ?? CORNER_RADIUS;
    }

    // Chrome の窓なら CHROME_WINDOWS の該当行、違えば undefined
    _chromeWindow(win) {
        const wmClass = win.get_wm_class() ?? '';
        return CHROME_WINDOWS.find(e => e.re.test(wmClass));
    }

    _restackAll() {
        if (!this._tags)
            return;
        for (const tag of this._tags.values()) {
            if (tag.actor.get_parent() !== global.window_group)
                continue;
            global.window_group.set_child_above_sibling(tag.border, tag.actor);
            global.window_group.set_child_above_sibling(tag.tint, tag.border);
        }
    }
}
