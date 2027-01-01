import AppIntents
import SwiftUI
import WidgetKit

// The widget the in-app builder makes. One generic widget draws whichever
// saved layout the person picks in Edit Widget. The layout list is written by
// `useCustomWidgetLayoutSync` (app root) and the numbers by `useWidgetSync`
// (Dashboard), both as JSON strings in the app group (`customWidgetLayouts`,
// `customWidgetData`); their shape is the
// `WidgetLayout` / `WidgetDataSnapshot` contract in shared/src/utils/widgetLayout.ts.
//
// Everything here reads leniently: an unknown metric, style or family from a
// newer app is skipped, never a crash, because the widget extension and the
// app update independently.

// MARK: - Models

struct CustomWidgetMetricRef: Decodable {
    let metric: String
    let label: String?
    /// What the app called a custom report number ("report:..."), which has no
    /// built-in name here.
    var name: String? = nil
    /// This number's own color; the layout's without one.
    var accent: String? = nil
}

/// How the "chart" style was set up. Only what the drawing needs: the app works
/// out the chart itself (`CustomChart`).
struct CustomChartOptions: Decodable {
    var reportId: String? = nil
}

/// One part of a "mixed" widget, drawn as a widget of its own style would be.
struct CustomWidgetSection: Decodable {
    let style: String
    let metrics: [CustomWidgetMetricRef]
    var chart: CustomChartOptions? = nil
}

/// The background the person picked: "dark", "solid" or "gradient".
struct CustomWidgetBackground: Decodable {
    let kind: String
    var color: String? = nil
    var color2: String? = nil

    /// The two ends as "#rrggbb", the same for a plain one; nil for a kind this
    /// version does not know, which then follows the system.
    var ends: [String]? {
        switch kind {
        case "dark": return ["#000000", "#000000"]
        case "solid": return color.map { [$0, $0] }
        case "gradient":
            guard let color, let color2 else { return nil }
            return [color, color2]
        default: return nil
        }
    }
}

struct CustomWidgetLayout: Decodable, Identifiable {
    let id: String
    let name: String
    let family: String
    let style: String
    let metrics: [CustomWidgetMetricRef]
    let accent: String
    let showTitle: Bool
    let standByFriendly: Bool
    let chart: CustomChartOptions?
    /// The parts of the "mixed" style.
    let sections: [CustomWidgetSection]
    /// Buttons, by the names in WIDGET_ACTIONS.
    let actions: [String]
    /// "week" or "month": what each number is compared with.
    let change: String?
    let background: CustomWidgetBackground?

    private enum CodingKeys: String, CodingKey {
        case id, name, family, style, metrics, accent, showTitle, standByFriendly, chart
        case sections, actions, change, background
    }

    init(
        id: String, name: String, family: String, style: String,
        metrics: [CustomWidgetMetricRef], accent: String, showTitle: Bool, standByFriendly: Bool,
        chart: CustomChartOptions? = nil, sections: [CustomWidgetSection] = [],
        actions: [String] = [], change: String? = nil, background: CustomWidgetBackground? = nil
    ) {
        self.id = id
        self.name = name
        self.family = family
        self.style = style
        self.metrics = metrics
        self.accent = accent
        self.showTitle = showTitle
        self.standByFriendly = standByFriendly
        self.chart = chart
        self.sections = sections
        self.actions = actions
        self.change = change
        self.background = background
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        name = try container.decode(String.self, forKey: .name)
        family = try container.decodeIfPresent(String.self, forKey: .family) ?? "small"
        style = try container.decodeIfPresent(String.self, forKey: .style) ?? "value"
        metrics = try container.decodeIfPresent([CustomWidgetMetricRef].self, forKey: .metrics) ?? []
        accent = try container.decodeIfPresent(String.self, forKey: .accent) ?? "blue"
        showTitle = try container.decodeIfPresent(Bool.self, forKey: .showTitle) ?? true
        standByFriendly = try container.decodeIfPresent(Bool.self, forKey: .standByFriendly) ?? false
        chart = try? container.decodeIfPresent(CustomChartOptions.self, forKey: .chart)
        sections = (try? container.decodeIfPresent([CustomWidgetSection].self, forKey: .sections)) ?? []
        actions = (try? container.decodeIfPresent([String].self, forKey: .actions)) ?? []
        change = try? container.decodeIfPresent(String.self, forKey: .change)
        background = try? container.decodeIfPresent(CustomWidgetBackground.self, forKey: .background)
    }

    /// One section as a layout of its own. Its chart is stored under the
    /// layout's id and the section's place (`widgetDrawnParts` in shared).
    func part(_ index: Int) -> CustomWidgetLayout {
        let section = sections[index]
        return CustomWidgetLayout(
            id: "\(id):\(index)", name: name, family: family, style: section.style,
            metrics: section.metrics, accent: accent, showTitle: false,
            standByFriendly: false, chart: section.chart, change: change
        )
    }
}

struct CustomMetricValue: Decodable {
    let value: Double
    let goal: Double?
    let progress: Double?
    let unit: String
    /// The figure and unit already written out by the app, for custom report
    /// numbers, whose units are not known here.
    var text: String? = nil
    var unitText: String? = nil
}

/// How a number moved, written out by the app: "1.2" and "lb".
struct CustomChange: Decodable {
    let direction: String
    let text: String
    let unitText: String

    private var sign: String {
        switch direction {
        case "up": return "▲ "
        case "down": return "▼ "
        default: return "±"
        }
    }

    /// "▼ 1.2", beside a figure that already says the unit.
    var short: String { sign + text }

    /// "▼ 1.2 lb"
    var full: String { unitText.isEmpty ? short : "\(short) \(unitText)" }

    /// The arrows are not read out, so VoiceOver gets words.
    var spoken: String {
        let amount = unitText.isEmpty ? text : "\(text) \(unitText)"
        switch direction {
        case "up": return String(format: localizedWidgetString("widget.custom.change.up"), amount)
        case "down": return String(format: localizedWidgetString("widget.custom.change.down"), amount)
        default: return localizedWidgetString("widget.custom.change.same")
        }
    }
}

/// One line, bar set or dot set. Points are `[x, y]`, each 0 to 1, y upwards.
struct CustomChartSeries: Decodable {
    let label: String
    /// An accent name, or "#rrggbb" from a saved report's palette.
    let color: String
    let type: String
    let points: [[Double]]
    let baseline: Double
    let latest: String
    var trend: [[Double]]? = nil
    /// Where the goal line goes, on the same 0 to 1 scale.
    var goal: Double? = nil
    var change: CustomChange? = nil
    /// `latest` in two parts, for a chart of one number, which shows it large.
    var figure: CustomChartFigure? = nil
    /// "Low 72 · High 81"
    var extent: String? = nil
}

struct CustomChartFigure: Decodable {
    let text: String
    let unitText: String
}

struct CustomChart: Decodable {
    /// "30 days". Absent from a snapshot written by an older app.
    var range: String? = nil
    let series: [CustomChartSeries]
    let link: String
}

struct CustomWidgetData: Decodable {
    let date: String?
    let lastUpdated: Double?
    let energyUnit: String?
    let metrics: [String: CustomMetricValue]
    /// Where tapping each number opens the app: a path under the app's link
    /// scheme, sent by the app (WIDGET_METRIC_LINK_PATHS). Absent from a
    /// snapshot written by an older app.
    let links: [String: String]?
    /// Charts by layout id. Absent from a snapshot written by an older app.
    var charts: [String: CustomChart]? = nil
    /// How numbers moved, by "<week or month>:<metric>".
    var changes: [String: CustomChange]? = nil

    static let empty = CustomWidgetData(date: nil, lastUpdated: nil, energyUnit: nil, metrics: [:], links: nil)
}

/// Decodes one array element without failing the whole array when it is bad.
private struct LossyDecodable<T: Decodable>: Decodable {
    let value: T?

    init(from decoder: Decoder) throws {
        value = try? T(from: decoder)
    }
}

