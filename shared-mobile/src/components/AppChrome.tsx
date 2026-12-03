import React from 'react';
import { router } from 'expo-router';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { GlassSurface } from './GlassSurface';
import { OrbyteImage } from './OrbyteImage';

export function ScreenFrame({ children, padded = true }: React.PropsWithChildren<{ padded?: boolean }>) {
  return <SafeAreaView style={styles.safe}><View style={[styles.screen, padded && styles.padded]}>{children}</View></SafeAreaView>;
}

export function Header({ title, subtitle, onBack, action, actionLabel, close }: { title: string; subtitle?: string; onBack?: boolean; action?: () => void; actionLabel?: string; close?: boolean }) {
  return <View style={styles.header}>
    {onBack ? <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}><Text style={styles.backText}>‹</Text></Pressable> : null}
    <View style={styles.headerText}><Text numberOfLines={1} style={styles.title}>{title}</Text>{subtitle ? <Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text> : null}</View>
    {action ? <Pressable accessibilityRole="button" onPress={action} style={styles.headerAction}><Text style={styles.actionText}>{actionLabel || '＋'}</Text></Pressable> : null}
    {close ? <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} style={styles.headerAction}><Text style={styles.closeActionText}>×</Text></Pressable> : null}
  </View>;
}

export function Surface({ children, style, contentStyle, glass = true }: React.PropsWithChildren<{ style?: any; contentStyle?: any; glass?: boolean }>) {
  return glass ? <GlassSurface style={[styles.surface, style]} contentStyle={[styles.surfaceContent, contentStyle]} fallbackColor="#202025">{children}</GlassSurface> : <View style={[styles.surface, styles.solid, style]}>{children}</View>;
}

export function SectionTitle({ children, trailing }: React.PropsWithChildren<{ trailing?: string }>) {
  return <View style={styles.sectionTitleRow}><Text style={styles.sectionTitle}>{children}</Text>{trailing ? <Text style={styles.muted}>{trailing}</Text> : null}</View>;
}

export function NativeRow({ title, subtitle, avatarURL, symbol = '•', onPress, trailing, onLongPress }: { title: string; subtitle?: string; avatarURL?: string | null; symbol?: string; onPress?: () => void; onLongPress?: () => void; trailing?: React.ReactNode }) {
  const content = <><View style={styles.avatar}>{avatarURL ? <OrbyteImage uri={avatarURL} style={styles.avatarImage} /> : <Text style={styles.avatarLetter}>{symbol}</Text>}<Text style={styles.avatarFallback}>{symbol}</Text></View><View style={styles.rowText}><Text numberOfLines={1} style={styles.rowTitle}>{title}</Text>{subtitle ? <Text numberOfLines={1} style={styles.rowSub}>{subtitle}</Text> : null}</View>{trailing}</>;
  return onPress || onLongPress ? <Pressable onPress={onPress} onLongPress={onLongPress} style={styles.row}>{content}</Pressable> : <View style={styles.row}>{content}</View>;
}

export function EmptyState({ title, detail, symbol = '◌' }: { title: string; detail: string; symbol?: string }) {
  return <Surface contentStyle={styles.empty}><Text style={styles.emptySymbol}>{symbol}</Text><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.emptyDetail}>{detail}</Text></Surface>;
}

export function InlineError({ message, retry }: { message: string; retry?: () => void }) {
  return <Surface contentStyle={styles.errorCard}><Text style={styles.errorTitle}>Couldn’t load this</Text><Text style={styles.rowSub}>{message}</Text>{retry ? <Pressable style={styles.retry} onPress={retry}><Text style={styles.actionText}>Try again</Text></Pressable> : null}</Surface>;
}

export function PrimaryButton({ title, onPress, disabled, secondary = false }: { title: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.buttonSecondary, disabled && styles.disabled]}><Text style={styles.buttonText}>{title}</Text></Pressable>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#000000' }, screen: { flex: 1, backgroundColor: '#000000' }, padded: { paddingHorizontal: 18 }, header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }, back: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#24242b', alignItems: 'center', justifyContent: 'center' }, backText: { color: '#fff', fontSize: 31, lineHeight: 34, marginTop: -3 }, headerText: { flex: 1 }, title: { color: '#fff', fontSize: 20, fontWeight: '700' }, subtitle: { color: '#a0a0aa', fontSize: 12, marginTop: 2 }, headerAction: { minWidth: 38, height: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderRadius: 19, backgroundColor: '#222228' }, actionText: { color: '#aeb4ff', fontWeight: '700', fontSize: 15 }, closeActionText: { color: '#f5f5f8', fontWeight: '500', fontSize: 24, lineHeight: 28 },
  surface: { borderRadius: 22, marginVertical: 6 }, surfaceContent: { padding: 14 }, solid: { backgroundColor: '#202025', padding: 14 }, sectionTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 7, paddingHorizontal: 4 }, sectionTitle: { color: '#a3a3ad', fontSize: 14, fontWeight: '700' }, muted: { color: '#82828d', fontSize: 12 }, row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, paddingHorizontal: 4, borderBottomColor: 'rgba(130,130,140,0.15)', borderBottomWidth: StyleSheet.hairlineWidth }, avatar: { width: 42, height: 42, borderRadius: 15, backgroundColor: '#5865F2', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, avatarImage: { width: '100%', height: '100%', zIndex: 1 }, avatarFallback: { position: 'absolute', color: '#fff', fontWeight: '800', fontSize: 18 }, avatarLetter: { color: '#fff', fontWeight: '800', fontSize: 18 }, rowText: { flex: 1, minWidth: 0 }, rowTitle: { color: '#f4f4f6', fontWeight: '600', fontSize: 15 }, rowSub: { color: '#92929c', fontSize: 12, marginTop: 3, lineHeight: 17 }, empty: { alignItems: 'center', paddingVertical: 36, paddingHorizontal: 20 }, emptySymbol: { color: '#81818a', fontSize: 40 }, emptyTitle: { color: '#f5f5f7', fontWeight: '700', fontSize: 18, marginTop: 12 }, emptyDetail: { color: '#96969f', textAlign: 'center', fontSize: 13, marginTop: 7, lineHeight: 19 }, errorCard: { padding: 16, gap: 8 }, errorTitle: { color: '#ff9da4', fontWeight: '700' }, retry: { alignSelf: 'flex-start', marginTop: 4 }, button: { minHeight: 48, borderRadius: 15, backgroundColor: '#5865F2', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16 }, buttonSecondary: { backgroundColor: '#292930' }, buttonText: { color: 'white', fontWeight: '700' }, disabled: { opacity: 0.45 },
});
