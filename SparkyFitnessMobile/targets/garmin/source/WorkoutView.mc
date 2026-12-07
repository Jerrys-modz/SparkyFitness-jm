import Toybox.Activity;
import Toybox.Application;
import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;
import Toybox.Timer;
import Toybox.WatchUi;

// The Workout page: the phone's live strength session at a glance. Select
// opens the set screen (WorkoutSetView), where reps and weight are typed and
// the set is logged. With no session on the phone it says how to start one.
class WorkoutView extends WatchUi.View {
    function initialize() {
        View.initialize();
    }

    function onUpdate(dc as Dc) as Void {
        var w = dc.getWidth();
        var h = dc.getHeight();
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
        var data = Workout.read();
        if (data == null) {
            // The phone ended the session (finished or discarded there): keep
            // what was recorded rather than leave a recording running.
            if (WorkoutRecorder.isRecording()) {
                WorkoutRecorder.finish(true);
            }
            WorkoutDraw.centered(dc, w / 2, h * 0.38, Graphics.FONT_MEDIUM, WatchUi.loadResource(Rez.Strings.WorkoutTitle) as String, Graphics.COLOR_WHITE);
            WorkoutDraw.centered(dc, w / 2, h * 0.58, Graphics.FONT_XTINY, WatchUi.loadResource(Rez.Strings.WorkoutNone) as String, Graphics.COLOR_LT_GRAY);
            return;
        }
        var total = data.setCount();
        var done = Workout.doneCount(data);
        WorkoutDraw.centered(dc, w / 2, h * 0.24, Graphics.FONT_SMALL, data.name.length() > 0 ? data.name : (WatchUi.loadResource(Rez.Strings.WorkoutTitle) as String), Graphics.COLOR_WHITE);
        WorkoutDraw.centered(dc, w / 2, h * 0.46, Graphics.FONT_NUMBER_MEDIUM, done.toString() + "/" + total.toString(), Graphics.COLOR_GREEN);
        WorkoutDraw.centered(dc, w / 2, h * 0.64, Graphics.FONT_XTINY, WatchUi.loadResource(Rez.Strings.WorkoutSetsDone) as String, Graphics.COLOR_LT_GRAY);
        if (WorkoutRecorder.isRecording()) {
            WorkoutDraw.centered(dc, w / 2, h * 0.08, Graphics.FONT_XTINY, WatchUi.loadResource(Rez.Strings.WorkoutRecording) as String, Graphics.COLOR_RED);
        }
        var cursor = Workout.nextCursor(data);
        var hint = cursor != null ? Rez.Strings.WorkoutSelectToLog : Rez.Strings.WorkoutSelectToFinish;
        WorkoutDraw.centered(dc, w / 2, h * 0.82, Graphics.FONT_XTINY, WatchUi.loadResource(hint) as String, Graphics.COLOR_ORANGE);
    }
}

class WorkoutDelegate extends WatchUi.BehaviorDelegate {
    function initialize() {
        BehaviorDelegate.initialize();
    }

    function onSelect() as Boolean {
        return open();
    }

    function onTap(clickEvent as WatchUi.ClickEvent) as Boolean {
        return open();
    }

    // Menu: finish and keep the workout, or throw it away.
    function onMenu() as Boolean {
        if (Workout.read() == null) {
            return false;
        }
        var menu = new WatchUi.Menu2({:title => WatchUi.loadResource(Rez.Strings.WorkoutTitle) as String});
        menu.addItem(new WatchUi.MenuItem(WatchUi.loadResource(Rez.Strings.WorkoutFinish) as String, null, :finish, {}));
        menu.addItem(new WatchUi.MenuItem(WatchUi.loadResource(Rez.Strings.WorkoutDiscard) as String, null, :discard, {}));
        WatchUi.pushView(menu, new WorkoutMenuDelegate(), WatchUi.SLIDE_UP);
        return true;
    }

    private function open() as Boolean {
        if (Workout.read() == null) {
            return false;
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
            WorkoutActions.finish();
        } else if (id == :discard) {
            WorkoutActions.discard();
        }
        WatchUi.popView(WatchUi.SLIDE_DOWN);
    }
}

// What ends a workout from the wrist, shared by the set screen and the menu.
module WorkoutActions {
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
    private var _weight as Double;
    private var _field as WorkoutField;
    private var _restEndsAt as Number;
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

