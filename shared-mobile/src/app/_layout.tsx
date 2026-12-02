import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform, View } from 'react-native';
import { AppProvider } from '../core/state/app-context';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BetaExperience } from '../components/BetaExperience';

export default function RootLayout() {
  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <AppProvider>
        <StatusBar style="light" />
        <View style={{ flex: 1, backgroundColor: '#000000' }}>
          <BetaExperience />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' }, animation: Platform.OS === 'ios' ? 'slide_from_right' : 'fade_from_bottom' }} />
        </View>
      </AppProvider>
    </SafeAreaProvider>
  );
}
