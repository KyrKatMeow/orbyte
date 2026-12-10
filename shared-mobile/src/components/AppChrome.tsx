import React from 'react';
import { router } from 'expo-router';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { OrbyteImage } from './OrbyteImage';
import { useAppPalette } from '../core/preferences/app-theme';

/** Shared design language for the rebuilt native client. */
export const mobileTheme = {
  background: '#1b1c23',
  sidebar: '#17181f',
  surface: '#22232c',
  raised: '#292a34',
  border: '#ffffff17',
  text: '#f3f4fa',
  secondary: '#b5b8c5',
  muted: '#9094a3',
  accent: '#6877ff',
  danger: '#ed626e',
  success: '#54c88c',
};

export const mobileSpacing = { x1: 4, x2: 8, x3: 12, x4: 16, x6: 24, x8: 32, x12: 48 } as const;
export const mobileRadius = { control: 6, compact: 8, card: 12 } as const;
export const mobileMotion = { quick: 120, standard: 180, emphasis: 240 } as const;

export function ScreenFrame({ children, padded = true, scroll = false }: React.PropsWithChildren<{ padded?: boolean; scroll?: boolean }>) {
  const palette = useAppPalette();
  const content = <View style={[styles.screenContent, { backgroundColor: palette.background }, padded && styles.padded]}>{children}</View>;
  return <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>{scroll ? <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollContent}>{content}</ScrollView> : content}</SafeAreaView>;
}

export function Header({ title, subtitle, onBack, action, actionLabel, close, accessory }: { title: string; subtitle?: string; onBack?: boolean; action?: () => void; actionLabel?: string; close?: boolean; accessory?: React.ReactNode }) {
  const palette = useAppPalette();
  return <View style={[styles.header, { borderBottomColor: palette.border }]}>
    {onBack ? <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} onPress={() => router.back()} style={({ pressed }) => [styles.headerButton, { backgroundColor: palette.raised }, pressed && styles.pressed]}><Text style={[styles.backText, { color: palette.text }]}>‹</Text></Pressable> : null}
    <View style={styles.headerText}><Text numberOfLines={1} style={[styles.title, { color: palette.text }]}>{title}</Text>{subtitle ? <Text numberOfLines={1} style={[styles.subtitle, { color: palette.muted }]}>{subtitle}</Text> : null}</View>
    {accessory}
    {action ? <Pressable accessibilityRole="button" accessibilityLabel={actionLabel || 'More actions'} onPress={action} style={({ pressed }) => [styles.headerAction, { backgroundColor: palette.raised }, pressed && styles.pressed]}><Text style={[styles.actionText, { color: palette.accent }]}>{actionLabel || '＋'}</Text></Pressable> : null}
    {close ? <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={({ pressed }) => [styles.headerButton, { backgroundColor: palette.raised }, pressed && styles.pressed]}><Text style={[styles.closeActionText, { color: palette.text }]}>×</Text></Pressable> : null}
  </View>;
}

export function Surface({ children, style, contentStyle, glass: _glass = false }: React.PropsWithChildren<{ style?: any; contentStyle?: any; glass?: boolean }>) {
  const palette = useAppPalette();
  return <View style={[styles.surface, { backgroundColor: palette.surface, borderColor: palette.border }, style]}><View style={[styles.surfaceContent, contentStyle]}>{children}</View></View>;
}

export function SectionTitle({ children, trailing, style }: React.PropsWithChildren<{ trailing?: string; style?: any }>) {
  const palette = useAppPalette();
  return <View style={[styles.sectionTitleRow, style]}><Text style={[styles.sectionTitle, { color: palette.secondary }]}>{children}</Text>{trailing ? <Text style={[styles.muted, { color: palette.muted }]}>{trailing}</Text> : null}</View>;
}

export function Avatar({ name, uri, size = 40, shape = 'circle', online, style }: { name: string; uri?: string | null; size?: number; shape?: 'circle' | 'squircle'; online?: boolean; style?: any }) {
  const palette = useAppPalette();
  const radius = shape === 'circle' ? size / 2 : Math.max(10, Math.round(size * 0.31));
  return <View style={[styles.avatar, { width: size, height: size, borderRadius: radius, backgroundColor: palette.accent }, style]}>
    <Text numberOfLines={1} style={[styles.avatarFallback, { fontSize: Math.max(13, size * 0.38) }]}>{(name || '?').trim().slice(0, 1).toUpperCase()}</Text>
    {uri ? <OrbyteImage uri={uri} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: size, height: size, borderRadius: radius }} /> : null}
    {online ? <View style={[styles.onlineDot, { right: Math.max(0, size * 0.02), bottom: Math.max(0, size * 0.02) }]} /> : null}
  </View>;
}

