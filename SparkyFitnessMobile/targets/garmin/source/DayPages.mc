import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;
import Toybox.Time;
import Toybox.Timer;
import Toybox.WatchUi;

// The day pages: Water, Fasting, Steps and Weight. Each reads its topic from
// Storage on every draw (the phone's snapshot is the only source) and, where
// the page can write, hands the write to Link; the phone does the real work
// and the next snapshot brings the result back.
//
// Select does the page's main action, Menu its other choices. Up and down
// belong to the ViewLoop, which moves between pages.

// A swipe up or down moves the page loop. The pages' delegates take it
// themselves, so it does not depend on how a device turns a swipe into a
// next or previous page.
module PageSwipe {
    function handle(event as WatchUi.SwipeEvent) as Boolean {
        var loop = (Application.getApp() as SparkyFitnessApp).loop();
        if (loop == null) {
            return false;
        }
        var direction = event.getDirection();
        if (direction == WatchUi.SWIPE_UP) {
            return loop.changeView(WatchUi.ViewLoop.DIRECTION_NEXT);
        }
        if (direction == WatchUi.SWIPE_DOWN) {
            return loop.changeView(WatchUi.ViewLoop.DIRECTION_PREVIOUS);
        }
        return false;
    }
}

module DayPageDraw {
    const DESIGN_WIDTH = 416.0;
    const ML_PER_OZ = 29.5735d;
    const LB_PER_KG = 2.2046226d;

    // Resource strings are read once: loadResource on every frame of a swipe
    // is one of the slow things a page can do.
    var _strings as Dictionary<Object, String> = {} as Dictionary<Object, String>;

    function str(id as Object) as String {
        var cached = _strings.get(id);
        if (cached != null) {
            return cached;
        }
        var text = WatchUi.loadResource(id as Lang.ResourceId) as String;
        _strings.put(id, text);
        return text;
    }

    function scale(dc as Dc) as Float {
        return dc.getWidth() / DESIGN_WIDTH;
    }

