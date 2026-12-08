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
        var title = DayPageDraw.str(Rez.Strings.PageSleep);
        var topic = DayPageDraw.today(SnapshotStore.KEY_SLEEP);
        var total = topic != null ? HealthDraw.count(topic.get("totalMin")) : null;
        if (topic == null || total == null) {
            DayPageDraw.notSynced(dc, title);
            return;
        }
        var k = DayPageDraw.scale(dc);
        var cx = w / 2;
        DayPageDraw.centered(dc, cx, 62 * k, Graphics.FONT_XTINY, title, GoalPalette.SECONDARY_TEXT);
        // The ring fills against eight hours.
        DayPageDraw.ringAt(dc, 208.0, 190.0, 80.0, 16.0, total.toFloat() / 480.0, GoalPalette.EXTRA[1]);
        DayPageDraw.centered(dc, cx, 180 * k, Graphics.FONT_SMALL, HealthDraw.hm(total), GoalPalette.TEXT);
        var score = HealthDraw.count(topic.get("score"));
        if (score != null) {
            DayPageDraw.centered(dc, cx, 225 * k, Graphics.FONT_XTINY, Lang.format(DayPageDraw.str(Rez.Strings.SleepScore), [score]), GoalPalette.EXTRA[1]);
        }
        var bed = Wire.string(topic.get("bedtime"));
        var wake = Wire.string(topic.get("wakeTime"));
        if (bed != null && wake != null) {
            DayPageDraw.centered(dc, cx, 300 * k, Graphics.FONT_XTINY, bed + " – " + wake, GoalPalette.SECONDARY_TEXT);
        }
        var deep = HealthDraw.count(topic.get("deepMin"));
        var rem = HealthDraw.count(topic.get("remMin"));
        if (deep != null && rem != null) {
            DayPageDraw.centered(dc, cx, 340 * k, Graphics.FONT_XTINY,
                Lang.format(DayPageDraw.str(Rez.Strings.SleepDeepRem), [HealthDraw.hm(deep), HealthDraw.hm(rem)]), GoalPalette.SECONDARY_TEXT);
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
        var title = DayPageDraw.str(Rez.Strings.PageExercise);
        var topic = DayPageDraw.today(SnapshotStore.KEY_EXERCISE);
        var minutes = topic != null ? HealthDraw.count(topic.get("minutes")) : null;
        if (topic == null || minutes == null) {
            DayPageDraw.notSynced(dc, title);
            return;
        }
        var goal = HealthDraw.count(topic.get("minutesGoal"));
        var fraction = goal != null && goal > 0 ? minutes.toFloat() / goal.toFloat() : 0.0;
        var k = DayPageDraw.scale(dc);
        var cx = w / 2;
        DayPageDraw.centered(dc, cx, 62 * k, Graphics.FONT_XTINY, title, GoalPalette.SECONDARY_TEXT);
        DayPageDraw.ringAt(dc, 208.0, 190.0, 80.0, 16.0, fraction, GoalPalette.CALORIES);
        DayPageDraw.centered(dc, cx, 180 * k, Graphics.FONT_SMALL, minutes.format("%d"), GoalPalette.TEXT);
        DayPageDraw.centered(dc, cx, 225 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.ExerciseMinutes), GoalPalette.SECONDARY_TEXT);
        var calories = HealthDraw.count(topic.get("calories"));
        var caloriesGoal = HealthDraw.count(topic.get("caloriesGoal"));
        if (calories != null) {
            var text = calories.format("%d") + (caloriesGoal != null && caloriesGoal > 0 ? " / " + caloriesGoal.format("%d") : "") + " kcal";
            DayPageDraw.centered(dc, cx, 300 * k, Graphics.FONT_XTINY, text, GoalPalette.CALORIES);
        }
        var sessions = Wire.array(topic.get("sessions"));
        var first = sessions != null && sessions.size() > 0 ? Wire.dictionary(sessions[0]) : null;
        var name = first != null ? Wire.string(first.get("name")) : null;
        DayPageDraw.centered(dc, cx, 340 * k, Graphics.FONT_XTINY,
            name != null ? name : DayPageDraw.str(Rez.Strings.ExerciseNone), GoalPalette.SECONDARY_TEXT);
    }
}

// --- Medications ---------------------------------------------------------

class MedsView extends DayPageView {
    private const ROWS = 4;
    private const ROW_TOP = 88.0;
    private const ROW_H = 54.0;
    private const ROW_STEP = 62.0;
    private const MED_COLOR = 0xB36AF2;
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

    // The doses shown, as indexes into the topic: still to take first.
    private var _order as Array<Number> = [] as Array<Number>;

