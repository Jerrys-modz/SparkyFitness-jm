import { act, renderHook } from '@testing-library/react-native';

import { useWidgetLayoutAccountSync } from '../../src/hooks/useWidgetLayoutAccountSync';
import { notifyAccountChanged } from '../../src/offline/events';
import { syncWidgetLayouts } from '../../src/services/widgetLayoutAccountSync';
import { useWidgetLayoutStore } from '../../src/stores/widgetLayoutStore';

jest.mock('../../src/services/widgetLayoutAccountSync', () => ({
  syncWidgetLayouts: jest.fn(async () => undefined),
}));

const sync = jest.mocked(syncWidgetLayouts);

describe('useWidgetLayoutAccountSync', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });
  afterEach(() => jest.useRealTimers());

  it('waits for a connection', () => {
    const { rerender } = renderHook(
      ({ on }: { on: boolean }) => useWidgetLayoutAccountSync(on),
      { initialProps: { on: false } }
    );
    expect(sync).not.toHaveBeenCalled();
    rerender({ on: true });
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it('syncs once after several edits, and after an account change', () => {
    renderHook(() => useWidgetLayoutAccountSync(true));
    sync.mockClear();
    act(() => {
      useWidgetLayoutStore.setState({ layouts: [] });
      useWidgetLayoutStore.setState({ layouts: [] });
      // Bookkeeping alone is not an edit.
      useWidgetLayoutStore.setState({ owners: {} });
      jest.runAllTimers();
    });
    expect(sync).toHaveBeenCalledTimes(1);
    act(() => notifyAccountChanged());
    expect(sync).toHaveBeenCalledTimes(2);
  });
});