    function centered(dc as Dc, x as Number or Float, y as Number or Float, font as Graphics.FontType, text as String, color as Number) as Void {
        dc.setColor(color, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, y, font, text, Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }

    function clear(dc as Dc) as Void {
        dc.setColor(GoalPalette.TEXT, GoalPalette.BACKGROUND);
        dc.clear();
    }

    // A progress ring around the screen edge, starting at the top.
    function ring(dc as Dc, fraction as Float, color as Number) as Void {
        var w = dc.getWidth();
        var radius = w / 2 - 8;
        var pen = (14 * scale(dc)).toNumber();
        dc.setPenWidth(pen);
        dc.setColor(GoalPalette.TRACK, Graphics.COLOR_TRANSPARENT);
        dc.drawCircle(w / 2, dc.getHeight() / 2, radius);
        if (fraction > 0.0) {
            var f = fraction > 1.0 ? 1.0 : fraction;
            var end = 90 - (f * 360.0).toNumber();
            dc.setColor(color, Graphics.COLOR_TRANSPARENT);
            if (f >= 1.0) {
                dc.drawCircle(w / 2, dc.getHeight() / 2, radius);
            } else {
                dc.drawArc(w / 2, dc.getHeight() / 2, radius, Graphics.ARC_CLOCKWISE, 90, end);
            }
        }
        dc.setPenWidth(1);
    }

    // A ring centred at (x, y) in design pixels, as Apple's pages draw them.
    function ringAt(dc as Dc, x as Float, y as Float, radius as Float, pen as Float, fraction as Float, color as Number) as Void {
        var k = scale(dc);
        var cx = (x * k).toNumber();
        var cy = (y * k).toNumber();
        var r = (radius * k).toNumber();
        dc.setPenWidth((pen * k).toNumber());
        dc.setColor(GoalPalette.TRACK, Graphics.COLOR_TRANSPARENT);
        dc.drawCircle(cx, cy, r);
        if (fraction > 0.0) {
            dc.setColor(color, Graphics.COLOR_TRANSPARENT);
            if (fraction >= 1.0) {
                dc.drawCircle(cx, cy, r);
            } else {
                dc.drawArc(cx, cy, r, Graphics.ARC_CLOCKWISE, 90, 90 - (fraction * 360.0).toNumber());
            }
        }
        dc.setPenWidth(1);
    }

    // A rounded chip at a place in design pixels.
    function chip(dc as Dc, x as Float, y as Float, width as Float, height as Float, fill as Number, label as String, color as Number) as Void {
        var k = scale(dc);
        dc.setColor(fill, Graphics.COLOR_TRANSPARENT);
        dc.fillRoundedRectangle((x * k).toNumber(), (y * k).toNumber(), (width * k).toNumber(), (height * k).toNumber(), (height * k / 2).toNumber());
        centered(dc, (x + width / 2) * k, (y + height / 2) * k, Graphics.FONT_XTINY, label, color);
    }

    // A full-width rounded button, label centred.
    function button(dc as Dc, top as Float, height as Float, fill as Number, label as String, color as Number) as Void {
        var k = scale(dc);
        var w = (236 * k).toNumber();
        var x = (dc.getWidth() - w) / 2;
        dc.setColor(fill, Graphics.COLOR_TRANSPARENT);
        dc.fillRoundedRectangle(x, (top * k).toNumber(), w, (height * k).toNumber(), (height * k / 2).toNumber());
        centered(dc, dc.getWidth() / 2, (top + height / 2) * k, Graphics.FONT_XTINY, label, color);
    }

    function notSynced(dc as Dc, title as String) as Void {
        var w = dc.getWidth();
        var k = scale(dc);
        centered(dc, w / 2, 62 * k, Graphics.FONT_XTINY, title, GoalPalette.SECONDARY_TEXT);
        var synced = SnapshotStore.syncedToday();
        centered(dc, w / 2, 190 * k, Graphics.FONT_XTINY, str(synced ? Rez.Strings.DayNothingYet : Rez.Strings.DayNotSynced), GoalPalette.TEXT);
        centered(dc, w / 2, 230 * k, Graphics.FONT_XTINY, str(synced ? Rez.Strings.DayNothingYet2 : Rez.Strings.DayNotSyncedLine2), GoalPalette.TEXT);
    }

    // The topic when it is for today, else null.
    function today(key as String) as Dictionary<String, Object?>? {
        var topic = Wire.dictionary(SnapshotStore.readValue(key));
        if (topic == null) {
            return null;
        }
        var day = Wire.string(topic.get("day"));
        if (day != null && !day.equals(SnapshotStore.today())) {
            return null;
        }
        return topic;
    }

    function amount(ml as Double, unit as String) as String {
        if (unit.equals("oz")) {
            return Format.whole(ml / ML_PER_OZ) + " oz";
        }
        if (unit.equals("liter")) {
            return (ml / 1000.0d).format("%.1f") + " L";
        }
        return Format.whole(ml) + " ml";
    }

    function scaleOf(px as Number) as Float {
        return px / DESIGN_WIDTH;
    }

    function weightText(kg as Double, unit as String) as String {
        var shown = unit.equals("lb") ? kg * LB_PER_KG : kg;
        return shown.format("%.1f") + " " + unit;
    }
}

// What every day page shares: the actions its delegate calls.
class DayPageView extends WatchUi.View {
    function initialize() {
        View.initialize();
    }

    // Select. True when the page took it.
    function onAction() as Boolean {
        return false;
    }

    // A touch at this screen position; by default the same as Select.
    function onTapAt(x as Number, y as Number) as Boolean {
        return onAction();
    }

    // Menu (long press of Up on most watches).
    function onOptions() as Boolean {
        return false;
    }
}

class DayPageDelegate extends WatchUi.BehaviorDelegate {
    private var _view as DayPageView;

    function initialize(view as DayPageView) {
        BehaviorDelegate.initialize();
        _view = view;
    }

    function onSelect() as Boolean {
        return _view.onAction();
    }

    function onMenu() as Boolean {
        return _view.onOptions();
    }

    function onSwipe(event as WatchUi.SwipeEvent) as Boolean {
        return PageSwipe.handle(event);
    }

