import Toybox.Activity;
import Toybox.ActivityRecording;
import Toybox.FitContributor;
import Toybox.Lang;
import Toybox.Sensor;
import Toybox.System;

// Records the workout as a Garmin strength activity: one lap per set, with
// the set's reps, weight and exercise as developer fields on the lap, so
// Garmin Connect shows heart rate and calories (the sets are in the lap fields).
// Connect IQ cannot write Garmin's own set
// messages, hence the developer fields (shown for apps installed from the
// Connect IQ Store).
//
// Recording keeps the heart-rate sensor on, which also pauses the watch's own
// sleep tracking while it runs. A recording that is not finished (the app
// closed mid-workout) is lost: the activity API cannot resume one.
module WorkoutRecorder {
    const FIELD_REPS = 0;
    const FIELD_WEIGHT = 1;
    const FIELD_SECONDS = 2;
    const FIELD_SET = 3;
    const FIELD_EXERCISE = 4;
    // The exercise field's room in BYTES, which holds the string's end marker
    // too: a name with accents or non-Latin letters takes more than one byte
    // a character, and a string over the room is a fatal "setData string too
    // long" that no try can catch.
    const EXERCISE_BYTES = 32;

    var _session as ActivityRecording.Session? = null;
    var _reps as FitContributor.Field? = null;
    var _weight as FitContributor.Field? = null;
    var _seconds as FitContributor.Field? = null;
    var _set as FitContributor.Field? = null;
    var _exercise as FitContributor.Field? = null;

    function isRecording() as Boolean {
        return _session != null;
    }

    // Starts the recording, once. Returns whether one is running.
    function start() as Boolean {
        if (_session != null) {
            return true;
        }
        try {
            Sensor.setEnabledSensors([Sensor.SENSOR_HEARTRATE] as Array<Sensor.SensorType>);
            var session = ActivityRecording.createSession({
                :name => "Strength",
                :sport => Activity.SPORT_TRAINING,
                :subSport => Activity.SUB_SPORT_STRENGTH_TRAINING
            });
            _reps = session.createField("reps", FIELD_REPS, FitContributor.DATA_TYPE_UINT16, {:mesgType => FitContributor.MESG_TYPE_LAP, :units => "reps"});
            _weight = session.createField("weight_kg", FIELD_WEIGHT, FitContributor.DATA_TYPE_FLOAT, {:mesgType => FitContributor.MESG_TYPE_LAP, :units => "kg"});
            _seconds = session.createField("seconds", FIELD_SECONDS, FitContributor.DATA_TYPE_UINT16, {:mesgType => FitContributor.MESG_TYPE_LAP, :units => "s"});
            _set = session.createField("set_number", FIELD_SET, FitContributor.DATA_TYPE_UINT8, {:mesgType => FitContributor.MESG_TYPE_LAP});
            _exercise = session.createField("exercise", FIELD_EXERCISE, FitContributor.DATA_TYPE_STRING, {:mesgType => FitContributor.MESG_TYPE_LAP, :count => EXERCISE_BYTES});
            session.start();
            _session = session;
            return true;
        } catch (e instanceof Lang.Exception) {
            System.println("WorkoutRecorder: could not start: " + e.getErrorMessage());
            _session = null;
            return false;
        }
    }

    // Closes the lap of the set just logged and starts the next one.
    // The longest start of `text` that fits the exercise field, cut by
    // characters until its UTF-8 bytes (and the end marker) are within it.
    function fitBytes(text as String) as String {
        var shown = text;
        while (shown.length() > 0 && shown.toUtf8Array().size() > EXERCISE_BYTES - 1) {
            var cut = shown.substring(0, shown.length() - 1);
            if (cut == null) {
                return "";
            }
            shown = cut;
        }
        return shown;
    }

    function lapSet(exercise as String, setNumber as Number, reps as Number?, weightKg as Double?, seconds as Number?) as Void {
        var session = _session;
        if (session == null) {
            return;
        }
        try {
            var repsField = _reps;
            var weightField = _weight;
            var secondsField = _seconds;
            var setField = _set;
            var exerciseField = _exercise;
            if (repsField != null && reps != null) {
                repsField.setData(reps);
            }
            if (weightField != null && weightKg != null) {
                weightField.setData(weightKg.toFloat());
            }
            if (secondsField != null && seconds != null) {
                secondsField.setData(seconds);
            }
            if (setField != null) {
                setField.setData(setNumber);
            }
            if (exerciseField != null) {
                exerciseField.setData(fitBytes(exercise));
            }
            session.addLap();
        } catch (e instanceof Lang.Exception) {
            System.println("WorkoutRecorder: lap failed: " + e.getErrorMessage());
        }
    }

    // Ends the recording: kept as an activity when `save`, thrown away else.
    function finish(save as Boolean) as Void {
        var session = _session;
        _session = null;
        _reps = null;
        _weight = null;
        _seconds = null;
        _set = null;
        _exercise = null;
        if (session == null) {
            return;
        }
        try {
            session.stop();
            if (save) {
                session.save();
            } else {
                session.discard();
            }
        } catch (e instanceof Lang.Exception) {
            System.println("WorkoutRecorder: finish failed: " + e.getErrorMessage());
        }
        Sensor.setEnabledSensors([] as Array<Sensor.SensorType>);
    }
}