// In an extension so the memberwise initializer stays.
extension CustomWidgetData {
    private enum CodingKeys: String, CodingKey {
        case date, lastUpdated, energyUnit, metrics, links, charts, changes
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        // A chart this version cannot read is dropped on its own, so it never
        // blanks the numbers of every other widget.
        let readChanges = try? container.decodeIfPresent([String: LossyDecodable<CustomChange>].self, forKey: .changes)
        let readCharts = try? container.decodeIfPresent([String: LossyDecodable<CustomChart>].self, forKey: .charts)
        self.init(
            date: try container.decodeIfPresent(String.self, forKey: .date),
            lastUpdated: try container.decodeIfPresent(Double.self, forKey: .lastUpdated),
            energyUnit: try container.decodeIfPresent(String.self, forKey: .energyUnit),
            metrics: try container.decode([String: CustomMetricValue].self, forKey: .metrics),
            links: try container.decodeIfPresent([String: String].self, forKey: .links),
            charts: readCharts?.compactMapValues { $0.value },
            changes: readChanges?.compactMapValues { $0.value }
        )
    }
}

// MARK: - Loading

/// The storage writes a string for the JSON these keys hold; a build that
/// stored it as data is read too.
private func readCustomJSON(_ key: String) -> Data? {
    guard
        let appGroup = appGroupIdentifier(),
        !appGroup.isEmpty,
        let defaults = UserDefaults(suiteName: appGroup)
    else {
        return nil
    }
    if let string = defaults.string(forKey: key) {
        return string.data(using: .utf8)
    }
    return defaults.data(forKey: key)
}

func loadCustomWidgetLayouts() -> [CustomWidgetLayout] {
    guard
        let data = readCustomJSON("customWidgetLayouts"),
        let decoded = try? JSONDecoder().decode([LossyDecodable<CustomWidgetLayout>].self, from: data)
    else {
        return []
    }
    return decoded.compactMap { $0.value }
}

func loadCustomWidgetData() -> CustomWidgetData {
    guard
        let data = readCustomJSON("customWidgetData"),
        let payload = try? JSONDecoder().decode(CustomWidgetData.self, from: data)
    else {
        return .empty
    }
    guard isToday(payload.date) else {
        // Yesterday's figures are not today's, but a chart of past days still holds.
        return CustomWidgetData(
            date: payload.date, lastUpdated: payload.lastUpdated, energyUnit: payload.energyUnit,
            metrics: withTrackers([:]), links: payload.links, charts: payload.charts
        )
    }
    return CustomWidgetData(
        date: payload.date, lastUpdated: payload.lastUpdated, energyUnit: payload.energyUnit,
        metrics: withTrackers(payload.metrics), links: payload.links,
        charts: payload.charts, changes: payload.changes
    )
}

/// The numbers with water and the fast taken from the snapshots of their own
/// widgets, which the buttons and shortcuts update while the app is closed.
private func withTrackers(_ metrics: [String: CustomMetricValue]) -> [String: CustomMetricValue] {
    var updated = metrics
    let water = loadWaterSnapshot()
    if let shown = metrics["water"], water.hasData {
        let value: Double
        switch shown.unit {
        case "oz": value = water.consumedMl / 29.5735295625
        case "liter": value = water.consumedMl / 1000
        default: value = water.consumedMl
        }
        updated["water"] = CustomMetricValue(
            value: value, goal: shown.goal,
            progress: shown.progress == nil ? nil : water.progress, unit: shown.unit
        )
    }
    let fasting = loadFastingSnapshot()
    if fasting.isFasting {
        updated["fasting_elapsed"] = CustomMetricValue(
            value: fasting.startMs / 1000, goal: nil, progress: nil, unit: "since"
        )
    } else if fasting.state == "none" || fasting.state == "eating" {
        updated["fasting_elapsed"] = nil
    }
    return updated
}

/// What the buttons act on: the water, fasting and medication widgets' snapshots.
struct CustomActionState {
    let water: WaterSnapshot
    let fasting: FastingSnapshot
    let doses: MedicationEntry

    static func load() -> CustomActionState {
        CustomActionState(
            water: loadWaterSnapshot(), fasting: loadFastingSnapshot(), doses: loadMedicationEntry(at: Date())
        )
    }

    static let sample = CustomActionState(
        water: .empty, fasting: FastingSnapshot(),
        doses: MedicationEntry(date: Date(), state: "", doses: nil, status: nil)
    )
}

// MARK: - Families, styles, metrics

// Mirrors WIDGET_FAMILY_MAX_METRICS and WIDGET_FAMILY_STYLES in
// shared/src/utils/widgetLayout.ts. The first style of a family is its default.
private let customFamilyMaxMetrics: [String: Int] = [
    "small": 2, "medium": 4, "large": 8,
    "lockCircular": 1, "lockRectangular": 3, "lockInline": 1,
]

// Mirrors WIDGET_RINGS_MAX_METRICS: the "rings" style shows fewer numbers.
private let customRingsMaxMetrics: [String: Int] = ["small": 3, "medium": 4, "large": 4]

// Mirrors WIDGET_CHART_MAX_METRICS: how many numbers a chart holds. A saved
// report draws all of its series.
private let customChartMaxMetrics: [String: Int] = ["small": 1, "medium": 2, "large": 3, "lockRectangular": 1]

// Mirrors WIDGET_CHART_LEGEND_ROWS in the app: legend rows a chart has room for.
private let customChartLegendRows: [String: Int] = ["small": 1, "medium": 2, "large": 6, "lockRectangular": 1]

// Mirrors WIDGET_ACCENTS: ring colors rotate through it from the layout's accent.
private let customAccentOrder = ["blue", "green", "orange", "red", "purple", "teal", "pink", "gray"]

// Mirrors WIDGET_SECTION_STYLES, WIDGET_MAX_SECTIONS and
// WIDGET_SECTION_MAX_METRICS: what the parts of a "mixed" widget can be.
private let customSectionStyles = ["ring", "rings", "bars", "list", "grid", "value", "chart"]
private let customMaxSections: [String: Int] = ["medium": 2, "large": 3]
private let customSectionMaxMetrics: [String: [String: Int]] = [
    "medium": ["ring": 1, "rings": 2, "bars": 3, "list": 3, "grid": 2, "value": 1, "chart": 1],
    "large": ["ring": 1, "rings": 3, "bars": 3, "list": 3, "grid": 3, "value": 1, "chart": 2],
]

// Mirrors WIDGET_FAMILY_MAX_ACTIONS.
private let customMaxActions: [String: Int] = ["small": 2, "medium": 3, "large": 4]

private let customFamilyStyles: [String: [String]] = [
    "small": ["ring", "value", "bars", "rings", "chart"],
    "medium": ["grid", "bars", "ring", "list", "rings", "chart", "mixed"],
    "large": ["list", "grid", "bars", "rings", "chart", "mixed"],
    "lockCircular": ["ring", "value"],
    "lockRectangular": ["bars", "list", "chart"],
    "lockInline": ["value"],
]

private func customFamilyKey(_ family: WidgetFamily) -> String? {
    switch family {
    case .systemSmall: return "small"
    case .systemMedium: return "medium"
    case .systemLarge: return "large"
    case .accessoryCircular: return "lockCircular"
    case .accessoryRectangular: return "lockRectangular"
    case .accessoryInline: return "lockInline"
    default: return nil
    }
}

func customFamilyDisplayName(_ family: String) -> String {
    switch family {
    case "medium": return localizedWidgetString("widget.custom.family.medium")
    case "large": return localizedWidgetString("widget.custom.family.large")
    case "lockCircular": return localizedWidgetString("widget.custom.family.lock_circular")
    case "lockRectangular": return localizedWidgetString("widget.custom.family.lock_rectangular")
    case "lockInline": return localizedWidgetString("widget.custom.family.lock_inline")
    default: return localizedWidgetString("widget.custom.family.small")
    }
}

struct CustomMetricInfo {
    let label: String
    let symbol: String
}