    function onTap(clickEvent as WatchUi.ClickEvent) as Boolean {
        var at = clickEvent.getCoordinates();
        return _view.onTapAt(at[0], at[1]);
    }
}

// --- Water ---------------------------------------------------------------

class WaterView extends DayPageView {
    // Millilitres logged here that the phone's total does not hold yet, and
    // the total they were added to; they show until the topic changes.
    private var _pendingMl as Double = 0.0d;
    private var _pendingBase as Double = -1.0d;

    function initialize() {
        DayPageView.initialize();
    }

    private function consumed(topic as Dictionary<String, Object?>) as Double {
        var base = Wire.number(topic.get("consumedMl"));
        base = base != null ? base : 0.0d;
        if (_pendingMl > 0.0d && base != _pendingBase) {
            _pendingMl = 0.0d;
        }
        return base + _pendingMl;
    }

    // Rows under the bottle, as on the Apple Watch: one per container, a
    // touch on it logs that container. Two fit the round screen.
    private const ROW_COUNT = 2;
    private const ROW_TOP = 262.0;
    private const ROW_HEIGHT = 50.0;
    private const ROW_GAP = 6.0;
    private const ROW_WIDTH = 236.0;
    private const ROW_FILL = 0x16262E;

    // The bottle's outline in the Apple Watch's 70 x 130 drawing space.
    private const BOTTLE = [
        [26, 6], [26, 23], [23, 23], [23, 28], [20, 33], [14, 38], [12, 42], [12, 112],
        [13, 119], [20, 124], [35, 124], [50, 124], [57, 119], [58, 112], [58, 42],
        [56, 38], [50, 33], [47, 28], [47, 23], [44, 23], [44, 6]
    ] as Array<Array<Number> >;

