import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;

// The health pages: Sleep, Exercise, Medications and the weight Trend. They
// read their topic from Storage on every draw; only Medications writes.

module HealthDraw {
    function hm(minutes as Number) as String {
        var m = minutes < 0 ? 0 : minutes;
        return (m / 60).format("%d") + ":" + (m % 60).format("%02d");
    }

    function count(value as Object?) as Number? {
        var n = Wire.number(value);
        return n != null ? n.toNumber() : null;
    }
}

// --- Sleep ---------------------------------------------------------------

class SleepView extends DayPageView {
    function initialize() {
        DayPageView.initialize();
    }

    function onUpdate(dc as Dc) as Void {
        DayPageDraw.clear(dc);
        var w = dc.getWidth();
        var h = dc.getHeight();
        var title = WatchUi.loadResource(Rez.Strings.PageSleep) as String;
        var topic = DayPageDraw.today(SnapshotStore.KEY_SLEEP);
        var total = topic != null ? HealthDraw.count(topic.get("totalMin")) : null;
        if (topic == null || total == null) {
            DayPageDraw.notSynced(dc, title);
            return;
        }
        // The ring fills against eight hours.
        DayPageDraw.ring(dc, total.toFloat() / 480.0, GoalPalette.EXTRA[1]);
        DayPageDraw.centered(dc, w / 2, h * 0.26, Graphics.FONT_SMALL, title, GoalPalette.SECONDARY_TEXT);
        DayPageDraw.centered(dc, w / 2, h * 0.43, Graphics.FONT_NUMBER_MEDIUM, HealthDraw.hm(total), GoalPalette.TEXT);
        var score = HealthDraw.count(topic.get("score"));
        if (score != null) {
            var line = Lang.format(WatchUi.loadResource(Rez.Strings.SleepScore) as String, [score]);
            DayPageDraw.centered(dc, w / 2, h * 0.58, Graphics.FONT_XTINY, line, GoalPalette.EXTRA[1]);
        }
        var bed = Wire.string(topic.get("bedtime"));
        var wake = Wire.string(topic.get("wakeTime"));
        if (bed != null && wake != null) {
            DayPageDraw.centered(dc, w / 2, h * 0.69, Graphics.FONT_XTINY, bed + " – " + wake, GoalPalette.SECONDARY_TEXT);
        }
        var deep = HealthDraw.count(topic.get("deepMin"));
        var rem = HealthDraw.count(topic.get("remMin"));
        if (deep != null && rem != null) {
            var stages = Lang.format(WatchUi.loadResource(Rez.Strings.SleepDeepRem) as String, [HealthDraw.hm(deep), HealthDraw.hm(rem)]);
            DayPageDraw.centered(dc, w / 2, h * 0.79, Graphics.FONT_XTINY, stages, GoalPalette.SECONDARY_TEXT);
        }
    }
}

// --- Exercise ------------------------------------------------------------

class ExerciseView extends DayPageView {
    function initialize() {
        DayPageView.initialize();
    }

    function onUpdate(dc as Dc) as Void {
        DayPageDraw.clear(dc);
        var w = dc.getWidth();
        var h = dc.getHeight();
        var title = WatchUi.loadResource(Rez.Strings.PageExercise) as String;
        var topic = DayPageDraw.today(SnapshotStore.KEY_EXERCISE);
        var minutes = topic != null ? HealthDraw.count(topic.get("minutes")) : null;
        if (topic == null || minutes == null) {
            DayPageDraw.notSynced(dc, title);
            return;
        }
        var goal = HealthDraw.count(topic.get("minutesGoal"));
        var fraction = goal != null && goal > 0 ? minutes.toFloat() / goal.toFloat() : 0.0;
        DayPageDraw.ring(dc, fraction, GoalPalette.CALORIES);
        DayPageDraw.centered(dc, w / 2, h * 0.26, Graphics.FONT_SMALL, title, GoalPalette.SECONDARY_TEXT);
        DayPageDraw.centered(dc, w / 2, h * 0.43, Graphics.FONT_NUMBER_MEDIUM, minutes.format("%d") + " " + (WatchUi.loadResource(Rez.Strings.ExerciseMinutes) as String), GoalPalette.TEXT);
        var calories = HealthDraw.count(topic.get("calories"));
        var caloriesGoal = HealthDraw.count(topic.get("caloriesGoal"));
        if (calories != null) {
            var text = calories.format("%d") + (caloriesGoal != null && caloriesGoal > 0 ? " / " + caloriesGoal.format("%d") : "") + " kcal";
            DayPageDraw.centered(dc, w / 2, h * 0.58, Graphics.FONT_XTINY, text, GoalPalette.CALORIES);
        }
        var sessions = Wire.array(topic.get("sessions"));
        var first = sessions != null && sessions.size() > 0 ? Wire.dictionary(sessions[0]) : null;
        var name = first != null ? Wire.string(first.get("name")) : null;
        DayPageDraw.centered(dc, w / 2, h * 0.7, Graphics.FONT_XTINY,
            name != null ? name : WatchUi.loadResource(Rez.Strings.ExerciseNone) as String, GoalPalette.SECONDARY_TEXT);
        if (sessions != null && sessions.size() > 1) {
            var second = Wire.dictionary(sessions[1]);
            var other = second != null ? Wire.string(second.get("name")) : null;
            if (other != null) {
                DayPageDraw.centered(dc, w / 2, h * 0.79, Graphics.FONT_XTINY, other, GoalPalette.SECONDARY_TEXT);
            }
        }
    }
}

