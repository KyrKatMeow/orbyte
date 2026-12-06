import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { mobileTheme, Header, NativeRow, PrimaryButton, ScreenFrame, SectionTitle, Surface} from '../components/AppChrome';
import { useApp } from '../core/state/app-context';

export default function AccountsRoute() {
  const { me, savedAccounts, addAccount, switchAccount, forgetAccount } = useApp();
  return (
    <ScreenFrame>
      <Header title="Accounts" onBack />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.copy}>Securely switch between Orbyte accounts on this device.</Text>
        <SectionTitle>Saved accounts</SectionTitle>
        {savedAccounts.length ? <Surface contentStyle={styles.card}>{savedAccounts.map(account => {
          const current = account.id === me?.id;
          return <View key={account.id} style={styles.accountRow}>
            <NativeRow title={account.displayName} subtitle={`@${account.username}${current ? ' · Current' : ''}`} avatarURL={account.avatarURL} symbol={account.displayName.slice(0, 1).toUpperCase()} onPress={current ? undefined : () => void switchAccount(account.id)} trailing={current ? <Text style={styles.current}>Current</Text> : null} />
            {!current ? <Pressable accessibilityRole="button" accessibilityLabel={`Forget ${account.displayName}`} onPress={() => void forgetAccount(account.id)} style={styles.forget}><Text style={styles.forgetText}>Forget</Text></Pressable> : null}
          </View>;
        })}</Surface> : <Surface contentStyle={styles.empty}><Text style={styles.emptyTitle}>No saved accounts</Text><Text style={styles.copy}>When you sign in, the account is saved securely on this device.</Text></Surface>}
        <View style={styles.add}><PrimaryButton title="Add Account" onPress={async () => { await addAccount(); router.replace('/login'); }} /></View>
      </ScrollView>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({ content: { paddingBottom: 118 }, copy: { color: mobileTheme.muted, fontSize: 13, lineHeight: 19, paddingHorizontal: 4, paddingTop: 4 }, card: { paddingVertical: 2 }, accountRow: { flexDirection: 'row', alignItems: 'center' }, forget: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 11, backgroundColor: '#3a2529', marginRight: 7 }, forgetText: { color: '#ff8b93', fontWeight: '700', fontSize: 11 }, current: { color: '#74d39b', fontSize: 11, fontWeight: '700', marginRight: 8 }, empty: { alignItems: 'center', paddingVertical: 26, gap: 6 }, emptyTitle: { color: mobileTheme.text, fontWeight: '800' }, add: { marginTop: 15 } });