func customMetricInfo(_ metric: String) -> CustomMetricInfo? {
    switch metric {
    case "calories_remaining":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.calories_remaining"), symbol: "flame.fill")
    case "calories_eaten":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.calories_eaten"), symbol: "fork.knife")
    case "calories_burned":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.calories_burned"), symbol: "bolt.fill")
    case "calorie_goal":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.calorie_goal"), symbol: "target")
    case "protein":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.protein"), symbol: "p.circle.fill")
    case "carbs":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.carbs"), symbol: "c.circle.fill")
    case "fat":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.fat"), symbol: "f.circle.fill")
    case "water":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.water"), symbol: "drop.fill")
    case "weight":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.weight"), symbol: "scalemass.fill")
    case "steps":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.steps"), symbol: "figure.walk")
    case "sleep_duration":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.sleep_duration"), symbol: "bed.double.fill")
    case "resting_heart_rate":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.resting_heart_rate"), symbol: "heart.fill")
    case "heart_rate":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.heart_rate"), symbol: "waveform.path.ecg")
    case "exercise_minutes":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.exercise_minutes"), symbol: "figure.run")
    case "fasting_elapsed":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.fasting_elapsed"), symbol: "timer")
    case "logging_streak":
        return CustomMetricInfo(label: localizedWidgetString("widget.custom.metric.logging_streak"), symbol: "flame")
    default:
        return nil
    }
}

/// The label and symbol of any number: a built-in one, or a custom report number
/// under the name the app saved with it.
func customMetricInfo(for ref: CustomWidgetMetricRef) -> CustomMetricInfo? {
    if let info = customMetricInfo(ref.metric) { return info }
    guard ref.metric.hasPrefix("report:") else { return nil }
    return CustomMetricInfo(label: ref.name ?? "", symbol: "chart.xyaxis.line")
}

/// Red, green and blue of "#rrggbb", each 0 to 255.
private func customRGB(_ value: String) -> [Double]? {
    guard value.hasPrefix("#"), value.count == 7, let rgb = UInt32(value.dropFirst(), radix: 16) else {
        return nil
    }
    return [Double((rgb >> 16) & 0xFF), Double((rgb >> 8) & 0xFF), Double(rgb & 0xFF)]
}

/// An accent name, or "#rrggbb".
func customChartColor(_ value: String) -> Color {
    guard let rgb = customRGB(value) else { return customAccentColor(value) }
    return Color(red: rgb[0] / 255, green: rgb[1] / 255, blue: rgb[2] / 255)
}

/// Whether text on this background has to be dark: only when both ends are
/// light. The same rule as `widgetInk` / `isLightColor` in the app.
private func customBackgroundIsLight(_ ends: [String]) -> Bool {
    ends.allSatisfy { end in
        guard let rgb = customRGB(end) else { return false }
        let brightness: Double = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000
        return brightness > 140
    }
}

func customAccentColor(_ name: String) -> Color {
    switch name {
    case "green": return .green
    case "orange": return .orange
    case "red": return .red
    case "purple": return .purple
    case "teal": return .teal
    case "pink": return .pink
    case "gray": return .gray
    default: return .blue
    }
}

// MARK: - Formatting

private func customDecimalString(_ value: Double, maxFraction: Int) -> String {
    let formatter = NumberFormatter()
    formatter.numberStyle = .decimal
    formatter.locale = widgetLocale()
    formatter.maximumFractionDigits = maxFraction
    return formatter.string(from: NSNumber(value: value)) ?? "0"
}

struct CustomFormatted {
    let number: String
    let unit: String?

    var full: String {
        guard let unit else { return number }
        return "\(number) \(unit)"
    }
}

/// The figure and its unit. Fasting is a running clock and is drawn by
/// `customValueText` instead.
func customFormat(metric: String, value: CustomMetricValue, energy: WidgetEnergyUnit) -> CustomFormatted {
    if let text = value.text {
        let unit = value.unitText ?? ""
        return CustomFormatted(number: text, unit: unit.isEmpty ? nil : unit)
    }
    if metric == "sleep_duration" {
        let totalMinutes = max(0, Int(value.value.rounded()))
        let hours = localizedNumberString(Double(totalMinutes / 60))
        let minutes = localizedNumberString(Double(totalMinutes % 60))
        let text = String(format: localizedWidgetString("widget.custom.duration_hm"), hours, minutes)
        return CustomFormatted(number: text, unit: nil)
    }
    switch value.unit {
    case "energy":
        return CustomFormatted(
            number: localizedNumberString(energy.fromKcal(value.value)),
            unit: energyUnitLabel(energy)
        )
    case "g":
        return CustomFormatted(number: localizedNumberString(value.value), unit: localizedWidgetString("widget.custom.unit.g"))
    case "ml":
        return CustomFormatted(number: localizedNumberString(value.value), unit: localizedWidgetString("widget.custom.unit.ml"))
    case "oz":
        return CustomFormatted(
            number: customDecimalString(value.value, maxFraction: 1),
            unit: localizedWidgetString("widget.custom.unit.oz")
        )
    case "liter":
        return CustomFormatted(
            number: customDecimalString(value.value, maxFraction: 2),
            unit: localizedWidgetString("widget.custom.unit.l")
        )
    case "kg":
        return CustomFormatted(
            number: customDecimalString(value.value, maxFraction: 1),
            unit: localizedWidgetString("widget.custom.unit.kg")
        )
    case "lb":
        return CustomFormatted(
            number: customDecimalString(value.value, maxFraction: 1),
            unit: localizedWidgetString("widget.custom.unit.lb")
        )
    case "st_lb":
        // Pounds split into stones and pounds. Rounded to a tenth of a pound
        // first so 139.96 lb reads "10st 0lb", never "9st 14lb".
        let tenths = max(0, Int((value.value * 10).rounded()))
        let stones = localizedNumberString(Double(tenths / 140))
        let pounds = customDecimalString(Double(tenths % 140) / 10, maxFraction: 1)
        let text = String(format: localizedWidgetString("widget.custom.weight_st_lb"), stones, pounds)
        return CustomFormatted(number: text, unit: nil)
    case "bpm":
        return CustomFormatted(number: localizedNumberString(value.value), unit: localizedWidgetString("widget.custom.unit.bpm"))
    case "min":
        return CustomFormatted(number: localizedNumberString(value.value), unit: localizedWidgetString("widget.custom.unit.min"))
    default:
        return CustomFormatted(number: localizedNumberString(value.value), unit: nil)
    }
}

// MARK: - Render plan

struct CustomMetricItem: Identifiable {
    let key: String
    let label: String
    let symbol: String
    /// Its own color, else the layout's.
    let color: Color
    let value: CustomMetricValue?
    var change: CustomChange? = nil

    var id: String { key }
}

/// What to draw for one layout in one placed family. A layout built for a
/// small widget can sit in a medium slot: the style falls back to that
/// family's default and the metrics are cut to what it fits, as the app's
/// editor does with `normalizeWidgetLayout`.
struct CustomRenderPlan {
    let style: String
    let accent: Color
    /// One color per ring (outermost first) for the "rings" style.
    let ringColors: [Color]
    let title: String?
    let standBy: Bool
    private(set) var items: [CustomMetricItem]
    let energy: WidgetEnergyUnit
    /// Medium and large widgets can link each number; the others have one tap target.
    let linkable: Bool
    /// What the "chart" style draws. Empty until the app has sent the chart.
    let chartSeries: [CustomChartSeries]
    let chartLegendRows: Int
    /// The days shown, under the plot; nil where the plot needs the height.
    let chartRange: String?
    /// Whether the lowest and highest value go beside it.
    let chartShowsExtent: Bool
    /// The parts of a "mixed" widget, empty for any other style.
    let sections: [CustomRenderPlan]
    /// Whether this is one of those parts, which has less room.
    let isSection: Bool
    let actions: [String]
    /// "week" or "month" while numbers are compared.
    let changePeriod: String?
    private let chartLink: String?
    private let links: [String: String]