    function onUpdate(dc as Dc) as Void {
        DayPageDraw.clear(dc);
        var w = dc.getWidth();
        var h = dc.getHeight();
        var k = DayPageDraw.scale(dc);
        var topic = DayPageDraw.today(SnapshotStore.KEY_WATER);
        if (topic == null) {
            DayPageDraw.notSynced(dc, DayPageDraw.str(Rez.Strings.PageWater));
            return;
        }
        var unit = Wire.string(topic.get("unit"));
        unit = unit != null ? unit : "ml";
        var total = consumed(topic);
        var goal = Wire.number(topic.get("goalMl"));
        var fraction = goal != null && goal > 0.0d ? (total / goal).toFloat() : 0.0;
        if (fraction > 1.0) {
            fraction = 1.0;
        }
        drawBottle(dc, 84 * k, 58 * k, 1.18 * k, fraction);

        // The total beside the bottle, then the share of the goal.
        var left = 184 * k;
        dc.setColor(GoalPalette.FAT, Graphics.COLOR_TRANSPARENT);
        dc.drawText(left, 112 * k, Graphics.FONT_MEDIUM, DayPageDraw.amount(total, unit), Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        if (goal != null && goal > 0.0d) {
            var line = (fraction * 100.0).toNumber().format("%d") + "% " + Lang.format(DayPageDraw.str(Rez.Strings.WaterOfGoal), [DayPageDraw.amount(goal, unit)]);
            dc.setColor(GoalPalette.SECONDARY_TEXT, Graphics.COLOR_TRANSPARENT);
            dc.drawText(left, 158 * k, Graphics.FONT_XTINY, line, Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        }

        var list = containers();
        if (list.size() == 0) {
            DayPageDraw.centered(dc, w / 2, h * 0.78, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WaterNoDrinks), GoalPalette.SECONDARY_TEXT);
            return;
        }
        for (var i = 0; i < list.size() && i < ROW_COUNT; i++) {
            var c = Wire.dictionary(list[i]);
            if (c != null) {
                drawRow(dc, i, c, unit, k);
            }
        }
    }

    private function rowTop(index as Number, k as Float) as Float {
        return (ROW_TOP + index * (ROW_HEIGHT + ROW_GAP)) * k;
    }

    private function drawRow(dc as Dc, index as Number, container as Dictionary<String, Object?>, unit as String, k as Float) as Void {
        var w = dc.getWidth();
        var rowWidth = ROW_WIDTH * k;
        var x = (w - rowWidth) / 2;
        var y = rowTop(index, k);
        var rowHeight = ROW_HEIGHT * k;
        dc.setColor(ROW_FILL, Graphics.COLOR_TRANSPARENT);
        dc.fillRoundedRectangle(x, y, rowWidth, rowHeight, rowHeight / 2);
        var mid = y + rowHeight / 2;
        // A drop: a disc with a point on it.
        dc.setColor(GoalPalette.FAT, Graphics.COLOR_TRANSPARENT);
        var dropX = x + 24 * k;
        dc.fillCircle(dropX, mid + 3 * k, 7 * k);
        dc.fillPolygon([[dropX - 6 * k, mid + 1 * k], [dropX, mid - 12 * k], [dropX + 6 * k, mid + 1 * k]]);
        var name = Wire.string(container.get("name"));
        dc.setColor(GoalPalette.TEXT, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x + 44 * k, mid, Graphics.FONT_XTINY, name != null ? name : "", Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        var ml = Wire.number(container.get("ml"));
        if (ml != null) {
            dc.setColor(GoalPalette.SECONDARY_TEXT, Graphics.COLOR_TRANSPARENT);
            dc.drawText(x + rowWidth - 16 * k, mid, Graphics.FONT_XTINY, DayPageDraw.amount(ml, unit), Graphics.TEXT_JUSTIFY_RIGHT | Graphics.TEXT_JUSTIFY_VCENTER);
        }
    }

    // The bottle of the Apple Watch page: an outline, filled from the bottom
    // to the share of the goal.
    private function drawBottle(dc as Dc, x as Float, y as Float, scale as Float, fraction as Float) as Void {
        var points = [] as Array<Graphics.Point2D>;
        for (var i = 0; i < BOTTLE.size(); i++) {
            points.add([x + BOTTLE[i][0] * scale, y + BOTTLE[i][1] * scale]);
        }
        dc.setColor(GoalPalette.TRACK, Graphics.COLOR_TRANSPARENT);
        dc.fillPolygon(points as Array<Graphics.Point2D>);
        if (fraction > 0.0) {
            var top = y + 6 * scale;
            var height = 118 * scale;
            var fillTop = top + height * (1.0 - fraction);
            dc.setClip(x, fillTop, 70 * scale, y + 130 * scale - fillTop);
            dc.setColor(GoalPalette.FAT, Graphics.COLOR_TRANSPARENT);
            dc.fillPolygon(points as Array<Graphics.Point2D>);
            dc.clearClip();
        }
        dc.setPenWidth(2);
        dc.setColor(GoalPalette.SECONDARY_TEXT, Graphics.COLOR_TRANSPARENT);
        for (var i = 0; i < points.size(); i++) {
            var next = points[(i + 1) % points.size()];
            dc.drawLine(points[i][0], points[i][1], next[0], next[1]);
        }
        dc.setPenWidth(1);
    }

    // A touch on a row logs that container; anywhere else logs the first.
    function onTapAt(x as Number, y as Number) as Boolean {
        var list = containers();
        var k = DayPageDraw.DESIGN_WIDTH > 0.0 ? System.getDeviceSettings().screenWidth / DayPageDraw.DESIGN_WIDTH : 1.0;
        for (var i = 0; i < list.size() && i < ROW_COUNT; i++) {
            var top = rowTop(i, k);
            if (y >= top && y < top + ROW_HEIGHT * k) {
                drinkAt(i);
                return true;
            }
        }
        return onAction();
    }

    private function containers() as Array<Object?> {
        var topic = DayPageDraw.today(SnapshotStore.KEY_WATER);
        var list = topic != null ? Wire.array(topic.get("containers")) : null;
        return list != null ? list : [] as Array<Object?>;
    }

    private function firstContainer(topic as Dictionary<String, Object?>) as Dictionary<String, Object?>? {
        var list = Wire.array(topic.get("containers"));
        return list != null && list.size() > 0 ? Wire.dictionary(list[0]) : null;
    }

    // Logs one drink of the container with this id.
    function drink(container as Dictionary<String, Object?>) as Void {
        var id = Wire.number(container.get("id"));
        var ml = Wire.number(container.get("ml"));
        var link = (Application.getApp() as SparkyFitnessApp).link();
        if (id == null || link == null) {
            return;
        }
        var topic = DayPageDraw.today(SnapshotStore.KEY_WATER);
        var base = topic != null ? Wire.number(topic.get("consumedMl")) : null;
        _pendingBase = base != null ? base : 0.0d;
        _pendingMl += ml != null ? ml : 0.0d;
        link.sendWaterIntake(id.toNumber());
        WatchUi.requestUpdate();
    }

    function onAction() as Boolean {
        var topic = DayPageDraw.today(SnapshotStore.KEY_WATER);
        var first = topic != null ? firstContainer(topic) : null;
        if (first != null) {
            drink(first);
        }
        return true;
    }

    function onOptions() as Boolean {
        var list = containers();
        if (list.size() == 0) {
            return true;
        }
        var menu = new WatchUi.Menu2({:title => DayPageDraw.str(Rez.Strings.WaterMenuTitle)});
        for (var i = 0; i < list.size(); i++) {
            var c = Wire.dictionary(list[i]);
            if (c != null) {
                var name = Wire.string(c.get("name"));
                var ml = Wire.number(c.get("ml"));
                menu.addItem(new WatchUi.MenuItem(name != null ? name : "", ml != null ? DayPageDraw.amount(ml, "ml") : null, i, {}));
            }
        }
        WatchUi.pushView(menu, new WaterMenuDelegate(self), WatchUi.SLIDE_LEFT);
        return true;
    }

    function drinkAt(index as Number) as Void {
        var list = containers();
        if (index >= 0 && index < list.size()) {
            var c = Wire.dictionary(list[index]);
            if (c != null) {
                drink(c);
            }
        }
    }
}

class WaterMenuDelegate extends WatchUi.Menu2InputDelegate {
    private var _view as WaterView;

    function initialize(view as WaterView) {
        Menu2InputDelegate.initialize();
        _view = view;
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        _view.drinkAt(item.getId() as Number);
        WatchUi.popView(WatchUi.SLIDE_RIGHT);
    }
}

// --- Fasting -------------------------------------------------------------

class FastingView extends DayPageView {
    private const ROW_TOP = 110.0;
    private const PRESETS = [["16-8", "16:8"], ["18-6", "18:6"], ["20-4", "20:4"]];
    private var _timer as Timer.Timer;

    function initialize() {
        DayPageView.initialize();
        _timer = new Timer.Timer();
    }

    function onShow() as Void {
        _timer.start(method(:tick), 30000, true);
    }

    function onHide() as Void {
        _timer.stop();
    }

    function tick() as Void {
        WatchUi.requestUpdate();
    }

    private function fast() as Dictionary<String, Object?>? {
        var topic = Wire.dictionary(SnapshotStore.readValue(SnapshotStore.KEY_FASTING));
        if (topic == null || !Wire.flag(topic.get("known"))) {
            return null;
        }
        return Wire.dictionary(topic.get("fast"));
    }

    private function known() as Boolean {
        var topic = Wire.dictionary(SnapshotStore.readValue(SnapshotStore.KEY_FASTING));
        return topic != null && Wire.flag(topic.get("known"));
    }

    private function hm(seconds as Number) as String {
        var s = seconds < 0 ? 0 : seconds;
        var minutes = s / 60;
        return (minutes / 60).format("%d") + ":" + (minutes % 60).format("%02d");
    }

    private function clock(seconds as Number) as String {
        var s = seconds < 0 ? 0 : seconds;
        var hours = s / 3600;
        var minutes = (s % 3600) / 60;
        if (hours > 0) {
            return hours.format("%d") + "h " + minutes.format("%02d") + "m";
        }
        return minutes.format("%d") + ":" + (s % 60).format("%02d");
    }

    function onUpdate(dc as Dc) as Void {
        DayPageDraw.clear(dc);
        var k = DayPageDraw.scale(dc);
        var cx = dc.getWidth() / 2;
        var title = DayPageDraw.str(Rez.Strings.PageFasting);
        if (!known()) {
            DayPageDraw.notSynced(dc, title);
            return;
        }
        var running = fast();
        if (running == null) {
            DayPageDraw.centered(dc, cx, 70 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.FastNone), GoalPalette.SECONDARY_TEXT);
            for (var i = 0; i < PRESETS.size(); i++) {
                DayPageDraw.button(dc, ROW_TOP + i * 66.0, 56.0, 0x1E7A3C, "Start " + PRESETS[i][1], GoalPalette.TEXT);
            }
            return;
        }
        var started = Wire.number(running.get("startedAt"));
        var target = Wire.number(running.get("targetEndAt"));
        var now = Time.now().value();
        var elapsed = started != null ? now - started.toNumber() : 0;
        var fraction = 0.0;
        if (started != null && target != null && target > started) {
            fraction = elapsed.toFloat() / (target - started).toFloat();
        }
        var reached = fraction >= 1.0;
        var label = Wire.string(running.get("label"));
        var head = label != null ? title + " · " + label : title;
        DayPageDraw.centered(dc, cx, 62 * k, Graphics.FONT_XTINY, head, GoalPalette.SECONDARY_TEXT);
        DayPageDraw.ringAt(dc, 208.0, 190.0, 88.0, 14.0, fraction, reached ? 0x30D158 : 0xFF9F0A);
        DayPageDraw.centered(dc, cx, 190 * k, Graphics.FONT_TINY, clock(elapsed), GoalPalette.TEXT);
        if (target != null) {
            var sub = reached
                ? DayPageDraw.str(Rez.Strings.FastGoalReached)
                : Lang.format(DayPageDraw.str(Rez.Strings.FastLeft), [clock(target.toNumber() - now)]);
            DayPageDraw.centered(dc, cx, 300 * k, Graphics.FONT_XTINY, sub, reached ? 0x30D158 : GoalPalette.SECONDARY_TEXT);
        }
        DayPageDraw.button(dc, 328.0, 50.0, 0x7A1E1E, DayPageDraw.str(Rez.Strings.FastEnd), GoalPalette.TEXT);
    }

    // Idle: tap a preset to start. Running: tap End fast (below the ring).
    function onTapAt(x as Number, y as Number) as Boolean {
        if (!known()) {
            return false;
        }
        var d = y / DayPageDraw.scaleOf(System.getDeviceSettings().screenWidth);
        var link = (Application.getApp() as SparkyFitnessApp).link();
        if (link == null) {
            return false;
        }
        if (fast() != null) {
            if (d >= 320.0) {
                // Ending asks first, like the Apple Watch's confirmation.
                return onOptions();
            }
            return false;
        }
        for (var i = 0; i < PRESETS.size(); i++) {
            var top = ROW_TOP + i * 66.0;
            if (d >= top && d <= top + 56.0) {
                link.sendFastStart(PRESETS[i][0]);
                return true;
            }
        }
        return false;
    }

    function onAction() as Boolean {
        return onOptions();
    }

    function onOptions() as Boolean {
        if (!known()) {
            return true;
        }
        var running = fast() != null;
        var menu = new WatchUi.Menu2({:title => DayPageDraw.str(Rez.Strings.PageFasting)});
        if (running) {
            menu.addItem(new WatchUi.MenuItem(DayPageDraw.str(Rez.Strings.FastEnd), null, :end, {}));
        } else {
            menu.addItem(new WatchUi.MenuItem("16:8", null, "16-8", {}));
            menu.addItem(new WatchUi.MenuItem("18:6", null, "18-6", {}));
            menu.addItem(new WatchUi.MenuItem("20:4", null, "20-4", {}));
        }
        WatchUi.pushView(menu, new FastingMenuDelegate(), WatchUi.SLIDE_LEFT);
        return true;
    }
}

class FastingMenuDelegate extends WatchUi.Menu2InputDelegate {
    function initialize() {
        Menu2InputDelegate.initialize();
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var link = (Application.getApp() as SparkyFitnessApp).link();
        var id = item.getId();
        if (link != null) {
            if (id == :end) {
                link.sendFastEnd();
            } else {
                link.sendFastStart(id as String);
            }
        }
        WatchUi.popView(WatchUi.SLIDE_RIGHT);
    }
}

// --- Steps ---------------------------------------------------------------

class StepsView extends DayPageView {
    function initialize() {
        DayPageView.initialize();
    }

