import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

type Point = { x: number; y: number };
type Props = {
  colors: string[];
  startPoint?: Point;
  endPoint?: Point;
  style?: StyleProp<ViewStyle>;
};

/** A dense alpha overlay made from native views for consistent fades on both platforms. */
export function NativeGradient({ colors, startPoint = { x: 0, y: 0 }, endPoint = { x: 1, y: 0 }, style }: Props) {
  const vertical = Math.abs(endPoint.y - startPoint.y) >= Math.abs(endPoint.x - startPoint.x);
  const steps = 192;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, vertical ? styles.vertical : styles.horizontal, style]}>
    {Array.from({ length: steps }, (_, index) => <View key={index} style={[vertical ? styles.verticalStep : styles.horizontalStep, { backgroundColor: colorAt(colors, index / (steps - 1)) }]} />)}
  </View>;
}

function colorAt(colors: string[], t: number) {
  const position = Math.min(1, Math.max(0, t)) * Math.max(1, colors.length - 1);
  const fromIndex = Math.min(colors.length - 1, Math.floor(position));
  const toIndex = Math.min(colors.length - 1, fromIndex + 1);
  const mix = position - fromIndex;
  const from = channels(colors[fromIndex] || '#00000000');
  const to = channels(colors[toIndex] || '#00000000');
  const [a, r, g, b] = from.map((value, index) => Math.round(value + (to[index] - value) * mix));
  return `rgba(${r},${g},${b},${a / 255})`;
}

function channels(hex: string) {
  const value = hex.replace('#', '');
  if (value.length === 8) return [0, 2, 4, 6].map(offset => parseInt(value.slice(offset, offset + 2), 16));
  return [255, 0, 0, 0].map((fallback, index) => index === 0 ? fallback : parseInt(value.slice((index - 1) * 2, index * 2) || '00', 16));
}

const styles = StyleSheet.create({ vertical: { flexDirection: 'column' }, horizontal: { flexDirection: 'row' }, verticalStep: { flex: 1 }, horizontalStep: { flex: 1 } });