    init?(layout: CustomWidgetLayout, data: CustomWidgetData, family: WidgetFamily, isSection: Bool = false) {
        guard let familyKey = customFamilyKey(family) else { return nil }
        let allowed = isSection ? customSectionStyles : customFamilyStyles[familyKey] ?? ["value"]
        var style = allowed.contains(layout.style) ? layout.style : allowed[0]
        var parts: [CustomRenderPlan] = []
        if style == "mixed" {
            for index in layout.sections.indices.prefix(customMaxSections[familyKey] ?? 0) {
                if let part = CustomRenderPlan(
                    layout: layout.part(index), data: data, family: family, isSection: true
                ) {
                    parts.append(part)
                }
            }
            if parts.isEmpty { style = allowed[0] }
        }
        let shownActions = Array(layout.actions.prefix(customMaxActions[familyKey] ?? 0))
        var limit = customFamilyMaxMetrics[familyKey] ?? 1
        if style == "rings", let ringsLimit = customRingsMaxMetrics[familyKey] { limit = ringsLimit }
        if style == "chart", let chartLimit = customChartMaxMetrics[familyKey] { limit = chartLimit }
        if familyKey == "small" && !shownActions.isEmpty {
            // The buttons take the room of the second figure, or third ring.
            if style == "ring" || style == "value" { limit = 1 }
            if style == "rings" { limit = 2 }
        }
        let sectionLimits = customSectionMaxMetrics[familyKey] ?? [:]
        if isSection { limit = sectionLimits[style] ?? 1 }

        var seen = Set<String>()
        var built: [CustomMetricItem] = []
        var ownAccents: [String?] = []
        for ref in layout.metrics {
            guard built.count < limit, !seen.contains(ref.metric), let info = customMetricInfo(for: ref) else {
                continue
            }
            seen.insert(ref.metric)
            ownAccents.append(ref.accent)
            let override = ref.label ?? ""
            built.append(
                CustomMetricItem(
                    key: ref.metric,
                    label: override.isEmpty ? info.label : override,
                    symbol: info.symbol,
                    color: customChartColor(ref.accent ?? layout.accent),
                    value: data.metrics[ref.metric],
                    change: layout.change.flatMap { data.changes?["\($0):\(ref.metric)"] }
                )
            )
        }
        guard !built.isEmpty else { return nil }

        self.style = style
        self.isSection = isSection
        sections = parts
        actions = isSection ? [] : shownActions
        changePeriod = layout.change
        accent = customChartColor(layout.accent)
        // A picked color has no place in the rotation: it leads, then the
        // rotation starts (`widgetRingAccents`).
        let named = customAccentOrder.firstIndex(of: layout.accent)
        ringColors = (0..<built.count).map { index -> Color in
            if let own = ownAccents[index] { return customChartColor(own) }
            if named == nil && index == 0 { return customChartColor(layout.accent) }
            let place = (named ?? -1) + index
            return customChartColor(customAccentOrder[place % customAccentOrder.count])
        }
        standBy = layout.standByFriendly
        title = layout.showTitle && !layout.standByFriendly ? layout.name : nil
        items = built
        energy = WidgetEnergyUnit(data.energyUnit)
        linkable = familyKey == "medium" || familyKey == "large"
        links = data.links ?? [:]

        let chart = style == "chart" ? data.charts?[layout.id] : nil
        let series = chart?.series ?? []
        chartSeries = layout.chart?.reportId == nil ? Array(series.prefix(limit)) : series
        chartLegendRows = isSection ? sectionLimits["chart"] ?? 1 : customChartLegendRows[familyKey] ?? 1
        // Mirrors `chartFrame` in the app: a part, or a small widget with
        // buttons, needs the height for the plot.
        let hasFooter = linkable || familyKey == "small" && shownActions.isEmpty
        chartRange = hasFooter && !isSection ? chart?.range : nil
        chartShowsExtent = linkable && !isSection
        chartLink = chart?.link
    }

    /// The same plan with only its first numbers, for a part with too little room.
    func keeping(_ count: Int) -> CustomRenderPlan {
        var copy = self
        copy.items = Array(items.prefix(count))
        return copy
    }

    /// The one number of a chart, written large above its line.
    var chartHero: CustomChartSeries? {
        chartSeries.count == 1 ? chartSeries.first : nil
    }

    /// Where a tap on the chart opens the app.
    var chartURL: URL? {
        guard let path = chartLink, !path.isEmpty else { return nil }
        return URL(string: "sparkyfitnessmobile://" + path)
    }

    /// Where a tap on this number opens the app, or nil when the app sent no link for it.
    func url(for item: CustomMetricItem) -> URL? {
        guard let path = links[item.key], !path.isEmpty else { return nil }
        return URL(string: "sparkyfitnessmobile://" + path)
    }
}

/// Wraps one number in a link to its screen where the family allows it.
struct CustomItemLink<Content: View>: View {
    let plan: CustomRenderPlan
    let item: CustomMetricItem
    let content: () -> Content

    init(plan: CustomRenderPlan, item: CustomMetricItem, @ViewBuilder content: @escaping () -> Content) {
        self.plan = plan
        self.item = item
        self.content = content
    }

    var body: some View {
        if plan.linkable, let url = plan.url(for: item) {
            Link(destination: url) { content() }
        } else {
            content()
        }
    }
}

/// The figure as a `Text`: a plain number, or for a fast the clock itself,
/// which the system keeps ticking between refreshes.
func customValueText(_ item: CustomMetricItem, energy: WidgetEnergyUnit) -> Text {
    guard let value = item.value else { return Text(verbatim: "–") }
    if value.unit == "since" {
        return Text(Date(timeIntervalSince1970: value.value), style: .timer).monospacedDigit()
    }
    return Text(verbatim: customFormat(metric: item.key, value: value, energy: energy).number)
}

func customUnitLabel(_ item: CustomMetricItem, energy: WidgetEnergyUnit) -> String? {
    guard let value = item.value, value.unit != "since" else { return nil }
    return customFormat(metric: item.key, value: value, energy: energy).unit
}

// MARK: - Entity and intent

@available(iOS 17.0, *)
struct CustomWidgetLayoutEntity: AppEntity, Identifiable {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Widget"
    static var defaultQuery = CustomWidgetLayoutQuery()

    let id: String
    let name: String
    /// What the widget shows, so two widgets with similar names can be told
    /// apart in the Edit Widget list. Falls back to the size it was built for.
    let summary: String

    init(layout: CustomWidgetLayout) {
        id = layout.id
        name = layout.name
        let numbers: [String] = layout.metrics.prefix(3).compactMap { (ref: CustomWidgetMetricRef) -> String? in
            let custom = ref.label ?? ""
            if !custom.isEmpty { return custom }
            return customMetricInfo(for: ref)?.label
        }
        summary = numbers.isEmpty ? customFamilyDisplayName(layout.family) : numbers.joined(separator: ", ")
    }

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(name)", subtitle: "\(summary)")
    }
}

@available(iOS 17.0, *)
struct CustomWidgetLayoutQuery: EntityQuery {
    func entities(for identifiers: [String]) async throws -> [CustomWidgetLayoutEntity] {
        loadCustomWidgetLayouts()
            .filter { identifiers.contains($0.id) }
            .map { CustomWidgetLayoutEntity(layout: $0) }
    }

    func suggestedEntities() async throws -> [CustomWidgetLayoutEntity] {
        loadCustomWidgetLayouts().map { CustomWidgetLayoutEntity(layout: $0) }
    }
}

@available(iOS 17.0, *)
struct SelectCustomWidgetIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Choose widget"
    static var description = IntentDescription("Pick which of your saved widgets to show.")

    @Parameter(title: "Widget")
    var layout: CustomWidgetLayoutEntity?
}

// MARK: - Provider

@available(iOS 17.0, *)
struct CustomWidgetEntry: TimelineEntry {
    let date: Date
    let layout: CustomWidgetLayout?
    let data: CustomWidgetData
    let actions: CustomActionState
}

enum CustomWidgetSamples {
    static let layout = CustomWidgetLayout(
        id: "sample", name: "Today", family: "small", style: "ring",
        metrics: [CustomWidgetMetricRef(metric: "protein", label: nil)],
        accent: "blue", showTitle: true, standByFriendly: false
    )

    static let data = CustomWidgetData(
        date: nil, lastUpdated: nil, energyUnit: nil,
        metrics: ["protein": CustomMetricValue(value: 92, goal: 160, progress: 0.57, unit: "g")],
        links: nil
    )
}

