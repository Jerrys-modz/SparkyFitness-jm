import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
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

module DayPageDraw {
    const DESIGN_WIDTH = 416.0;
    const ML_PER_OZ = 29.5735d;
    const LB_PER_KG = 2.2046226d;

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

    function notSynced(dc as Dc, title as String) as Void {
        var w = dc.getWidth();
        var h = dc.getHeight();
        centered(dc, w / 2, h * 0.3, Graphics.FONT_SMALL, title, GoalPalette.TEXT);
        dc.setColor(GoalPalette.SECONDARY_TEXT, Graphics.COLOR_TRANSPARENT);
        dc.drawText(w / 2, h * 0.55, Graphics.FONT_XTINY, WatchUi.loadResource(Rez.Strings.DayNotSynced) as String,
            Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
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

    function onTap(clickEvent as WatchUi.ClickEvent) as Boolean {
        return _view.onAction();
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

    function onUpdate(dc as Dc) as Void {
        DayPageDraw.clear(dc);
        var w = dc.getWidth();
        var h = dc.getHeight();
        var topic = DayPageDraw.today(SnapshotStore.KEY_WATER);
        if (topic == null) {
            DayPageDraw.notSynced(dc, WatchUi.loadResource(Rez.Strings.PageWater) as String);
            return;
        }
        var unit = Wire.string(topic.get("unit"));
        unit = unit != null ? unit : "ml";
        var total = consumed(topic);
        var goal = Wire.number(topic.get("goalMl"));
        var fraction = goal != null && goal > 0.0d ? (total / goal).toFloat() : 0.0;
        DayPageDraw.ring(dc, fraction, GoalPalette.FAT);
        DayPageDraw.centered(dc, w / 2, h * 0.28, Graphics.FONT_SMALL, WatchUi.loadResource(Rez.Strings.PageWater) as String, GoalPalette.SECONDARY_TEXT);
        DayPageDraw.centered(dc, w / 2, h * 0.46, Graphics.FONT_NUMBER_MEDIUM, DayPageDraw.amount(total, unit), GoalPalette.TEXT);
        if (goal != null && goal > 0.0d) {
            var line = Lang.format(WatchUi.loadResource(Rez.Strings.WaterOfGoal) as String, [DayPageDraw.amount(goal, unit)]);
            DayPageDraw.centered(dc, w / 2, h * 0.62, Graphics.FONT_XTINY, line, GoalPalette.SECONDARY_TEXT);
        }
        var primary = firstContainer(topic);
        var hint = primary != null
            ? Lang.format(WatchUi.loadResource(Rez.Strings.WaterSelectToLog) as String, [Wire.string(primary.get("name"))])
            : WatchUi.loadResource(Rez.Strings.WaterNoDrinks) as String;
        DayPageDraw.centered(dc, w / 2, h * 0.76, Graphics.FONT_XTINY, hint, GoalPalette.FAT);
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
        var menu = new WatchUi.Menu2({:title => WatchUi.loadResource(Rez.Strings.WaterMenuTitle) as String});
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

    function onUpdate(dc as Dc) as Void {
        DayPageDraw.clear(dc);
        var w = dc.getWidth();
        var h = dc.getHeight();
        var title = WatchUi.loadResource(Rez.Strings.PageFasting) as String;
        if (!known()) {
            DayPageDraw.notSynced(dc, title);
            return;
        }
        var running = fast();
        if (running == null) {
            DayPageDraw.ring(dc, 0.0, GoalPalette.CARBS);
            DayPageDraw.centered(dc, w / 2, h * 0.3, Graphics.FONT_SMALL, title, GoalPalette.SECONDARY_TEXT);
            DayPageDraw.centered(dc, w / 2, h * 0.5, Graphics.FONT_SMALL, WatchUi.loadResource(Rez.Strings.FastNone) as String, GoalPalette.TEXT);
            DayPageDraw.centered(dc, w / 2, h * 0.68, Graphics.FONT_XTINY, WatchUi.loadResource(Rez.Strings.FastSelectToStart) as String, GoalPalette.CARBS);
            return;
        }
        var started = Wire.number(running.get("startedAt"));
        var target = Wire.number(running.get("targetEndAt"));
        var now = Time.now().value();
        var elapsed = started != null ? now - started.toNumber() : 0;
        var fraction = 0.0;
        if (started != null && target != null && target > started) {
            fraction = (elapsed.toFloat() / (target - started).toFloat());
        }
        DayPageDraw.ring(dc, fraction, GoalPalette.CARBS);
        var label = Wire.string(running.get("label"));
        DayPageDraw.centered(dc, w / 2, h * 0.28, Graphics.FONT_SMALL, label != null ? label : title, GoalPalette.SECONDARY_TEXT);
        DayPageDraw.centered(dc, w / 2, h * 0.46, Graphics.FONT_NUMBER_MEDIUM, hm(elapsed), GoalPalette.TEXT);
        var sub;
        if (target == null) {
            sub = "";
        } else if (now >= target.toNumber()) {
            sub = WatchUi.loadResource(Rez.Strings.FastGoalReached) as String;
        } else {
            sub = Lang.format(WatchUi.loadResource(Rez.Strings.FastLeft) as String, [hm(target.toNumber() - now)]);
        }
        DayPageDraw.centered(dc, w / 2, h * 0.62, Graphics.FONT_XTINY, sub, GoalPalette.SECONDARY_TEXT);
        DayPageDraw.centered(dc, w / 2, h * 0.76, Graphics.FONT_XTINY, WatchUi.loadResource(Rez.Strings.FastSelectToEnd) as String, GoalPalette.CARBS);
    }

    function onAction() as Boolean {
        return onOptions();
    }

    function onOptions() as Boolean {
        if (!known()) {
            return true;
        }
        var running = fast() != null;
        var menu = new WatchUi.Menu2({:title => WatchUi.loadResource(Rez.Strings.PageFasting) as String});
        if (running) {
            menu.addItem(new WatchUi.MenuItem(WatchUi.loadResource(Rez.Strings.FastEnd) as String, null, :end, {}));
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
        var h = dc.getHeight();
        var title = WatchUi.loadResource(Rez.Strings.PageSteps) as String;
        var topic = DayPageDraw.today(SnapshotStore.KEY_STEPS);
        if (topic == null) {
            DayPageDraw.notSynced(dc, title);
            return;
        }
        var count = Wire.number(topic.get("count"));
        var goal = Wire.number(topic.get("goal"));
        count = count != null ? count : 0.0d;
        var fraction = goal != null && goal > 0.0d ? (count / goal).toFloat() : 0.0;
        DayPageDraw.ring(dc, fraction, GoalPalette.PROTEIN);
        DayPageDraw.centered(dc, w / 2, h * 0.28, Graphics.FONT_SMALL, title, GoalPalette.SECONDARY_TEXT);
        DayPageDraw.centered(dc, w / 2, h * 0.46, Graphics.FONT_NUMBER_MEDIUM, Format.whole(count), GoalPalette.TEXT);
        if (goal != null) {
            var line = Lang.format(WatchUi.loadResource(Rez.Strings.StepsOfGoal) as String, [Format.whole(goal)]);
            DayPageDraw.centered(dc, w / 2, h * 0.62, Graphics.FONT_XTINY, line, GoalPalette.SECONDARY_TEXT);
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
        var h = dc.getHeight();
        var title = WatchUi.loadResource(Rez.Strings.PageWeight) as String;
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
        DayPageDraw.centered(dc, w / 2, h * 0.28, Graphics.FONT_SMALL, title, GoalPalette.SECONDARY_TEXT);
        if (shown == null) {
            DayPageDraw.centered(dc, w / 2, h * 0.5, Graphics.FONT_SMALL, WatchUi.loadResource(Rez.Strings.WeightNone) as String, GoalPalette.TEXT);
        } else {
            DayPageDraw.centered(dc, w / 2, h * 0.46, Graphics.FONT_NUMBER_MEDIUM, DayPageDraw.weightText(shown, unit), GoalPalette.TEXT);
            var which = today != null ? Rez.Strings.WeightToday : Rez.Strings.WeightLast;
            DayPageDraw.centered(dc, w / 2, h * 0.62, Graphics.FONT_XTINY, WatchUi.loadResource(which) as String, GoalPalette.SECONDARY_TEXT);
        }
        DayPageDraw.centered(dc, w / 2, h * 0.76, Graphics.FONT_XTINY, WatchUi.loadResource(Rez.Strings.WeightSelectToLog) as String, GoalPalette.EXTRA[0]);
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
        var h = dc.getHeight();
        DayPageDraw.centered(dc, w / 2, h * 0.26, Graphics.FONT_SMALL, WatchUi.loadResource(Rez.Strings.WeightEntryTitle) as String, GoalPalette.SECONDARY_TEXT);
        DayPageDraw.centered(dc, w / 2, h * 0.48, Graphics.FONT_NUMBER_HOT, _kg.format("%.1f"), GoalPalette.TEXT);
        DayPageDraw.centered(dc, w / 2, h * 0.64, Graphics.FONT_XTINY, _unit + (_big ? "  ±1" : "  ±0.1"), GoalPalette.SECONDARY_TEXT);
        DayPageDraw.centered(dc, w / 2, h * 0.78, Graphics.FONT_XTINY, WatchUi.loadResource(Rez.Strings.WeightSave) as String, GoalPalette.EXTRA[0]);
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
}
