import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
interface TabBarProps {
  state: {
    index: number;
    routes: Array<{ key: string; name: string }>;
  };
  emitter: {
    emit: (event: {
      type: 'tabPress';
      target: string;
      canPreventDefault: true;
    }) => { defaultPrevented: boolean };
  };
  navigateToTab: (routeKey: string) => void;
}
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BarChart3,
  Calendar,
  Dumbbell,
  Settings,
  Utensils,
} from 'lucide-react-native';
import { radii, spacing, useThemeTokens } from '../../theme/tokens';

function FloatingTabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const tokens = useThemeTokens();
  const insets = useSafeAreaInsets();

  const renderIcon = (routeName: string, focused: boolean) => {
    const color = focused ? '#FFFFFF' : tokens.navInactiveIcon;
    const size = 20;
    switch (routeName) {
      case 'today':
        return <Dumbbell size={size} color={color} strokeWidth={2} />;
      case 'plan':
        return <Calendar size={size} color={color} strokeWidth={2} />;
      case 'food':
        return <Utensils size={size} color={color} strokeWidth={2} />;
      case 'progress':
        return <BarChart3 size={size} color={color} strokeWidth={2} />;
      case 'settings':
        return <Settings size={size} color={color} strokeWidth={2} />;
      default:
        return null;
    }
  };

  return (
    <View
      style={[
        styles.wrapper,
        {
          paddingBottom: Math.max(insets.bottom, spacing.md),
        },
      ]}
      pointerEvents="box-none"
    >
      <View
        style={[
          styles.pillBar,
          {
            backgroundColor: tokens.navBackground,
          },
        ]}
      >
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={route.name}
              style={[
                styles.tabButton,
                isFocused && { backgroundColor: tokens.accent },
              ]}
            >
              {renderIcon(route.name, isFocused)}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen name="today" options={{ title: 'Today' }} />
      <Tabs.Screen name="plan" options={{ title: 'Plan' }} />
      <Tabs.Screen name="food" options={{ title: 'Food' }} />
      <Tabs.Screen name="progress" options={{ title: 'Progress' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
  },
  pillBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    gap: spacing.sm,
    elevation: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
  },
  tabButton: {
    width: 46,
    height: 46,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
