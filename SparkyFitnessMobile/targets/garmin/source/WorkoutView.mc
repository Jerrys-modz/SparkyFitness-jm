import Toybox.Activity;
import Toybox.Attention;
import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;
import Toybox.Timer;
import Toybox.WatchUi;

// The Workout page: the phone's live strength session at a glance. The
// Start / Resume button opens the set screen (WorkoutSetView), where reps and
// weight are changed and the set is logged. With no session on the phone it
// says how to start one; with every set done it offers Finish.
class WorkoutView extends WatchUi.View {
    function initialize() {
        View.initialize();
    }

    function onUpdate(dc as Dc) as Void {
        var w = dc.getWidth();
        var k = DayPageDraw.scale(dc);
        DayPageDraw.clear(dc);
        var data = Workout.read();
        if (data == null) {
            // The phone ended the session (finished or discarded there): keep
            // what was recorded rather than leave a recording running.
            if (WorkoutRecorder.isRecording()) {
                WorkoutRecorder.finish(true);
            }
            DayPageDraw.centered(dc, w / 2, 62 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WorkoutTitle), GoalPalette.SECONDARY_TEXT);
            DayPageDraw.centered(dc, w / 2, 150 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WorkoutNone1), GoalPalette.TEXT);
            DayPageDraw.centered(dc, w / 2, 190 * k, Graphics.FONT_XTINY, "SparkyFitness", GoalPalette.TEXT);
            DayPageDraw.centered(dc, w / 2, 230 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WorkoutNone2), GoalPalette.TEXT);
            return;
        }
        var total = data.setCount();
        var done = Workout.doneCount(data);
        var cursor = Workout.nextCursor(data);
        var fraction = total > 0 ? done.toFloat() / total.toFloat() : 0.0;
        var finished = cursor == null;
        DayPageDraw.centered(dc, w / 2, 62 * k, Graphics.FONT_XTINY, data.name.length() > 0 ? data.name : DayPageDraw.str(Rez.Strings.WorkoutTitle), GoalPalette.SECONDARY_TEXT);
        DayPageDraw.ringAt(dc, 208.0, 170.0, 92.0, 14.0, fraction, finished ? 0x30D158 : 0x6FB1FF);
        DayPageDraw.centered(dc, w / 2, 160 * k, Graphics.FONT_SMALL, done.toString() + "/" + total.toString(), GoalPalette.TEXT);
        DayPageDraw.centered(dc, w / 2, 204 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WorkoutSetsDone), GoalPalette.SECONDARY_TEXT);
        var label = finished ? DayPageDraw.str(Rez.Strings.WorkoutFinishShort) : DayPageDraw.str(done == 0 ? Rez.Strings.WorkoutStart : Rez.Strings.WorkoutResume);
        DayPageDraw.button(dc, 278.0, 56.0, finished ? 0x30D158 : 0x1E6FD0, label, finished ? Graphics.COLOR_BLACK : GoalPalette.TEXT);
        var more = WorkoutRecorder.isRecording() ? Rez.Strings.WorkoutRecording : Rez.Strings.WorkoutMore;
        DayPageDraw.centered(dc, w / 2, 352 * k, Graphics.FONT_XTINY, DayPageDraw.str(more), WorkoutRecorder.isRecording() ? Graphics.COLOR_RED : Graphics.COLOR_DK_GRAY);
    }
}

class WorkoutDelegate extends WatchUi.BehaviorDelegate {
    function initialize() {
        BehaviorDelegate.initialize();
    }

    function onKey(keyEvent as WatchUi.KeyEvent) as Boolean {
        if (keyEvent.getKey() == WatchUi.KEY_ENTER) {
            TapGuard.keyed();
        }
        return BehaviorDelegate.onKey(keyEvent);
    }

    function onSelect() as Boolean {
        return open();
    }

    function onTap(clickEvent as WatchUi.ClickEvent) as Boolean {
        var at = clickEvent.getCoordinates();
        var k = DayPageDraw.scaleOf(System.getDeviceSettings().screenWidth);
        var y = at[1] / k;
        if (y >= 338.0) {
            return onMenu();
        }
        if (y >= 268.0) {
            return open();
        }
        return false;
    }

    function onSwipe(event as WatchUi.SwipeEvent) as Boolean {
        return PageSwipe.handle(event);
    }

    // Menu: finish and keep the workout, or throw it away.
    function onMenu() as Boolean {
        if (Workout.read() == null) {
            return false;
        }
        var menu = new WatchUi.Menu2({:title => DayPageDraw.str(Rez.Strings.WorkoutTitle)});
        menu.addItem(new WatchUi.MenuItem(DayPageDraw.str(Rez.Strings.WorkoutFinish), null, :finish, {}));
        menu.addItem(new WatchUi.MenuItem(DayPageDraw.str(Rez.Strings.WorkoutDiscard), null, :discard, {}));
        WatchUi.pushView(menu, new WorkoutMenuDelegate(), WatchUi.SLIDE_UP);
        return true;
    }

    private function open() as Boolean {
        var data = Workout.read();
        if (data == null) {
            return false;
        }
        if (Workout.nextCursor(data) == null) {
            // Every set is done: the finish flow (rating, then summary).
            WorkoutActions.askEffort(-1);
            return true;
        }
        // The recording runs from the moment the set screen opens, so the
        // first set's lap holds its real time.
        WorkoutRecorder.start();
        var view = new WorkoutSetView();
        WatchUi.pushView(view, new WorkoutSetDelegate(view), WatchUi.SLIDE_UP);
        return true;
    }
}

class WorkoutMenuDelegate extends WatchUi.Menu2InputDelegate {
    function initialize() {
        Menu2InputDelegate.initialize();
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var id = item.getId();
        if (id == :finish) {
            // The effort screen takes this menu's place.
            WorkoutActions.askEffort(0);
            return;
        } else if (id == :discard) {
            WorkoutActions.discard();
        }
        WatchUi.popView(WatchUi.SLIDE_DOWN);
    }
}

// What ends a workout from the wrist, shared by the set screen and the menu.
// A touch must never act as the select button. Some watches also report a
// touch as a select press (before or after the tap), which logged a set and
// pressed the next button. The select press counts only when the physical
// button's key event came just before it; a touch is handled by onTap alone.
module TapGuard {
    var _keyAt as Number = -10000;

    function keyed() as Void {
        _keyAt = System.getTimer();
    }

    function fromKey() as Boolean {
        return System.getTimer() - _keyAt < 400;
    }
}

module WorkoutActions {
    // The phone ended the session while this watch was still recording it:
    // thrown away when the phone discarded it, kept when it finished it. Run
    // after a phone message and when storage changes, in the open app only.
    function reconcileWithPhone() as Void {
        if (!WorkoutRecorder.isRecording()) {
            return;
        }
        var topic = Wire.dictionary(SnapshotStore.readValue(SnapshotStore.KEY_WORKOUT));
        if (topic == null || Wire.flag(topic.get("active"))) {
            return;
        }
        WorkoutRecorder.finish(!Wire.flag(topic.get("discarded")));
        Workout.clearProgress();
    }

    // Finishes and keeps it: the phone saves its session, the recording
    // becomes an activity.
    function finish() as Void {
        var data = Workout.read();
        if (data == null) {
            return;
        }
        var link = (Application.getApp() as SparkyFitnessApp).link();
        if (link != null) {
            link.sendWorkoutStop(data.sessionId);
        }
        WorkoutRecorder.finish(true);
        Workout.clearProgress();
    }