// --- Medications ---------------------------------------------------------

class MedsView extends DayPageView {
    // Ticks made here that the phone's topic does not show yet, by
    // "medicationId:scheduleId" (true taken, false not).
    private var _pending as Dictionary<String, Boolean> = {} as Dictionary<String, Boolean>;

    function initialize() {
        DayPageView.initialize();
    }

    function doses() as Array<Object?> {
        var topic = DayPageDraw.today(SnapshotStore.KEY_MEDS);
        var list = topic != null ? Wire.array(topic.get("doses")) : null;
        return list != null ? list : [] as Array<Object?>;
    }

    function keyOf(dose as Dictionary<String, Object?>) as String {
        return Wire.string(dose.get("medicationId")) + ":" + Wire.string(dose.get("scheduleId"));
    }

    function takenNow(dose as Dictionary<String, Object?>) as Boolean {
        var key = keyOf(dose);
        var wanted = _pending.get(key);
        var status = Wire.string(dose.get("status"));
        var actual = status != null && status.equals("taken");
        if (wanted != null) {
            if (wanted == actual) {
                _pending.remove(key);
            } else {
                return wanted;
            }
        }
        return actual;
    }

    function onUpdate(dc as Dc) as Void {
        DayPageDraw.clear(dc);
        var w = dc.getWidth();
        var h = dc.getHeight();
        var title = WatchUi.loadResource(Rez.Strings.PageMeds) as String;
        var topic = DayPageDraw.today(SnapshotStore.KEY_MEDS);
        if (topic == null) {
            DayPageDraw.notSynced(dc, title);
            return;
        }
        var list = doses();
        DayPageDraw.centered(dc, w / 2, h * 0.26, Graphics.FONT_SMALL, title, GoalPalette.SECONDARY_TEXT);
        if (list.size() == 0) {
            DayPageDraw.ring(dc, 0.0, GoalPalette.PROTEIN);
            DayPageDraw.centered(dc, w / 2, h * 0.5, Graphics.FONT_SMALL, WatchUi.loadResource(Rez.Strings.MedsNone) as String, GoalPalette.TEXT);
            return;
        }
        var taken = 0;
        var next = null;
        for (var i = 0; i < list.size(); i++) {
            var dose = Wire.dictionary(list[i]);
            if (dose == null) {
                continue;
            }
            if (takenNow(dose)) {
                taken++;
            } else if (next == null) {
                var status = Wire.string(dose.get("status"));
                if (status == null || !status.equals("skipped")) {
                    next = dose;
                }
            }
        }
        DayPageDraw.ring(dc, taken.toFloat() / list.size().toFloat(), GoalPalette.PROTEIN);
        DayPageDraw.centered(dc, w / 2, h * 0.45, Graphics.FONT_NUMBER_MEDIUM, taken.format("%d") + "/" + list.size().format("%d"), GoalPalette.TEXT);
        var progress = Lang.format(WatchUi.loadResource(Rez.Strings.MedsProgress) as String, [taken, list.size()]);
        DayPageDraw.centered(dc, w / 2, h * 0.6, Graphics.FONT_XTINY, progress, GoalPalette.SECONDARY_TEXT);
        var line = WatchUi.loadResource(Rez.Strings.MedsAllDone) as String;
        if (next != null) {
            var name = Wire.string(next.get("name"));
            line = Lang.format(WatchUi.loadResource(Rez.Strings.MedsNext) as String, [name != null ? name : ""]);
        }
        DayPageDraw.centered(dc, w / 2, h * 0.71, Graphics.FONT_XTINY, line, GoalPalette.PROTEIN);
        DayPageDraw.centered(dc, w / 2, h * 0.81, Graphics.FONT_XTINY, WatchUi.loadResource(Rez.Strings.MedsSelectToOpen) as String, GoalPalette.SECONDARY_TEXT);
    }

