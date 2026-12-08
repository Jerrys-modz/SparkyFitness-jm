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
    // The superset run it belongs to (shared by the members of a run), or
    // null when it is not in a superset.
    public var superset as Number?;
    public var sets as Array<WorkoutSet>;
    // A bodyweight exercise: its weight is signed (negative is assistance).
    public var bodyweight as Boolean;

    function initialize(id as String, name as String, superset as Number?, sets as Array<WorkoutSet>, bodyweight as Boolean) {
        self.id = id;
        self.name = name;
        self.superset = superset;
        self.sets = sets;
        self.bodyweight = bodyweight;
    }
}

// The `workout` topic: the phone's live strength session, or none.
class WorkoutData {
    public var sessionId as String;
    public var name as String;
    // "kg" or "lb": how weights are shown and typed.
    public var pounds as Boolean;
    public var exercises as Array<WorkoutExercise>;
    // Set ids in the phone's cursor order (a superset interleaves its
    // members' sets), or null when it is just the exercises one after another.
    public var order as Array<String>?;

    function initialize(sessionId as String, name as String, pounds as Boolean, exercises as Array<WorkoutExercise>, order as Array<String>?) {
        self.sessionId = sessionId;
        self.name = name;
        self.pounds = pounds;
        self.exercises = exercises;
        self.order = order;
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
    // The exercise the wearer chose to do next, as [sessionId, exerciseIndex].
    const KEY_FOCUS = "wfocus";
    const KG_PER_LB = 0.45359237d;

    // Parses a stored `workout` topic. Null when no session is active or the
    // topic is unreadable; unknown keys are ignored.
    function parse(raw as Object?) as WorkoutData? {
        var topic = Wire.dictionary(raw);
        if (topic == null || !Wire.flag(topic.get("active"))) {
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
                var run = Wire.number(item.get("ss"));
                exercises.add(new WorkoutExercise(id, exerciseName != null ? exerciseName : "", run != null ? run.toNumber() : null, sets, Wire.flag(item.get("bw"))));
            }
        }
        if (exercises.size() == 0) {
            return null;
        }
        return new WorkoutData(
            sessionId,
            name != null ? name : "",
            unit != null && unit.equals("lb"),
            exercises,
            parseOrder(Wire.array(topic.get("order")))
        );
    }

    // The phone sends `order` (set ids) only when the cursor does not just
    // walk the exercises one after another, which is the case for supersets.
    function parseOrder(raw as Array<Object?>?) as Array<String>? {
        if (raw == null) {
            return null;
        }
        var ids = [] as Array<String>;
        for (var i = 0; i < raw.size(); i++) {
            var id = Wire.string(raw[i]);
            if (id != null) {
                ids.add(id);
            }
        }
        return ids.size() > 0 ? ids : null;
    }

    // Every loggable set in the order the wearer does them: the phone's
    // `order` when it sent one (a set it does not name keeps its natural
    // place at the end), else the exercises one after another.
    function sequence(data as WorkoutData) as Array<WorkoutCursor> {
        var cached = _sequence;
        if (cached != null && _sequenceOf == data) {
            return cached;
        }
        var built = buildSequence(data);
        _sequenceOf = data;
        _sequence = built;
        return built;
    }

    // A superset is done round by round (A1, B1, A2, B2): when the phone did
    // not send its own order, the members of a run take turns here. Anything
    // not in a superset keeps its place.
    function interleaveSupersets(data as WorkoutData, all as Array<WorkoutCursor>) as Array<WorkoutCursor> {
        var result = [] as Array<WorkoutCursor>;
        var i = 0;
        while (i < data.exercises.size()) {
            var run = data.exercises[i].superset;
            var j = i;
            while (run != null && j + 1 < data.exercises.size() && data.exercises[j + 1].superset == run) {
                j++;
            }
            if (j == i) {
                for (var a = 0; a < all.size(); a++) {
                    if (all[a].exercise == i) {
                        result.add(all[a]);
                    }
                }
            } else {
                var round = 0;
                var added = true;
                while (added) {
                    added = false;
                    for (var e = i; e <= j; e++) {
                        var seen = 0;
                        for (var a = 0; a < all.size(); a++) {
                            if (all[a].exercise == e) {
                                if (seen == round) {
                                    result.add(all[a]);
                                    added = true;
                                    break;
                                }
                                seen++;
                            }
                        }
                    }
                    round++;
                }
            }
            i = j + 1;
        }
        return result;
    }

