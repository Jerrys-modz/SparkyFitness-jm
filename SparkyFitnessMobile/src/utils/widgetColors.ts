import {
  isWidgetAccent,
  isWidgetHexColor,
  type WidgetAccent,
  type WidgetBackground,
  type WidgetColor,
  type WidgetHexColor,
} from '@workspace/shared';

import { withAlpha } from './colors';
import { isLightColor } from './shareColor';

/** Any widget color as one to draw with: a named accent in the app's theme, else itself. */
export function widgetColorValue(
  color: WidgetColor,
  accents: Record<WidgetAccent, string | undefined>
): string | undefined {
  return isWidgetAccent(color) ? accents[color] : color;
}

function hsl(hue: number, saturation: number, light: number): WidgetHexColor {
  const a = saturation * Math.min(light, 1 - light);
  const channel = (n: number): string => {
    const k = (n + hue / 30) % 12;
    const value = light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

const HUES = [0, 25, 45, 90, 145, 175, 200, 225, 265, 325] as const;
const SHADES = [0.8, 0.6, 0.45, 0.25] as const;

/** Ready-made colors for the picker, a row per shade; any other is typed. */
export const WIDGET_COLOR_PALETTE: readonly WidgetHexColor[] = [
  ...SHADES.flatMap((shade) => HUES.map((hue) => hsl(hue, 0.75, shade))),
  ...HUES.map((_, i) => hsl(0, 0, 1 - i / (HUES.length - 1))),
];

/** What a background starts from when its kind is picked. */
export const DEFAULT_WIDGET_BACKGROUNDS: Record<
  WidgetBackground['kind'],
  WidgetBackground
> = {
  dark: { kind: 'dark' },
  solid: { kind: 'solid', color: hsl(225, 0.75, 0.25) },
  gradient: {
    kind: 'gradient',
    color: hsl(265, 0.75, 0.45),
    color2: hsl(225, 0.75, 0.25),
  },
};

const WHITE = '#ffffff';
const BLACK = '#000000';

export interface WidgetInk {
  /** The background's two ends, the same for a plain one. */
  from: string;
  to: string;
  /** Text that reads on it. */
  primary: string;
  secondary: string;
}

/**
 * The colors a chosen background is drawn with, or null when the widget
 * follows the system. Text is dark only when both ends are light;
 * `customBackgroundIsLight` in customWidget.swift decides the same way.
 */
export function widgetInk(
  background: WidgetBackground | undefined
): WidgetInk | null {
  if (!background) return null;
  const from = background.kind === 'dark' ? BLACK : background.color;
  const to = background.kind === 'gradient' ? background.color2 : from;
  const primary = isLightColor(from) && isLightColor(to) ? BLACK : WHITE;
  return { from, to, primary, secondary: withAlpha(primary, 0.65) };
}

const HSL_COLOR = /^hsla?\(\s*([\d.]+)(?:deg)?[,\s]+([\d.]+)%[,\s]+([\d.]+)%/i;

/**
 * Any widget color as the `#aarrggbb` Android reads. The app's theme colors are
 * `hsl()`; one it cannot read (or has not resolved) is drawn gray.
 */
export function androidWidgetColor(
  color: string | undefined,
  alpha = 1
): string {
  const parts = color ? HSL_COLOR.exec(color.trim()) : null;
  const hex = parts
    ? hsl(Number(parts[1]), Number(parts[2]) / 100, Number(parts[3]) / 100)
    : color && isWidgetHexColor(color.trim())
      ? color.trim()
      : '#808080';
  const opacity = Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0');
  return `#${opacity}${hex.slice(1)}`;
}
