import { View, Text, TouchableOpacity } from 'react-native';

export type Segment<T extends string> = {
  key: T;
  label: string;
  /** Optional accent: a dot before the label and a matching underline while selected. */
  color?: string;
};

type SegmentedControlProps<T extends string> = {
  segments: Segment<T>[];
  activeKey: T;
  onSelect: (key: T) => void;
  /**
   * `accent` fills the selected segment with the accent color, for the tabs that
   * switch a whole screen. `neutral` is for a control inside a card or section.
   */
  tone?: 'neutral' | 'accent';
  /** Each segment gets `<testID>-<key>`. */
  testID?: string;
};

const TONES = {
  neutral: {
    track: 'rounded-lg',
    segment: 'py-2 rounded-md',
    selected: 'bg-surface',
    selectedText: 'font-medium text-text-primary',
    restingText: 'font-medium text-text-muted',
  },
  accent: {
    track: 'rounded-xl',
    segment: 'min-h-11 px-1 rounded-lg',
    selected: 'bg-accent-primary',
    selectedText: 'font-semibold text-white',
    restingText: 'font-medium text-text-secondary',
  },
} as const;

const SegmentedControl = <T extends string>({
  segments,
  activeKey,
  onSelect,
  tone = 'neutral',
  testID,
}: SegmentedControlProps<T>) => {
  const styles = TONES[tone];
  // Screen tabs share one row at any language and text size, so a long label
  // shrinks instead of wrapping.
  const labelFit =
    tone === 'accent'
      ? {
          numberOfLines: 1,
          adjustsFontSizeToFit: true,
          minimumFontScale: 0.7,
        }
      : undefined;

  return (
    <View testID={testID}>
      <View className={`flex-row bg-raised p-1 ${styles.track}`}>
        {segments.map((segment) => (
          <TouchableOpacity
            key={segment.key}
            testID={testID ? `${testID}-${segment.key}` : undefined}
            onPress={() => onSelect(segment.key)}
            className={`flex-1 flex-row ${styles.segment} items-center ${
              activeKey === segment.key ? styles.selected : ''
            } justify-center gap-1.5`}
            style={
              activeKey === segment.key && segment.color
                ? { borderWidth: 1.5, borderColor: segment.color }
                : undefined
            }
            activeOpacity={0.7}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeKey === segment.key }}
          >
            {segment.color && (
              <View
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: segment.color,
                  opacity: activeKey === segment.key ? 1 : 0.5,
                }}
              />
            )}
            <Text
              {...labelFit}
              className={`shrink text-center text-sm ${
                activeKey === segment.key
                  ? styles.selectedText
                  : styles.restingText
              }`}
            >
              {segment.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

export default SegmentedControl;
