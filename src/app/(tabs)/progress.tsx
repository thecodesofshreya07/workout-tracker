import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart, LineChart } from 'react-native-gifted-charts';
import { Scale } from 'lucide-react-native';
import { supabase } from '../../lib/supabase';
import { ActivityLevel, calculateTargets, Goal, Sex } from '../../lib/targets';
import { useAuth } from '../../providers/AuthProvider';
import { fonts, radii, spacing, useThemeTokens } from '../../theme/tokens';

function lastNDays(n: number): string[] {
  const days: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

export default function ProgressScreen() {
  const tokens = useThemeTokens();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [weightInput, setWeightInput] = useState('');

  const sevenDays = useMemo(() => lastNDays(7), []);
  const startIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  }, []);

  const { data: profile } = useQuery({
    queryKey: ['profile', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', user!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: sessions, isLoading: sessionsLoading } = useQuery({
    queryKey: ['progress_sessions', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('workout_sessions')
        .select('id, date, duration_seconds, calories_burnt_est')
        .eq('user_id', user!.id)
        .not('ended_at', 'is', null)
        .order('date', { ascending: true })
        .limit(30);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: bwLogs, isLoading: bwLoading } = useQuery({
    queryKey: ['bodyweight_logs', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('bodyweight_logs')
        .select('id, weight_kg, logged_at')
        .eq('user_id', user!.id)
        .order('logged_at', { ascending: true })
        .limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: foodLogs, isLoading: foodLoading } = useQuery({
    queryKey: ['progress_food_logs', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('food_logs')
        .select('grams, logged_at, foods(calories_per_100g, protein_per_100g)')
        .eq('user_id', user!.id)
        .gte('logged_at', startIso);
      if (error) throw error;
      return (data ?? []) as unknown as Array<{
        grams: number;
        logged_at: string;
        foods: { calories_per_100g: number | null; protein_per_100g: number | null };
      }>;
    },
  });

  const logBwMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error('Not signed in');
      const w = parseFloat(weightInput);
      if (!w || w <= 0) throw new Error('Enter a valid weight');
      const { error } = await supabase.from('bodyweight_logs').insert({
        user_id: user.id,
        weight_kg: Math.round(w * 10) / 10,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setWeightInput('');
      queryClient.invalidateQueries({ queryKey: ['bodyweight_logs', user?.id] });
    },
  });

  const targets = useMemo(() => {
    if (!profile) return { targetCalories: 2000, proteinTargetG: 120 };
    const res = calculateTargets({
      age: profile.age,
      sex: profile.sex as Sex,
      heightCm: profile.height_cm,
      weightKg: profile.weight_kg,
      activityLevel: profile.activity_level as ActivityLevel,
      goal: profile.goal as Goal,
      calorieDeficit: profile.calorie_deficit,
    });
    return {
      targetCalories: res.targetCalories,
      proteinTargetG: profile.protein_target_g ?? res.defaultProteinG,
    };
  }, [profile]);

  const weeklyCompletionData = useMemo(() => {
    const byDate = new Set((sessions ?? []).map((s) => s.date));
    return sevenDays.map((d) => ({
      value: byDate.has(d) ? 1 : 0,
      label: d.slice(8),
      frontColor: byDate.has(d) ? tokens.accent : tokens.border,
    }));
  }, [sessions, sevenDays, tokens.accent, tokens.border]);

  const durationData = useMemo(() => {
    return (sessions ?? []).slice(-7).map((s) => ({
      value: Math.round((s.duration_seconds ?? 0) / 60),
      label: String(s.date).slice(5),
      frontColor: tokens.accent,
    }));
  }, [sessions, tokens.accent]);

  const bodyweightData = useMemo(() => {
    return (bwLogs ?? []).map((b) => ({
      value: Number(b.weight_kg),
      label: String(b.logged_at).slice(5, 10),
    }));
  }, [bwLogs]);

  const { calorieData, proteinData } = useMemo(() => {
    const calMap: Record<string, number> = {};
    const proMap: Record<string, number> = {};
    for (const d of sevenDays) {
      calMap[d] = 0;
      proMap[d] = 0;
    }
    for (const log of foodLogs ?? []) {
      const d = String(log.logged_at).slice(0, 10);
      if (calMap[d] === undefined) continue;
      const factor = log.grams / 100;
      calMap[d] += (log.foods?.calories_per_100g ?? 0) * factor;
      proMap[d] += (log.foods?.protein_per_100g ?? 0) * factor;
    }
    return {
      calorieData: sevenDays.map((d) => ({
        value: Math.round(calMap[d]),
        label: d.slice(8),
        frontColor: calMap[d] > 0 ? tokens.accent : tokens.border,
      })),
      proteinData: sevenDays.map((d) => ({
        value: Math.round(proMap[d]),
        label: d.slice(8),
        frontColor: proMap[d] > 0 ? tokens.accent : tokens.border,
      })),
    };
  }, [foodLogs, sevenDays, tokens.accent, tokens.border]);

  const loading = sessionsLoading || bwLoading || foodLoading;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: tokens.background }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.heading, { color: tokens.ink }]}>Progress</Text>

        {/* Bodyweight Log Card */}
        <View style={[styles.card, { backgroundColor: tokens.surface }]}>
          <View style={styles.cardHeader}>
            <View style={[styles.iconBadge, { backgroundColor: tokens.accentSoft }]}>
              <Scale size={18} color={tokens.accent} />
            </View>
            <Text style={[styles.cardTitle, { color: tokens.ink }]}>
              Log Bodyweight (kg)
            </Text>
          </View>
          <View style={styles.row}>
            <TextInput
              style={[
                styles.input,
                {
                  backgroundColor: tokens.surfaceElevated,
                  borderColor: tokens.border,
                  color: tokens.ink,
                },
              ]}
              value={weightInput}
              onChangeText={setWeightInput}
              placeholder="e.g. 74.5"
              placeholderTextColor={tokens.mutedText}
              keyboardType="numeric"
            />
            <Pressable
              style={[styles.pillBtn, { backgroundColor: tokens.primaryButton }]}
              onPress={() => logBwMutation.mutate()}
              disabled={logBwMutation.isPending}
            >
              <Text style={[styles.pillBtnText, { color: tokens.primaryButtonText }]}>
                Save
              </Text>
            </Pressable>
          </View>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color={tokens.accent} />
        ) : (
          <>
            <View style={[styles.card, { backgroundColor: tokens.surface }]}>
              <Text style={[styles.cardTitle, { color: tokens.ink }]}>
                Weekly Workout Completion (Last 7 Days)
              </Text>
              <BarChart
                data={weeklyCompletionData}
                barWidth={22}
                barBorderRadius={8}
                noOfSections={1}
                maxValue={1}
                yAxisThickness={0}
                xAxisThickness={0}
                hideRules
                xAxisLabelTextStyle={{ color: tokens.mutedText, fontSize: 11 }}
                yAxisTextStyle={{ color: tokens.mutedText, fontSize: 11 }}
              />
            </View>

            <View style={[styles.card, { backgroundColor: tokens.surface }]}>
              <Text style={[styles.cardTitle, { color: tokens.ink }]}>
                Session Duration (Minutes)
              </Text>
              {durationData.length === 0 ? (
                <Text style={[styles.emptyText, { color: tokens.mutedText }]}>
                  No completed sessions yet.
                </Text>
              ) : (
                <BarChart
                  data={durationData}
                  barWidth={22}
                  barBorderRadius={8}
                  yAxisThickness={0}
                  xAxisThickness={0}
                  hideRules
                  xAxisLabelTextStyle={{ color: tokens.mutedText, fontSize: 10 }}
                  yAxisTextStyle={{ color: tokens.mutedText, fontSize: 11 }}
                />
              )}
            </View>

            <View style={[styles.card, { backgroundColor: tokens.surface }]}>
              <Text style={[styles.cardTitle, { color: tokens.ink }]}>
                Bodyweight Over Time (kg)
              </Text>
              {bodyweightData.length === 0 ? (
                <Text style={[styles.emptyText, { color: tokens.mutedText }]}>
                  No bodyweight entries yet.
                </Text>
              ) : (
                <LineChart
                  data={bodyweightData}
                  color={tokens.accent}
                  dataPointsColor={tokens.ink}
                  thickness={2.5}
                  yAxisThickness={0}
                  xAxisThickness={0}
                  hideRules
                  xAxisLabelTextStyle={{ color: tokens.mutedText, fontSize: 10 }}
                  yAxisTextStyle={{ color: tokens.mutedText, fontSize: 11 }}
                />
              )}
            </View>

            <View style={[styles.card, { backgroundColor: tokens.surface }]}>
              <Text style={[styles.cardTitle, { color: tokens.ink }]}>
                Daily Calories vs Target ({targets.targetCalories} kcal)
              </Text>
              <BarChart
                data={calorieData}
                barWidth={22}
                barBorderRadius={8}
                yAxisThickness={0}
                xAxisThickness={0}
                hideRules
                showReferenceLine1
                referenceLine1Position={targets.targetCalories}
                referenceLine1Config={{
                  color: tokens.ink,
                  dashWidth: 4,
                  dashGap: 4,
                }}
                xAxisLabelTextStyle={{ color: tokens.mutedText, fontSize: 11 }}
                yAxisTextStyle={{ color: tokens.mutedText, fontSize: 11 }}
              />
            </View>

            <View style={[styles.card, { backgroundColor: tokens.surface }]}>
              <Text style={[styles.cardTitle, { color: tokens.ink }]}>
                Daily Protein vs Target ({targets.proteinTargetG} g)
              </Text>
              <BarChart
                data={proteinData}
                barWidth={22}
                barBorderRadius={8}
                yAxisThickness={0}
                xAxisThickness={0}
                hideRules
                showReferenceLine1
                referenceLine1Position={targets.proteinTargetG}
                referenceLine1Config={{
                  color: tokens.ink,
                  dashWidth: 4,
                  dashGap: 4,
                }}
                xAxisLabelTextStyle={{ color: tokens.mutedText, fontSize: 11 }}
                yAxisTextStyle={{ color: tokens.mutedText, fontSize: 11 }}
              />
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 110,
    gap: spacing.md,
  },
  heading: {
    fontFamily: fonts.bold,
    fontSize: 28,
    letterSpacing: -0.5,
  },
  card: {
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 16,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  pillBtn: {
    borderRadius: radii.pill,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: 13,
  },
});