    // Shows the summary and the 1 to 10 effort rating in place of the top
    // view; finishing happens there. `extraPops` views under it are closed
    // too once it is done.
    function askEffort(extraPops as Number) as Void {
        if (Workout.read() == null) {
            return;
        }
        var view = new WorkoutEffortView(extraPops);
        if (extraPops < 0) {
            // From the overview page: nothing to close, Back returns to it.
            WatchUi.pushView(view, new WorkoutEffortDelegate(view), WatchUi.SLIDE_UP);
        } else {
            WatchUi.switchToView(view, new WorkoutEffortDelegate(view), WatchUi.SLIDE_UP);
        }
    }

    // Leaves without keeping anything: the phone drops its session, the
    // recording is thrown away.
    function discard() as Void {
        var data = Workout.read();
        if (data == null) {
            return;
        }
        var link = (Application.getApp() as SparkyFitnessApp).link();
        if (link != null) {
            link.sendWorkoutDiscard(data.sessionId);
        }
        WorkoutRecorder.finish(false);
        Workout.clearProgress();
    }
}

module WorkoutDraw {
    // One colour per superset block, as on the other watches (blue first).
    const BLOCK_COLORS = [Graphics.COLOR_BLUE, Graphics.COLOR_PURPLE, Graphics.COLOR_ORANGE, Graphics.COLOR_GREEN] as Array<Number>;

