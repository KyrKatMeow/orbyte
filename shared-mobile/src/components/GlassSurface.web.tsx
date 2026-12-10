import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  fallbackColor?: string;
  glassEffectStyle?: 'regular' | 'clear' | 'none';
  glassColorScheme?: 'auto' | 'light' | 'dark';
  interactive?: boolean;
};

export function GlassSurface({ children, style, contentStyle, fallbackColor = '#1d1d23' }: Props) {
  return (
    <View style={[styles.frame, { backgroundColor: fallbackColor }, style]}>
      <View style={[styles.content, contentStyle]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({ frame: { position: 'relative', overflow: 'hidden' }, content: { position: 'relative' } });
