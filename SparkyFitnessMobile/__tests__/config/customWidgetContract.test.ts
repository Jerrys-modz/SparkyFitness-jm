import fs from 'fs';
import path from 'path';
import {
  WIDGET_ACCENTS,
  WIDGET_ACTIONS,
  WIDGET_CHANGE_PERIODS,
  WIDGET_FAMILY_MAX_ACTIONS,
  WIDGET_FAMILY_STYLES,
  WIDGET_MAX_SECTIONS,
  WIDGET_SECTION_MAX_METRICS,
  WIDGET_SECTION_STYLES,
} from '@workspace/shared';

const swift = fs.readFileSync(
  path.join(__dirname, '../../targets/widget/customWidget.swift'),
  'utf8'
);

/** A Swift array or dictionary literal as JSON would hold it. */
function literal(name: string): unknown {
  const match = new RegExp(
    `private let ${name}[^=]*= (\\[[\\s\\S]*?\\n?\\])\\n\\n?`
  ).exec(swift);
  if (!match?.[1]) throw new Error(`${name} not found`);
  const text = match[1].replace(/,(\s*\])/g, '$1');
  const isDictionary = /^\[\s*"\w+":/.test(text);
  if (!isDictionary) return JSON.parse(text);
  const json = text
    .replace(/\[(\s*"\w+":)/g, '{$1')
    .replace(/(\d)\]/g, '$1}')
    .replace(/\]\s*$/, '}');
  return JSON.parse(json);
}

// The widget repeats these because Swift cannot import them. A mismatch would
// draw something other than the editor's preview.
describe('customWidget.swift follows the shared widget contract', () => {
  it('has the same styles per size', () => {
    expect(literal('customFamilyStyles')).toEqual(WIDGET_FAMILY_STYLES);
  });

  it('has the same parts and limits for a mixed widget', () => {
    expect(literal('customSectionStyles')).toEqual([...WIDGET_SECTION_STYLES]);
    expect(literal('customMaxSections')).toEqual(WIDGET_MAX_SECTIONS);
    expect(literal('customSectionMaxMetrics')).toEqual(
      WIDGET_SECTION_MAX_METRICS
    );
  });

  it('has the same color order and button limits', () => {
    expect(literal('customAccentOrder')).toEqual([...WIDGET_ACCENTS]);
    const withRoom = Object.fromEntries(
      Object.entries(WIDGET_FAMILY_MAX_ACTIONS).filter(([, max]) => max > 0)
    );
    expect(literal('customMaxActions')).toEqual(withRoom);
  });

  it.each([...WIDGET_ACTIONS])('draws the %s button', (action) => {
    expect(swift.split(`"${action}"`).length - 1).toBeGreaterThanOrEqual(2);
  });

  it.each([...WIDGET_CHANGE_PERIODS])('names the %s comparison', (period) => {
    expect(swift).toContain(`case "${period}":`);
  });
});
