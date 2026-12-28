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

    private enum CodingKeys: String, CodingKey {
        case id, name, family, style, metrics, accent, showTitle, standByFriendly, chart
    }

    init(
        id: String, name: String, family: String, style: String,
        metrics: [CustomWidgetMetricRef], accent: String, showTitle: Bool, standByFriendly: Bool,
        chart: CustomChartOptions? = nil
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
}

struct CustomChart: Decodable {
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
        case date, lastUpdated, energyUnit, metrics, links, charts
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        // A chart this version cannot read is dropped on its own, so it never
        // blanks the numbers of every other widget.
        let readCharts = try? container.decodeIfPresent([String: LossyDecodable<CustomChart>].self, forKey: .charts)
        self.init(
            date: try container.decodeIfPresent(String.self, forKey: .date),
            lastUpdated: try container.decodeIfPresent(Double.self, forKey: .lastUpdated),
            energyUnit: try container.decodeIfPresent(String.self, forKey: .energyUnit),
            metrics: try container.decode([String: CustomMetricValue].self, forKey: .metrics),
            links: try container.decodeIfPresent([String: String].self, forKey: .links),
            charts: readCharts?.compactMapValues { $0.value }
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
            metrics: [:], links: payload.links, charts: payload.charts
        )
    }
    return payload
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

private let customFamilyStyles: [String: [String]] = [
    "small": ["ring", "value", "bars", "rings", "chart"],
    "medium": ["grid", "bars", "ring", "list", "rings", "chart"],
    "large": ["list", "grid", "bars", "rings", "chart"],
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

/// An accent name, or "#rrggbb".
func customChartColor(_ value: String) -> Color {
    guard value.hasPrefix("#"), value.count == 7, let rgb = UInt32(value.dropFirst(), radix: 16) else {
        return customAccentColor(value)
    }
    return Color(
        red: Double((rgb >> 16) & 0xFF) / 255,
        green: Double((rgb >> 8) & 0xFF) / 255,
        blue: Double(rgb & 0xFF) / 255
    )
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
    let items: [CustomMetricItem]
    let energy: WidgetEnergyUnit
    /// Medium and large widgets can link each number; the others have one tap target.
    let linkable: Bool
    /// What the "chart" style draws. Empty until the app has sent the chart.
    let chartSeries: [CustomChartSeries]
    let chartLegendRows: Int
    private let chartLink: String?
    private let links: [String: String]

    init?(layout: CustomWidgetLayout, data: CustomWidgetData, family: WidgetFamily) {
        guard let familyKey = customFamilyKey(family) else { return nil }
        let allowed = customFamilyStyles[familyKey] ?? ["value"]
        let style = allowed.contains(layout.style) ? layout.style : allowed[0]
        var limit = customFamilyMaxMetrics[familyKey] ?? 1
        if style == "rings", let ringsLimit = customRingsMaxMetrics[familyKey] { limit = ringsLimit }
        if style == "chart", let chartLimit = customChartMaxMetrics[familyKey] { limit = chartLimit }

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
                    color: customAccentColor(ref.accent ?? layout.accent),
                    value: data.metrics[ref.metric]
                )
            )
        }
        guard !built.isEmpty else { return nil }

        self.style = style
        accent = customAccentColor(layout.accent)
        let start = customAccentOrder.firstIndex(of: layout.accent) ?? 0
        ringColors = (0..<built.count).map {
            customAccentColor(ownAccents[$0] ?? customAccentOrder[(start + $0) % customAccentOrder.count])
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
        chartLegendRows = customChartLegendRows[familyKey] ?? 1
        chartLink = chart?.link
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
        CustomWidgetEntry(date: Date(), layout: CustomWidgetSamples.layout, data: CustomWidgetSamples.data)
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
        return CustomWidgetEntry(date: Date(), layout: chosen, data: loadCustomWidgetData())
    }
}

// MARK: - Views