@available(iOS 17.0, *)
struct CustomWidgetProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> CustomWidgetEntry {
        CustomWidgetEntry(date: Date(), layout: CustomWidgetSamples.layout, data: CustomWidgetSamples.data, actions: .sample)
    }

    func snapshot(for configuration: SelectCustomWidgetIntent, in context: Context) async -> CustomWidgetEntry {
        makeEntry(for: configuration)
    }

    func timeline(for configuration: SelectCustomWidgetIntent, in context: Context) async -> Timeline<CustomWidgetEntry> {
        Timeline(entries: [makeEntry(for: configuration)], policy: .after(Date().addingTimeInterval(30 * 60)))
    }

    /// The picked layout, else the first saved one, so a widget placed before
    /// the person has chosen shows something instead of an empty slot.
    private func makeEntry(for configuration: SelectCustomWidgetIntent) -> CustomWidgetEntry {
        let layouts = loadCustomWidgetLayouts()
        let chosen = layouts.first { $0.id == configuration.layout?.id } ?? layouts.first
        return CustomWidgetEntry(date: Date(), layout: chosen, data: loadCustomWidgetData(), actions: .load())
    }
}

// MARK: - Views

@available(iOS 17.0, *)
struct CustomWidgetView: View {
    let entry: CustomWidgetEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var systemScheme
    @Environment(\.widgetRenderingMode) private var renderingMode
    @Environment(\.showsWidgetContainerBackground) private var showsBackground

    /// Light or dark text for the picked background, wherever it is really
    /// drawn: tinted Home Screens, StandBy and the Lock Screen take it away.
    private var scheme: ColorScheme {
        guard
            showsBackground, renderingMode == .fullColor,
            let ends = entry.layout?.background?.ends
        else { return systemScheme }
        return customBackgroundIsLight(ends) ? .light : .dark
    }

    var body: some View {
        let plan = entry.layout.flatMap { CustomRenderPlan(layout: $0, data: entry.data, family: family) }
        Group {
            if let plan = plan {
                switch family {
                case .accessoryCircular: CustomLockCircularView(plan: plan)
                case .accessoryRectangular: CustomLockRectangularView(plan: plan)
                case .accessoryInline: CustomLockInlineView(plan: plan)
                default: CustomHomeView(plan: plan, state: entry.actions)
                }
            } else {
                CustomEmptyView()
            }
        }
        .environment(\.colorScheme, scheme)
        .widgetURL(tapURL(for: plan))
    }

    /// One tap target for a small or Lock Screen widget: its first number's
    /// screen. Medium and large link each number themselves, so a tap on the
    /// background just opens the app.
    private func tapURL(for plan: CustomRenderPlan?) -> URL? {
        let root = URL(string: "sparkyfitnessmobile://")
        if let plan = plan, plan.style == "chart" { return plan.chartURL ?? root }
        guard let plan = plan, !plan.linkable, let first = plan.items.first else { return root }
        return plan.url(for: first) ?? root
    }
}

struct CustomEmptyView: View {
    var body: some View {
        VStack(spacing: 6) {
            Image(systemName: "square.grid.2x2")
                .font(.title3)
                .foregroundStyle(.secondary)
            Text(verbatim: localizedWidgetString("widget.custom.empty"))
                .font(.caption)
                .multilineTextAlignment(.center)
                .foregroundStyle(.secondary)
                .minimumScaleFactor(0.7)
        }
    }
}

struct CustomTitleView: View {
    let plan: CustomRenderPlan

    var body: some View {
        if let title = plan.title {
            Text(verbatim: title)
                .font(.caption.weight(.semibold))
                .foregroundStyle(plan.accent)
                .lineLimit(1)
                .widgetAccentable()
        }
    }
}

/// The numbers with the buttons under them, or beside them on a medium widget,
/// which has width to spare and no height.
@available(iOS 17.0, *)
struct CustomHomeView: View {
    let plan: CustomRenderPlan
    let state: CustomActionState
    @Environment(\.widgetFamily) private var family

    var body: some View {
        let actions = CustomActionsView(plan: plan, state: state)
        if actions.shown.isEmpty {
            content
        } else if family == .systemMedium {
            HStack(spacing: 12) {
                content.frame(maxWidth: .infinity, maxHeight: .infinity)
                actions.frame(width: 84)
            }
        } else {
            VStack(spacing: 6) {
                content.frame(maxWidth: .infinity, maxHeight: .infinity)
                actions
            }
        }
    }

    @ViewBuilder private var content: some View {
        if plan.style == "mixed" {
            CustomMixedView(plan: plan)
        } else {
            CustomStyleView(plan: plan)
        }
    }
}

