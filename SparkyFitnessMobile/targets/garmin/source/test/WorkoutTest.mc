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

(:test)
function workoutOrderFollowsTheListedIds(logger as Logger) as Boolean {
    var data = Workout.parse({
        "active" => true,
        "sessionId" => "s1",
        "order" => ["e2", "e1"],
        "exercises" => [
            {"id" => "e1", "name" => "A", "sets" => [{"id" => "a", "reps" => 5}]},
            {"id" => "e2", "name" => "B", "sets" => [{"id" => "b", "reps" => 5}]}
        ]
    } as Dictionary<String, Object>);
    Test.assert(data != null);
    if (data == null) {
        return false;
    }
    Test.assertEqual("B", data.exercises[0].name);
    Test.assertEqual("A", data.exercises[1].name);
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
