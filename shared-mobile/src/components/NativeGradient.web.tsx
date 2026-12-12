import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

type Point = { x: number; y: number };

export function NativeGradient({ colors, startPoint = { x: 0, y: 0 }, endPoint = { x: 1, y: 0 }, style }: { colors: string[]; startPoint?: Point; endPoint?: Point; style?: StyleProp<ViewStyle> }) {
  const valid = colors.map(value => {
    if (/^#[0-9a-f]{8}$/i.test(value)) return '#' + value.slice(3) + value.slice(1, 3);
    return /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';
  });
  const direction = Math.atan2(endPoint.x - startPoint.x, startPoint.y - endPoint.y) * 180 / Math.PI;
  const backgroundImage = `linear-gradient(${direction}deg, ${(valid.length > 1 ? valid : [valid[0] || '#000000', valid[0] || '#000000']).join(', ')})`;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundImage } as ViewStyle, style]} />;
}