export function NativeRow({ title, subtitle, avatarURL, symbol, onPress, trailing, onLongPress, avatarShape = 'circle' }: { title: string; subtitle?: string; avatarURL?: string | null; symbol?: string; onPress?: () => void; trailing?: React.ReactNode; onLongPress?: () => void; avatarShape?: 'circle' | 'squircle' }) {
  const palette = useAppPalette();
  const content = <><Avatar name={symbol || title} uri={avatarURL} size={40} shape={avatarShape}/><View style={styles.rowText}><Text numberOfLines={1} style={[styles.rowTitle, { color: palette.text }]}>{title}</Text>{subtitle ? <Text numberOfLines={1} style={[styles.rowSub, { color: palette.muted }]}>{subtitle}</Text> : null}</View>{trailing}</>;
  return onPress || onLongPress ? <Pressable accessibilityRole="button" onPress={onPress} onLongPress={onLongPress} style={({ pressed }) => [styles.row, { borderBottomColor: palette.border }, pressed && styles.rowPressed]}>{content}</Pressable> : <View style={[styles.row, { borderBottomColor: palette.border }]}>{content}</View>;
}

export function SearchField({ value, onChangeText, placeholder = 'Search', style }: { value: string; onChangeText: (value: string) => void; placeholder?: string; style?: any }) {
  const palette = useAppPalette();
  return <View style={[styles.searchWrap, { backgroundColor: palette.surface, borderColor: palette.border }, style]}><Text style={[styles.searchSymbol, { color: palette.muted }]}>⌕</Text><TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={palette.muted} returnKeyType="search" style={[styles.searchInput, { color: palette.text }]}/>{value ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => onChangeText('')} hitSlop={8}><Text style={[styles.clearSearch, { color: palette.muted }]}>×</Text></Pressable> : null}</View>;
}

export function SegmentedControl<T extends string>({ value, options, onChange, style }: { value: T; options: { value: T; label: string; badge?: string | number }[]; onChange: (value: T) => void; style?: any }) {
  const palette = useAppPalette();
  return <View style={[styles.segmented, { backgroundColor: palette.surface }, style]} accessibilityRole="tablist">{options.map(option => <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected: option.value === value }} onPress={() => onChange(option.value)} style={[styles.segment, option.value === value && { backgroundColor: palette.raised }]}><Text numberOfLines={1} style={[styles.segmentLabel, { color: palette.muted }, option.value === value && { color: palette.text }]}>{option.label}{option.badge ? `  ${option.badge}` : ''}</Text></Pressable>)}</View>;
}

export function EmptyState({ title, detail, symbol = '◌', action }: { title: string; detail: string; symbol?: string; action?: React.ReactNode }) {
  const palette = useAppPalette();
  return <Surface contentStyle={styles.empty}><Text style={[styles.emptySymbol, { color: palette.accent }]}>{symbol}</Text><Text style={[styles.emptyTitle, { color: palette.text }]}>{title}</Text><Text style={[styles.emptyDetail, { color: palette.muted }]}>{detail}</Text>{action ? <View style={styles.emptyAction}>{action}</View> : null}</Surface>;
}

export function InlineError({ message, retry }: { message: string; retry?: () => void }) {
  const palette = useAppPalette();
  return <Surface style={[styles.errorSurface, { borderColor: `${palette.danger}55` }]} contentStyle={styles.errorCard}><Text style={[styles.errorTitle, { color: palette.danger }]}>Couldn’t load this</Text><Text style={[styles.rowSub, { color: palette.muted }]}>{message}</Text>{retry ? <Pressable accessibilityRole="button" style={styles.retry} onPress={retry}><Text style={[styles.actionText, { color: palette.accent }]}>Try again</Text></Pressable> : null}</Surface>;
}