    // The exercise name, led by its superset label ("A1") in the block's
    // colour when it is in one. Drawn as two pieces centred together.
    function exerciseTitle(dc as Dc, w as Number, y as Number or Float, data as WorkoutData, exerciseIndex as Number, name as String) as Void {
        var label = Workout.supersetLabel(data, exerciseIndex);
        if (label == null) {
            centered(dc, w / 2, y, Graphics.FONT_XTINY, name, Graphics.COLOR_LT_GRAY);
            return;
        }
        var color = BLOCK_COLORS[Workout.blockIndex(data, exerciseIndex) % BLOCK_COLORS.size()];
        var font = Graphics.FONT_XTINY;
        var gap = dc.getTextWidthInPixels(" ", font) * 2;
        var labelWidth = dc.getTextWidthInPixels(label, font);
        var nameWidth = dc.getTextWidthInPixels(name, font);
        var left = (w - (labelWidth + gap + nameWidth)) / 2;
        dc.setColor(color, Graphics.COLOR_TRANSPARENT);
        dc.drawText(left, y, font, label, Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        dc.setColor(Graphics.COLOR_LT_GRAY, Graphics.COLOR_TRANSPARENT);
        dc.drawText(left + labelWidth + gap, y, font, name, Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
    }

    function centered(dc as Dc, x as Number or Float, y as Number or Float, font as Graphics.FontType, text as String, color as Number) as Void {
        dc.setColor(color, Graphics.COLOR_TRANSPARENT);
        dc.drawText(x, y, font, text, Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }
}

// Which number the up and down keys change.
enum WorkoutField {
    FIELD_REPS,
    FIELD_WEIGHT
}

// One set at a time: the exercise, "Set 2 of 4", reps and weight (the
// planned values until the wearer changes them) and the Done action. After a
// set is logged the rest runs, counted down here; the phone runs its own.
class WorkoutSetView extends WatchUi.View {
    private var _setId as String?;
    private var _reps as Number;
    // A timed hold changes seconds where a lifted set changes reps.
    private var _timed as Boolean;
    // A bodyweight exercise keeps a negative (assisted) weight.
    private var _bodyweight as Boolean = false;
    private var _weight as Double;
    private var _field as WorkoutField;
    private var _restEndsAt as Number;
    private var _restTotal as Number = 0;
    private var _lastLogAt as Number = -10000;
    private var _lastAdjustAt as Number = -10000;
    private var _lastDirection as Number = 0;
    private var _streak as Number = 0;
    private var _timer as Timer.Timer;
    // Seconds one press adds to a hold.
    private const TIMED_STEP = 5;

    function initialize() {
        View.initialize();
        _setId = null;
        _reps = 0;
        _timed = false;
        _weight = 0.0d;
        _field = FIELD_REPS;
        _restEndsAt = 0;
        _timer = new Timer.Timer();
    }

    function onShow() as Void {
        _timer.start(method(:onTick), 1000, true);
    }

    function onHide() as Void {
        _timer.stop();
    }

    function onTick() as Void {
        if (_restEndsAt > 0) {
            WatchUi.requestUpdate();
            if (Time.now().value() >= _restEndsAt) {
                _restEndsAt = 0;
            }
        }
    }

    function isTimed() as Boolean {
        return _timed;
    }

    function plannedSeconds() as Number {
        return _reps;
    }

    // A finished hold logs its real length.
    function logSeconds(seconds as Number) as Void {
        _reps = seconds;
        logSet();
    }

    function isResting() as Boolean {
        return _restEndsAt > Time.now().value();
    }

    function skipRest() as Void {
        _restEndsAt = 0;
        WatchUi.requestUpdate();
    }

    function addRest(seconds as Number) as Void {
        var now = Time.now().value();
        _restEndsAt = (_restEndsAt > now ? _restEndsAt : now) + seconds;
        if (_restEndsAt - now > _restTotal) {
            _restTotal = _restEndsAt - now;
        }
        WatchUi.requestUpdate();
    }

    function shownWeight() as Double {
        return _weight;
    }

    function repsValue() as Number {
        return _reps;
    }

    function setRepsValue(value as Number) as Void {
        _reps = value;
        WatchUi.requestUpdate();
    }

    function setWeightValue(value as Double) as Void {
        _weight = value;
        WatchUi.requestUpdate();
    }

    function isBodyweight() as Boolean {
        return _bodyweight;
    }

    function weightSelected() as Boolean {
        return _field == FIELD_WEIGHT;
    }

    function fieldLabel(data as WorkoutData) as String {
        if (_field == FIELD_WEIGHT) {
            return data.pounds ? "lb" : "kg";
        }
        return DayPageDraw.str(_timed ? Rez.Strings.WorkoutSeconds : Rez.Strings.WorkoutReps);
    }

    function toggleField() as Void {
        _field = _field == FIELD_REPS ? FIELD_WEIGHT : FIELD_REPS;
        WatchUi.requestUpdate();
    }

    // A tap on a number: it takes the highlight; tapped while highlighted
    // it goes up one step.
    function tapNumber(field as WorkoutField) as Void {
        if (_field == field) {
            adjust(1);
        } else {
            _field = field;
            WatchUi.requestUpdate();
        }
    }

    // One step on the highlighted number. Steps in quick succession in the
    // same direction speed up, as the crown does on the Apple Watch: weight
    // goes by 1, then 2, then 4 steps, reps by 1, then 2, then 5.
    function adjust(direction as Number) as Void {
        var data = Workout.read();
        if (data == null) {
            return;
        }
        var now = System.getTimer();
        if (direction == _lastDirection && now - _lastAdjustAt < 700) {
            _streak = _streak + 1;
        } else {
            _streak = 0;
        }
        _lastDirection = direction;
        _lastAdjustAt = now;
        if (_field == FIELD_REPS) {
            var base = _timed ? TIMED_STEP : 1;
            var factor = _streak >= 10 ? 5 : (_streak >= 5 ? 2 : 1);
            _reps = _reps + direction * base * factor;
            if (_reps < 0) {
                _reps = 0;
            }
        } else {
            var factor = _streak >= 10 ? 4 : (_streak >= 5 ? 2 : 1);
            _weight = Workout.snapWeight(_weight + direction * factor * Workout.weightStep(data.pounds), data.pounds);
            if (_weight < 0.0d && !_bodyweight) {
                _weight = 0.0d;
            }
        }
        WatchUi.requestUpdate();
    }

    // Loads the planned values when the set to do changes.
    private function sync(data as WorkoutData, exercise as WorkoutExercise, set as WorkoutSet) as Void {
        var id = _setId;
        if (id != null && id.equals(set.id)) {
            return;
        }
        _setId = set.id;
        _timed = set.isTimed();
        _bodyweight = exercise.bodyweight;
        var planned = _timed ? set.seconds : set.reps;
        _reps = planned != null ? planned : 0;
        var kg = set.weightKg;
        _weight = kg != null ? Workout.snapWeight(Workout.displayWeight(kg, data.pounds), data.pounds) : 0.0d;
        if (_weight < 0.0d && !_bodyweight) {
            _weight = 0.0d;
        }
    }

    // Logs the shown set and moves to the next. Returns false when nothing is
    // left to log (the caller then finishes the workout).
    function logSet() as Boolean {
        var data = Workout.read();
        if (data == null) {
            return false;
        }
        // One press logs one set: a repeat inside this window is the same
        // touch arriving again.
        var now = System.getTimer();
        if (now - _lastLogAt < 800) {
            return true;
        }
        _lastLogAt = now;
        var cursor = Workout.nextCursor(data);
        if (cursor == null) {
            return false;
        }
        var set = data.exercises[cursor.exercise].sets[cursor.set];
        var app = Application.getApp() as SparkyFitnessApp;
        var link = app.link();
        var kg = _weight != 0.0d ? Workout.toKg(_weight, data.pounds) : null;
        var repsDone = _timed ? null : _reps;
        var secondsDone = _timed ? _reps : null;
        if (link != null) {
            link.sendSetCompleted(data.sessionId, set.id, repsDone, kg, secondsDone);
        }
        WorkoutRecorder.start();
        WorkoutRecorder.lapSet(data.exercises[cursor.exercise].name, cursor.set + 1, repsDone, kg, secondsDone);
        Workout.setDone(data.sessionId, set.id, true);
        var rest = Workout.restAfter(data, cursor);
        _restEndsAt = rest > 0 ? Time.now().value() + rest : 0;
        _restTotal = rest;
        _setId = null;
        WatchUi.requestUpdate();
        return true;
    }

    // Takes back the set logged last.
    function undoLast() as Void {
        var data = Workout.read();
        if (data == null) {
            return;
        }
        var ids = Workout.doneIds(data.sessionId);
        if (ids.size() == 0) {
            return;
        }
        var last = ids[ids.size() - 1];
        var app = Application.getApp() as SparkyFitnessApp;
        var link = app.link();
        if (link != null) {
            link.sendSetUncompleted(data.sessionId, last);
        }
        Workout.setDone(data.sessionId, last, false);
        _setId = null;
        _restEndsAt = 0;
        WatchUi.requestUpdate();
    }

    function onUpdate(dc as Dc) as Void {
        var w = dc.getWidth();
        var h = dc.getHeight();
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
        var data = Workout.read();
        if (data == null) {
            WorkoutDraw.centered(dc, w / 2, h / 2, Graphics.FONT_SMALL, WatchUi.loadResource(Rez.Strings.WorkoutNone) as String, Graphics.COLOR_LT_GRAY);
            return;
        }
        var cursor = Workout.nextCursor(data);
        if (cursor == null) {
            WorkoutDraw.centered(dc, w / 2, h * 0.40, Graphics.FONT_MEDIUM, WatchUi.loadResource(Rez.Strings.WorkoutAllDone) as String, Graphics.COLOR_GREEN);
            WorkoutDraw.centered(dc, w / 2, h * 0.65, Graphics.FONT_XTINY, WatchUi.loadResource(Rez.Strings.WorkoutSelectToFinish) as String, Graphics.COLOR_ORANGE);
            return;
        }
        var exercise = data.exercises[cursor.exercise];
        var set = exercise.sets[cursor.set];
        sync(data, exercise, set);

        var k = DayPageDraw.scale(dc);
        if (isResting()) {
            drawRest(dc, data, cursor, k);
            return;
        }
        if (WorkoutRecorder.isRecording()) {
            var heartRate = Activity.getActivityInfo().currentHeartRate;
            var hrText = heartRate != null ? heartRate.toString() : "--";
            WorkoutDraw.centered(dc, w / 2, 40 * k, Graphics.FONT_XTINY, hrText + " bpm", Graphics.COLOR_RED);
        }
        WorkoutDraw.exerciseTitle(dc, w, 78 * k, data, cursor.exercise, exercise.name);
        var kind = set.kind;
        var setText = Lang.format(DayPageDraw.str(Rez.Strings.WorkoutSetOf), [cursor.set + 1, exercise.sets.size()]);
        if (kind != null && kind.equals("warmup")) {
            setText = DayPageDraw.str(Rez.Strings.WorkoutWarmup);
        } else if (kind != null && kind.equals("drop")) {
            setText = DayPageDraw.str(Rez.Strings.WorkoutDropSet);
        }
        WorkoutDraw.centered(dc, w / 2, 112 * k, Graphics.FONT_XTINY, setText, Graphics.COLOR_WHITE);

        // Two tiles, as on the Apple Watch: the label, the number, and a
        // minus and plus at the edges to tap. The outlined one is what the
        // Up and Down buttons change.
        var repsLabel = DayPageDraw.str(_timed ? Rez.Strings.WorkoutSeconds : Rez.Strings.WorkoutReps);
        var unit = data.pounds ? "lb" : "kg";
        drawTile(dc, TILE_LEFT, repsLabel, _reps.toString(), _field == FIELD_REPS, k);
        drawTile(dc, TILE_RIGHT, unit, Workout.weightText(_weight), _field == FIELD_WEIGHT, k);

        // The Log set button, with the rest that follows.
        var rest = Workout.restAfter(data, cursor);
        var label = DayPageDraw.str(_timed ? Rez.Strings.WorkoutStartHold : Rez.Strings.WorkoutLogSet);
        if (rest > 0 && !_timed) {
            label = label + "  " + (rest / 60).format("%d") + ":" + (rest % 60).format("%02d");
        }
        DayPageDraw.button(dc, LOG_TOP, 60.0, 0x30D158, label, Graphics.COLOR_BLACK);
        WorkoutDraw.centered(dc, w / 2, 352 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WorkoutMore), Graphics.COLOR_DK_GRAY);
    }

    private const TILE_LEFT = 40.0;
    private const TILE_RIGHT = 212.0;
    private const TILE_TOP = 138.0;
    private const TILE_W = 164.0;
    private const TILE_H = 98.0;
    private const LOG_TOP = 256.0;

    private function drawTile(dc as Dc, left as Float, label as String, value as String, selected as Boolean, k as Float) as Void {
        var x = (left * k).toNumber();
        var y = (TILE_TOP * k).toNumber();
        var tw = (TILE_W * k).toNumber();
        var th = (TILE_H * k).toNumber();
        var radius = (20 * k).toNumber();
        dc.setColor(0x14263A, Graphics.COLOR_TRANSPARENT);
        dc.fillRoundedRectangle(x, y, tw, th, radius);
        if (selected) {
            dc.setPenWidth((3 * k).toNumber() + 1);
            dc.setColor(0x6FB1FF, Graphics.COLOR_TRANSPARENT);
            dc.drawRoundedRectangle(x, y, tw, th, radius);
            dc.setPenWidth(1);
        }
        WorkoutDraw.centered(dc, x + tw / 2, y + (20 * k).toNumber(), Graphics.FONT_XTINY, label, 0x8FB8E8);
        WorkoutDraw.centered(dc, x + tw / 2, y + (62 * k).toNumber(), value.length() > 4 ? Graphics.FONT_TINY : (value.length() > 3 ? Graphics.FONT_SMALL : Graphics.FONT_MEDIUM), value, Graphics.COLOR_WHITE);
        WorkoutDraw.centered(dc, x + (22 * k).toNumber(), y + (62 * k).toNumber(), Graphics.FONT_SMALL, "-", 0x8FB8E8);
        WorkoutDraw.centered(dc, x + tw - (22 * k).toNumber(), y + (62 * k).toNumber(), Graphics.FONT_SMALL, "+", 0x8FB8E8);
    }

    // The rest after a set: a ring counting down, -15 / Skip / +15, and
    // what is next.
    private function drawRest(dc as Dc, data as WorkoutData, cursor as WorkoutCursor, k as Float) as Void {
        var w = dc.getWidth();
        var remaining = _restEndsAt - Time.now().value();
        remaining = remaining < 0 ? 0 : remaining;
        var fraction = _restTotal > 0 ? remaining.toFloat() / _restTotal.toFloat() : 0.0;
        DayPageDraw.centered(dc, w / 2, 40 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WorkoutRestTitle), Graphics.COLOR_LT_GRAY);
        DayPageDraw.ringAt(dc, 208.0, 140.0, 66.0, 14.0, fraction, 0x6FB1FF);
        WorkoutDraw.centered(dc, w / 2, 140 * k, Graphics.FONT_SMALL, (remaining / 60).format("%d") + ":" + (remaining % 60).format("%02d"), Graphics.COLOR_WHITE);
        var rowTop = 236.0;
        DayPageDraw.chip(dc, 40.0, rowTop, 82.0, 54.0, 0x2A2A2A, "-15", Graphics.COLOR_WHITE);
        DayPageDraw.chip(dc, 132.0, rowTop, 152.0, 54.0, Graphics.COLOR_WHITE, "Skip", Graphics.COLOR_BLACK);
        DayPageDraw.chip(dc, 294.0, rowTop, 82.0, 54.0, 0x2A2A2A, "+15", Graphics.COLOR_WHITE);
        var exercise = data.exercises[cursor.exercise];
        WorkoutDraw.centered(dc, w / 2, 328 * k, Graphics.FONT_XTINY,
            DayPageDraw.str(Rez.Strings.WorkoutNext) + " " + exercise.name, Graphics.COLOR_LT_GRAY);
        WorkoutDraw.centered(dc, w / 2, 360 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WorkoutMore), Graphics.COLOR_DK_GRAY);
    }