    function adjust(direction as Number) as Void {
        var data = Workout.read();
        if (data == null) {
            return;
        }
        if (_field == FIELD_REPS) {
            _reps = _reps + direction * (_timed ? TIMED_STEP : 1);
            if (_reps < 0) {
                _reps = 0;
            }
        } else {
            _weight = _weight + direction * Workout.weightStep(data.pounds);
            if (_weight < 0.0d) {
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
        var planned = _timed ? set.seconds : set.reps;
        _reps = planned != null ? planned : 0;
        var kg = set.weightKg;
        _weight = kg != null ? Workout.snapWeight(Workout.displayWeight(kg, data.pounds), data.pounds) : 0.0d;
    }

    // Logs the shown set and moves to the next. Returns false when nothing is
    // left to log (the caller then finishes the workout).
    function logSet() as Boolean {
        var data = Workout.read();
        if (data == null) {
            return false;
        }
        var cursor = Workout.nextCursor(data);
        if (cursor == null) {
            return false;
        }
        var set = data.exercises[cursor.exercise].sets[cursor.set];
        var app = Application.getApp() as SparkyFitnessApp;
        var link = app.link();
        var kg = _weight > 0.0d ? Workout.toKg(_weight, data.pounds) : null;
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

        WorkoutDraw.exerciseTitle(dc, w, h * 0.14, data, cursor.exercise, exercise.name);
        var kind = set.kind;
        var setText = Lang.format(WatchUi.loadResource(Rez.Strings.WorkoutSetOf) as String, [cursor.set + 1, exercise.sets.size()]);
        if (kind != null && kind.equals("warmup")) {
            setText = WatchUi.loadResource(Rez.Strings.WorkoutWarmup) as String;
        } else if (kind != null && kind.equals("drop")) {
            setText = WatchUi.loadResource(Rez.Strings.WorkoutDropSet) as String;
        }
        WorkoutDraw.centered(dc, w / 2, h * 0.26, Graphics.FONT_SMALL, setText, Graphics.COLOR_WHITE);

        var repsColor = _field == FIELD_REPS ? Graphics.COLOR_ORANGE : Graphics.COLOR_WHITE;
        var weightColor = _field == FIELD_WEIGHT ? Graphics.COLOR_ORANGE : Graphics.COLOR_WHITE;
        WorkoutDraw.centered(dc, w * 0.30, h * 0.48, Graphics.FONT_NUMBER_MEDIUM, _reps.toString(), repsColor);
        if (WorkoutRecorder.isRecording()) {
            var heartRate = Activity.getActivityInfo().currentHeartRate;
            var hrText = heartRate != null ? heartRate.toString() : "--";
            WorkoutDraw.centered(dc, w / 2, h * 0.06, Graphics.FONT_XTINY, hrText + " bpm", Graphics.COLOR_RED);
        }
        var repsLabel = _timed ? Rez.Strings.WorkoutSeconds : Rez.Strings.WorkoutReps;
        WorkoutDraw.centered(dc, w * 0.30, h * 0.64, Graphics.FONT_XTINY, WatchUi.loadResource(repsLabel) as String, Graphics.COLOR_LT_GRAY);
        var unit = data.pounds ? "lb" : "kg";
        WorkoutDraw.centered(dc, w * 0.70, h * 0.48, Graphics.FONT_NUMBER_MEDIUM, Workout.weightText(_weight), weightColor);
        WorkoutDraw.centered(dc, w * 0.70, h * 0.64, Graphics.FONT_XTINY, unit, Graphics.COLOR_LT_GRAY);

        var remaining = _restEndsAt - Time.now().value();
        if (_restEndsAt > 0 && remaining > 0) {
            var rest = Lang.format(WatchUi.loadResource(Rez.Strings.WorkoutRest) as String, [remaining]);
            WorkoutDraw.centered(dc, w / 2, h * 0.80, Graphics.FONT_SMALL, rest, Graphics.COLOR_BLUE);
        } else {
            WorkoutDraw.centered(dc, w / 2, h * 0.80, Graphics.FONT_SMALL, WatchUi.loadResource(Rez.Strings.WorkoutDone) as String, Graphics.COLOR_GREEN);
        }
    }
}

// Up and down change the highlighted number; Menu (hold up) or a tap on the
// numbers switches between reps and weight; Select or a tap at the bottom
// logs the set; a tap at the top takes the last one back. Back leaves.
class WorkoutSetDelegate extends WatchUi.BehaviorDelegate {
    private var _view as WorkoutSetView;

    function initialize(view as WorkoutSetView) {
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

    function onMenu() as Boolean {
        _view.toggleField();
        return true;
    }

    function onSelect() as Boolean {
        return select();
    }

    private function select() as Boolean {
        if (!_view.logSet()) {
            WorkoutActions.finish();
            WatchUi.popView(WatchUi.SLIDE_DOWN);
        }
        return true;
    }

    function onTap(clickEvent as WatchUi.ClickEvent) as Boolean {
        var y = clickEvent.getCoordinates()[1];
        var h = System.getDeviceSettings().screenHeight;
        if (y > h * 0.72) {
            return select();
        }
        if (y < h * 0.2) {
            _view.undoLast();
            return true;
        }
        var x = clickEvent.getCoordinates()[0];
        var w = System.getDeviceSettings().screenWidth;
        // The two numbers: a tap on the one not highlighted selects it, on
        // the highlighted one adds one step.
        _view.tapNumber(x < w / 2 ? FIELD_REPS : FIELD_WEIGHT);
        return true;
    }
}
