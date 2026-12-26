import { useMemo, type ComponentType, type ReactNode } from 'react';
import WidgetGrid from '@/components/widgets/WidgetGrid';
import {
  generateDefaultLayouts,
  isCustomReportWidgetKey,
  isMealWidgetKey,
  withCustomReportTiles,
  type DashboardLayouts,
} from '@/utils/dashboardLayout';

export interface DiaryWidget {
  key: string;
  title: string;
  icon: ComponentType<{ className?: string }>;
  render: () => ReactNode;
  /** Drop the frame outside edit mode (meal cards form one timeline). */
  seamless?: boolean;
  /** With `seamless`, whether to draw the timeline rail (default true). */
  rail?: boolean;
}

interface DiaryWidgetGridProps {
  widgets: DiaryWidget[];
  toolbarContainer?: HTMLElement | null;
}

const PAGE_KEY = 'diary';

/**
 * Widgets hidden until the person turns them on in Customize layout. Weight
 * figures are not for everyone on the first screen of the day.
 */
const DIARY_DEFAULT_HIDDEN = ['weightProgress'];

// Shown in the default and reset layout, but not added to a layout a person
// saved before the widget existed.
const HIDDEN_BY_DEFAULT = ['weight'];

const diaryDefaultLayouts = (widgetKeys: string[]): DashboardLayouts =>
  withCustomReportTiles(
    generateDefaultLayouts(widgetKeys.filter(isMealWidgetKey)),
    widgetKeys.filter(isCustomReportWidgetKey)
  );

const DiaryWidgetGrid = ({
  widgets,
  toolbarContainer,
}: DiaryWidgetGridProps) => {
  // A saved report is offered as a hidden widget, in every layout, until the person shows it.
  const reportKeys = useMemo(
    () => widgets.map((w) => w.key).filter(isCustomReportWidgetKey),
    [widgets]
  );
  const hiddenByDefault = useMemo(
    () => [...HIDDEN_BY_DEFAULT, ...reportKeys],
    [reportKeys]
  );
  const defaultHidden = useMemo(
    () => [...DIARY_DEFAULT_HIDDEN, ...reportKeys],
    [reportKeys]
  );
  return (
    <WidgetGrid
      pageKey={PAGE_KEY}
      widgets={widgets}
      generateDefaultLayouts={diaryDefaultLayouts}
      defaultHidden={defaultHidden}
      hiddenByDefault={hiddenByDefault}
      toolbarContainer={toolbarContainer}
    />
  );
};

export default DiaryWidgetGrid;