    function onUpdate(dc as Dc) as Void {
        DayPageDraw.clear(dc);
        var w = dc.getWidth();
        var title = DayPageDraw.str(Rez.Strings.PageSteps);
        var topic = DayPageDraw.today(SnapshotStore.KEY_STEPS);
        if (topic == null) {
            DayPageDraw.notSynced(dc, title);
            return;
        }
        var count = Wire.number(topic.get("count"));
        var goal = Wire.number(topic.get("goal"));
        count = count != null ? count : 0.0d;
        var fraction = goal != null && goal > 0.0d ? (count / goal).toFloat() : 0.0;
        var k = DayPageDraw.scale(dc);
        var cx = w / 2;
        var done = fraction >= 1.0;
        DayPageDraw.centered(dc, cx, 62 * k, Graphics.FONT_XTINY, title, GoalPalette.SECONDARY_TEXT);
        DayPageDraw.ringAt(dc, 208.0, 196.0, 90.0, 16.0, fraction, done ? 0x30D158 : 0x66D4CF);
        DayPageDraw.centered(dc, cx, 196 * k, Graphics.FONT_SMALL, Format.whole(count), GoalPalette.TEXT);
        if (goal != null) {
            DayPageDraw.centered(dc, cx, 328 * k, Graphics.FONT_XTINY,
                Lang.format(DayPageDraw.str(Rez.Strings.StepsOfGoal), [Format.whole(goal)]), GoalPalette.SECONDARY_TEXT);
        }
    }
}

// --- Weight --------------------------------------------------------------

class WeightView extends DayPageView {
    function initialize() {
        DayPageView.initialize();
    }

