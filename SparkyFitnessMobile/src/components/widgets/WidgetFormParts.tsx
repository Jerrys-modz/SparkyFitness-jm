import React from 'react';
import { Pressable, Text } from 'react-native';

/**
 * A selectable chip in the canonical form (DESIGN.md, Badges, pills and
 * chips): a pill with a 1px border. Selected is Sparky Blue with a white
 * label; unselected is a raised fill with an Ink Navy label.
 */
export const WidgetChip: React.FC<{
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}> = ({ label, selected, disabled, onPress }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ selected, disabled: !!disabled }}
    disabled={disabled}
    onPress={onPress}
    className={`rounded-full border px-3 py-1.5 ${
      selected
        ? 'bg-accent-primary border-accent-primary'
        : 'bg-raised border-border-subtle'
    }`}
    style={({ pressed }) => ({
      opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
    })}
  >
    <Text
      className={`text-sm font-medium ${
        selected ? 'text-white' : 'text-text-primary'
      }`}
      numberOfLines={1}
    >
      {label}
    </Text>
  </Pressable>
);

export const WidgetSectionTitle: React.FC<{ children: string }> = ({
  children,
}) => (
  <Text className="text-sm font-medium text-text-secondary mb-1.5 mt-5">
    {children}
  </Text>
);

export const WidgetHelp: React.FC<{ children: string }> = ({ children }) => (
  <Text className="text-xs text-text-muted mb-2">{children}</Text>
);
