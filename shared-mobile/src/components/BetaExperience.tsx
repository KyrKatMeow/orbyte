import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { mobileTheme } from './AppChrome';
import { acceptBeta, hasAcceptedBeta } from '../core/auth/beta-consent';
import { betaBuild } from '../core/auth/beta-build';
import { useApp } from '../core/state/app-context';

export function BetaExperience() {
  const { bootstrap } = useApp();
  const accountId = bootstrap?.me?.id;
  const promptedFor = useRef('');
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!betaBuild || !accountId || promptedFor.current === accountId) return;
    promptedFor.current = accountId;
    let active = true;
    void hasAcceptedBeta(accountId).then(accepted => { if (active) setVisible(!accepted); }).catch(() => { if (active) setVisible(true); });
    return () => { active = false; };
  }, [accountId]);

  if (!betaBuild) return null;
  const continueInBeta = async () => {
    if (accountId) await acceptBeta(accountId);
    setVisible(false);
  };

  return <>
    <View style={styles.banner}><Text style={styles.bannerText}>BETA CLIENT</Text><Text style={styles.bannerCopy}>Changes may be incomplete</Text></View>
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => undefined}>
      <View style={styles.scrim}>
        <View accessibilityViewIsModal style={styles.dialog}>
          <Text style={styles.kicker}>ORBYTE BETA</Text>
          <Text style={styles.title}>Join the Orbyte beta tester program?</Text>
          <Text style={styles.copy}>You are about to enter a beta version of Orbyte that was not tested properly. You may and will encounter bugs. Use this version to get new features early. If you want stability, use release versions instead.</Text>
          <Pressable accessibilityRole="button" onPress={() => void continueInBeta()} style={styles.primary}><Text style={styles.primaryText}>Continue to beta</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => void Linking.openURL('https://orbyte.fun')} style={styles.secondary}><Text style={styles.secondaryText}>Open stable Orbyte</Text></Pressable>
        </View>
      </View>
    </Modal>
  </>;
}

const styles = StyleSheet.create({
  banner: { minHeight: 28, paddingHorizontal: 14, gap: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#b4232c' },
  bannerText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  bannerCopy: { color: '#ffe6e7', fontSize: 11 },
  scrim: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: '#000a' },
  dialog: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: 24, borderRadius: 20, borderWidth: 1, borderColor: mobileTheme.border, backgroundColor: mobileTheme.surface },
  kicker: { color: '#f08c90', fontSize: 12, fontWeight: '600' },
  title: { color: '#ededed', fontSize: 24, lineHeight: 30, fontWeight: '600', marginTop: 10 },
  copy: { color: '#c4c4c8', fontSize: 14, lineHeight: 21, marginTop: 12 },
  primary: { minHeight: 46, marginTop: 20, borderRadius: 13, backgroundColor: mobileTheme.accent, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  secondary: { minHeight: 42, marginTop: 6, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: '#c4c4c8', fontSize: 14, fontWeight: '500' },
});
