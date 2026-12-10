import { StyleSheet, Text, View } from 'react-native';

const glyphs: Record<string, string> = {
  'person.crop.circle': '◉', 'lock.shield': '⬡', 'person.2': '♧', sparkles: '✦',
  'video.badge.waveform.fill': '▣', 'trophy.fill': '♜', bookmark: '▯',
  'bubble.left.and.bubble.right': '▤', 'list.clipboard': '☷',
  'checkmark.shield': '✓', gearshape: '⚙',
};

export default function ProfileSymbol({ name, tint }: { name: string; tint: string }) {
  return <View style={[styles.icon, { backgroundColor: `${tint}1C` }]}><Text style={[styles.glyph, { color: tint }]}>{glyphs[name] || '•'}</Text></View>;
}

const styles = StyleSheet.create({ icon: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }, glyph: { fontSize: 17, lineHeight: 20, fontWeight: '700' } });
