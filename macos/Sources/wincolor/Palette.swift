import Foundation
import AppKit

/// 色プリセット (shared/colors.json と同じ形)
struct Preset: Codable {
    let name: String
    let label: String
    let hex: String
    let textHex: String?
    let group: String?   // 色系。メニューのサブメニュー名 (無ければサブメニューに入れない)
    var hidden: Bool? = nil   // true ならメニュー・一覧・順送りに出さない (名前では指定できる)
}

/// 解決済みの色。プリセット一致なら name が入る
struct ResolvedColor {
    let name: String?
    let hex: String   // "#RRGGBB" 大文字

    var description: String { name.map { "\($0) (\(hex))" } ?? hex }
    var display: String { name ?? hex }
    var nsColor: NSColor { NSColor(hex: hex) ?? .systemRed }
}

extension NSColor {
    convenience init?(hex: String) {
        var s = hex.trimmingCharacters(in: .whitespaces)
        if s.hasPrefix("#") { s.removeFirst() }
        guard s.count == 6, let v = UInt32(s, radix: 16) else { return nil }
        self.init(srgbRed: CGFloat((v >> 16) & 0xFF) / 255,
                  green: CGFloat((v >> 8) & 0xFF) / 255,
                  blue: CGFloat(v & 0xFF) / 255, alpha: 1)
    }
}