    // A tap in design pixels. Returns 1 for "log the set", 0 for handled,
    // -1 for a tap on More (the caller opens the menu), 2 for the keypad.
    function tapAt(x as Float, y as Float) as Number {
        if (isResting()) {
            if (y >= 230.0 && y <= 296.0) {
                if (x < 128.0) {
                    addRest(-15);
                } else if (x > 288.0) {
                    addRest(15);
                } else {
                    skipRest();
                }
            } else if (y >= 340.0) {
                return -1;
            }
            return 0;
        }
        if (y >= 338.0) {
            return -1;
        }
        if (y >= LOG_TOP - 6.0 && y <= LOG_TOP + 66.0) {
            return 1;
        }
        if (y >= TILE_TOP - 8.0 && y <= TILE_TOP + TILE_H + 8.0) {
            var left = x < 208.0 ? TILE_LEFT : TILE_RIGHT;
            var field = x < 208.0 ? FIELD_REPS : FIELD_WEIGHT;
            var wasField = _field;
            _field = field;
            if (x < left + 52.0) {
                adjust(-1);
            } else if (x > left + TILE_W - 52.0) {
                adjust(1);
            } else if (wasField == field) {
                // A second tap on the number that is already picked: type it.
                return 2;
            } else {
                WatchUi.requestUpdate();
            }
        }
        return 0;
    }
}

// Up and down change the highlighted number; Menu (hold up) or a tap on the
// numbers switches between reps and weight; Select or a tap at the bottom
// logs the set; a tap at the top takes the last one back. Back leaves.
class WorkoutSetDelegate extends WatchUi.BehaviorDelegate {
    private var _view as WorkoutSetView;
    // The button's select waits a moment for a second press: one logs the
    // set, two open the keypad for the picked number.
    private var _pendingLog as Boolean = false;
    private var _pendingTimer as Timer.Timer;

    function initialize(view as WorkoutSetView) {
        BehaviorDelegate.initialize();
        _view = view;
        _pendingTimer = new Timer.Timer();
    }

    function onPendingLog() as Void {
        if (!_pendingLog) {
            return;
        }
        _pendingLog = false;
        select();
    }

    function openKeypad() as Boolean {
        var keypad = new WorkoutKeypadView(_view);
        WatchUi.pushView(keypad, new WorkoutKeypadDelegate(keypad), WatchUi.SLIDE_UP);
        return true;
    }

    function onPreviousPage() as Boolean {
        _view.adjust(1);
        return true;
    }

    function onNextPage() as Boolean {
        _view.adjust(-1);
        return true;
    }

    function onMenu() as Boolean {
        var data = Workout.read();
        if (data == null) {
            return false;
        }
        var menu = new WatchUi.Menu2({:title => WatchUi.loadResource(Rez.Strings.WorkoutTitle) as String});
        if (_view.isResting()) {
            menu.addItem(new WatchUi.MenuItem(WatchUi.loadResource(Rez.Strings.WorkoutSkipRest) as String, null, :skipRest, {}));
            menu.addItem(new WatchUi.MenuItem(WatchUi.loadResource(Rez.Strings.WorkoutMoreRest) as String, null, :moreRest, {}));
        }
        menu.addItem(new WatchUi.MenuItem(WatchUi.loadResource(Rez.Strings.WorkoutUndoLast) as String, null, :undo, {}));
        menu.addItem(new WatchUi.MenuItem(WatchUi.loadResource(Rez.Strings.WorkoutSwitchField) as String, null, :field, {}));
        menu.addItem(new WatchUi.MenuItem(WatchUi.loadResource(Rez.Strings.WorkoutExercises) as String, null, :exercises, {}));
        if (Workout.platesPerSide(_view.shownWeight(), data.pounds) != null) {
            menu.addItem(new WatchUi.MenuItem(WatchUi.loadResource(Rez.Strings.WorkoutPlates) as String, null, :plates, {}));
        }
        menu.addItem(new WatchUi.MenuItem(WatchUi.loadResource(Rez.Strings.WorkoutFinish) as String, null, :finish, {}));
        menu.addItem(new WatchUi.MenuItem(WatchUi.loadResource(Rez.Strings.WorkoutDiscard) as String, null, :discard, {}));
        WatchUi.pushView(menu, new WorkoutSetMenuDelegate(_view), WatchUi.SLIDE_UP);
        return true;
    }

    function onKey(keyEvent as WatchUi.KeyEvent) as Boolean {
        if (keyEvent.getKey() == WatchUi.KEY_ENTER) {
            TapGuard.keyed();
        }
        return BehaviorDelegate.onKey(keyEvent);
    }

