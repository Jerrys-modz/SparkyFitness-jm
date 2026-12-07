import Toybox.Lang;
import Toybox.Test;

(:test)
function workoutParseNeedsAnActiveSession(logger as Logger) as Boolean {
    Test.assert(Workout.parse(null) == null);
    Test.assert(Workout.parse({"active" => false} as Dictionary<String, Object>) == null);
    Test.assert(Workout.parse({"active" => true, "sessionId" => "s1", "exercises" => []} as Dictionary<String, Object>) == null);
    return true;
}

(:test)
function workoutParseReadsExercisesAndSets(logger as Logger) as Boolean {
    var data = Workout.parse({
        "active" => true,
        "sessionId" => "s1",
        "name" => "Push A",
        "unit" => "lb",
        "exercises" => [
            {"id" => "e1", "name" => "Bench", "sets" => [
                {"id" => "a", "reps" => 8, "weightKg" => 60.0, "restSec" => 90},
                {"id" => "b", "reps" => 8, "weightKg" => 62.5, "restSec" => 90, "kind" => "warmup"}
            ]}
        ]
    } as Dictionary<String, Object>);
    Test.assert(data != null);
    if (data == null) {
        return false;
    }
    Test.assertEqual("Push A", data.name);
    Test.assert(data.pounds);
    Test.assertEqual(1, data.exercises.size());
    Test.assertEqual(2, data.setCount());
    Test.assertEqual(8, data.exercises[0].sets[0].reps);
    Test.assertEqual(60.0d, data.exercises[0].sets[0].weightKg);
    return true;
}

function supersetPlan() as Dictionary<String, Object> {
    return {
        "active" => true,
        "sessionId" => "s1",
        "order" => ["a1", "b1", "a2", "b2", "c1"],
        "exercises" => [
            {"id" => "A", "name" => "Bench", "ss" => 0, "sets" => [
                {"id" => "a1", "reps" => 8, "restSec" => 90},
                {"id" => "a2", "reps" => 8, "restSec" => 90}
            ]},
            {"id" => "B", "name" => "Row", "ss" => 0, "sets" => [
                {"id" => "b1", "reps" => 10, "restSec" => 60},
                {"id" => "b2", "reps" => 10, "restSec" => 60}
            ]},
            {"id" => "C", "name" => "Curl", "sets" => [
                {"id" => "c1", "reps" => 12, "restSec" => 45},
                {"id" => "c2", "reps" => 12, "restSec" => 45, "kind" => "drop"}
            ]}
        ]
    } as Dictionary<String, Object>;
}

(:test)
function workoutCursorFollowsTheSetOrder(logger as Logger) as Boolean {
    var data = Workout.parse(supersetPlan());
    Test.assert(data != null);
    if (data == null) {
        return false;
    }
    var all = Workout.sequence(data);
    Test.assertEqual(6, all.size());
    // Interleaved: Bench, Row, Bench, Row, then Curl; the set the order does
    // not name (c2) keeps its natural place at the end.
    Test.assertEqual(0, all[0].exercise);
    Test.assertEqual(1, all[1].exercise);
    Test.assertEqual(0, all[2].exercise);
    Test.assertEqual(1, all[3].exercise);
    Test.assertEqual(2, all[4].exercise);
    Test.assertEqual(1, all[5].set);
    return true;
}

(:test)
function workoutSupersetLabelsAndPartner(logger as Logger) as Boolean {
    var data = Workout.parse(supersetPlan());
    Test.assert(data != null);
    if (data == null) {
        return false;
    }
    Test.assertEqual("A1", Workout.supersetLabel(data, 0));
    Test.assertEqual("A2", Workout.supersetLabel(data, 1));
    Test.assert(Workout.supersetLabel(data, 2) == null);
    // After Bench set 1 the wearer goes to Row; after Row set 2 to Curl,
    // which is not in the superset.
    var partner = Workout.partnerAfter(data, new WorkoutCursor(0, 0));
    Test.assert(partner != null);
    if (partner == null) {
        return false;
    }
    Test.assertEqual("Row", partner.name);
    Test.assert(Workout.partnerAfter(data, new WorkoutCursor(1, 1)) == null);
    return true;
}

(:test)
function workoutRestRuleSkipsInsideARoundAndBeforeDrops(logger as Logger) as Boolean {
    var data = Workout.parse(supersetPlan());
    Test.assert(data != null);
    if (data == null) {
        return false;
    }
    // Bench -> Row inside a round: no rest.
    Test.assertEqual(0, Workout.restAfter(data, new WorkoutCursor(0, 0)));
    // The end of the round (Row set 1, next is Bench set 2): Row's own rest.
    Test.assertEqual(60, Workout.restAfter(data, new WorkoutCursor(1, 0)));
    // Curl set 1 is followed by a drop set: no rest.
    Test.assertEqual(0, Workout.restAfter(data, new WorkoutCursor(2, 0)));
    // The last set rests as planned.
    Test.assertEqual(45, Workout.restAfter(data, new WorkoutCursor(2, 1)));
    return true;
}

(:test)
function workoutBlockLettersCountPlainExercises(logger as Logger) as Boolean {
    var data = Workout.parse({
        "active" => true,
        "sessionId" => "s1",
        "exercises" => [
            {"id" => "x", "name" => "Squat", "sets" => [{"id" => "p", "reps" => 5}]},
            {"id" => "y", "name" => "Bench", "ss" => 1, "sets" => [{"id" => "q", "reps" => 5}]},
            {"id" => "z", "name" => "Row", "ss" => 1, "sets" => [{"id" => "r", "reps" => 5}]}
        ]
    } as Dictionary<String, Object>);
    Test.assert(data != null);
    if (data == null) {
        return false;
    }
    Test.assertEqual("B1", Workout.supersetLabel(data, 1));
    Test.assertEqual("B2", Workout.supersetLabel(data, 2));
    return true;
}

(:test)
function workoutWeightsConvertAndSnap(logger as Logger) as Boolean {
    Test.assertEqual(60.0d, Workout.weightStep(false) * 24.0d);
    Test.assertEqual(135.0d, Workout.snapWeight(Workout.displayWeight(61.235d, true), true));
    Test.assertEqual("62.5", Workout.weightText(62.5d));
    Test.assertEqual("60", Workout.weightText(60.0d));
    return true;
}

// With no `order` from the phone, a superset's members still take turns, and
// a plain exercise after it keeps its place.
(:test)
function workoutSupersetInterleavesWithoutAnOrder(logger as Logger) as Boolean {
    var plan = supersetPlan();
    plan.remove("order");
    var data = Workout.parse(plan);
    Test.assert(data != null);
    if (data == null) {
        return false;
    }
    var all = Workout.sequence(data);
    Test.assertEqual(6, all.size());
    Test.assertEqual(0, all[0].exercise);
    Test.assertEqual(1, all[1].exercise);
    Test.assertEqual(0, all[2].exercise);
    Test.assertEqual(1, all[3].exercise);
    Test.assertEqual(2, all[4].exercise);
    // No rest between the members of a round, one after the last.
    Test.assertEqual(0, Workout.restAfter(data, all[0]));
    Test.assertEqual(60, Workout.restAfter(data, all[1]));
    return true;
}