@available(iOS 17.0, *)
struct CustomWidgetView: View {
    let entry: CustomWidgetEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        let plan = entry.layout.flatMap { CustomRenderPlan(layout: $0, data: entry.data, family: family) }
        Group {
            if let plan = plan {
                switch family {
                case .accessoryCircular: CustomLockCircularView(plan: plan)
                case .accessoryRectangular: CustomLockRectangularView(plan: plan)
                case .accessoryInline: CustomLockInlineView(plan: plan)
                default: CustomHomeView(plan: plan)
                }
            } else {
                CustomEmptyView()
            }
        }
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

struct CustomHomeView: View {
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

/// A figure with its unit beside it, shared by every style.
struct CustomFigureView: View {
    let item: CustomMetricItem
    let energy: WidgetEnergyUnit
    let size: CGFloat

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 3) {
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

    var body: some View {
        VStack(spacing: plan.standBy ? 4 : 2) {
            CustomTitleView(plan: plan)
            if let first = plan.items.first {
                Image(systemName: first.symbol)
                    .font(.title3)
                    .foregroundStyle(first.color)
                    .widgetAccentable()
                CustomFigureView(item: first, energy: plan.energy, size: plan.standBy ? 54 : 34)
                Text(verbatim: first.label)
                    .font(plan.standBy ? .body : .caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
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
                Text(verbatim: first.label)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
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

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            CustomTitleView(plan: plan)
            if family == .systemSmall {
                // Rings above a compact legend.
                CustomConcentricRingsView(plan: plan)
                CustomRingsLegendView(plan: plan, size: 10)
            } else {
                HStack(spacing: 16) {
                    CustomConcentricRingsView(plan: plan)
                        .frame(maxWidth: family == .systemLarge ? 160 : 110)
                    CustomRingsLegendView(plan: plan, size: family == .systemLarge ? 15 : 13)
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
        let compact = plan.items.count > 3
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
                            CustomFigureView(item: item, energy: plan.energy, size: compact ? 13 : 15)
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
        VStack(alignment: .leading, spacing: 6) {
            CustomTitleView(plan: plan)
            ForEach(plan.items) { item in
                CustomItemLink(plan: plan, item: item) {
                    HStack(spacing: 8) {
                        Image(systemName: item.symbol)
                            .foregroundStyle(item.color)
                            .frame(width: 18)
                            .widgetAccentable()
                        Text(verbatim: item.label)
                            .font(.subheadline)
                            .lineLimit(1)
                        Spacer(minLength: 4)
                        CustomFigureView(item: item, energy: plan.energy, size: 17)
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

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            CustomTitleView(plan: plan)
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 10) {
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
                            CustomFigureView(item: item, energy: plan.energy, size: 22)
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

private let customChartDotRadius: CGFloat = 2.5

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

    func path(in rect: CGRect) -> Path {
        var path = Path()
        guard !points.isEmpty else { return path }
        let slot = barSlot(width: rect.width)
        let zero = rect.minY + (1 - CGFloat(baseline)) * rect.height
        for point in customChartPoints(points, in: rect, inset: slot / 2) {
            path.addRect(
                CGRect(
                    x: point.x - slot * 0.32, y: min(point.y, zero),
                    width: slot * 0.64, height: abs(zero - point.y)
                )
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

    func path(in rect: CGRect) -> Path {
        var path = Path()
        for point in customChartPoints(points, in: rect, inset: customChartDotRadius) {
            path.addEllipse(
                in: CGRect(
                    x: point.x - customChartDotRadius, y: point.y - customChartDotRadius,
                    width: customChartDotRadius * 2, height: customChartDotRadius * 2
                )
            )
        }
        return path
    }
}

struct CustomChartSeriesView: View {
    let series: CustomChartSeries

    var body: some View {
        let color = customChartColor(series.color)
        ZStack {
            // One reading has no line to draw, so it shows as a dot.
            if series.type == "scatter" || (series.type != "bar" && series.points.count == 1) {
                CustomChartDots(points: series.points).fill(color)
            } else if series.type == "bar" {
                CustomChartBars(points: series.points, baseline: series.baseline).fill(color.opacity(0.85))
            } else {
                if series.type == "area" {
                    CustomChartLine(
                        points: series.points, type: series.type, baseline: series.baseline, closed: true
                    )
                    .fill(color.opacity(0.2))
                }
                CustomChartLine(points: series.points, type: series.type, baseline: series.baseline)
                    .stroke(color, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
            }
            if let trend = series.trend {
                CustomChartLine(points: trend, type: "line", baseline: series.baseline)
                    .stroke(color.opacity(0.6), style: StrokeStyle(lineWidth: 1.5, dash: [4, 4]))
            }
        }
    }
}

/// The lines, bars or dots the app worked out, under a legend with each one's
/// newest value.
struct CustomChartStyleView: View {
    let plan: CustomRenderPlan
    let showsTitle: Bool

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
                ForEach(Array(plan.chartSeries.prefix(plan.chartLegendRows).enumerated()), id: \.offset) { _, series in
                    HStack(spacing: 5) {
                        Circle().fill(customChartColor(series.color)).frame(width: 7, height: 7)
                        Text(verbatim: series.label)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                        Spacer(minLength: 2)
                        Text(verbatim: series.latest)
                            .font(.system(.caption, design: .rounded).weight(.semibold))
                            .lineLimit(1)
                    }
                    .accessibilityElement(children: .combine)
                }
                ZStack {
                    ForEach(Array(plan.chartSeries.enumerated()), id: \.offset) { _, series in
                        CustomChartSeriesView(series: series)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .widgetAccentable()
                .accessibilityHidden(true)
            }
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
            CustomChartStyleView(plan: plan, showsTitle: false)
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
struct customWidget: Widget {
    let kind: String = "customWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: SelectCustomWidgetIntent.self, provider: CustomWidgetProvider()) { entry in
            CustomWidgetView(entry: entry)
                .containerBackground(.fill.tertiary, for: .widget)
        }
        .configurationDisplayName("widget.custom.name")
        .description("widget.custom.description")
        .supportedFamilies([
            .systemSmall, .systemMedium, .systemLarge,
            .accessoryCircular, .accessoryRectangular, .accessoryInline,
        ])
    }
}