    // The physical select button logs the set. A touch reaches this watch as
    // a select press without a position, so it opens the set menu (log the
    // set, change reps or weight, more) instead of logging anything.
    function onSelect() as Boolean {
        if (_view.isResting()) {
            _view.skipRest();
            return true;
        }
        if (TapGuard.fromKey()) {
            if (Workout.nextCursor(Workout.read() as WorkoutData) == null) {
                return select();
            }
            if (_pendingLog) {
                _pendingTimer.stop();
                _pendingLog = false;
                return openKeypad();
            }
            _pendingLog = true;
            _pendingTimer.start(method(:onPendingLog), 350, false);
            return true;
        }
        return openSetMenu();
    }

    function openSetMenu() as Boolean {
        var data = Workout.read();
        if (data == null) {
            return false;
        }
        if (Workout.nextCursor(data) == null) {
            // Nothing left to log: select goes on to the rating screen.
            WorkoutActions.askEffort(0);
            return true;
        }
        var menu = new WatchUi.Menu2({:title => DayPageDraw.str(Rez.Strings.WorkoutSetTitle)});
        menu.addItem(new WatchUi.MenuItem(DayPageDraw.str(_view.isTimed() ? Rez.Strings.WorkoutStartHold : Rez.Strings.WorkoutLogSet), null, :log, {}));
        menu.addItem(new WatchUi.MenuItem(DayPageDraw.str(_view.isTimed() ? Rez.Strings.WorkoutSeconds : Rez.Strings.WorkoutReps), _view.repsValue().toString(), :reps, {}));
        menu.addItem(new WatchUi.MenuItem(DayPageDraw.str(Rez.Strings.WorkoutWeight) + (data.pounds ? " (lb)" : " (kg)"), Workout.weightText(_view.shownWeight()), :weight, {}));
        menu.addItem(new WatchUi.MenuItem(DayPageDraw.str(Rez.Strings.WorkoutMore), null, :more, {}));
        WatchUi.pushView(menu, new WorkoutSetEditMenuDelegate(_view, self), WatchUi.SLIDE_UP);
        return true;
    }

    function select() as Boolean {
        // During a rest the button skips it; the next set is logged by a
        // press after the rest, never by the one that ends it.
        if (_view.isResting()) {
            _view.skipRest();
            return true;
        }
        if (_view.isTimed() && Workout.nextCursor(Workout.read() as WorkoutData) != null) {
            var hold = new WorkoutHoldView(_view);
            WatchUi.pushView(hold, new WorkoutHoldDelegate(hold), WatchUi.SLIDE_UP);
            return true;
        }
        if (!_view.logSet()) {
            // All done: the effort screen takes this one's place.
            WorkoutActions.askEffort(0);
        }
        return true;
    }

    function onTap(clickEvent as WatchUi.ClickEvent) as Boolean {
        var at = clickEvent.getCoordinates();
        var k = DayPageDraw.scaleOf(System.getDeviceSettings().screenWidth);
        var result = _view.tapAt(at[0] / k, at[1] / k);
        if (result == 1) {
            return select();
        }
        if (result == -1) {
            return onMenu();
        }
        if (result == 2) {
            return openKeypad();
        }
        return true;
    }

    // A vertical swipe is the same as the Up and Down buttons (the system maps
    // it to the previous and next page), so it changes the highlighted number;
    // sideways swipes are left alone.
    function onSwipe(event as WatchUi.SwipeEvent) as Boolean {
        if (_view.isResting()) {
            return false;
        }
        var direction = event.getDirection();
        if (direction == WatchUi.SWIPE_UP || direction == WatchUi.SWIPE_DOWN) {
            return BehaviorDelegate.onSwipe(event);
        }
        return false;
    }
}

// The set screen's menu: rest controls, the field switch, the exercise list,
// the plate hint, and the ways out.
class WorkoutSetMenuDelegate extends WatchUi.Menu2InputDelegate {
    private var _view as WorkoutSetView;

    function initialize(view as WorkoutSetView) {
        Menu2InputDelegate.initialize();
        _view = view;
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var id = item.getId();
        if (id == :skipRest) {
            _view.skipRest();
        } else if (id == :moreRest) {
            _view.addRest(30);
        } else if (id == :undo) {
            _view.undoLast();
        } else if (id == :field) {
            _view.toggleField();
        } else if (id == :exercises) {
            pushExercises();
            return;
        } else if (id == :plates) {
            var data = Workout.read();
            if (data != null) {
                var plates = new WorkoutPlatesView(_view.shownWeight(), data.pounds);
                WatchUi.switchToView(plates, new WorkoutPlatesDelegate(), WatchUi.SLIDE_LEFT);
                return;
            }
        } else if (id == :finish) {
            // The effort screen replaces this menu; the set screen under it
            // closes when that is done.
            WorkoutActions.askEffort(1);
            return;
        } else if (id == :discard) {
            WorkoutActions.discard();
            WatchUi.popView(WatchUi.SLIDE_DOWN);
            WatchUi.popView(WatchUi.SLIDE_DOWN);
            return;
        }
        WatchUi.popView(WatchUi.SLIDE_DOWN);
    }

    private function pushExercises() as Void {
        var data = Workout.read();
        if (data == null) {
            return;
        }
        var menu = new WatchUi.Menu2({:title => WatchUi.loadResource(Rez.Strings.WorkoutExercises) as String});
        for (var i = 0; i < data.exercises.size(); i++) {
            var exercise = data.exercises[i];
            var label = Workout.supersetLabel(data, i);
            var name = label != null ? label + " " + exercise.name : exercise.name;
            var progress = Workout.exerciseDoneCount(data, i).toString() + "/" + exercise.sets.size().toString();
            menu.addItem(new WatchUi.MenuItem(name, progress, i, {}));
        }
        WatchUi.switchToView(menu, new WorkoutExerciseMenuDelegate(), WatchUi.SLIDE_LEFT);
    }
}

// Picking an exercise makes its sets the next ones.
class WorkoutExerciseMenuDelegate extends WatchUi.Menu2InputDelegate {
    function initialize() {
        Menu2InputDelegate.initialize();
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var data = Workout.read();
        var index = item.getId();
        if (data != null && index instanceof Number && index >= 0 && index < data.exercises.size()) {
            Workout.setFocus(data.sessionId, index);
        }
        WatchUi.popView(WatchUi.SLIDE_DOWN);
    }
}

// Plates per side for the weight on the set screen.
class WorkoutPlatesView extends WatchUi.View {
    private var _weight as Double;
    private var _pounds as Boolean;

    function initialize(weight as Double, pounds as Boolean) {
        View.initialize();
        _weight = weight;
        _pounds = pounds;
    }

    function onUpdate(dc as Dc) as Void {
        var w = dc.getWidth();
        var h = dc.getHeight();
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
        var plates = Workout.platesPerSide(_weight, _pounds);
        WorkoutDraw.centered(dc, w / 2, h * 0.22, Graphics.FONT_SMALL, WatchUi.loadResource(Rez.Strings.WorkoutPlatesPerSide) as String, Graphics.COLOR_LT_GRAY);
        var body = plates != null ? plates : (WatchUi.loadResource(Rez.Strings.WorkoutPlatesNone) as String);
        WorkoutDraw.centered(dc, w / 2, h * 0.48, Graphics.FONT_MEDIUM, body, Graphics.COLOR_WHITE);
        var unit = _pounds ? "lb" : "kg";
        var total = Workout.weightText(_weight) + " " + unit;
        WorkoutDraw.centered(dc, w / 2, h * 0.74, Graphics.FONT_XTINY, total, Graphics.COLOR_LT_GRAY);
    }
}

class WorkoutPlatesDelegate extends WatchUi.BehaviorDelegate {
    function initialize() {
        BehaviorDelegate.initialize();
    }

