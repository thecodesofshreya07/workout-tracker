import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Bell, History, LogOut, Target, User as UserIcon } from 'lucide-react-native';
import { reschedulePlanNotifications } from '../../lib/notifications';
import { supabase } from '../../lib/supabase';
import {
  ACTIVITY_LABELS,
  ActivityLevel,
  calculateTargets,
  Goal,
  Sex,
} from '../../lib/targets';
import { useAuth } from '../../providers/AuthProvider';
import { fonts, radii, spacing, useThemeTokens } from '../../theme/tokens';

interface ProfileRow {
  user_id: string;
  age: number;
  sex: Sex;
  height_cm: number;
  weight_kg: number;
  activity_level: ActivityLevel;
  goal: Goal;
  calorie_deficit: number;
  protein_target_g: number;
  notification_time: string;
}

const ACTIVITY_OPTIONS: ActivityLevel[] = [
  'sedentary',
  'light',
  'moderate',
  'active',
  'very_active',
];

interface SessionHistoryRow {
  id: string;
  date: string;
  duration_seconds: number | null;
  calories_burnt_est: number | null;
  plan_days: { workout_name: string } | null;
  session_sets: { id: string }[];
}

function formatDurationShort(totalSeconds: number | null): string {
  if (!totalSeconds || totalSeconds <= 0) return '0m';
  const mins = Math.round(totalSeconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export default function SettingsScreen() {
  const tokens = useThemeTokens();
  const { user, signOut } = useAuth();

  const { data: history, isLoading: historyLoading } = useQuery({
    queryKey: ['workout_history', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('workout_sessions')
        .select('id, date, duration_seconds, calories_burnt_est, plan_days(workout_name), session_sets(id)')
        .eq('user_id', user!.id)
        .not('ended_at', 'is', null)
        .order('started_at', { ascending: false })
        .limit(10);
      if (error) throw error;
      return (data ?? []) as unknown as SessionHistoryRow[];
    },
  });
  const queryClient = useQueryClient();

  const [age, setAge] = useState('25');
  const [sex, setSex] = useState<Sex>('male');
  const [heightCm, setHeightCm] = useState('175');
  const [weightKg, setWeightKg] = useState('75');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>('moderate');
  const [goal, setGoal] = useState<Goal>('weight_loss');
  const [calorieDeficit, setCalorieDeficit] = useState('500');
  const [proteinTargetG, setProteinTargetG] = useState('120');
  const [proteinEdited, setProteinEdited] = useState(false);
  const [notificationTime, setNotificationTime] = useState('08:00');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const { data: profile, isLoading } = useQuery({
    queryKey: ['profile', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', user!.id)
        .maybeSingle();
      if (error) throw error;
      return data as ProfileRow | null;
    },
  });

  useEffect(() => {
    if (!profile) return;
    setAge(String(profile.age));
    setSex(profile.sex);
    setHeightCm(String(profile.height_cm));
    setWeightKg(String(profile.weight_kg));
    setActivityLevel(profile.activity_level);
    setGoal(profile.goal);
    setCalorieDeficit(String(profile.calorie_deficit));
    setProteinTargetG(String(profile.protein_target_g));
    setNotificationTime(profile.notification_time || '08:00');
    const expectedDefault = Math.round(
      profile.weight_kg * (profile.goal === 'weight_loss' ? 2.0 : 1.6)
    );
    setProteinEdited(profile.protein_target_g !== expectedDefault);
  }, [profile]);

  const parsedWeight = Number(weightKg) || 0;
  const targets = useMemo(() => {
    return calculateTargets({
      age: Number(age) || 25,
      sex,
      heightCm: Number(heightCm) || 175,
      weightKg: parsedWeight || 75,
      activityLevel,
      goal,
      calorieDeficit: Number(calorieDeficit) || 0,
    });
  }, [age, sex, heightCm, parsedWeight, activityLevel, goal, calorieDeficit]);

  useEffect(() => {
    if (!proteinEdited && parsedWeight > 0) {
      setProteinTargetG(String(targets.defaultProteinG));
    }
  }, [parsedWeight, targets.defaultProteinG, proteinEdited]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error('Not signed in');
      const payload = {
        user_id: user.id,
        age: Math.max(10, Math.min(110, Math.round(Number(age) || 25))),
        sex,
        height_cm: Math.max(100, Math.round((Number(heightCm) || 175) * 10) / 10),
        weight_kg: Math.max(30, Math.round((Number(weightKg) || 75) * 10) / 10),
        activity_level: activityLevel,
        goal,
        calorie_deficit: Math.max(0, Math.round(Number(calorieDeficit) || 0)),
        protein_target_g: Math.max(0, Math.round(Number(proteinTargetG) || targets.defaultProteinG)),
        notification_time: notificationTime.trim() || '08:00',
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from('profiles')
        .upsert(payload, { onConflict: 'user_id' });
      if (error) throw error;

      const { data: days } = await supabase
        .from('plan_days')
        .select('day_of_week, workout_name, is_rest_day')
        .eq('user_id', user.id);
      if (days) {
        await reschedulePlanNotifications(days, payload.notification_time);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profile', user?.id] });
      setStatusMessage('Profile and targets saved.');
    },
    onError: (err: Error) => {
      setStatusMessage(err.message);
    },
  });

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.centered, { backgroundColor: tokens.background }]}>
        <ActivityIndicator size="large" color={tokens.accent} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: tokens.background }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.heading, { color: tokens.ink }]}>Settings</Text>
        <Text style={[styles.subheading, { color: tokens.mutedText }]}>
          {user?.email ?? ''}
        </Text>

        {/* Targets Summary Card */}
        <View style={[styles.card, { backgroundColor: tokens.surface }]}>
          <View style={styles.cardHeader}>
            <View style={[styles.iconBadge, { backgroundColor: tokens.accentSoft }]}>
              <Target size={18} color={tokens.accent} />
            </View>
            <Text style={[styles.cardTitle, { color: tokens.ink }]}>Daily Targets</Text>
          </View>

          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={[styles.statLabel, { color: tokens.mutedText }]}>
                Maintenance
              </Text>
              <Text style={[styles.statValue, { color: tokens.ink }]}>
                {targets.maintenanceCalories} kcal
              </Text>
            </View>
            <View style={styles.statBox}>
              <Text style={[styles.statLabel, { color: tokens.mutedText }]}>
                Daily Target
              </Text>
              <Text style={[styles.statValue, { color: tokens.accent }]}>
                {targets.targetCalories} kcal
              </Text>
            </View>
            <View style={styles.statBox}>
              <Text style={[styles.statLabel, { color: tokens.mutedText }]}>
                Protein
              </Text>
              <Text style={[styles.statValue, { color: tokens.ink }]}>
                {proteinTargetG || targets.defaultProteinG} g
              </Text>
            </View>
          </View>

          {targets.isBelowFloor ? (
            <View style={[styles.warningBox, { backgroundColor: tokens.warningSoft }]}>
              <AlertTriangle size={18} color={tokens.warning} />
              <Text style={[styles.warningText, { color: tokens.warning }]}>
                Target is below the {targets.floorCalories} kcal floor. Consider a smaller deficit.
              </Text>
            </View>
          ) : null}
        </View>

        {/* Profile Form Card */}
        <View style={[styles.card, { backgroundColor: tokens.surface }]}>
          <View style={styles.cardHeader}>
            <View style={[styles.iconBadge, { backgroundColor: tokens.accentSoft }]}>
              <UserIcon size={18} color={tokens.accent} />
            </View>
            <Text style={[styles.cardTitle, { color: tokens.ink }]}>
              Body & Goal
            </Text>
          </View>

          <View style={styles.row}>
            <View style={styles.halfField}>
              <Text style={[styles.label, { color: tokens.mutedText }]}>Age</Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: tokens.surfaceElevated,
                    borderColor: tokens.border,
                    color: tokens.ink,
                  },
                ]}
                value={age}
                onChangeText={setAge}
                keyboardType="numeric"
              />
            </View>
            <View style={styles.halfField}>
              <Text style={[styles.label, { color: tokens.mutedText }]}>Sex</Text>
              <View style={styles.pillGroup}>
                {(['male', 'female'] as Sex[]).map((option) => {
                  const selected = sex === option;
                  return (
                    <Pressable
                      key={option}
                      onPress={() => setSex(option)}
                      style={[
                        styles.smallPill,
                        {
                          backgroundColor: selected
                            ? tokens.ink
                            : tokens.surfaceElevated,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.smallPillText,
                          {
                            color: selected ? tokens.surface : tokens.mutedText,
                          },
                        ]}
                      >
                        {option === 'male' ? 'Male' : 'Female'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          <View style={styles.row}>
            <View style={styles.halfField}>
              <Text style={[styles.label, { color: tokens.mutedText }]}>
                Height (cm)
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: tokens.surfaceElevated,
                    borderColor: tokens.border,
                    color: tokens.ink,
                  },
                ]}
                value={heightCm}
                onChangeText={setHeightCm}
                keyboardType="numeric"
              />
            </View>
            <View style={styles.halfField}>
              <Text style={[styles.label, { color: tokens.mutedText }]}>
                Weight (kg)
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: tokens.surfaceElevated,
                    borderColor: tokens.border,
                    color: tokens.ink,
                  },
                ]}
                value={weightKg}
                onChangeText={setWeightKg}
                keyboardType="decimal-pad"
              />
            </View>
          </View>

          <Text style={[styles.label, { color: tokens.mutedText }]}>
            Activity Level
          </Text>
          <View style={styles.optionList}>
            {ACTIVITY_OPTIONS.map((level) => {
              const selected = activityLevel === level;
              return (
                <Pressable
                  key={level}
                  onPress={() => setActivityLevel(level)}
                  style={[
                    styles.optionItem,
                    {
                      backgroundColor: selected
                        ? tokens.accentSoft
                        : tokens.surfaceElevated,
                      borderColor: selected ? tokens.accent : tokens.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.optionText,
                      { color: selected ? tokens.ink : tokens.mutedText },
                    ]}
                  >
                    {ACTIVITY_LABELS[level]}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, { color: tokens.mutedText }]}>Goal</Text>
          <View style={styles.pillGroup}>
            {(
              [
                { key: 'weight_loss', label: 'Weight Loss' },
                { key: 'maintenance', label: 'Maintenance' },
              ] as { key: Goal; label: string }[]
            ).map((item) => {
              const selected = goal === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setGoal(item.key)}
                  style={[
                    styles.smallPill,
                    {
                      backgroundColor: selected
                        ? tokens.ink
                        : tokens.surfaceElevated,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.smallPillText,
                      { color: selected ? tokens.surface : tokens.mutedText },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.row}>
            {goal === 'weight_loss' ? (
              <View style={styles.halfField}>
                <Text style={[styles.label, { color: tokens.mutedText }]}>
                  Calorie Deficit
                </Text>
                <TextInput
                  style={[
                    styles.input,
                    {
                      backgroundColor: tokens.surfaceElevated,
                      borderColor: tokens.border,
                      color: tokens.ink,
                    },
                  ]}
                  value={calorieDeficit}
                  onChangeText={setCalorieDeficit}
                  keyboardType="numeric"
                />
              </View>
            ) : null}

            <View style={styles.halfField}>
              <Text style={[styles.label, { color: tokens.mutedText }]}>
                Protein Target (g)
              </Text>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: tokens.surfaceElevated,
                    borderColor: tokens.border,
                    color: tokens.ink,
                  },
                ]}
                value={proteinTargetG}
                onChangeText={(val) => {
                  setProteinEdited(true);
                  setProteinTargetG(val);
                }}
                keyboardType="numeric"
              />
            </View>
          </View>

          <View style={styles.cardHeader}>
            <Bell size={16} color={tokens.accent} />
            <Text style={[styles.label, { color: tokens.mutedText, marginTop: 0, marginBottom: 0 }]}>
              Daily Workout Reminder (24h HH:MM)
            </Text>
          </View>
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: tokens.surfaceElevated,
                borderColor: tokens.border,
                color: tokens.ink,
              },
            ]}
            value={notificationTime}
            onChangeText={setNotificationTime}
            placeholder="08:00"
            placeholderTextColor={tokens.mutedText}
          />

          {statusMessage ? (
            <Text style={[styles.statusText, { color: tokens.accent }]}>
              {statusMessage}
            </Text>
          ) : null}

          <Pressable
            style={[
              styles.primaryButton,
              { backgroundColor: tokens.primaryButton },
              saveMutation.isPending && { opacity: 0.7 },
            ]}
            onPress={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
          >
            {saveMutation.isPending ? (
              <ActivityIndicator color={tokens.primaryButtonText} />
            ) : (
              <Text
                style={[
                  styles.primaryButtonText,
                  { color: tokens.primaryButtonText },
                ]}
              >
                Save Profile & Targets
              </Text>
            )}
          </Pressable>
        </View>

        <Pressable
          style={[
            styles.secondaryButton,
            { backgroundColor: tokens.secondaryButton },
          ]}
          onPress={signOut}
        >
          <LogOut size={16} color={tokens.secondaryButtonText} />
          <Text
            style={[
              styles.secondaryButtonText,
              { color: tokens.secondaryButtonText },
            ]}
          >
            Sign Out
          </Text>
        </Pressable>
      <View style={[styles.card, { backgroundColor: tokens.surface }]}>
        <View style={styles.cardHeader}>
          <View style={[styles.iconBadge, { backgroundColor: tokens.accentSoft }]}>
            <History size={18} color={tokens.accent} />
          </View>
          <Text style={[styles.cardTitle, { color: tokens.ink }]}>
            Recent Sessions
          </Text>
        </View>

        {historyLoading ? (
          <ActivityIndicator color={tokens.accent} />
        ) : !history || history.length === 0 ? (
          <Text style={{ fontSize: 13, fontFamily: fonts.regular, color: tokens.mutedText }}>
            No completed workouts yet.
          </Text>
        ) : (
          history.map((item) => (
            <View
              key={item.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                padding: spacing.sm,
                borderRadius: radii.md,
                backgroundColor: tokens.surfaceElevated,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontFamily: fonts.semiBold, color: tokens.ink }}>
                  {item.plan_days?.workout_name || 'Workout'}
                </Text>
                <Text style={{ fontSize: 12, fontFamily: fonts.regular, color: tokens.mutedText }}>
                  {item.date} · {item.session_sets?.length ?? 0} sets
                  {item.calories_burnt_est != null
                    ? ` · ~${Math.round(item.calories_burnt_est)} kcal est.`
                    : ''}
                </Text>
              </View>
              <Text style={{ fontSize: 13, fontFamily: fonts.semiBold, color: tokens.accent }}>
                {formatDurationShort(item.duration_seconds)}
              </Text>
            </View>
          ))
        )}
      </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  subheading: {
    fontFamily: fonts.regular,
    fontSize: 13,
    marginBottom: spacing.xs,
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
    marginBottom: spacing.xs,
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
    fontSize: 17,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  statBox: {
    flex: 1,
  },
  statLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  statValue: {
    fontFamily: fonts.bold,
    fontSize: 16,
    marginTop: 2,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radii.sm,
    padding: spacing.sm,
    marginTop: spacing.xs,
  },
  warningText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 17,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  halfField: {
    flex: 1,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 13,
    marginBottom: 4,
    marginTop: spacing.xs,
  },
  input: {
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  pillGroup: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: 2,
  },
  smallPill: {
    flex: 1,
    borderRadius: radii.pill,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
  },
  optionList: {
    gap: spacing.xs,
  },
  optionItem: {
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
  },
  optionText: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  statusText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: spacing.xs,
  },
  primaryButton: {
    borderRadius: radii.pill,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  primaryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
  },
  secondaryButton: {
    flexDirection: 'row',
    borderRadius: radii.pill,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  secondaryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
});
