import React, { type ComponentProps } from 'react';
import {
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import Toast from 'react-native-toast-message';

import type BottomSheetPicker from '../../src/components/BottomSheetPicker';
import WidgetEditorScreen from '../../src/screens/WidgetEditorScreen';
import { useWidgetLayoutStore } from '../../src/stores/widgetLayoutStore';
import { initializeI18n } from '../../src/localization/i18n';

jest.mock('../../src/hooks/useScreenHeader', () => ({
  useScreenHeader: () => null,
}));

jest.mock('../../src/services/nativeTabBarPreference', () => ({
  useNativeIOSHeadersActive: () => false,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-native-toast-message', () => ({
  __esModule: true,
  default: { show: jest.fn() },
}));

const REPORT_ID = '22222222-2222-4222-8222-222222222222';
jest.mock('../../src/hooks/useCustomReports', () => ({
  useCustomReportList: () => ({
    reports: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Protein vs weight',
        config: { version: 1, bucket: 'day', series: [] },
      },
    ],
  }),
}));
jest.mock('../../src/hooks/useCustomReportSources', () => ({
  useCustomReportSources: () => ({
    sections: [
      {
        title: 'Food',
        options: [
          { label: 'Fibre', value: 'fiber' },
          { label: 'Meditated', value: 'meditated' },
        ],
      },
    ],
    labelOf: () => 'Fibre',
    categories: [],
  }),
}));
// The sheet itself is tested on its own: here it is its trigger and its options.
jest.mock('../../src/components/BottomSheetPicker', () => {
  const { Pressable, Text, View } = require('react-native');
  return {
    __esModule: true,
    default: ({
      options,
      sections = [],
      onSelect,
      renderTrigger,
      title,
    }: ComponentProps<typeof BottomSheetPicker>) => (
      <View>
        {renderTrigger?.({ onPress: () => {}, selectedOption: undefined })}
        {(options ?? sections.flatMap((s) => s.options)).map((o) => (
          <Pressable
            key={o.value}
            testID={`${title}/${o.label}`}
            onPress={() => onSelect(o.value)}
          >
            <Text>{`option ${o.label}`}</Text>
          </Pressable>
        ))}
      </View>
    ),
  };
});

let mockIdCounter = 0;
jest.mock('../../src/utils/ids', () => ({
  newUuid: () => `id-${++mockIdCounter}`,
}));

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

const renderEditor = (params?: { layoutId?: string }) =>
  render(
    <WidgetEditorScreen {...({ navigation, route: { params } } as never)} />
  );

const press = (name: string) =>
  fireEvent.press(screen.getByRole('button', { name }));

const selected = (name: string): boolean =>
  screen.getByRole('button', { name }).props.accessibilityState.selected;