    function onUpdate(dc as Dc) as Void {
        DayPageDraw.clear(dc);
        var w = dc.getWidth();
        var k = DayPageDraw.scale(dc);
        var title = DayPageDraw.str(Rez.Strings.PageMeds);
        var topic = DayPageDraw.today(SnapshotStore.KEY_MEDS);
        if (topic == null) {
            DayPageDraw.notSynced(dc, title);
            return;
        }
        var list = doses();
        DayPageDraw.centered(dc, w / 2, 56 * k, Graphics.FONT_XTINY, title, GoalPalette.SECONDARY_TEXT);
        _order = [] as Array<Number>;
        if (list.size() == 0) {
            DayPageDraw.centered(dc, w / 2, 200 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.MedsNone), GoalPalette.TEXT);
            return;
        }
        var pending = [] as Array<Number>;
        var done = [] as Array<Number>;
        for (var i = 0; i < list.size(); i++) {
            var dose = Wire.dictionary(list[i]);
            if (dose == null) {
                continue;
            }
            if (takenNow(dose)) {
                done.add(i);
            } else {
                pending.add(i);
            }
        }
        _order = pending;
        for (var i = 0; i < done.size(); i++) {
            _order.add(done[i]);
        }
        var rowW = (260 * k).toNumber();
        var x = (w - rowW) / 2;
        for (var r = 0; r < _order.size() && r < ROWS; r++) {
            var dose = Wire.dictionary(list[_order[r]]);
            if (dose == null) {
                continue;
            }
            var top = (ROW_TOP + r * ROW_STEP) * k;
            var taken = takenNow(dose);
            dc.setColor(0x16262E, Graphics.COLOR_TRANSPARENT);
            dc.fillRoundedRectangle(x, top.toNumber(), rowW, (ROW_H * k).toNumber(), (ROW_H * k / 2).toNumber());
            var cy = (top + ROW_H * k / 2).toNumber();
            var cxIcon = x + (ROW_H * k / 2).toNumber();
            dc.setColor(MED_COLOR, Graphics.COLOR_TRANSPARENT);
            if (taken) {
                dc.fillCircle(cxIcon, cy, (13 * k).toNumber());
            } else {
                dc.setPenWidth((3 * k).toNumber() + 1);
                dc.drawCircle(cxIcon, cy, (13 * k).toNumber());
                dc.setPenWidth(1);
            }
            var name = Wire.string(dose.get("name"));
            var label = (name != null ? name : "");
            dc.setClip(cxIcon + (22 * k).toNumber(), top.toNumber(), rowW - (ROW_H * k).toNumber() - (8 * k).toNumber(), (ROW_H * k).toNumber());
            dc.setColor(taken ? GoalPalette.SECONDARY_TEXT : GoalPalette.TEXT, Graphics.COLOR_TRANSPARENT);
            dc.drawText(cxIcon + (22 * k).toNumber(), cy, Graphics.FONT_XTINY, label, Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
            dc.clearClip();
        }
    }

    // Tap a row to tick the dose, or take the tick back.
    function onTapAt(x as Number, y as Number) as Boolean {
        var d = y / DayPageDraw.scaleOf(System.getDeviceSettings().screenWidth);
        var r = ((d - ROW_TOP) / ROW_STEP).toNumber();
        if (d < ROW_TOP || r < 0 || r >= _order.size() || r >= ROWS || d > ROW_TOP + r * ROW_STEP + ROW_H) {
            return false;
        }
        toggle(_order[r]);
        return true;
    }

    function onAction() as Boolean {
        var list = doses();
        if (list.size() == 0) {
            return true;
        }
        var menu = new WatchUi.Menu2({:title => DayPageDraw.str(Rez.Strings.PageMeds)});
        for (var i = 0; i < list.size(); i++) {
            var dose = Wire.dictionary(list[i]);
            if (dose == null) {
                continue;
            }
            var name = Wire.string(dose.get("name"));
            var time = Wire.string(dose.get("time"));
            var status = takenNow(dose) ? DayPageDraw.str(Rez.Strings.MedsTaken) : (time != null ? time : "");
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
        var title = DayPageDraw.str(Rez.Strings.PageTrend);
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
        var k = DayPageDraw.scale(dc);
        var now = values[values.size() - 1];
        var delta = now - values[0];
        DayPageDraw.centered(dc, w / 2, 62 * k, Graphics.FONT_XTINY, title, GoalPalette.SECONDARY_TEXT);
        DayPageDraw.centered(dc, w / 2, 118 * k, Graphics.FONT_SMALL, now.format("%.1f") + " " + unit, GoalPalette.TEXT);
        DayPageDraw.centered(dc, w / 2, 340 * k, Graphics.FONT_XTINY, (delta >= 0 ? "+" : "") + delta.format("%.1f") + " " + unit, GoalPalette.SECONDARY_TEXT);
        var left = 90 * k;
        var right = 326 * k;
        var top = 170 * k;
        var bottom = 300 * k;
        dc.setPenWidth(3);
        dc.setColor(GoalPalette.EXTRA[3], Graphics.COLOR_TRANSPARENT);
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
        dc.fillCircle(lastX, lastY, 6);
        dc.setPenWidth(1);
    }
}
