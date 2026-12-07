import React, { useEffect } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { Slot, useRouter, useSegments } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { flushSyncQueue } from '../lib/offlineDb';
import { AuthProvider, useAuth } from '../providers/AuthProvider';
import { useThemeTokens } from '../theme/tokens';
import { widgetTaskHandler } from '../widgets/widgetTaskHandler';

registerWidgetTaskHandler(widgetTaskHandler);

const queryClient = new QueryClient();

function RootNavigator() {
  const { session, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const tokens = useThemeTokens();

  useEffect(() => {
    if (loading) return;
    const inAuthRoute = segments[0] === 'auth';

    if (!session && !inAuthRoute) {
      router.replace('/auth');
    } else if (session && inAuthRoute) {
      router.replace('/(tabs)/today');
    }
  }, [session, loading, segments, router]);

  useEffect(() => {
    if (!session) return;
    flushSyncQueue();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        flushSyncQueue();
      }
    });
    return () => sub.remove();
  }, [session]);

  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: tokens.background,
        }}
      >
        <ActivityIndicator size="large" color={tokens.accent} />
      </View>
    );
  }

  return <Slot />;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </QueryClientProvider>
  );
}