describe('WidgetEditorScreen', () => {
  beforeAll(async () => {
    await initializeI18n('en');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockIdCounter = 0;
    useWidgetLayoutStore.setState({ layouts: [] });
  });

  it('gives every chip label a theme text color, so unselected ones show on dark themes', () => {
    renderEditor();
    // A label with no color class falls back to black: invisible on a dark theme.
    for (const name of ['Macros', 'Medium', 'Bars', 'Protein']) {
      const label = within(screen.getByRole('button', { name })).getByText(
        name
      );
      expect(label.props.className).toContain('text-text-primary');
    }
  });

  it('draws chips in the canonical form: accent when selected, raised when not', () => {
    renderEditor();
    const selected = screen.getByRole('button', { name: 'Small' });
    expect(selected.props.className).toContain('bg-accent-primary');
    expect(within(selected).getByText('Small').props.className).toContain(
      'text-white'
    );

    const unselected = screen.getByRole('button', { name: 'Medium' });
    expect(unselected.props.className).toContain('bg-raised');
    expect(unselected.props.className).toContain('border-border-subtle');
  });

  it('saves a new widget with the typed name and goes back', () => {
    renderEditor();
    fireEvent.changeText(
      screen.getByPlaceholderText('e.g. Morning macros'),
      '  Morning  '
    );
    press('Medium');
    press('Protein');
    press('Save');

    const [layout] = useWidgetLayoutStore.getState().layouts;
    // Medium also allows the ring the small widget started with, so it stays.
    expect(layout).toMatchObject({
      name: 'Morning',
      family: 'medium',
      style: 'ring',
    });
    expect(layout.metrics.map((m) => m.metric)).toEqual([
      'calories_remaining',
      'protein',
    ]);
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('tells you what to do next after saving', () => {
    renderEditor();
    fireEvent.changeText(
      screen.getByPlaceholderText('e.g. Morning macros'),
      'Macros'
    );
    press('Save');

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'success',
        text2: expect.stringContaining('Edit Widget'),
      })
    );
  });

  it('asks for a name instead of saving without one', () => {
    renderEditor();
    press('Save');

    expect(useWidgetLayoutStore.getState().layouts).toEqual([]);
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'error', text1: 'Name your widget' })
    );
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('only offers styles the chosen size can show', () => {
    renderEditor();
    // Small: ring, big number, bars.
    expect(screen.queryByRole('button', { name: 'Grid' })).toBeNull();

    press('Lock Screen line');
    expect(screen.getByRole('button', { name: 'Big number' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ring' })).toBeNull();
    expect(selected('Big number')).toBe(true);
  });

  it('stops adding numbers once the size is full', () => {
    renderEditor();
    // Small fits two: one is chosen already.
    press('Protein');
    const carbs = screen.getByRole('button', { name: 'Carbs' });
    expect(carbs.props.accessibilityState.disabled).toBe(true);
    expect(
      screen.getByText('Pick up to 2 for this size. 2 chosen.')
    ).toBeTruthy();
  });

  it('keeps at least one number', () => {
    renderEditor();
    press('Calories left');
    expect(selected('Calories left')).toBe(true);
  });

  it('saves a renamed number and ignores a blank one', () => {
    renderEditor();
    fireEvent.changeText(
      screen.getByPlaceholderText('e.g. Morning macros'),
      'Macros'
    );
    press('Medium');
    press('Protein');
    fireEvent.changeText(screen.getByLabelText('Name for Protein'), '  P  ');
    fireEvent.changeText(screen.getByLabelText('Name for Calories left'), '  ');
    press('Save');

    const [layout] = useWidgetLayoutStore.getState().layouts;
    expect(layout.metrics).toEqual([
      { metric: 'calories_remaining' },
      { metric: 'protein', label: 'P' },
    ]);
  });

  it('starts a new widget from a template', () => {
    renderEditor();
    press('Macros');
    press('Save');

    const [layout] = useWidgetLayoutStore.getState().layouts;
    expect(layout).toMatchObject({
      name: 'Macros',
      family: 'medium',
      style: 'bars',
    });
    expect(layout.metrics.map((m) => m.metric)).toEqual([
      'protein',
      'carbs',
      'fat',
    ]);
  });

  it('does not offer templates when editing an existing widget', () => {
    const id = useWidgetLayoutStore.getState().addLayout({
      name: 'Old',
      family: 'small',
      style: 'ring',
      metrics: [{ metric: 'water' }],
    })!;
    renderEditor({ layoutId: id });
    expect(screen.queryByText('Start from a template')).toBeNull();
  });

  it('edits an existing widget in place', () => {
    const id = useWidgetLayoutStore.getState().addLayout({
      name: 'Old',
      family: 'small',
      style: 'ring',
      metrics: [{ metric: 'water' }],
    })!;
    renderEditor({ layoutId: id });

    fireEvent.changeText(screen.getByDisplayValue('Old'), 'New');
    press('Save');

    const { layouts } = useWidgetLayoutStore.getState();
    expect(layouts).toHaveLength(1);
    expect(layouts[0]).toMatchObject({ id, name: 'New' });
    expect(layouts[0].metrics).toEqual([{ metric: 'water' }]);
  });

  describe('custom numbers, colors and charts', () => {
    const saved = () => useWidgetLayoutStore.getState().layouts[0];
    const nameAndSave = () => {
      fireEvent.changeText(
        screen.getByPlaceholderText('e.g. Morning macros'),
        'Mine'
      );
      press('Save');
    };

    it('adds a custom report number with its name, and its own color', () => {
      renderEditor();
      fireEvent.press(screen.getByTestId('More numbers/Fibre'));
      press('Color for Fibre');
      fireEvent.press(
        within(screen.getByTestId('number-color-report:fiber')).getByRole(
          'button',
          { name: 'Pink' }
        )
      );
      nameAndSave();
      expect(saved()?.metrics).toEqual([
        { metric: 'calories_remaining' },
        { metric: 'report:fiber', name: 'Fibre', accent: 'pink' },
      ]);
    });

    it('does not offer a metric that only says yes or no', () => {
      renderEditor();
      expect(screen.queryByTestId('More numbers/Meditated')).toBeNull();
    });

    it('charts numbers that have a history, over the days and type picked', () => {
      renderEditor();
      press('Medium');
      press('Chart');
      // Calories left has no history, so the chart starts from calories eaten.
      expect(selected('Calories eaten')).toBe(true);
      expect(
        screen.getByRole('button', { name: 'Calories left' }).props
          .accessibilityState.disabled
      ).toBe(true);
      press('90 days');
      // "Bars" is also a widget style; the chart type is the later one.
      const bars = screen.getAllByRole('button', { name: 'Bars' });
      fireEvent.press(bars[bars.length - 1]!);
      nameAndSave();
      expect(saved()).toMatchObject({
        style: 'chart',
        chart: { days: 90, type: 'bar' },
      });
    });

    it('draws a saved custom chart in place of the numbers', () => {
      renderEditor();
      press('Chart');
      fireEvent.press(screen.getByTestId('Chart/Protein vs weight'));
      expect(screen.queryByRole('button', { name: 'Protein' })).toBeNull();
      nameAndSave();
      expect(saved()?.chart?.reportId).toBe(REPORT_ID);
    });

    it('takes any color by its code, and ignores one that is not finished', () => {
      renderEditor();
      press('More colors');
      const code = screen.getByLabelText('Color code: Color');
      fireEvent.changeText(code, '#3366ff');
      fireEvent.changeText(code, '#336');
      nameAndSave();
      expect(saved()?.accent).toBe('#3366FF');
    });

    it('sets a gradient background and keeps its first color for a plain one', () => {
      renderEditor();
      press('Gradient');
      fireEvent.changeText(
        screen.getByLabelText('Color code: First color'),
        'aa0000'
      );
      press('One color');
      nameAndSave();
      expect(saved()?.background).toEqual({ kind: 'solid', color: '#AA0000' });
    });

    it('has no background or buttons on the Lock Screen', () => {
      renderEditor();
      press('Add water');
      press('Lock Screen circle');
      expect(screen.queryByTestId('widget-background')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Add water' })).toBeNull();
      nameAndSave();
      expect(saved()?.actions).toBeUndefined();
    });

    it('limits buttons to what the size has room for', () => {
      renderEditor();
      press('Add water');
      press('Scan food');
      expect(
        screen.getByRole('button', { name: 'Log food' }).props
          .accessibilityState.disabled
      ).toBe(true);
      nameAndSave();
      expect(saved()?.actions).toEqual(['add_water', 'scan_food']);
    });

    it('saves the comparison and the goal line', () => {
      renderEditor();
      press('Chart');
      fireEvent(screen.getByLabelText('Goal line'), 'valueChange', true);
      press('Last month');
      nameAndSave();
      expect(saved()).toMatchObject({ change: 'month', chart: { goal: true } });
    });

    it('builds a mixed widget part by part', () => {
      renderEditor();
      press('Large');
      press('Mixed');
      const part = (n: number) =>
        within(screen.getByTestId(`widget-part-${n}`));
      // Two parts to start with, which is also the fewest.
      expect(
        screen.getByRole('button', { name: 'Remove part 1' }).props
          .accessibilityState.disabled
      ).toBe(true);
      press('+ Add a part');
      fireEvent.press(part(1).getByRole('button', { name: 'Big number' }));
      press('Move part 3 up');
      fireEvent.press(part(2).getByRole('button', { name: '7 days' }));
      nameAndSave();
      const sections = saved()?.sections ?? [];
      expect(sections.map((s) => s.style)).toEqual(['value', 'chart', 'bars']);
      expect(sections[1]?.chart?.days).toBe(7);
      expect(saved()?.metrics.map((m) => m.metric)).toEqual([
        'calories_remaining',
        'weight',
        'protein',
        'carbs',
        'fat',
      ]);
    });
  });
});
