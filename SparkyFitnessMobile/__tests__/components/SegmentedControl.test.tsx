import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import SegmentedControl from '../../src/components/SegmentedControl';

const segments = [
  { key: 'a', label: 'Alpha' },
  { key: 'b', label: 'Beta' },
];

describe('SegmentedControl', () => {
  it('is neutral by default', () => {
    render(
      <SegmentedControl
        segments={segments}
        activeKey="a"
        onSelect={jest.fn()}
      />
    );
    expect(screen.getByText('Alpha').props.className).toContain(
      'text-text-primary'
    );
    expect(screen.getByText('Alpha').props.numberOfLines).toBeUndefined();
  });

  it('draws screen tabs in the accent tone, each on one line', () => {
    const onSelect = jest.fn();
    render(
      <SegmentedControl
        testID="tabs"
        tone="accent"
        segments={segments}
        activeKey="a"
        onSelect={onSelect}
      />
    );

    expect(screen.getByText('Alpha').props.className).toContain('text-white');
    expect(screen.getByText('Beta').props).toMatchObject({
      numberOfLines: 1,
      adjustsFontSizeToFit: true,
    });
    expect(screen.getByRole('tab', { name: 'Alpha', selected: true })).toBe(
      screen.getByTestId('tabs-a')
    );

    fireEvent.press(screen.getByTestId('tabs-b'));
    expect(onSelect).toHaveBeenCalledWith('b');
  });
});