    private function topic() as Dictionary<String, Object?>? {
        return DayPageDraw.today(SnapshotStore.KEY_WEIGHT);
    }

    function onUpdate(dc as Dc) as Void {
        DayPageDraw.clear(dc);
        var w = dc.getWidth();
        var title = DayPageDraw.str(Rez.Strings.PageWeight);
        var data = topic();
        if (data == null) {
            DayPageDraw.notSynced(dc, title);
            return;
        }
        var unit = Wire.string(data.get("unit"));
        unit = unit != null ? unit : "kg";
        var today = Wire.number(data.get("todayKg"));
        var last = Wire.number(data.get("lastKg"));
        var shown = today != null ? today : last;
        var k = DayPageDraw.scale(dc);
        DayPageDraw.centered(dc, w / 2, 62 * k, Graphics.FONT_XTINY, title, GoalPalette.SECONDARY_TEXT);
        if (shown == null) {
            DayPageDraw.centered(dc, w / 2, 190 * k, Graphics.FONT_SMALL, DayPageDraw.str(Rez.Strings.WeightNone), GoalPalette.TEXT);
        } else {
            DayPageDraw.centered(dc, w / 2, 170 * k, Graphics.FONT_MEDIUM, DayPageDraw.weightText(shown, unit), GoalPalette.TEXT);
            var which = today != null ? Rez.Strings.WeightToday : Rez.Strings.WeightLast;
            DayPageDraw.centered(dc, w / 2, 235 * k, Graphics.FONT_XTINY, DayPageDraw.str(which), GoalPalette.SECONDARY_TEXT);
        }
        DayPageDraw.button(dc, 300.0, 56.0, 0x1E5A7A, DayPageDraw.str(Rez.Strings.WeightEntryTitle), GoalPalette.TEXT);
    }

