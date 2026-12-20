import { useEffect, useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import type { NutrientLevelThresholdOverrides } from '@workspace/shared';
import NutrientLevelThresholdsEditor from '@/pages/Settings/NutrientLevelThresholdsEditor';

jest.mock('react-i18next', () =>
  jest.requireActual('@/tests/mocks/reactI18next')
);

let latest: NutrientLevelThresholdOverrides = {};
const Harness = ({
  region,
  initial = {},
}: {
  region: 'usa' | 'uk';
  initial?: NutrientLevelThresholdOverrides;
}) => {
  const [overrides, setOverrides] = useState(initial);
  useEffect(() => {
    latest = overrides;
  });
  return (
    <NutrientLevelThresholdsEditor
      region={region}
      overrides={overrides}
      onChange={setOverrides}
    />
  );
};

describe('NutrientLevelThresholdsEditor', () => {
  it('stores only a changed US threshold and drops it when set back', () => {
    render(<Harness region="usa" />);
    const high = screen.getByLabelText('High from (% DV)');
    expect(high).toHaveValue(20);
    fireEvent.change(high, { target: { value: '15' } });
    expect(latest).toEqual({ usa: { high_min_percent: 15 } });
    fireEvent.change(high, { target: { value: '20' } });
    expect(latest).toEqual({});
  });

  it('keeps an emptied box editable without saving a value', () => {
    render(<Harness region="usa" />);
    const low = screen.getByLabelText('Low up to (% DV)');
    fireEvent.change(low, { target: { value: '' } });
    expect(latest).toEqual({});
    expect(low).toHaveValue(null);
  });

  it('edits a UK limit of one table and resets the region', () => {
    render(<Harness region="uk" />);
    fireEvent.change(screen.getByLabelText('drink sugars high_above'), {
      target: { value: '9' },
    });
    expect(latest).toEqual({ uk: { drink: { sugars: { high_above: 9 } } } });
    fireEvent.click(screen.getByRole('button', { name: 'Reset to published' }));
    expect(latest).toEqual({});
  });

  it('warns when a Low reaches its High', () => {
    render(<Harness region="usa" initial={{ usa: { low_max_percent: 25 } }} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
