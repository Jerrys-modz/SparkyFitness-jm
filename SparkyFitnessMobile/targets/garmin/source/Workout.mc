import Toybox.Application.Storage;
import Toybox.Lang;
import Toybox.Math;

// One planned set of the `workout` topic (agent-docs/garmin.md).
class WorkoutSet {
    public var id as String;
    public var reps as Number?;
    // Always kilograms, as the phone sends it; the unit only changes display.
    public var weightKg as Double?;
    public var seconds as Number?;
    public var restSec as Number;
    public var kind as String?;

    function initialize(id as String, reps as Number?, weightKg as Double?, seconds as Number?, restSec as Number, kind as String?) {
        self.id = id;
        self.reps = reps;
        self.weightKg = weightKg;
        self.seconds = seconds;
        self.restSec = restSec;
        self.kind = kind;
    }

    // A set the wrist can log: reps (with or without weight) or a timed hold.
    // A weighted carry is logged on the phone only.
    function isLoggable() as Boolean {
        var k = kind;
        return (reps != null || seconds != null) && (k == null || !k.equals("carry"));
    }

    function isTimed() as Boolean {
        return reps == null && seconds != null;
    }
}

class WorkoutExercise {
    public var id as String;
    public var name as String;
    public var sets as Array<WorkoutSet>;

    function initialize(id as String, name as String, sets as Array<WorkoutSet>) {
        self.id = id;
        self.name = name;
        self.sets = sets;
    }
}

// The `workout` topic: the phone's live strength session, or none.
class WorkoutData {
    public var sessionId as String;
    public var name as String;
    // "kg" or "lb": how weights are shown and typed.
    public var pounds as Boolean;
    public var exercises as Array<WorkoutExercise>;

    function initialize(sessionId as String, name as String, pounds as Boolean, exercises as Array<WorkoutExercise>) {
        self.sessionId = sessionId;
        self.name = name;
        self.pounds = pounds;
        self.exercises = exercises;
    }

    // Sets the wrist can log.
    function setCount() as Number {
        var total = 0;
        for (var i = 0; i < exercises.size(); i++) {
            var sets = exercises[i].sets;
            for (var j = 0; j < sets.size(); j++) {
                if (sets[j].isLoggable()) {
                    total++;
                }
            }
        }
        return total;
    }
}

// Where the wearer is: an exercise and set index.
class WorkoutCursor {
    public var exercise as Number;
    public var set as Number;

    function initialize(exercise as Number, set as Number) {
        self.exercise = exercise;
        self.set = set;
    }
}

module Workout {
    const KEY_PROGRESS = "wprog";
    const KG_PER_LB = 0.45359237d;

    // Parses a stored `workout` topic. Null when no session is active or the
    // topic is unreadable; unknown keys are ignored.
    function parse(raw as Object?) as WorkoutData? {
        var topic = Wire.dictionary(raw);
        if (topic == null || topic.get("active") != true) {
            return null;
        }
        var sessionId = Wire.string(topic.get("sessionId"));
        var list = Wire.array(topic.get("exercises"));
        if (sessionId == null || list == null) {
            return null;
        }
        var unit = Wire.string(topic.get("unit"));
        var name = Wire.string(topic.get("name"));
        var exercises = [] as Array<WorkoutExercise>;
        for (var i = 0; i < list.size(); i++) {
            var item = Wire.dictionary(list[i]);
            if (item == null) {
                continue;
            }
            var id = Wire.string(item.get("id"));
            var exerciseName = Wire.string(item.get("name"));
            var rawSets = Wire.array(item.get("sets"));
            if (id == null || rawSets == null) {
                continue;
            }
            var sets = [] as Array<WorkoutSet>;
            for (var j = 0; j < rawSets.size(); j++) {
                var s = Wire.dictionary(rawSets[j]);
                var setId = s != null ? Wire.string(s.get("id")) : null;
                if (s == null || setId == null) {
                    continue;
                }
                var reps = Wire.number(s.get("reps"));
                var weight = Wire.number(s.get("weightKg"));
                var seconds = Wire.number(s.get("seconds"));
                var rest = Wire.number(s.get("restSec"));
                sets.add(new WorkoutSet(
                    setId,
                    reps != null ? reps.toNumber() : null,
                    weight,
                    seconds != null ? seconds.toNumber() : null,
                    rest != null ? rest.toNumber() : 0,
                    Wire.string(s.get("kind"))
                ));
            }
            if (sets.size() > 0) {
                exercises.add(new WorkoutExercise(id, exerciseName != null ? exerciseName : "", sets));
            }
        }
        if (exercises.size() == 0) {
            return null;
        }
        return new WorkoutData(
            sessionId,
            name != null ? name : "",
            unit != null && unit.equals("lb"),
            applyOrder(exercises, Wire.array(topic.get("order")))
        );
    }