/// 組み込み既定パレット。colors.json が読めない場合のみ使用 (内容は shared/colors.json と同一に保つ)
let DEFAULT_PRESETS: [Preset] = [
    Preset(name: "lightred",    label: "薄赤",       hex: "#FCBBB8", textHex: "#000000", group: "赤系"),
    Preset(name: "salmon",      label: "鮭",         hex: "#FB9692", textHex: "#000000", group: "赤系", hidden: true),
    Preset(name: "coral",       label: "珊瑚",       hex: "#F96C6A", textHex: "#000000", group: "赤系"),
    Preset(name: "scarlet",     label: "緋",         hex: "#F03C43", textHex: "#000000", group: "赤系", hidden: true),
    Preset(name: "red",         label: "赤",         hex: "#D4202C", textHex: "#FFFFFF", group: "赤系"),
    Preset(name: "crimson",     label: "紅",         hex: "#B01821", textHex: "#FFFFFF", group: "赤系", hidden: true),
    Preset(name: "darkred",     label: "深紅",       hex: "#8D1116", textHex: "#FFFFFF", group: "赤系"),
    Preset(name: "maroon",      label: "海老茶",     hex: "#6C0A0C", textHex: "#FFFFFF", group: "赤系", hidden: true),
    Preset(name: "beige",       label: "砂",         hex: "#FDD39C", textHex: "#000000", group: "橙系", hidden: true),
    Preset(name: "peach",       label: "薄橙",       hex: "#FBB05F", textHex: "#000000", group: "橙系"),
    Preset(name: "apricot",     label: "杏",         hex: "#F58A26", textHex: "#000000", group: "橙系", hidden: true),
    Preset(name: "orange",      label: "橙",         hex: "#E06B1F", textHex: "#000000", group: "橙系"),
    Preset(name: "persimmon",   label: "柿",         hex: "#C15719", textHex: "#000000", group: "橙系", hidden: true),
    Preset(name: "rust",        label: "錆",         hex: "#9E4812", textHex: "#FFFFFF", group: "橙系"),
    Preset(name: "brown",       label: "茶",         hex: "#7A3B0C", textHex: "#FFFFFF", group: "橙系", hidden: true),
    Preset(name: "darkbrown",   label: "焦茶",       hex: "#592E07", textHex: "#FFFFFF", group: "橙系"),
    Preset(name: "lightyellow", label: "薄黄",       hex: "#FEF380", textHex: "#000000", group: "黄系", hidden: true),
    Preset(name: "yellow",      label: "黄",         hex: "#E9D934", textHex: "#000000", group: "黄系"),
    Preset(name: "gold",        label: "金",         hex: "#CFBE2C", textHex: "#000000", group: "黄系", hidden: true),
    Preset(name: "mustard",     label: "芥子",       hex: "#B5A525", textHex: "#000000", group: "黄系"),
    Preset(name: "ochre",       label: "黄土",       hex: "#9C8C1E", textHex: "#000000", group: "黄系", hidden: true),
    Preset(name: "khaki",       label: "カーキ",     hex: "#837417", textHex: "#FFFFFF", group: "黄系"),
    Preset(name: "olive",       label: "オリーブ",   hex: "#6A5D11", textHex: "#FFFFFF", group: "黄系", hidden: true),
    Preset(name: "darkolive",   label: "暗オリーブ", hex: "#53480A", textHex: "#FFFFFF", group: "黄系"),
    Preset(name: "mint",        label: "薄緑",       hex: "#B4F0B7", textHex: "#000000", group: "緑系"),
    Preset(name: "lime",        label: "黄緑",       hex: "#72E17E", textHex: "#000000", group: "緑系", hidden: true),
    Preset(name: "emerald",     label: "翠",         hex: "#46C95A", textHex: "#000000", group: "緑系"),
    Preset(name: "grass",       label: "草",         hex: "#25AF42", textHex: "#000000", group: "緑系", hidden: true),
    Preset(name: "green",       label: "緑",         hex: "#1E9336", textHex: "#000000", group: "緑系"),
    Preset(name: "moss",        label: "苔",         hex: "#16772A", textHex: "#FFFFFF", group: "緑系", hidden: true),
    Preset(name: "darkgreen",   label: "深緑",       hex: "#0F5D1F", textHex: "#FFFFFF", group: "緑系"),
    Preset(name: "forest",      label: "常盤",       hex: "#084415", textHex: "#FFFFFF", group: "緑系", hidden: true),
    Preset(name: "lightcyan",   label: "薄水",       hex: "#B4EEF0", textHex: "#000000", group: "水色系"),
    Preset(name: "aqua",        label: "青磁",       hex: "#5EDDE3", textHex: "#000000", group: "水色系", hidden: true),
    Preset(name: "cyan",        label: "水",         hex: "#3CC2C9", textHex: "#000000", group: "水色系"),
    Preset(name: "turquoise",   label: "浅葱",       hex: "#26A7AD", textHex: "#000000", group: "水色系", hidden: true),
    Preset(name: "teal",        label: "青緑",       hex: "#1E8C91", textHex: "#000000", group: "水色系"),
    Preset(name: "peacock",     label: "孔雀",       hex: "#167176", textHex: "#FFFFFF", group: "水色系", hidden: true),
    Preset(name: "darkteal",    label: "深青緑",     hex: "#0F585C", textHex: "#FFFFFF", group: "水色系"),
    Preset(name: "deepsea",     label: "深海",       hex: "#084043", textHex: "#FFFFFF", group: "水色系", hidden: true),
    Preset(name: "lightblue",   label: "薄青",       hex: "#B0D5FC", textHex: "#000000", group: "青系", hidden: true),
    Preset(name: "sky",         label: "空",         hex: "#85BDFA", textHex: "#000000", group: "青系"),
    Preset(name: "azure",       label: "瑠璃",       hex: "#59A3F9", textHex: "#000000", group: "青系", hidden: true),
    Preset(name: "blue",        label: "青",         hex: "#2487F7", textHex: "#000000", group: "青系"),
    Preset(name: "cobalt",      label: "群青",       hex: "#176ED9", textHex: "#FFFFFF", group: "青系", hidden: true),
    Preset(name: "indigo",      label: "藍",         hex: "#1056B8", textHex: "#FFFFFF", group: "青系"),
    Preset(name: "navy",        label: "紺",         hex: "#094097", textHex: "#FFFFFF", group: "青系", hidden: true),
    Preset(name: "midnight",    label: "濃紺",       hex: "#042A78", textHex: "#FFFFFF", group: "青系"),
    Preset(name: "lavender",    label: "薄紫",       hex: "#DAC6FC", textHex: "#000000", group: "紫系", hidden: true),
    Preset(name: "wisteria",    label: "藤",         hex: "#C7A5FA", textHex: "#000000", group: "紫系"),
    Preset(name: "amethyst",    label: "紫水晶",     hex: "#B483F9", textHex: "#000000", group: "紫系", hidden: true),
    Preset(name: "iris",        label: "菖蒲",       hex: "#A25CF5", textHex: "#000000", group: "紫系"),
    Preset(name: "violet",      label: "菫",         hex: "#8A43DB", textHex: "#FFFFFF", group: "紫系", hidden: true),
    Preset(name: "purple",      label: "紫",         hex: "#7426C1", textHex: "#FFFFFF", group: "紫系"),
    Preset(name: "eggplant",    label: "茄子",       hex: "#5B129D", textHex: "#FFFFFF", group: "紫系", hidden: true),
    Preset(name: "darkpurple",  label: "深紫",       hex: "#420A75", textHex: "#FFFFFF", group: "紫系"),
    Preset(name: "sakura",      label: "桜",         hex: "#FCC0DB", textHex: "#000000", group: "桃色系", hidden: true),
    Preset(name: "lightpink",   label: "薄桃",       hex: "#FB98C7", textHex: "#000000", group: "桃色系"),
    Preset(name: "rose",        label: "薔薇",       hex: "#FA67B4", textHex: "#000000", group: "桃色系", hidden: true),
    Preset(name: "pink",        label: "桃",         hex: "#E93C9E", textHex: "#000000", group: "桃色系"),
    Preset(name: "fuchsia",     label: "つつじ",     hex: "#CC1F86", textHex: "#FFFFFF", group: "桃色系", hidden: true),
    Preset(name: "magenta",     label: "紅紫",       hex: "#A9186D", textHex: "#FFFFFF", group: "桃色系"),
    Preset(name: "raspberry",   label: "木苺",       hex: "#861055", textHex: "#FFFFFF", group: "桃色系", hidden: true),
    Preset(name: "wine",        label: "葡萄",       hex: "#65093F", textHex: "#FFFFFF", group: "桃色系"),
    Preset(name: "silver",      label: "銀",         hex: "#DCDEE1", textHex: "#000000", group: "灰系"),
    Preset(name: "lightgray",   label: "薄灰",       hex: "#B4B6B8", textHex: "#000000", group: "灰系", hidden: true),
    Preset(name: "gray",        label: "灰",         hex: "#8D8F91", textHex: "#000000", group: "灰系"),
    Preset(name: "slate",       label: "青灰",       hex: "#686A6C", textHex: "#FFFFFF", group: "灰系"),
    Preset(name: "darkgray",    label: "暗灰",       hex: "#454749", textHex: "#FFFFFF", group: "灰系", hidden: true),
    Preset(name: "black",       label: "黒",         hex: "#252728", textHex: "#FFFFFF", group: "灰系"),
]