    function onTapAt(x as Number, y as Number) as Boolean {
        return y / DayPageDraw.scaleOf(System.getDeviceSettings().screenWidth) >= 290.0 ? onAction() : false;
    }

    function onAction() as Boolean {
        var data = topic();
        if (data == null) {
            return true;
        }
        var unit = Wire.string(data.get("unit"));
        unit = unit != null ? unit : "kg";
        var today = Wire.number(data.get("todayKg"));
        var last = Wire.number(data.get("lastKg"));
        var start = today != null ? today : (last != null ? last : 70.0d);
        var entry = new WeightEntryView(start, unit);
        WatchUi.pushView(entry, new WeightEntryDelegate(entry), WatchUi.SLIDE_LEFT);
        return true;
    }
}

// Up and Down change the weight by a step; Select saves.
class WeightEntryView extends WatchUi.View {
    private var _kg as Double;
    private var _unit as String;
    private var _big as Boolean = false;

    function initialize(kg as Double, unit as String) {
        View.initialize();
        _unit = unit;
        // Held in the display unit so the step is a round number in it.
        var shown = unit.equals("lb") ? kg * DayPageDraw.LB_PER_KG : kg;
        _kg = Math.round(shown * 10.0d) / 10.0d;
    }

    function step(direction as Number) as Void {
        _kg += direction * (_big ? 1.0d : 0.1d);
        if (_kg < 1.0d) {
            _kg = 1.0d;
        }
        WatchUi.requestUpdate();
    }