    function onSelect() as Boolean {
        WatchUi.popView(WatchUi.SLIDE_RIGHT);
        return true;
    }

    function onTap(clickEvent as WatchUi.ClickEvent) as Boolean {
        WatchUi.popView(WatchUi.SLIDE_RIGHT);
        return true;
    }
}

// A timed hold: three seconds to get ready, then a ring counts the hold down.
// It buzzes at the end and logs the real length; a tap ends it early.
class WorkoutHoldView extends WatchUi.View {
    private const READY_SECONDS = 3;
    private var _set as WorkoutSetView;
    private var _target as Number;
    private var _startedAt as Number;
    private var _timer as Timer.Timer;
    private var _finished as Boolean = false;

    function initialize(setView as WorkoutSetView) {
        View.initialize();
        _set = setView;
        _target = setView.plannedSeconds();
        _startedAt = Time.now().value();
        _timer = new Timer.Timer();
    }

    function onShow() as Void {
        _timer.start(method(:onTick), 500, true);
    }

    function onHide() as Void {
        _timer.stop();
    }

    private function elapsed() as Number {
        return Time.now().value() - _startedAt;
    }

    function onTick() as Void {
        if (!_finished && elapsed() - READY_SECONDS >= _target) {
            end();
            return;
        }
        WatchUi.requestUpdate();
    }

    // Ends the hold (on time or early) and logs what was held.
    function end() as Void {
        if (_finished) {
            return;
        }
        _finished = true;
        var held = elapsed() - READY_SECONDS;
        held = held < 1 ? 1 : (held > _target ? _target : held);
        if (Attention has :vibrate) {
            Attention.vibrate([new Attention.VibeProfile(100, 500)] as Array<Attention.VibeProfile>);
        }
        WatchUi.popView(WatchUi.SLIDE_DOWN);
        _set.logSeconds(held);
    }

    // A tap or Select: ends a running hold early; during the countdown it
    // starts nothing and does nothing.
    function press() as Void {
        if (elapsed() >= READY_SECONDS) {
            end();
        }
    }

    function onUpdate(dc as Dc) as Void {
        var w = dc.getWidth();
        var k = DayPageDraw.scale(dc);
        DayPageDraw.clear(dc);
        var gone = elapsed();
        if (gone < READY_SECONDS) {
            DayPageDraw.centered(dc, w / 2, 90 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WorkoutGetReady), GoalPalette.SECONDARY_TEXT);
            DayPageDraw.centered(dc, w / 2, 208 * k, Graphics.FONT_NUMBER_HOT, (READY_SECONDS - gone).toString(), GoalPalette.TEXT);
            return;
        }
        var remaining = _target - (gone - READY_SECONDS);
        remaining = remaining < 0 ? 0 : remaining;
        var fraction = _target > 0 ? remaining.toFloat() / _target.toFloat() : 0.0;
        DayPageDraw.centered(dc, w / 2, 62 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WorkoutHold), GoalPalette.SECONDARY_TEXT);
        DayPageDraw.ringAt(dc, 208.0, 200.0, 96.0, 16.0, fraction, 0x30D158);
        DayPageDraw.centered(dc, w / 2, 200 * k, Graphics.FONT_MEDIUM, remaining.toString() + "s", GoalPalette.TEXT);
        if (WorkoutRecorder.isRecording()) {
            var heartRate = Activity.getActivityInfo().currentHeartRate;
            if (heartRate != null) {
                DayPageDraw.centered(dc, w / 2, 290 * k, Graphics.FONT_XTINY, heartRate.toString() + " bpm", Graphics.COLOR_RED);
            }
        }
        DayPageDraw.centered(dc, w / 2, 340 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WorkoutTapToEnd), GoalPalette.SECONDARY_TEXT);
    }
}

class WorkoutHoldDelegate extends WatchUi.BehaviorDelegate {
    private var _view as WorkoutHoldView;

    function initialize(view as WorkoutHoldView) {
        BehaviorDelegate.initialize();
        _view = view;
    }

    function onKey(keyEvent as WatchUi.KeyEvent) as Boolean {
        if (keyEvent.getKey() == WatchUi.KEY_ENTER) {
            TapGuard.keyed();
        }
        return BehaviorDelegate.onKey(keyEvent);
    }

    function onSelect() as Boolean {
        _view.press();
        return true;
    }

    function onTap(clickEvent as WatchUi.ClickEvent) as Boolean {
        _view.press();
        return true;
    }

    function onSwipe(event as WatchUi.SwipeEvent) as Boolean {
        return false;
    }
}

// "How hard was it?" from 1 to 10, then the summary. Up and Down or the
// minus and plus change it; Save sends it; Skip goes on without one. Back
// returns to the workout, nothing is finished until the summary's Done.
class WorkoutEffortView extends WatchUi.View {
    private var _rating as Number;
    private var _extraPops as Number;

    function initialize(extraPops as Number) {
        View.initialize();
        _rating = 7;
        _extraPops = extraPops;
    }

    function adjust(direction as Number) as Void {
        _rating = _rating + direction;
        if (_rating < 1) {
            _rating = 1;
        } else if (_rating > 10) {
            _rating = 10;
        }
        WatchUi.requestUpdate();
    }

    function confirm() as Void {
        var data = Workout.read();
        if (data != null) {
            var link = (Application.getApp() as SparkyFitnessApp).link();
            if (link != null) {
                link.sendWorkoutEffort(data.sessionId, _rating);
            }
        }
        skip();
    }

    function skip() as Void {
        var summary = new WorkoutSummaryView(_extraPops);
        WatchUi.switchToView(summary, new WorkoutSummaryDelegate(summary), WatchUi.SLIDE_LEFT);
    }

    function onUpdate(dc as Dc) as Void {
        var w = dc.getWidth();
        var k = DayPageDraw.scale(dc);
        DayPageDraw.clear(dc);
        DayPageDraw.centered(dc, w / 2, 60 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WorkoutEffortTitle), GoalPalette.TEXT);
        // Green when easy, red at the top of the scale.
        var color = _rating <= 3 ? 0x30D158 : (_rating <= 6 ? 0xFFD60A : (_rating <= 8 ? 0xFF9F0A : 0xFF453A));
        DayPageDraw.ringAt(dc, 208.0, 168.0, 70.0, 14.0, _rating.toFloat() / 10.0, color);
        DayPageDraw.centered(dc, w / 2, 168 * k, Graphics.FONT_MEDIUM, _rating.toString(), GoalPalette.TEXT);
        DayPageDraw.centered(dc, 52 * k, 168 * k, Graphics.FONT_MEDIUM, "-", GoalPalette.SECONDARY_TEXT);
        DayPageDraw.centered(dc, 364 * k, 168 * k, Graphics.FONT_MEDIUM, "+", GoalPalette.SECONDARY_TEXT);
        DayPageDraw.centered(dc, w / 2, 254 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WorkoutEffortScale), GoalPalette.SECONDARY_TEXT);
        DayPageDraw.chip(dc, 40.0, 284.0, 156.0, 52.0, 0x2A2A2A, DayPageDraw.str(Rez.Strings.WorkoutSkipRating), Graphics.COLOR_WHITE);
        DayPageDraw.chip(dc, 206.0, 284.0, 170.0, 52.0, 0x30D158, DayPageDraw.str(Rez.Strings.WorkoutEffortSave), Graphics.COLOR_BLACK);
    }

    function tapAt(x as Float, y as Float) as Void {
        if (y >= 276.0 && y <= 344.0) {
            if (x < 200.0) {
                skip();
            } else {
                confirm();
            }
        } else if (y >= 100.0 && y <= 240.0) {
            adjust(x < 208.0 ? -1 : 1);
        }
    }
}