/// The parts of a mixed widget in equal shares: side by side on a medium
/// widget, one above the other on a large one.
struct CustomMixedView: View {
    let plan: CustomRenderPlan
    @Environment(\.widgetFamily) private var family

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            CustomTitleView(plan: plan)
            if family == .systemMedium {
                HStack(spacing: 12) { parts }
            } else {
                VStack(spacing: 10) { parts }
            }
        }
    }

    private var parts: some View {
        ForEach(Array(plan.sections.enumerated()), id: \.offset) { _, section in
            CustomSectionView(plan: section)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

struct CustomSectionView: View {
    let plan: CustomRenderPlan

    var body: some View {
        switch plan.style {
        case "bars", "list":
            // Three rows are a tight fit on the smallest phones.
            ViewThatFits(in: .vertical) {
                CustomStyleView(plan: plan)
                CustomStyleView(plan: plan.keeping(2))
                CustomStyleView(plan: plan.keeping(1))
            }
        case "chart":
            if let url = plan.chartURL {
                Link(destination: url) { CustomStyleView(plan: plan) }
            } else {
                CustomStyleView(plan: plan)
            }
        default:
            CustomStyleView(plan: plan)
        }
    }
}

/// The buttons that have something to do right now.
@available(iOS 17.0, *)
struct CustomActionsView: View {
    let plan: CustomRenderPlan
    let state: CustomActionState
    @Environment(\.widgetFamily) private var family

    private var nextDose: WidgetDose? {
        state.doses.state == "on" ? state.doses.due.first : nil
    }

    var shown: [String] {
        plan.actions.filter { action in
            switch action {
            case "add_water", "remove_water": return state.water.canLog && state.water.drinkMl != nil
            case "fast":
                return state.fasting.state == "none" || (state.fasting.isFasting && state.fasting.canEnd)
            case "take_dose": return nextDose != nil
            case "scan_food", "log_food": return true
            default: return false
            }
        }
    }

    var body: some View {
        if family == .systemMedium {
            VStack(spacing: 6) { buttons }
        } else {
            HStack(spacing: 6) { buttons }
        }
    }

    private var buttons: some View {
        ForEach(shown, id: \.self) { action in
            button(action).buttonStyle(.plain)
        }
    }

    @ViewBuilder private func button(_ action: String) -> some View {
        switch action {
        case "add_water":
            Button(intent: LogWaterIntent()) {
                pill(["plus", "drop.fill"], localizedWidgetString("widget.water.title"))
            }
            .accessibilityLabel(localizedWidgetString("widget.water.add"))
        case "remove_water":
            Button(intent: RemoveWaterIntent()) {
                pill(["minus", "drop.fill"], localizedWidgetString("widget.water.title"))
                    .opacity(state.water.consumedMl > 0 ? 1 : 0.4)
            }
            .disabled(state.water.consumedMl <= 0)
            .accessibilityLabel(localizedWidgetString("widget.water.remove"))
        case "fast":
            fastButton
        case "scan_food":
            foodButton("scan", ["barcode.viewfinder"], localizedWidgetString("widget.custom.action.scan_food"))
        case "log_food":
            foodButton("search", ["fork.knife"], localizedWidgetString("widget.custom.action.log_food"))
        case "take_dose":
            doseButton
        default:
            EmptyView()
        }
    }

    @ViewBuilder private var fastButton: some View {
        if state.fasting.isFasting {
            let title = localizedWidgetString("widget.fasting.end")
            Button(intent: EndShownFastIntent(fastId: state.fasting.fastId)) { pill(["stop.fill"], title) }
                .accessibilityLabel(title)
        } else {
            let title = localizedWidgetString("widget.fasting.start")
            Button(intent: StartFastIntent(hours: state.fasting.startHours)) { pill(["timer"], title) }
                .accessibilityLabel(title)
        }
    }

    /// Opens the app on a food screen. A small widget has one link for all of
    /// it, so there the button runs the Control Center's intent instead.
    @ViewBuilder private func foodButton(_ path: String, _ symbols: [String], _ title: String) -> some View {
        if family == .systemSmall {
            if path == "scan" {
                Button(intent: ScanFoodControlIntent()) { pill(symbols, title) }.accessibilityLabel(title)
            } else {
                Button(intent: LogFoodControlIntent()) { pill(symbols, title) }.accessibilityLabel(title)
            }
        } else if let url = URL(string: "sparkyfitnessmobile://" + path) {
            Link(destination: url) { pill(symbols, title) }.accessibilityLabel(title)
        }
    }

    /// Always says which dose it logs, even on a small widget.
    @ViewBuilder private var doseButton: some View {
        if let dose = nextDose {
            let name = dose.name.isEmpty ? localizedWidgetString("widget.medication.dose") : dose.name
            Button(intent: MarkDoseTakenIntent(
                medicationId: dose.medicationId, scheduleId: dose.scheduleId,
                date: snapshotDateFormatter.string(from: state.doses.date),
                serverId: state.doses.serverId, userId: state.doses.userId
            )) {
                pill([state.doses.status == nil ? "checkmark" : "exclamationmark.triangle.fill"], name, named: true)
                    .privacySensitive()
            }
            .accessibilityLabel("\(name), \(localizedWidgetString("widget.medication.taken"))")
        }
    }

    private func pill(_ symbols: [String], _ title: String, named: Bool = false) -> some View {
        HStack(spacing: 3) {
            ForEach(symbols, id: \.self) { Image(systemName: $0) }
            if named || family != .systemSmall {
                Text(verbatim: title).lineLimit(1).minimumScaleFactor(0.7)
            }
        }
        .font(.system(size: 12, weight: .semibold))
        .foregroundStyle(plan.accent)
        .padding(.horizontal, 6)
        .frame(maxWidth: .infinity)
        .frame(height: 30)
        .background(Capsule().fill(plan.accent.opacity(0.2)))
        .contentShape(Capsule())
        .widgetAccentable()
    }
}

struct CustomStyleView: View {
    let plan: CustomRenderPlan

    var body: some View {
        switch plan.style {
        case "ring": CustomRingStyleView(plan: plan)
        case "rings": CustomRingsStyleView(plan: plan)
        case "bars": CustomBarsStyleView(plan: plan)
        case "list": CustomListStyleView(plan: plan)
        case "grid": CustomGridStyleView(plan: plan)
        case "chart": CustomChartStyleView(plan: plan, showsTitle: true)
        default: CustomValueStyleView(plan: plan)
        }
    }
}

/// "▼ 1.2" beside a figure, or with its unit and the period under one.
struct CustomChangeView: View {
    let change: CustomChange
    var period: String? = nil

    private var text: String {
        switch period {
        case "week": return String(format: localizedWidgetString("widget.custom.change.week"), change.full)
        case "month": return String(format: localizedWidgetString("widget.custom.change.month"), change.full)
        default: return change.short
        }
    }

    var body: some View {
        Text(verbatim: text)
            .foregroundStyle(.secondary)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .accessibilityLabel(change.spoken)
    }
}

/// A figure with its unit beside it, shared by every style.
struct CustomFigureView: View {
    let item: CustomMetricItem
    let energy: WidgetEnergyUnit
    let size: CGFloat
    var showsChange = false

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 3) {
            if showsChange, let change = item.change {
                CustomChangeView(change: change)
                    .font(.system(size: max(9, size * 0.6), weight: .medium, design: .rounded))
                    .padding(.trailing, 2)
            }
            customValueText(item, energy: energy)
                .font(.system(size: size, weight: .bold, design: .rounded))
                .minimumScaleFactor(0.5)
                .lineLimit(1)
            if let unit = customUnitLabel(item, energy: energy) {
                Text(verbatim: unit)
                    .font(.system(size: size * 0.5, weight: .medium, design: .rounded))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
        }
    }
}

struct CustomBarView: View {
    let progress: Double
    let color: Color

    var body: some View {
        GeometryReader { geometry in
            ZStack(alignment: .leading) {
                Capsule().fill(color.opacity(0.2))
                Capsule()
                    .fill(color)
                    .frame(width: max(0, min(1, progress)) * geometry.size.width)
            }
        }
        .frame(height: 6)
        .widgetAccentable()
    }
}

struct CustomValueStyleView: View {
    let plan: CustomRenderPlan

    /// Buttons or other parts share the height, so the symbol goes.
    private var tight: Bool { plan.isSection || !plan.actions.isEmpty }

    var body: some View {
        VStack(spacing: plan.standBy ? 4 : 2) {
            CustomTitleView(plan: plan)
            if let first = plan.items.first {
                if !tight {
                    Image(systemName: first.symbol)
                        .font(.title3)
                        .foregroundStyle(first.color)
                        .widgetAccentable()
                }
                CustomFigureView(item: first, energy: plan.energy, size: plan.standBy ? 54 : 34)
                Text(verbatim: first.label)
                    .font(plan.standBy ? .body : .caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                if let change = first.change {
                    CustomChangeView(change: change, period: plan.changePeriod).font(.caption2)
                }
            }
            if let second = plan.items.dropFirst().first, !plan.standBy {
                CustomFigureView(item: second, energy: plan.energy, size: 16)
                    .padding(.top, 2)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

struct CustomRingStyleView: View {
    let plan: CustomRenderPlan

    var body: some View {
        VStack(spacing: 4) {
            CustomTitleView(plan: plan)
            if let first = plan.items.first {
                GeometryReader { geometry in
                    let size = min(geometry.size.width, geometry.size.height)
                    let stroke = size * 0.11
                    ZStack {
                        Circle().stroke(first.color.opacity(0.2), lineWidth: stroke)
                        Circle()
                            .trim(from: 0, to: CGFloat(first.value?.progress ?? 0))
                            .stroke(first.color, style: StrokeStyle(lineWidth: stroke, lineCap: .round))
                            .rotationEffect(.degrees(-90))
                        VStack(spacing: 0) {
                            customValueText(first, energy: plan.energy)
                                .font(.system(size: size * 0.24, weight: .bold, design: .rounded))
                                .minimumScaleFactor(0.5)
                                .lineLimit(1)
                            if let unit = customUnitLabel(first, energy: plan.energy) {
                                Text(verbatim: unit)
                                    .font(.system(size: size * 0.12, weight: .medium, design: .rounded))
                                    .foregroundStyle(.secondary)
                                    .lineLimit(1)
                            }
                        }
                        .padding(stroke + 2)
                    }
                    .widgetAccentable()
                    .frame(width: size, height: size)
                    .position(x: geometry.size.width / 2, y: geometry.size.height / 2)
                }
                HStack(spacing: 4) {
                    Text(verbatim: first.label)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                    if let change = first.change { CustomChangeView(change: change) }
                }
                .font(.caption2)
            }
            if let second = plan.items.dropFirst().first {
                HStack(spacing: 4) {
                    Image(systemName: second.symbol)
                        .font(.caption2)
                        .foregroundStyle(second.color)
                    CustomFigureView(item: second, energy: plan.energy, size: 13)
                }
            }
        }
    }
}

/// One concentric ring per number, outermost first, with a legend of figures.
/// A number with no goal draws an empty track.
struct CustomConcentricRingsView: View {
    let plan: CustomRenderPlan

    var body: some View {
        GeometryReader { geometry in
            let size = min(geometry.size.width, geometry.size.height)
            let count = max(plan.items.count, 1)
            let stroke = size / CGFloat(count * 2 + 3)
            let gap = stroke * 0.35
            ZStack {
                ForEach(Array(plan.items.enumerated()), id: \.element.id) { index, item in
                    let inset = CGFloat(index) * (stroke + gap) + stroke / 2
                    let color = plan.ringColors[index]
                    ZStack {
                        Circle().stroke(color.opacity(0.2), lineWidth: stroke)
                        Circle()
                            .trim(from: 0, to: CGFloat(min(1, max(0, item.value?.progress ?? 0))))
                            .stroke(color, style: StrokeStyle(lineWidth: stroke, lineCap: .round))
                            .rotationEffect(.degrees(-90))
                    }
                    .padding(inset)
                }
            }
            .widgetAccentable()
            .frame(width: size, height: size)
            .position(x: geometry.size.width / 2, y: geometry.size.height / 2)
        }
    }
}

struct CustomRingsLegendView: View {
    let plan: CustomRenderPlan
    let size: CGFloat

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ForEach(Array(plan.items.enumerated()), id: \.element.id) { index, item in
                CustomItemLink(plan: plan, item: item) {
                    HStack(spacing: 6) {
                        Circle().fill(plan.ringColors[index]).frame(width: 8, height: 8)
                        Text(verbatim: item.label)
                            .font(.system(size: size))
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                        Spacer(minLength: 2)
                        CustomFigureView(item: item, energy: plan.energy, size: size)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }
}

struct CustomRingsStyleView: View {
    let plan: CustomRenderPlan
    @Environment(\.widgetFamily) private var family

    private var roomy: Bool { family == .systemLarge && !plan.isSection }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            CustomTitleView(plan: plan)
            if family == .systemSmall || (plan.isSection && family == .systemMedium) {
                // Rings above a compact legend.
                CustomConcentricRingsView(plan: plan)
                CustomRingsLegendView(plan: plan, size: 10)
            } else {
                HStack(spacing: 16) {
                    CustomConcentricRingsView(plan: plan)
                        .frame(maxWidth: roomy ? 160 : 110)
                    CustomRingsLegendView(plan: plan, size: roomy ? 15 : 13)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct CustomBarsStyleView: View {
    let plan: CustomRenderPlan

    var body: some View {
        // A medium widget with four bars is tight on height: tighten the
        // spacing and the figures so the fourth is not clipped.
        let compact = plan.items.count > 3 || plan.isSection
        VStack(alignment: .leading, spacing: compact ? 4 : 8) {
            CustomTitleView(plan: plan)
            ForEach(plan.items) { item in
                CustomItemLink(plan: plan, item: item) {
                    VStack(alignment: .leading, spacing: compact ? 2 : 3) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(verbatim: item.label)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                            Spacer(minLength: 4)
                            CustomFigureView(item: item, energy: plan.energy, size: compact ? 13 : 15, showsChange: true)
                        }
                        if let progress = item.value?.progress {
                            CustomBarView(progress: progress, color: item.color)
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct CustomListStyleView: View {
    let plan: CustomRenderPlan

    var body: some View {
        VStack(alignment: .leading, spacing: plan.isSection ? 3 : 6) {
            CustomTitleView(plan: plan)
            ForEach(plan.items) { item in
                CustomItemLink(plan: plan, item: item) {
                    HStack(spacing: 8) {
                        Image(systemName: item.symbol)
                            .foregroundStyle(item.color)
                            .frame(width: 18)
                            .widgetAccentable()
                        Text(verbatim: item.label)
                            .font(plan.isSection ? .caption : .subheadline)
                            .lineLimit(1)
                        Spacer(minLength: 4)
                        CustomFigureView(item: item, energy: plan.energy, size: plan.isSection ? 14 : 17, showsChange: true)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct CustomGridStyleView: View {
    let plan: CustomRenderPlan

    /// A part of a mixed widget has the height of one row.
    private var columns: [GridItem] {
        Array(repeating: GridItem(.flexible()), count: plan.isSection ? max(1, plan.items.count) : 2)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            CustomTitleView(plan: plan)
            LazyVGrid(columns: columns, alignment: .leading, spacing: 10) {
                ForEach(plan.items) { item in
                    CustomItemLink(plan: plan, item: item) {
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 4) {
                                Image(systemName: item.symbol)
                                    .font(.caption2)
                                    .foregroundStyle(item.color)
                                    .widgetAccentable()
                                Text(verbatim: item.label)
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(1)
                            }
                            CustomFigureView(
                                item: item, energy: plan.energy, size: plan.isSection ? 17 : 22, showsChange: true
                            )
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .accessibilityElement(children: .combine)
                    }
                }
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Chart

/// Places a series' points in the plot. `widgetChartPaths` in the app's preview
/// draws the same shapes.
private func customChartPoints(_ points: [[Double]], in rect: CGRect, inset: CGFloat) -> [CGPoint] {
    points.compactMap { pair in
        guard pair.count == 2 else { return nil }
        return CGPoint(
            x: rect.minX + inset + CGFloat(pair[0]) * (rect.width - inset * 2),
            y: rect.minY + (1 - CGFloat(pair[1])) * rect.height
        )
    }
}

private let customChartScatterRadius: CGFloat = 2.5
/// The dot on the newest reading; the plot keeps this much clear of its edges.
private let customChartDotRadius: CGFloat = 3.5

/// The line of a "line", "smooth", "step" or "area" series; with `closed`, the
/// area between it and its zero.
struct CustomChartLine: Shape {
    let points: [[Double]]
    let type: String
    let baseline: Double
    var closed = false

    func path(in rect: CGRect) -> Path {
        let placed = customChartPoints(points, in: rect, inset: customChartDotRadius)
        var path = Path()
        guard let first = placed.first, let last = placed.last else { return path }
        path.move(to: first)
        for (before, point) in zip(placed, placed.dropFirst()) {
            switch type {
            case "step":
                path.addLine(to: CGPoint(x: point.x, y: before.y))
                path.addLine(to: point)
            case "smooth", "area":
                let middle = (before.x + point.x) / 2
                path.addCurve(
                    to: point,
                    control1: CGPoint(x: middle, y: before.y),
                    control2: CGPoint(x: middle, y: point.y)
                )
            default:
                path.addLine(to: point)
            }
        }
        if closed {
            let zero = rect.minY + (1 - CGFloat(baseline)) * rect.height
            path.addLine(to: CGPoint(x: last.x, y: zero))
            path.addLine(to: CGPoint(x: first.x, y: zero))
            path.closeSubpath()
        }
        return path
    }
}

struct CustomChartBars: Shape {
    let points: [[Double]]
    let baseline: Double
    /// Draws only the newest bar, or only the ones before it.
    let latest: Bool

    func path(in rect: CGRect) -> Path {
        var path = Path()
        guard !points.isEmpty else { return path }
        let slot = barSlot(width: rect.width)
        let zero = rect.minY + (1 - CGFloat(baseline)) * rect.height
        let placed = customChartPoints(points, in: rect, inset: slot / 2)
        for point in latest ? placed.suffix(1) : placed.dropLast() {
            let bar = CGRect(
                x: point.x - slot * 0.32, y: min(point.y, zero),
                width: slot * 0.64, height: abs(zero - point.y)
            )
            // Rounded at the end away from zero.
            let radius = min(3, bar.width / 2, bar.height)
            let isUp = point.y <= zero
            path.addPath(
                UnevenRoundedRectangle(
                    topLeadingRadius: isUp ? radius : 0, bottomLeadingRadius: isUp ? 0 : radius,
                    bottomTrailingRadius: isUp ? 0 : radius, topTrailingRadius: isUp ? radius : 0
                ).path(in: bar)
            )
        }
        return path
    }

    /// The room one bar has, from the closest two, so a day without a value
    /// leaves a gap instead of letting its neighbours overlap.
    private func barSlot(width: CGFloat) -> CGFloat {
        let xs = points.compactMap { $0.first }
        let closest = zip(xs, xs.dropFirst()).map { $1 - $0 }.filter { $0 > 0 }.min() ?? 1
        // n slots across the plot leave n - 1 steps between the bar centres. At
        // most a fifth of the plot, so two far apart readings stay thin bars.
        return min(width / CGFloat(1 / closest + 1), width / 5)
    }
}

struct CustomChartDots: Shape {
    let points: [[Double]]
    var radius = customChartScatterRadius

    func path(in rect: CGRect) -> Path {
        var path = Path()
        for point in customChartPoints(points, in: rect, inset: customChartDotRadius) {
            path.addEllipse(
                in: CGRect(
                    x: point.x - radius, y: point.y - radius, width: radius * 2, height: radius * 2
                )
            )
        }
        return path
    }
}

struct CustomChartSeriesView: View {
    let series: CustomChartSeries
    /// The only line of a chart gets a faint fill under it.
    let isAlone: Bool

    var body: some View {
        let color = customChartColor(series.color)
        ZStack {
            if series.type == "scatter" {
                CustomChartDots(points: series.points).fill(color)
            } else if series.type == "bar" {
                CustomChartBars(points: series.points, baseline: series.baseline, latest: false)
                    .fill(color.opacity(0.45))
                CustomChartBars(points: series.points, baseline: series.baseline, latest: true)
                    .fill(color)
            } else {
                if (series.type == "area" || isAlone) && series.points.count > 1 {
                    CustomChartLine(
                        points: series.points, type: series.type, baseline: series.baseline, closed: true
                    )
                    .fill(
                        LinearGradient(
                            colors: [color.opacity(series.type == "area" ? 0.4 : 0.22), color.opacity(0)],
                            startPoint: .top, endPoint: .bottom
                        )
                    )
                }
                CustomChartLine(points: series.points, type: series.type, baseline: series.baseline)
                    .stroke(color, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                // The newest reading; one reading alone is only this dot.
                CustomChartDots(points: Array(series.points.suffix(1)), radius: customChartDotRadius)
                    .fill(color)
            }
            if let goal = series.goal {
                CustomChartLine(points: [[0, goal], [1, goal]], type: "line", baseline: series.baseline)
                    .stroke(color.opacity(0.8), style: StrokeStyle(lineWidth: 1, dash: [2, 3]))
            }
            if let trend = series.trend {
                CustomChartLine(points: trend, type: "line", baseline: series.baseline)
                    .stroke(color.opacity(0.6), style: StrokeStyle(lineWidth: 1.5, dash: [4, 4]))
            }
        }
    }
}

/// The one number of a chart, large, with its change beside it.
struct CustomChartHeroView: View {
    let series: CustomChartSeries

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 5) {
                Circle().fill(customChartColor(series.color)).frame(width: 7, height: 7)
                Text(verbatim: series.label)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(verbatim: series.figure?.text ?? series.latest)
                    .font(.system(size: 24, weight: .bold, design: .rounded))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    .layoutPriority(1)
                if let unit = series.figure?.unitText, !unit.isEmpty {
                    Text(verbatim: unit)
                        .font(.system(size: 12, weight: .medium, design: .rounded))
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                if let change = series.change {
                    CustomChangeView(change: change).font(.caption2).padding(.leading, 4)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// The lines, bars or dots the app worked out, under the number they show, or
/// a legend with each one's newest value.
struct CustomChartStyleView: View {
    let plan: CustomRenderPlan
    let showsTitle: Bool
    /// The Lock Screen has no height for the large number.
    var showsHero = true

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if showsTitle { CustomTitleView(plan: plan) }
            if plan.chartSeries.isEmpty {
                Text(verbatim: localizedWidgetString("widget.custom.chart.empty"))
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .minimumScaleFactor(0.7)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                if showsHero, let series = plan.chartHero {
                    CustomChartHeroView(series: series)
                } else {
                    legend
                }
                ZStack {
                    ForEach(Array(plan.chartSeries.enumerated()), id: \.offset) { _, series in
                        CustomChartSeriesView(series: series, isAlone: plan.chartHero != nil)
                    }
                }
                .padding(.vertical, customChartDotRadius)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .widgetAccentable()
                .accessibilityHidden(true)
                if let range = plan.chartRange {
                    HStack(spacing: 6) {
                        Text(verbatim: range)
                        Spacer(minLength: 2)
                        if plan.chartShowsExtent, let extent = plan.chartHero?.extent {
                            Text(verbatim: extent)
                        }
                    }
                    .font(.system(size: 10, design: .rounded))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                }
            }
        }
    }

    private var legend: some View {
        ForEach(Array(plan.chartSeries.prefix(plan.chartLegendRows).enumerated()), id: \.offset) { _, series in
            HStack(spacing: 5) {
                Circle().fill(customChartColor(series.color)).frame(width: 7, height: 7)
                Text(verbatim: series.label)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                Spacer(minLength: 2)
                if let change = series.change {
                    CustomChangeView(change: change).font(.caption2)
                }
                Text(verbatim: series.latest)
                    .font(.system(.caption, design: .rounded).weight(.semibold))
                    .lineLimit(1)
            }
            .accessibilityElement(children: .combine)
        }
    }
}

// MARK: - Lock Screen

struct CustomLockCircularView: View {
    let plan: CustomRenderPlan

    var body: some View {
        if let item = plan.items.first {
            if plan.style == "ring", let progress = item.value?.progress {
                Gauge(value: min(1, max(0, progress))) {
                    Image(systemName: item.symbol)
                } currentValueLabel: {
                    customValueText(item, energy: plan.energy)
                        .minimumScaleFactor(0.5)
                }
                .gaugeStyle(.accessoryCircular)
            } else {
                VStack(spacing: 0) {
                    Image(systemName: item.symbol)
                        .font(.caption)
                    customValueText(item, energy: plan.energy)
                        .font(.system(.headline, design: .rounded))
                        .minimumScaleFactor(0.5)
                        .lineLimit(1)
                }
            }
        }
    }
}

struct CustomLockRectangularView: View {
    let plan: CustomRenderPlan

    var body: some View {
        if plan.style == "chart" {
            CustomChartStyleView(plan: plan, showsTitle: false, showsHero: false)
        } else {
            rows
        }
    }

    private var rows: some View {
        VStack(alignment: .leading, spacing: 2) {
            ForEach(plan.items) { item in
                if plan.style == "bars", let progress = item.value?.progress {
                    Gauge(value: min(1, max(0, progress))) {
                        HStack {
                            Image(systemName: item.symbol)
                            Text(verbatim: item.label).lineLimit(1)
                            Spacer(minLength: 2)
                            if let change = item.change { CustomChangeView(change: change) }
                            customValueText(item, energy: plan.energy)
                        }
                        .font(.caption)
                    }
                    .gaugeStyle(.accessoryLinear)
                } else {
                    HStack {
                        Image(systemName: item.symbol)
                        Text(verbatim: item.label).lineLimit(1)
                        Spacer(minLength: 2)
                        if let change = item.change { CustomChangeView(change: change) }
                        customValueText(item, energy: plan.energy).fontWeight(.semibold)
                    }
                    .font(.caption)
                }
            }
        }
    }
}

struct CustomLockInlineView: View {
    let plan: CustomRenderPlan

    var body: some View {
        if let item = plan.items.first {
            if let value = item.value, value.unit == "since" {
                // A running clock cannot be joined into a string; the clock alone.
                Text(Date(timeIntervalSince1970: value.value), style: .timer)
            } else if let value = item.value {
                Text(verbatim: "\(item.label) \(customFormat(metric: item.key, value: value, energy: plan.energy).full)")
            } else {
                Text(verbatim: "\(item.label) –")
            }
        }
    }
}

// MARK: - Widget

@available(iOS 17.0, *)
struct CustomBackgroundView: View {
    let background: CustomWidgetBackground?

    var body: some View {
        if let ends = background?.ends {
            LinearGradient(
                colors: ends.map { customChartColor($0) }, startPoint: .topLeading, endPoint: .bottomTrailing
            )
        } else {
            Rectangle().fill(.fill.tertiary)
        }
    }
}

@available(iOS 17.0, *)
struct customWidget: Widget {
    let kind: String = "customWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: SelectCustomWidgetIntent.self, provider: CustomWidgetProvider()) { entry in
            CustomWidgetView(entry: entry)
                .containerBackground(for: .widget) {
                    CustomBackgroundView(background: entry.layout?.background)
                }
        }
        .configurationDisplayName("widget.custom.name")
        .description("widget.custom.description")
        .supportedFamilies([
            .systemSmall, .systemMedium, .systemLarge,
            .accessoryCircular, .accessoryRectangular, .accessoryInline,
        ])
    }
}