    function onAction() as Boolean {
        var list = doses();
        if (list.size() == 0) {
            return true;
        }
        var menu = new WatchUi.Menu2({:title => WatchUi.loadResource(Rez.Strings.PageMeds) as String});
        for (var i = 0; i < list.size(); i++) {
            var dose = Wire.dictionary(list[i]);
            if (dose == null) {
                continue;
            }
            var name = Wire.string(dose.get("name"));
            var time = Wire.string(dose.get("time"));
            var status = takenNow(dose) ? WatchUi.loadResource(Rez.Strings.MedsTaken) as String : (time != null ? time : "");
            menu.addItem(new WatchUi.MenuItem(name != null ? name : "", status, i, {}));
        }
        WatchUi.pushView(menu, new MedsMenuDelegate(self), WatchUi.SLIDE_LEFT);
        return true;
    }

    // Ticks the dose, or takes the tick back.
    function toggle(index as Number) as Void {
        var list = doses();
        if (index < 0 || index >= list.size()) {
            return;
        }
        var dose = Wire.dictionary(list[index]);
        var link = (Application.getApp() as SparkyFitnessApp).link();
        var medicationId = dose != null ? Wire.string(dose.get("medicationId")) : null;
        var scheduleId = dose != null ? Wire.string(dose.get("scheduleId")) : null;
        if (dose == null || link == null || medicationId == null || scheduleId == null) {
            return;
        }
        var now = !takenNow(dose);
        _pending.put(keyOf(dose), now);
        link.sendMedication(medicationId, scheduleId, now);
        WatchUi.requestUpdate();
    }
}

class MedsMenuDelegate extends WatchUi.Menu2InputDelegate {
    private var _view as MedsView;

    function initialize(view as MedsView) {
        Menu2InputDelegate.initialize();
        _view = view;
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        _view.toggle(item.getId() as Number);
        WatchUi.popView(WatchUi.SLIDE_RIGHT);
    }
}

// --- Weight trend --------------------------------------------------------

class TrendView extends DayPageView {
    function initialize() {
        DayPageView.initialize();
    }

    function onUpdate(dc as Dc) as Void {
        DayPageDraw.clear(dc);
        var w = dc.getWidth();
        var h = dc.getHeight();
        var title = WatchUi.loadResource(Rez.Strings.PageTrend) as String;
        var topic = Wire.dictionary(SnapshotStore.readValue(SnapshotStore.KEY_TREND));
        var points = topic != null ? Wire.array(topic.get("points")) : null;
        if (topic == null || points == null || points.size() < 2) {
            DayPageDraw.notSynced(dc, title);
            return;
        }
        var unit = Wire.string(topic.get("unit"));
        unit = unit != null ? unit : "kg";
        var lb = unit.equals("lb");
        var values = [] as Array<Double>;
        for (var i = 0; i < points.size(); i++) {
            var p = Wire.dictionary(points[i]);
            var kg = p != null ? Wire.number(p.get("kg")) : null;
            if (kg != null) {
                values.add(lb ? kg * DayPageDraw.LB_PER_KG : kg);
            }
        }
        if (values.size() < 2) {
            DayPageDraw.notSynced(dc, title);
            return;
        }
        var lo = values[0];
        var hi = values[0];
        for (var i = 1; i < values.size(); i++) {
            lo = values[i] < lo ? values[i] : lo;
            hi = values[i] > hi ? values[i] : hi;
        }
        var span = hi - lo < 0.5d ? 0.5d : hi - lo;
        DayPageDraw.centered(dc, w / 2, h * 0.2, Graphics.FONT_SMALL, title, GoalPalette.SECONDARY_TEXT);
        var left = w * 0.2;
        var right = w * 0.8;
        var top = h * 0.32;
        var bottom = h * 0.62;
        dc.setPenWidth(3);
        dc.setColor(GoalPalette.EXTRA[0], Graphics.COLOR_TRANSPARENT);
        var lastX = 0.0;
        var lastY = 0.0;
        for (var i = 0; i < values.size(); i++) {
            var x = left + (right - left) * i / (values.size() - 1);
            var y = bottom - (bottom - top) * ((values[i] - lo) / span);
            if (i > 0) {
                dc.drawLine(lastX, lastY, x, y);
            }
            lastX = x;
            lastY = y;
        }
        dc.fillCircle(lastX, lastY, 5);
        dc.setPenWidth(1);
        var now = values[values.size() - 1];
        var delta = now - values[0];
        DayPageDraw.centered(dc, w / 2, h * 0.73, Graphics.FONT_SMALL, now.format("%.1f") + " " + unit, GoalPalette.TEXT);
        DayPageDraw.centered(dc, w / 2, h * 0.84, Graphics.FONT_XTINY, (delta >= 0 ? "+" : "") + delta.format("%.1f") + " " + unit, GoalPalette.SECONDARY_TEXT);
    }
}
