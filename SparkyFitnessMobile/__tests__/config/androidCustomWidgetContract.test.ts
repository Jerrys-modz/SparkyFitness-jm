import fs from 'fs';
import path from 'path';
import { WIDGET_ACTIONS } from '@workspace/shared';

const root = path.join(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const kotlinDir =
  'targets/android-widget/kotlin/com/sparkyapps/sparkyfitness/widget';
const kotlin = read(`${kotlinDir}/CustomWidget.kt.tmpl`);
const plan = read('src/services/androidCustomWidgetPlan.ts');

// The app draws the widget and Kotlin paints it; a node or button Kotlin does
// not know would silently leave a hole.
describe('CustomWidget.kt follows the plan the app sends', () => {
  it('paints every kind of node', () => {
    const kinds = new Set(
      [...plan.matchAll(/^ {2}k: ('[^;,]+);$/gm)].flatMap(([, union]) =>
        [...union!.matchAll(/'(\w+)'/g)].map(([, kind]) => kind)
      )
    );
    expect([...kinds].sort()).toEqual([
      'box',
      'clock',
      'col',
      'draw',
      'row',
      'text',
    ]);
    for (const kind of kinds) {
      expect(kotlin).toMatch(new RegExp(`"${kind}" -> `));
    }
  });

  it('knows every option of a drawn shape', () => {
    const drawing = read(`${kotlinDir}/CustomWidgetDrawing.kt`);
    const shape = /export interface WidgetShape \{([\s\S]*?)\n\}/.exec(
      plan
    )?.[1];
    const options = [...(shape ?? '').matchAll(/^ {2}(\w+)\??:/gm)];
    expect(options.length).toBeGreaterThan(5);
    for (const [, option] of options) expect(drawing).toContain(`"${option}"`);
  });

  it.each([...WIDGET_ACTIONS])('has the %s button', (action) => {
    expect(kotlin).toContain(`"${action}" -> `);
  });

  it('names its picker the same in the plugin and the widget info', () => {
    const activity = 'CustomWidgetConfigActivity';
    expect(read('plugins/withCalorieWidget.ts')).toContain(
      `\${WIDGET_PACKAGE}.${activity}`
    );
    expect(
      read('targets/android-widget/res/xml/sparky_custom_widget_info.xml')
    ).toContain(
      `android:configure="com.sparkyapps.sparkyfitness.widget.${activity}"`
    );
    expect(read(`${kotlinDir}/${activity}.kt.tmpl`)).toContain(
      `class ${activity} : Activity()`
    );
  });
});