    function buildSequence(data as WorkoutData) as Array<WorkoutCursor> {
        var all = [] as Array<WorkoutCursor>;
        for (var i = 0; i < data.exercises.size(); i++) {
            var sets = data.exercises[i].sets;
            for (var j = 0; j < sets.size(); j++) {
                if (sets[j].isLoggable()) {
                    all.add(new WorkoutCursor(i, j));
                }
            }
        }
        var order = data.order;
        if (order == null) {
            return interleaveSupersets(data, all);
        }
        var ordered = [] as Array<WorkoutCursor>;
        var used = [] as Array<Boolean>;
        for (var u = 0; u < all.size(); u++) {
            used.add(false);
        }
        for (var o = 0; o < order.size(); o++) {
            for (var k = 0; k < all.size(); k++) {
                if (!used[k] && data.exercises[all[k].exercise].sets[all[k].set].id.equals(order[o])) {
                    ordered.add(all[k]);
                    used[k] = true;
                    break;
                }
            }
        }
        for (var r = 0; r < all.size(); r++) {
            if (!used[r]) {
                ordered.add(all[r]);
            }
        }
        return ordered;
    }

    // The parsed topic, kept while Storage hands back the same object (it does
    // until the phone sends a new one): parsing the plan on every draw, and
    // working out the set order on every cursor lookup, were the rest of the lag.
    var _parsedFrom as Object? = null;
    var _parsed as WorkoutData? = null;
    var _sequenceOf as WorkoutData? = null;
    var _sequence as Array<WorkoutCursor>? = null;

    function read() as WorkoutData? {
        var raw = SnapshotStore.readValue(SnapshotStore.KEY_WORKOUT);
        if (raw == null) {
            _parsedFrom = null;
            _parsed = null;
            return null;
        }
        if (_parsedFrom != raw) {
            _parsedFrom = raw;
            _parsed = parse(raw);
        }
        return _parsed;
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
        SnapshotStore.deleteValue(KEY_PROGRESS);
        Storage.deleteValue(KEY_FOCUS);
    }

    // Jumps to an exercise: its sets come next until it is done.
    function setFocus(sessionId as String, exerciseIndex as Number) as Void {
        Storage.setValue(KEY_FOCUS, [sessionId, exerciseIndex]);
    }

    function focusIndex(sessionId as String) as Number? {
        var raw = Storage.getValue(KEY_FOCUS);
        if (!(raw instanceof Array) || raw.size() != 2) {
            return null;
        }
        var id = raw[0];
        var index = raw[1];
        if (!(id instanceof String) || !id.equals(sessionId) || !(index instanceof Number)) {
            return null;
        }
        return index;
    }