class WorkoutEffortDelegate extends WatchUi.BehaviorDelegate {
    private var _view as WorkoutEffortView;

    function initialize(view as WorkoutEffortView) {
        BehaviorDelegate.initialize();
        _view = view;
    }

    function onPreviousPage() as Boolean {
        _view.adjust(1);
        return true;
    }

    function onNextPage() as Boolean {
        _view.adjust(-1);
        return true;
    }

    function onKey(keyEvent as WatchUi.KeyEvent) as Boolean {
        if (keyEvent.getKey() == WatchUi.KEY_ENTER) {
            TapGuard.keyed();
        }
        return BehaviorDelegate.onKey(keyEvent);
    }

    function onSelect() as Boolean {
        _view.confirm();
        return true;
    }

    function onSwipe(event as WatchUi.SwipeEvent) as Boolean {
        return false;
    }

    function onTap(clickEvent as WatchUi.ClickEvent) as Boolean {
        var at = clickEvent.getCoordinates();
        var k = DayPageDraw.scaleOf(System.getDeviceSettings().screenWidth);
        _view.tapAt(at[0] / k, at[1] / k);
        return true;
    }
}

// "Workout done": sets, time and heart rate. Done finishes the workout (the
// phone saves its session, the recording becomes an activity).
class WorkoutSummaryView extends WatchUi.View {
    private var _extraPops as Number;

    function initialize(extraPops as Number) {
        View.initialize();
        _extraPops = extraPops;
    }

    function done() as Void {
        WorkoutActions.finish();
        WatchUi.popView(WatchUi.SLIDE_DOWN);
        for (var i = 0; i < _extraPops; i++) {
            WatchUi.popView(WatchUi.SLIDE_DOWN);
        }
    }

    private function row(dc as Dc, y as Float, label as String, value as String, k as Float) as Void {
        var w = dc.getWidth();
        dc.setColor(GoalPalette.SECONDARY_TEXT, Graphics.COLOR_TRANSPARENT);
        dc.drawText((70 * k).toNumber(), (y * k).toNumber(), Graphics.FONT_XTINY, label, Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
        dc.setColor(GoalPalette.TEXT, Graphics.COLOR_TRANSPARENT);
        dc.drawText(w - (70 * k).toNumber(), (y * k).toNumber(), Graphics.FONT_XTINY, value, Graphics.TEXT_JUSTIFY_RIGHT | Graphics.TEXT_JUSTIFY_VCENTER);
    }

    function onUpdate(dc as Dc) as Void {
        var w = dc.getWidth();
        var k = DayPageDraw.scale(dc);
        DayPageDraw.clear(dc);
        DayPageDraw.centered(dc, w / 2, 62 * k, Graphics.FONT_XTINY, DayPageDraw.str(Rez.Strings.WorkoutDoneTitle), 0x30D158);
        var data = Workout.read();
        if (data != null) {
            row(dc, 116.0, DayPageDraw.str(Rez.Strings.WorkoutSummarySets), Workout.doneCount(data).toString() + "/" + data.setCount().toString(), k);
        }
        var info = Activity.getActivityInfo();
        var timer = info != null ? info.timerTime : null;
        if (timer != null) {
            var total = timer / 1000;
            var text = total >= 3600
                ? (total / 3600).format("%d") + ":" + ((total % 3600) / 60).format("%02d") + ":" + (total % 60).format("%02d")
                : (total / 60).format("%d") + ":" + (total % 60).format("%02d");
            row(dc, 166.0, DayPageDraw.str(Rez.Strings.WorkoutSummaryTime), text, k);
        }
        var avg = info != null ? info.averageHeartRate : null;
        var peak = info != null ? info.maxHeartRate : null;
        if (avg != null && peak != null) {
            row(dc, 216.0, DayPageDraw.str(Rez.Strings.WorkoutSummaryHr), avg.toString() + " / " + peak.toString(), k);
        }
        DayPageDraw.button(dc, 290.0, 56.0, 0x30D158, DayPageDraw.str(Rez.Strings.WorkoutDoneButton), Graphics.COLOR_BLACK);
    }
}

class WorkoutSummaryDelegate extends WatchUi.BehaviorDelegate {
    private var _view as WorkoutSummaryView;

    function initialize(view as WorkoutSummaryView) {
        BehaviorDelegate.initialize();
        _view = view;
    }

    function onKey(keyEvent as WatchUi.KeyEvent) as Boolean {
        if (keyEvent.getKey() == WatchUi.KEY_ENTER) {
            TapGuard.keyed();
        }
        return BehaviorDelegate.onKey(keyEvent);
    }

    function onSelect() as Boolean {
        _view.done();
        return true;
    }

    function onSwipe(event as WatchUi.SwipeEvent) as Boolean {
        return false;
    }

    function onTap(clickEvent as WatchUi.ClickEvent) as Boolean {
        var y = clickEvent.getCoordinates()[1] / DayPageDraw.scaleOf(System.getDeviceSettings().screenWidth);
        if (y >= 280.0) {
            _view.done();
        }
        return true;
    }
}


// The set menu a touch opens: Log set, reps, weight, more. Menus and pickers
// are the watch's own, so they take touch and buttons alike.
class WorkoutSetEditMenuDelegate extends WatchUi.Menu2InputDelegate {
    private var _view as WorkoutSetView;
    private var _delegate as WorkoutSetDelegate;

    function initialize(view as WorkoutSetView, delegate as WorkoutSetDelegate) {
        Menu2InputDelegate.initialize();
        _view = view;
        _delegate = delegate;
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var id = item.getId();
        if (id == :log) {
            WatchUi.popView(WatchUi.SLIDE_DOWN);
            _delegate.select();
        } else if (id == :reps) {
            pushStepper(item, false);
        } else if (id == :weight) {
            pushStepper(item, true);
        } else if (id == :more) {
            _delegate.onMenu();
        }
    }

    // Reps or weight as a short menu: each tap changes the number at once
    // and shows it, so no separate confirm is needed on a touch screen.
    private function pushStepper(parent as WatchUi.MenuItem, weight as Boolean) as Void {
        var data = Workout.read();
        if (data == null) {
            return;
        }
        var small = weight ? Workout.weightStep(data.pounds) : (_view.isTimed() ? 5.0d : 1.0d);
        var big = weight ? small * 4.0d : (_view.isTimed() ? 30.0d : 5.0d);
        var menu = new WatchUi.Menu2({:title => DayPageDraw.str(weight ? Rez.Strings.WorkoutWeight : (_view.isTimed() ? Rez.Strings.WorkoutSeconds : Rez.Strings.WorkoutReps))});
        var shown = weight ? Workout.weightText(_view.shownWeight()) : _view.repsValue().toString();
        menu.addItem(new WatchUi.MenuItem(shown, "", :value, {}));
        menu.addItem(new WatchUi.MenuItem("+ " + Workout.weightText(small), null, :up, {}));
        menu.addItem(new WatchUi.MenuItem("- " + Workout.weightText(small), null, :down, {}));
        menu.addItem(new WatchUi.MenuItem("+ " + Workout.weightText(big), null, :bigUp, {}));
        menu.addItem(new WatchUi.MenuItem("- " + Workout.weightText(big), null, :bigDown, {}));
        WatchUi.pushView(menu, new WorkoutStepperDelegate(_view, menu, parent, weight, small, big), WatchUi.SLIDE_LEFT);
    }

