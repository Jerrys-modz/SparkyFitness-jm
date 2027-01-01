import { useMemo } from 'react';
import { WIDGET_ACCENTS, type WidgetAccent } from '@workspace/shared';
import { useCSSVariable } from 'uniwind';

import { WIDGET_ACCENT_TOKENS } from '../constants/widgetBuilder';

const ACCENT_VARIABLES = WIDGET_ACCENTS.map(
  (accent) => WIDGET_ACCENT_TOKENS[accent]
);

/**
 * The widget accents as colors for the current theme, read from the
 * `global.css` tokens in `WIDGET_ACCENT_TOKENS`. A color is undefined only
 * where the theme has not resolved it (tests).
 */
export function useWidgetAccentColors(): Record<
  WidgetAccent,
  string | undefined
> {
  const values = useCSSVariable(ACCENT_VARIABLES) as (string | undefined)[];
  // Text, so the result stays the same object until a color in it changes.
  const key = values.map((value) => value ?? '').join('|');
  return useMemo(() => {
    const colors = key.split('|');
    return Object.fromEntries(
      WIDGET_ACCENTS.map((accent, index) => [
        accent,
        colors[index] || undefined,
      ])
    ) as Record<WidgetAccent, string | undefined>;
  }, [key]);
}