    // Sets of one exercise already logged.
    function exerciseDoneCount(data as WorkoutData, exerciseIndex as Number) as Number {
        var count = 0;
        var sets = data.exercises[exerciseIndex].sets;
        for (var j = 0; j < sets.size(); j++) {
            if (sets[j].isLoggable() && isDone(data.sessionId, sets[j].id)) {
                count++;
            }
        }
        return count;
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

    // The first set in cursor order not logged yet, or null when all are done.
    function nextCursor(data as WorkoutData) as WorkoutCursor? {
        var done = doneIds(data.sessionId);
        var all = sequence(data);
        var focus = focusIndex(data.sessionId);
        if (focus != null) {
            // The chosen exercise first; once it has no set left the plan's
            // own order carries on.
            for (var f = 0; f < all.size(); f++) {
                if (all[f].exercise != focus) {
                    continue;
                }
                var focusId = data.exercises[focus].sets[all[f].set].id;
                var focusDone = false;
                for (var k = 0; k < done.size(); k++) {
                    if (done[k].equals(focusId)) {
                        focusDone = true;
                        break;
                    }
                }
                if (!focusDone) {
                    return all[f];
                }
            }
            Storage.deleteValue(KEY_FOCUS);
        }
        for (var i = 0; i < all.size(); i++) {
            var id = data.exercises[all[i].exercise].sets[all[i].set].id;
            var logged = false;
            for (var k = 0; k < done.size(); k++) {
                if (done[k].equals(id)) {
                    logged = true;
                    break;
                }
            }
            if (!logged) {
                return all[i];
            }
        }
        return null;
    }

    // ---- Supersets ----

    // The block letter of a superset run: A for the first block, B for the
    // next, counting exercises that are not in a superset as blocks of their
    // own, so a superset after two plain exercises is C.
    function blockIndex(data as WorkoutData, exerciseIndex as Number) as Number {
        var block = -1;
        var lastRun = null as Number?;
        for (var i = 0; i <= exerciseIndex; i++) {
            var run = data.exercises[i].superset;
            if (run == null || lastRun == null || run != lastRun) {
                block++;
            }
            lastRun = run;
        }
        return block;
    }

    // "A1", "A2", "B1": the block letter and the member's place in the
    // superset; null for an exercise that is not in one.
    function supersetLabel(data as WorkoutData, exerciseIndex as Number) as String? {
        var run = data.exercises[exerciseIndex].superset;
        if (run == null) {
            return null;
        }
        var member = 1;
        for (var i = exerciseIndex - 1; i >= 0; i--) {
            var other = data.exercises[i].superset;
            if (other != null && other == run) {
                member++;
            } else {
                break;
            }
        }
        var letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        var index = blockIndex(data, exerciseIndex);
        return letters.substring(index % 26, index % 26 + 1) + member.toString();
    }

    // The exercise that follows in the same superset: where the wearer goes
    // next inside the round. Null when the next set is not in the same run.
    function partnerAfter(data as WorkoutData, cursor as WorkoutCursor) as WorkoutExercise? {
        var current = data.exercises[cursor.exercise];
        var run = current.superset;
        if (run == null) {
            return null;
        }
        var all = sequence(data);
        for (var i = 0; i < all.size(); i++) {
            if (all[i].exercise == cursor.exercise && all[i].set == cursor.set) {
                // Only a later member of the same round is a partner: the step back
                // to the first member starts the next round, which gets its rest.
                if (i + 1 < all.size() && all[i + 1].exercise > cursor.exercise) {
                    var next = data.exercises[all[i + 1].exercise];
                    var nextRun = next.superset;
                    if (nextRun != null && nextRun == run) {
                        return next;
                    }
                }
                return null;
            }
        }
        return null;
    }

    // The rest to run after logging the set at `cursor`: none when the next
    // set is a drop set or the next member of the same superset in the same
    // round, otherwise the set's own rest (the phone's rule).
    function restAfter(data as WorkoutData, cursor as WorkoutCursor) as Number {
        var set = data.exercises[cursor.exercise].sets[cursor.set];
        if (partnerAfter(data, cursor) != null) {
            return 0;
        }
        var all = sequence(data);
        for (var i = 0; i < all.size(); i++) {
            if (all[i].exercise == cursor.exercise && all[i].set == cursor.set) {
                if (i + 1 < all.size()) {
                    var next = data.exercises[all[i + 1].exercise].sets[all[i + 1].set];
                    var kind = next.kind;
                    if (kind != null && kind.equals("drop")) {
                        return 0;
                    }
                }
                break;
            }
        }
        return set.restSec;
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
        return snapped;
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

    // ---- Plates ----

    // The plates on each side of the bar for a barbell load, heaviest first,
    // as text ("45 + 25 + 10"), or null when the weight is at or under the
    // bar or cannot be made from the usual plates.
    function platesPerSide(display as Double, pounds as Boolean) as String? {
        var bar = pounds ? 45.0d : 20.0d;
        var plates = pounds ? [45.0d, 35.0d, 25.0d, 10.0d, 5.0d, 2.5d] : [25.0d, 20.0d, 15.0d, 10.0d, 5.0d, 2.5d, 1.25d];
        var side = (display - bar) / 2.0d;
        if (side <= 0.0d) {
            return null;
        }
        var text = "";
        for (var i = 0; i < plates.size(); i++) {
            while (side >= plates[i] - 0.001d) {
                text = text + (text.length() > 0 ? " + " : "") + weightText(plates[i]);
                side = side - plates[i];
            }
        }
        return side < 0.01d ? text : null;
    }
}