    // The phone lists exercises in the order it holds them and adds `order`
    // (exercise ids) only when the wearer's order differs.
    function applyOrder(exercises as Array<WorkoutExercise>, order as Array<Object?>?) as Array<WorkoutExercise> {
        if (order == null) {
            return exercises;
        }
        var ordered = [] as Array<WorkoutExercise>;
        for (var i = 0; i < order.size(); i++) {
            var id = Wire.string(order[i]);
            for (var j = 0; j < exercises.size(); j++) {
                if (id != null && exercises[j].id.equals(id)) {
                    ordered.add(exercises[j]);
                }
            }
        }
        // An id the order does not name keeps its place at the end.
        for (var k = 0; k < exercises.size(); k++) {
            var found = false;
            for (var m = 0; m < ordered.size(); m++) {
                if (ordered[m] == exercises[k]) {
                    found = true;
                }
            }
            if (!found) {
                ordered.add(exercises[k]);
            }
        }
        return ordered;
    }

    function read() as WorkoutData? {
        return parse(SnapshotStore.readValue(SnapshotStore.KEY_WORKOUT));
    }

    // ---- Progress: which sets the wearer logged here, per session. ----

    // The ids logged on this watch for a session; another session's list is
    // never read.
    function doneIds(sessionId as String) as Array<String> {
        var stored = Wire.dictionary(SnapshotStore.readValue(KEY_PROGRESS));
        if (stored == null) {
            return [] as Array<String>;
        }
        var owner = Wire.string(stored.get("s"));
        var ids = Wire.array(stored.get("ids"));
        if (owner == null || ids == null || !owner.equals(sessionId)) {
            return [] as Array<String>;
        }
        var result = [] as Array<String>;
        for (var i = 0; i < ids.size(); i++) {
            var id = Wire.string(ids[i]);
            if (id != null) {
                result.add(id);
            }
        }
        return result;
    }

    function isDone(sessionId as String, setId as String) as Boolean {
        var ids = doneIds(sessionId);
        for (var i = 0; i < ids.size(); i++) {
            if (ids[i].equals(setId)) {
                return true;
            }
        }
        return false;
    }

    function setDone(sessionId as String, setId as String, done as Boolean) as Void {
        var ids = doneIds(sessionId);
        var next = [] as Array<String>;
        for (var i = 0; i < ids.size(); i++) {
            if (!ids[i].equals(setId)) {
                next.add(ids[i]);
            }
        }
        if (done) {
            next.add(setId);
        }
        SnapshotStore.writeValue(KEY_PROGRESS, {"s" => sessionId, "ids" => next} as Dictionary<Storage.KeyType, Storage.ValueType>);
    }

    function clearProgress() as Void {
        Storage.deleteValue(KEY_PROGRESS);
    }

    function doneCount(data as WorkoutData) as Number {
        var count = 0;
        for (var i = 0; i < data.exercises.size(); i++) {
            var sets = data.exercises[i].sets;
            for (var j = 0; j < sets.size(); j++) {
                if (sets[j].isLoggable() && isDone(data.sessionId, sets[j].id)) {
                    count++;
                }
            }
        }
        return count;
    }

    // The first loggable set not logged yet, or null when all are done.
    function nextCursor(data as WorkoutData) as WorkoutCursor? {
        var done = doneIds(data.sessionId);
        for (var i = 0; i < data.exercises.size(); i++) {
            var sets = data.exercises[i].sets;
            for (var j = 0; j < sets.size(); j++) {
                if (!sets[j].isLoggable()) {
                    continue;
                }
                var logged = false;
                for (var k = 0; k < done.size(); k++) {
                    if (done[k].equals(sets[j].id)) {
                        logged = true;
                    }
                }
                if (!logged) {
                    return new WorkoutCursor(i, j);
                }
            }
        }
        return null;
    }

    // ---- Weights: the wearer types in the displayed unit; the wire is kg. ----

    function displayWeight(kg as Double, pounds as Boolean) as Double {
        return pounds ? kg / KG_PER_LB : kg;
    }

    function weightStep(pounds as Boolean) as Double {
        return pounds ? 5.0d : 2.5d;
    }

    // Rounded to the step's half so a pound figure converted from kilograms
    // reads as a plate-friendly number.
    function snapWeight(value as Double, pounds as Boolean) as Double {
        var unit = pounds ? 2.5d : 0.5d;
        var snapped = Format.roundHalfAway(value / unit).toDouble() * unit;
        return snapped < 0.0d ? 0.0d : snapped;
    }

    function toKg(display as Double, pounds as Boolean) as Double {
        return pounds ? display * KG_PER_LB : display;
    }

    function weightText(display as Double) as String {
        if (display == Math.floor(display)) {
            return display.toNumber().toString();
        }
        return display.format("%.1f");
    }
}