    function onBack() as Void {
        WatchUi.popView(WatchUi.SLIDE_DOWN);
    }
}

class WorkoutStepperDelegate extends WatchUi.Menu2InputDelegate {
    private var _view as WorkoutSetView;
    private var _menu as WatchUi.Menu2;
    private var _parent as WatchUi.MenuItem;
    private var _weight as Boolean;
    private var _small as Double;
    private var _big as Double;

    function initialize(view as WorkoutSetView, menu as WatchUi.Menu2, parent as WatchUi.MenuItem, weight as Boolean, small as Double, big as Double) {
        Menu2InputDelegate.initialize();
        _view = view;
        _menu = menu;
        _parent = parent;
        _weight = weight;
        _small = small;
        _big = big;
    }

    function onSelect(item as WatchUi.MenuItem) as Void {
        var id = item.getId();
        var delta = 0.0d;
        if (id == :up) {
            delta = _small;
        } else if (id == :down) {
            delta = -_small;
        } else if (id == :bigUp) {
            delta = _big;
        } else if (id == :bigDown) {
            delta = -_big;
        } else {
            WatchUi.popView(WatchUi.SLIDE_RIGHT);
            return;
        }
        var text;
        if (_weight) {
            var next = _view.shownWeight() + delta;
            _view.setWeightValue(next < 0.0d && !_view.isBodyweight() ? 0.0d : next);
            text = Workout.weightText(_view.shownWeight());
        } else {
            var next = _view.repsValue() + delta.toNumber();
            _view.setRepsValue(next < 0 ? 0 : next);
            text = _view.repsValue().toString();
        }
        _menu.updateItem(new WatchUi.MenuItem(text, "", :value, {}), 0);
        _parent.setSubLabel(text);
        WatchUi.requestUpdate();
    }

    function onBack() as Void {
        WatchUi.popView(WatchUi.SLIDE_RIGHT);
    }
}

// The number pad for reps, seconds or weight, as the Apple Watch's keypad
// opened from the crown. Up and Down move along the keys and Select presses
// one; a touch presses the key under it. The first digit replaces the value;
// OK keeps what was typed, Back keeps the old value.
class WorkoutKeypadView extends WatchUi.View {
    private var _set as WorkoutSetView;
    private var _weight as Boolean;
    private var _buffer as String = "";
    private var _selected as Number = 0;
    private const KEY_COUNT = 13;
    private const KEY_OK = 12;

    function initialize(setView as WorkoutSetView) {
        View.initialize();
        _set = setView;
        _weight = setView.weightSelected();
    }

    function keyLabel(i as Number) as String {
        if (i < 9) {
            return (i + 1).toString();
        }
        if (i == 9) {
            return _weight ? "." : "";
        }
        if (i == 10) {
            return "0";
        }
        return i == 11 ? "<" : "OK";
    }

    // Left, top, width and height of a key in design pixels.
    function keyBox(i as Number) as Array<Float> {
        if (i == KEY_OK) {
            return [148.0, 322.0, 120.0, 46.0] as Array<Float>;
        }
        return [92.0 + (i % 3) * 80.0, 112.0 + (i / 3) * 52.0, 72.0, 44.0] as Array<Float>;
    }

    function move(step as Number) as Void {
        _selected = (_selected + step + KEY_COUNT) % KEY_COUNT;
        WatchUi.requestUpdate();
    }

    function pressSelected() as Void {
        press(_selected);
    }

    function press(i as Number) as Void {
        _selected = i;
        if (i == KEY_OK) {
            confirm();
            return;
        }
        if (i == 11) {
            if (_buffer.length() > 0) {
                _buffer = _buffer.substring(0, _buffer.length() - 1) as String;
            }
        } else if (i == 9) {
            if (_weight && _buffer.find(".") == null && _buffer.length() < 5) {
                _buffer = (_buffer.length() == 0 ? "0" : _buffer) + ".";
            }
        } else if (_buffer.length() < (_weight ? 6 : 3)) {
            var digit = i == 10 ? "0" : (i + 1).toString();
            _buffer = _buffer.equals("0") ? digit : _buffer + digit;
        }
        WatchUi.requestUpdate();
    }

    private function confirm() as Void {
        if (_buffer.length() > 0) {
            if (_weight) {
                var typed = _buffer.toDouble();
                if (typed != null) {
                    _set.setWeightValue(typed);
                }
            } else {
                var typed = _buffer.toNumber();
                if (typed != null) {
                    _set.setRepsValue(typed);
                }
            }
        }
        WatchUi.popView(WatchUi.SLIDE_DOWN);
    }

    // A touch in design pixels; returns true when it landed on a key.
    function tapAt(x as Float, y as Float) as Boolean {
        for (var i = 0; i < KEY_COUNT; i += 1) {
            var box = keyBox(i);
            if (x >= box[0] - 4.0 && x <= box[0] + box[2] + 4.0 && y >= box[1] - 4.0 && y <= box[1] + box[3] + 4.0) {
                press(i);
                return true;
            }
        }
        return false;
    }

    function onUpdate(dc as Dc) as Void {
        var w = dc.getWidth();
        var k = DayPageDraw.scale(dc);
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
        var data = Workout.read();
        var label = data != null ? _set.fieldLabel(data) : "";
        WorkoutDraw.centered(dc, w / 2, 40 * k, Graphics.FONT_XTINY, label, 0x8FB8E8);
        var typed = _buffer.length() > 0;
        var shown = typed ? _buffer : (_weight ? Workout.weightText(_set.shownWeight()) : _set.repsValue().toString());
        WorkoutDraw.centered(dc, w / 2, 76 * k, Graphics.FONT_MEDIUM, shown, typed ? Graphics.COLOR_WHITE : Graphics.COLOR_DK_GRAY);
        for (var i = 0; i < KEY_COUNT; i += 1) {
            var text = keyLabel(i);
            if (text.length() == 0) {
                continue;
            }
            var box = keyBox(i);
            var ok = i == KEY_OK;
            DayPageDraw.chip(dc, box[0], box[1], box[2], box[3], ok ? 0x30D158 : 0x14263A, text, ok ? Graphics.COLOR_BLACK : Graphics.COLOR_WHITE);
            if (i == _selected) {
                dc.setPenWidth((3 * k).toNumber() + 1);
                dc.setColor(0x6FB1FF, Graphics.COLOR_TRANSPARENT);
                dc.drawRoundedRectangle((box[0] * k).toNumber(), (box[1] * k).toNumber(), (box[2] * k).toNumber(), (box[3] * k).toNumber(), (box[3] * k / 2).toNumber());
                dc.setPenWidth(1);
            }
        }
    }
}

class WorkoutKeypadDelegate extends WatchUi.BehaviorDelegate {
    private var _view as WorkoutKeypadView;

    function initialize(view as WorkoutKeypadView) {
        BehaviorDelegate.initialize();
        _view = view;
    }

    function onPreviousPage() as Boolean {
        _view.move(-1);
        return true;
    }

    function onNextPage() as Boolean {
        _view.move(1);
        return true;
    }

    function onSelect() as Boolean {
        _view.pressSelected();
        return true;
    }

    function onTap(clickEvent as WatchUi.ClickEvent) as Boolean {
        var at = clickEvent.getCoordinates();
        var k = DayPageDraw.scaleOf(System.getDeviceSettings().screenWidth);
        _view.tapAt(at[0] / k, at[1] / k);
        return true;
    }

    function onSwipe(event as WatchUi.SwipeEvent) as Boolean {
        return false;
    }
}
