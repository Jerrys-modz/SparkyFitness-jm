import Toybox.Lang;
import Toybox.WatchUi;

// The app's pages in swipe order, served to the ViewLoop (Goals, Water,
// Fasting, Steps, Weight, Workout); a new page adds itself to PAGES and to getView.
class PageFactory extends WatchUi.ViewLoopFactory {
    enum Page {
        PAGE_GOALS,
        PAGE_WATER,
        PAGE_FASTING,
        PAGE_STEPS,
        PAGE_WEIGHT,
        PAGE_SLEEP,
        PAGE_EXERCISE,
        PAGE_MEDS,
        PAGE_TREND,
        PAGE_WORKOUT
    }

    private const ALL = [PAGE_GOALS, PAGE_WATER, PAGE_FASTING, PAGE_STEPS, PAGE_WEIGHT, PAGE_SLEEP, PAGE_EXERCISE, PAGE_MEDS, PAGE_TREND, PAGE_WORKOUT] as Array<Page>;
    // The names the phone's page settings use for each page.
    private const NAMES = ["goals", "water", "fasting", "steps", "weight", "sleep", "exercise", "meds", "trend", "workout"] as Array<String>;

    // The pages shown, in order: the phone's order first, then the pages it
    // does not name, minus the ones it hides. Worked out once when the app
    // opens (the loop's size is fixed), so a change made on the phone shows
    // the next time the app opens. Never empty.
    private var _pages as Array<Page>;

    function initialize() {
        ViewLoopFactory.initialize();
        _pages = visiblePages();
    }

    private function indexOfName(name as String) as Number {
        for (var i = 0; i < NAMES.size(); i++) {
            if (NAMES[i].equals(name)) {
                return i;
            }
        }
        return -1;
    }

    private function visiblePages() as Array<Page> {
        var topic = Wire.dictionary(SnapshotStore.readValue(SnapshotStore.KEY_PAGES));
        var order = topic != null ? Wire.array(topic.get("order")) : null;
        var hiddenList = topic != null ? Wire.array(topic.get("hidden")) : null;
        var chosen = [] as Array<Number>;
        if (order != null) {
            for (var i = 0; i < order.size(); i++) {
                var name = Wire.string(order[i]);
                var at = name != null ? indexOfName(name) : -1;
                if (at >= 0 && chosen.indexOf(at) < 0) {
                    chosen.add(at);
                }
            }
        }
        for (var i = 0; i < ALL.size(); i++) {
            if (chosen.indexOf(i) < 0) {
                chosen.add(i);
            }
        }
        var pages = [] as Array<Page>;
        for (var i = 0; i < chosen.size(); i++) {
            var hide = false;
            if (hiddenList != null) {
                for (var j = 0; j < hiddenList.size(); j++) {
                    var hiddenName = Wire.string(hiddenList[j]);
                    if (hiddenName != null && hiddenName.equals(NAMES[chosen[i]])) {
                        hide = true;
                    }
                }
            }
            // A running workout keeps its page, as on the Apple Watch.
            if (hide && chosen[i] == 9 && Workout.read() != null) {
                hide = false;
            }
            if (!hide) {
                pages.add(ALL[chosen[i]]);
            }
        }
        if (pages.size() == 0) {
            return ALL;
        }
        return pages;
    }

    function getSize() as Number {
        return _pages.size();
    }

    function getView(page as Number) as [ViewLoopFactory.Views] or [ViewLoopFactory.Views, ViewLoopFactory.Delegates] {
        switch (_pages[page]) {
            case PAGE_WATER:
                var water = new WaterView();
                return [water, new DayPageDelegate(water)];
            case PAGE_FASTING:
                var fasting = new FastingView();
                return [fasting, new DayPageDelegate(fasting)];
            case PAGE_STEPS:
                var steps = new StepsView();
                return [steps, new DayPageDelegate(steps)];
            case PAGE_WEIGHT:
                var weight = new WeightView();
                return [weight, new DayPageDelegate(weight)];
            case PAGE_SLEEP:
                var sleep = new SleepView();
                return [sleep, new DayPageDelegate(sleep)];
            case PAGE_EXERCISE:
                var exercise = new ExerciseView();
                return [exercise, new DayPageDelegate(exercise)];
            case PAGE_MEDS:
                var meds = new MedsView();
                return [meds, new DayPageDelegate(meds)];
            case PAGE_TREND:
                var trend = new TrendView();
                return [trend, new DayPageDelegate(trend)];
            case PAGE_WORKOUT:
                return [new WorkoutView(), new WorkoutDelegate()];
            case PAGE_GOALS:
            default:
                return [new GoalsView(), new GoalsDelegate()];
        }
    }
}