export function PrimaryButton({ title, onPress, disabled, secondary = false, destructive = false }: { title: string; onPress: () => void; disabled?: boolean; secondary?: boolean; destructive?: boolean }) {
  const palette = useAppPalette();
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.button, { backgroundColor: palette.accent }, secondary && { backgroundColor: palette.raised }, destructive && { backgroundColor: palette.danger }, disabled && styles.disabled, pressed && styles.buttonPressed]}><Text style={[styles.buttonText, secondary && { color: palette.text }]}>{title}</Text></Pressable>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: mobileTheme.background },
  screenContent: { flex: 1, backgroundColor: mobileTheme.background },
  scrollContent: { flexGrow: 1 },
  padded: { paddingHorizontal: mobileSpacing.x4 },
  header: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: mobileTheme.border },
  headerText: { flex: 1, minWidth: 0 }, title: { color: mobileTheme.text, fontSize: 18, fontWeight: '700', letterSpacing: -0.25 },
  subtitle: { color: mobileTheme.muted, fontSize: 12, marginTop: 2 },
  headerButton: { width: 40, height: 40, borderRadius: mobileRadius.card, backgroundColor: mobileTheme.raised, alignItems: 'center', justifyContent: 'center' },
  backText: { color: mobileTheme.text, fontSize: 30, lineHeight: 33, marginTop: -4 },
  headerAction: { minWidth: 40, height: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 11, borderRadius: 12, backgroundColor: mobileTheme.raised },
  actionText: { color: mobileTheme.accent, fontWeight: '700', fontSize: 14 }, closeActionText: { color: mobileTheme.text, fontWeight: '500', fontSize: 23, lineHeight: 27 },
  surface: { borderRadius: mobileRadius.card, marginVertical: mobileSpacing.x1, backgroundColor: mobileTheme.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: mobileTheme.border, overflow: 'hidden' },
  surfaceContent: { paddingHorizontal: mobileSpacing.x3, paddingVertical: mobileSpacing.x2 },
  sectionTitleRow: { minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: mobileSpacing.x3, marginBottom: mobileSpacing.x1, paddingHorizontal: mobileSpacing.x1 },
  sectionTitle: { color: mobileTheme.secondary, fontSize: 13, fontWeight: '700' }, muted: { color: mobileTheme.muted, fontSize: 12 },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: mobileSpacing.x3, paddingVertical: mobileSpacing.x2, paddingHorizontal: mobileSpacing.x1, borderBottomColor: mobileTheme.border, borderBottomWidth: StyleSheet.hairlineWidth },
  rowPressed: { opacity: 0.72, backgroundColor: '#ffffff08' }, rowText: { flex: 1, minWidth: 0 }, rowTitle: { color: mobileTheme.text, fontWeight: '600', fontSize: 14 }, rowSub: { color: mobileTheme.muted, fontSize: 12, marginTop: 3, lineHeight: 16 },
  avatar: { backgroundColor: '#5865f2', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, avatarFallback: { color: '#fff', fontWeight: '800' }, onlineDot: { position: 'absolute', width: 11, height: 11, borderRadius: 6, backgroundColor: mobileTheme.success, borderWidth: 2, borderColor: mobileTheme.surface },
  searchWrap: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: mobileSpacing.x2, paddingHorizontal: mobileSpacing.x3, borderRadius: mobileRadius.card, backgroundColor: mobileTheme.surface, borderWidth: 1, borderColor: mobileTheme.border }, searchSymbol: { color: mobileTheme.muted, fontSize: 24, lineHeight: 27 }, searchInput: { flex: 1, minWidth: 0, paddingVertical: mobileSpacing.x2, color: mobileTheme.text, fontSize: 14 }, clearSearch: { color: mobileTheme.muted, fontSize: 21 },
  segmented: { flexDirection: 'row', alignSelf: 'flex-start', gap: mobileSpacing.x1, padding: mobileSpacing.x1, borderRadius: mobileRadius.card, backgroundColor: mobileTheme.surface }, segment: { minHeight: 34, justifyContent: 'center', alignItems: 'center', paddingHorizontal: mobileSpacing.x3, borderRadius: mobileRadius.compact }, segmentSelected: { backgroundColor: mobileTheme.raised }, segmentLabel: { color: mobileTheme.muted, fontSize: 12, fontWeight: '600' }, segmentLabelSelected: { color: mobileTheme.text },
  empty: { alignItems: 'center', paddingVertical: 34, paddingHorizontal: 22 }, emptySymbol: { color: mobileTheme.accent, fontSize: 34 }, emptyTitle: { color: mobileTheme.text, fontWeight: '700', fontSize: 17, marginTop: 10 }, emptyDetail: { color: mobileTheme.muted, textAlign: 'center', fontSize: 13, marginTop: 6, lineHeight: 19 }, emptyAction: { marginTop: 15 },
  errorSurface: { borderColor: `${mobileTheme.danger}55` }, errorCard: { padding: 14, gap: 7 }, errorTitle: { color: '#ff9da4', fontWeight: '700' }, retry: { alignSelf: 'flex-start', marginTop: 3, minHeight: 32, justifyContent: 'center' },
  button: { minHeight: 48, borderRadius: mobileRadius.compact, backgroundColor: mobileTheme.accent, justifyContent: 'center', alignItems: 'center', paddingHorizontal: mobileSpacing.x4 }, buttonSecondary: { backgroundColor: mobileTheme.raised }, buttonDanger: { backgroundColor: mobileTheme.danger }, buttonText: { color: '#fff', fontWeight: '700', fontSize: 14 }, buttonPressed: { opacity: 0.82, transform: [{ scale: 0.99 }] }, disabled: { opacity: 0.45 }, pressed: { opacity: 0.72 },
});
