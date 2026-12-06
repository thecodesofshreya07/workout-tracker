import { useColorScheme } from 'react-native';

export interface ThemeTokens {
  background: string;
  surface: string;
  surfaceElevated: string;
  accent: string;
  accentSoft: string;
  ink: string;
  mutedText: string;
  border: string;
  navBackground: string;
  navInactiveIcon: string;
  primaryButton: string;
  primaryButtonText: string;
  secondaryButton: string;
  secondaryButtonText: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  success: string;
}

export const lightTokens: ThemeTokens = {
  background: '#F4F4F6',
  surface: '#FFFFFF',
  surfaceElevated: '#F9F9FB',
  accent: '#9B8AFB',
  accentSoft: '#EDE9FE',
  ink: '#141416',
  mutedText: '#6E6E77',
  border: '#E6E6EB',
  navBackground: '#141416',
  navInactiveIcon: '#8E8E98',
  primaryButton: '#9B8AFB',
  primaryButtonText: '#FFFFFF',
  secondaryButton: '#141416',
  secondaryButtonText: '#FFFFFF',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
  success: '#16A34A',
};

export const darkTokens: ThemeTokens = {
  background: '#0F0F12',
  surface: '#1A1A20',
  surfaceElevated: '#23232B',
  accent: '#9B8AFB',
  accentSoft: '#2A2444',
  ink: '#F4F4F6',
  mutedText: '#9A9AA6',
  border: '#2C2C36',
  navBackground: '#18181E',
  navInactiveIcon: '#7E7E8A',
  primaryButton: '#9B8AFB',
  primaryButtonText: '#FFFFFF',
  secondaryButton: '#2C2C36',
  secondaryButtonText: '#F4F4F6',
  danger: '#EF4444',
  dangerSoft: '#3B1818',
  warning: '#F59E0B',
  warningSoft: '#3A2B12',
  success: '#22C55E',
};

export const spacing = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 20,
  xl: 28,
} as const;

export const radii = {
  sm: 12,
  md: 20,
  lg: 26,
  pill: 999,
} as const;

export const fonts = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semiBold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
} as const;

export function useThemeTokens(): ThemeTokens {
  const scheme = useColorScheme();
  return scheme === 'dark' ? darkTokens : lightTokens;
}