private let hexPattern = try! NSRegularExpression(pattern: "^#[0-9a-fA-F]{6}$")
func isHexColor(_ s: String) -> Bool {
    hexPattern.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) != nil
}

/// 設定ファイルの探索順 (colors.json / rules.json 共通):
///   1. ~/.config/wincolor/<name>        (ユーザー設定。install.sh が rules.json の雛形を置く)
///   2. ~/.local/share/wincolor/<name>   (install.sh が colors.json を置く。upgrade で上書き)
///   3. 実行ファイルと同じディレクトリ    (zip を展開してそのまま使う場合)
///   4. 実行ファイル/../shared/<name>     (リポジトリ構成: macos/.build/release/wincolor → ../../../shared は遠いので
///      exe/../shared と exe/../../../../shared の両方を見る)
func configCandidates(_ name: String) -> [URL] {
    let home = FileManager.default.homeDirectoryForCurrentUser
    let exe = URL(fileURLWithPath: CommandLine.arguments[0]).resolvingSymlinksInPath().deletingLastPathComponent()
    return [
        home.appendingPathComponent(".config/wincolor/\(name)"),
        home.appendingPathComponent(".local/share/wincolor/\(name)"),
        exe.appendingPathComponent(name),
        exe.appendingPathComponent("../shared/\(name)").standardized,
        exe.appendingPathComponent("../../../../shared/\(name)").standardized,
    ]
}

/// 探索順に JSON を読み、最初に読めたものを返す
func readFirstJSON<T: Decodable>(_ name: String, as type: T.Type) -> (URL, T)? {
    for url in configCandidates(name) {
        guard FileManager.default.fileExists(atPath: url.path) else { continue }
        do {
            let data = try Data(contentsOf: url)
            return (url, try JSONDecoder().decode(T.self, from: data))
        } catch {
            logMsg("failed to load \(url.path): \(error.localizedDescription)")
        }
    }
    return nil
}

struct ColorsFile: Decodable { let presets: [Preset] }

final class Palette {
    private(set) var presets: [Preset] = DEFAULT_PRESETS
    private(set) var sourcePath: String? = nil
    /// メニュー・一覧・順送りに出すプリセット (hidden を除く)
    var shownPresets: [Preset] { presets.filter { $0.hidden != true } }

    init() { reload() }

    func reload() {
        if let found = readFirstJSON("colors.json", as: ColorsFile.self) {
            let (url, file) = found
            let valid = file.presets.filter { !$0.name.isEmpty && isHexColor($0.hex) }
                .map { Preset(name: $0.name, label: $0.label, hex: $0.hex.uppercased(), textHex: $0.textHex, group: $0.group, hidden: $0.hidden) }
            if !valid.isEmpty {
                presets = valid
                sourcePath = url.path
                return
            }
            logMsg("\(url.path): no valid presets, using built-in defaults")
        }
        presets = DEFAULT_PRESETS
        sourcePath = nil
    }

    /// プリセット名 (大文字小文字無視) / ラベル / #RRGGBB を解決。解決できなければ nil
    func resolve(_ spec: String) -> ResolvedColor? {
        let s = spec.trimmingCharacters(in: .whitespaces)
        if let p = presets.first(where: { $0.name.lowercased() == s.lowercased() || $0.label == s }) {
            return ResolvedColor(name: p.name, hex: p.hex)
        }
        guard isHexColor(s) else { return nil }
        let hex = s.uppercased()
        if let p = presets.first(where: { $0.hex == hex }) {
            return ResolvedColor(name: p.name, hex: p.hex)
        }
        return ResolvedColor(name: nil, hex: hex)
    }

    /// 無タグ → 先頭色 → … → 末尾色 → 無タグ (nil) の順で循環
    func cycle(from currentHex: String?, direction: Int) -> ResolvedColor? {
        let shown = shownPresets
        var idx = (shown.firstIndex(where: { $0.hex == currentHex }) ?? -1) + direction
        if idx < -1 { idx = shown.count - 1 } else if idx >= shown.count { idx = -1 }
        guard idx >= 0 else { return nil }
        return ResolvedColor(name: shown[idx].name, hex: shown[idx].hex)
    }

    var listing: String {
        (["# source: \(sourcePath ?? "built-in defaults")"] + shownPresets.map { "\($0.name)\t\($0.label)\t\($0.hex)" })
            .joined(separator: "\n")
    }
}

func logMsg(_ msg: String) {
    FileHandle.standardError.write("[wincolor] \(msg)\n".data(using: .utf8)!)
}
