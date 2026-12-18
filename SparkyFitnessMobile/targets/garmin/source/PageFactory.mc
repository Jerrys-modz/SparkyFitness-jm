import Toybox.Lang;
import Toybox.WatchUi;

// The app's pages in swipe order, served to the ViewLoop. Goals and Workout
// are the pages so far; a new page adds itself to PAGES and to getView.
class PageFactory extends WatchUi.ViewLoopFactory {
    enum Page {
        PAGE_GOALS,
        PAGE_WORKOUT
    }

    private const PAGES = [PAGE_GOALS, PAGE_WORKOUT] as Array<Page>;

    function initialize() {
        ViewLoopFactory.initialize();
    }

    function getSize() as Number {
        return PAGES.size();
    }

    function getView(page as Number) as [ViewLoopFactory.Views] or [ViewLoopFactory.Views, ViewLoopFactory.Delegates] {
        switch (PAGES[page]) {
            case PAGE_WORKOUT:
                return [new WorkoutView(), new WorkoutDelegate()];
            case PAGE_GOALS:
            default:
                return [new GoalsView(), new GoalsDelegate()];
        }
    }
}
