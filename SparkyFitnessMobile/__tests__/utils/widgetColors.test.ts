import { WIDGET_ACCENTS, isWidgetHexColor } from '@workspace/shared';

import {
  WIDGET_COLOR_PALETTE,
  widgetColorValue,
  widgetInk,
} from '../../src/utils/widgetColors';

describe('widget colors', () => {
  it('offers only colors that can be saved, each once', () => {
    expect(WIDGET_COLOR_PALETTE.every(isWidgetHexColor)).toBe(true);
    expect(new Set(WIDGET_COLOR_PALETTE).size).toBe(
      WIDGET_COLOR_PALETTE.length
    );
  });

  it('reads an accent from the theme and leaves a picked color alone', () => {
    const accents = Object.fromEntries(
      WIDGET_ACCENTS.map((accent) => [accent, `theme-${accent}`])
    ) as Parameters<typeof widgetColorValue>[1];
    expect(widgetColorValue('pink', accents)).toBe('theme-pink');
    expect(widgetColorValue('#12ab34', accents)).toBe('#12ab34');
  });

  it('uses dark text only when the whole background is light', () => {
    const white = widgetInk({ kind: 'solid', color: '#ffffff' });
    const black = widgetInk({ kind: 'dark' });
    const mixed = widgetInk({
      kind: 'gradient',
      color: '#ffffff',
      color2: '#000000',
    });
    expect(mixed?.primary).toBe(black?.primary);
    expect(mixed?.primary).not.toBe(white?.primary);
  });
});
