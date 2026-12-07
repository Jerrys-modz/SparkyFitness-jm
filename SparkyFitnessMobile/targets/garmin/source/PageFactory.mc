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

    private const PAGES = [PAGE_GOALS, PAGE_WATER, PAGE_FASTING, PAGE_STEPS, PAGE_WEIGHT, PAGE_SLEEP, PAGE_EXERCISE, PAGE_MEDS, PAGE_TREND, PAGE_WORKOUT] as Array<Page>;

    function initialize() {
        ViewLoopFactory.initialize();
    }

    function getSize() as Number {
        return PAGES.size();
    }

    function getView(page as Number) as [ViewLoopFactory.Views] or [ViewLoopFactory.Views, ViewLoopFactory.Delegates] {
        switch (PAGES[page]) {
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
