import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import React from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

type Props = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  fallbackColor?: string;
  glassEffectStyle?: 'regular' | 'clear' | 'none';
  glassColorScheme?: 'auto' | 'light' | 'dark';
  interactive?: boolean;
};

/** Shared surface geometry; iOS 26+ receives Apple's native glass material. */
export function GlassSurface({
  children,
  style,
  contentStyle,
  fallbackColor = '#1d1d23',
  glassEffectStyle = 'regular',
  glassColorScheme = 'auto',
  interactive = false,
}: Props) {
  const glassAvailable = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  return (
    <View style={[styles.frame, { backgroundColor: glassAvailable ? 'transparent' : fallbackColor }, style]}>
      {glassAvailable ? <GlassView pointerEvents="none" style={StyleSheet.absoluteFill} glassEffectStyle={glassEffectStyle} colorScheme={glassColorScheme} isInteractive={interactive} /> : null}
      <View style={[styles.content, contentStyle]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { position: 'relative', overflow: 'hidden' },
  content: { position: 'relative' },
});