    function toggleStep() as Void {
        _big = !_big;
        WatchUi.requestUpdate();
    }

    // The value in kg, for the wire.
    function valueKg() as Double {
        return _unit.equals("lb") ? _kg / DayPageDraw.LB_PER_KG : _kg;
    }

    function onUpdate(dc as Dc) as Void {
        DayPageDraw.clear(dc);
        var w = dc.getWidth();
        var k = DayPageDraw.scale(dc);
        DayPageDraw.centered(dc, w / 2, 62 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WeightEntryTitle), GoalPalette.SECONDARY_TEXT);
        DayPageDraw.centered(dc, w / 2, 170 * k, Graphics.FONT_NUMBER_HOT, _kg.format("%.1f"), GoalPalette.TEXT);
        DayPageDraw.centered(dc, w / 2, 245 * k, Graphics.FONT_XTINY, _unit + (_big ? "  ±1" : "  ±0.1"), GoalPalette.SECONDARY_TEXT);
        // Minus and plus, for touch; the Up and Down buttons do the same.
        DayPageDraw.centered(dc, 70 * k, 170 * k, Graphics.FONT_MEDIUM, "-", GoalPalette.EXTRA[3]);
        DayPageDraw.centered(dc, 346 * k, 170 * k, Graphics.FONT_MEDIUM, "+", GoalPalette.EXTRA[3]);
        DayPageDraw.button(dc, 296.0, 56.0, 0x1E7A3C, DayPageDraw.str(Rez.Strings.WeightSave), GoalPalette.TEXT);
    }
}

class WeightEntryDelegate extends WatchUi.BehaviorDelegate {
    private var _view as WeightEntryView;

    function initialize(view as WeightEntryView) {
        BehaviorDelegate.initialize();
        _view = view;
    }

    function onPreviousPage() as Boolean {
        _view.step(1);
        return true;
    }

    function onNextPage() as Boolean {
        _view.step(-1);
        return true;
    }

    function onMenu() as Boolean {
        _view.toggleStep();
        return true;
    }

    function onSelect() as Boolean {
        var link = (Application.getApp() as SparkyFitnessApp).link();
        if (link != null) {
            link.sendCheckIn(_view.valueKg());
        }
        WatchUi.popView(WatchUi.SLIDE_RIGHT);
        return true;
    }

    function onTap(clickEvent as WatchUi.ClickEvent) as Boolean {
        var at = clickEvent.getCoordinates();
        var k = DayPageDraw.scaleOf(System.getDeviceSettings().screenWidth);
        var x = at[0] / k;
        var y = at[1] / k;
        if (y >= 290.0) {
            return onSelect();
        }
        if (y >= 110.0 && y <= 230.0) {
            if (x < 140.0) {
                _view.step(-1);
                return true;
            }
            if (x > 276.0) {
                _view.step(1);
                return true;
            }
        }
        return false;
    }
}
