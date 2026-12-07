import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Dumbbell, Plus, Trash2 } from 'lucide-react-native';
import { reschedulePlanNotifications } from '../../lib/notifications';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { fonts, radii, spacing, useThemeTokens } from '../../theme/tokens';

const DAYS_ORDER = [
  { dayOfWeek: 1, short: 'Mon', full: 'Monday' },
  { dayOfWeek: 2, short: 'Tue', full: 'Tuesday' },
  { dayOfWeek: 3, short: 'Wed', full: 'Wednesday' },
  { dayOfWeek: 4, short: 'Thu', full: 'Thursday' },
  { dayOfWeek: 5, short: 'Fri', full: 'Friday' },
  { dayOfWeek: 6, short: 'Sat', full: 'Saturday' },
  { dayOfWeek: 0, short: 'Sun', full: 'Sunday' },
];

interface PlanExercise {
  id?: string;
  name: string;
  target_sets: number;
  target_reps: number;
  sort_order: number;
}

interface PlanDayRow {
  id: string;
  day_of_week: number;
  workout_name: string;
  is_rest_day: boolean;
  plan_exercises: PlanExercise[];
}

export default function PlanScreen() {
  const tokens = useThemeTokens();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const todayDow = new Date().getDay();
  const [selectedDay, setSelectedDay] = useState<number>(todayDow);
  const [workoutName, setWorkoutName] = useState('');
  const [isRestDay, setIsRestDay] = useState(false);
  const [exercises, setExercises] = useState<PlanExercise[]>([]);
  const [newExName, setNewExName] = useState('');
  const [newExSets, setNewExSets] = useState('3');
  const [newExReps, setNewExReps] = useState('10');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const { data: planDays, isLoading } = useQuery({
    queryKey: ['plan_days', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('plan_days')
        .select('id, day_of_week, workout_name, is_rest_day, plan_exercises(id, name, target_sets, target_reps, sort_order)')
        .eq('user_id', user!.id);
      if (error) throw error;
      return (data ?? []) as PlanDayRow[];
    },
  });

  useEffect(() => {
    const current = planDays?.find((d) => d.day_of_week === selectedDay);
    if (current) {
      setWorkoutName(current.workout_name);
      setIsRestDay(current.is_rest_day);
      const sorted = [...(current.plan_exercises ?? [])].sort(
        (a, b) => a.sort_order - b.sort_order
      );
      setExercises(sorted);
    } else {
      setWorkoutName('');
      setIsRestDay(false);
      setExercises([]);
    }
    setStatusMessage(null);
  }, [selectedDay, planDays]);

  const handleAddExercise = () => {
    const trimmed = newExName.trim();
    if (!trimmed) return;
    const sets = Math.max(1, parseInt(newExSets, 10) || 3);
    const reps = Math.max(1, parseInt(newExReps, 10) || 10);
    setExercises((prev) => [
      ...prev,
      {
        name: trimmed,
        target_sets: sets,
        target_reps: reps,
        sort_order: prev.length,
      },
    ]);
    setNewExName('');
    setNewExSets('3');
    setNewExReps('10');
  };

  const handleRemoveExercise = (index: number) => {
    setExercises((prev) =>
      prev
        .filter((_, idx) => idx !== index)
        .map((ex, idx) => ({ ...ex, sort_order: idx }))
    );
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error('Not signed in');
      const trimmedName = isRestDay
        ? workoutName.trim() || 'Rest Day'
        : workoutName.trim() || 'Workout';

      const { data: upsertedDay, error: dayError } = await supabase
        .from('plan_days')
        .upsert(
          {
            user_id: user.id,
            day_of_week: selectedDay,
            workout_name: trimmedName,
            is_rest_day: isRestDay,
          },
          { onConflict: 'user_id,day_of_week' }
        )
        .select('id')
        .single();

      if (dayError) throw dayError;
      const planDayId = upsertedDay.id as string;

      const { error: delError } = await supabase
        .from('plan_exercises')
        .delete()
        .eq('plan_day_id', planDayId);
      if (delError) throw delError;

      if (!isRestDay && exercises.length > 0) {
        const rows = exercises.map((ex, idx) => ({
          plan_day_id: planDayId,
          name: ex.name,
          target_sets: ex.target_sets,
          target_reps: ex.target_reps,
          sort_order: idx,
        }));
        const { error: insError } = await supabase
          .from('plan_exercises')
          .insert(rows);
        if (insError) throw insError;
      }

      const [{ data: allDays }, { data: prof }] = await Promise.all([
        supabase
          .from('plan_days')
          .select('day_of_week, workout_name, is_rest_day')
          .eq('user_id', user.id),
        supabase
          .from('profiles')
          .select('notification_time')
          .eq('user_id', user.id)
          .maybeSingle(),
      ]);

      if (allDays) {
        await reschedulePlanNotifications(
          allDays,
          prof?.notification_time ?? '08:00'
        );
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['plan_days', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['today_plan', user?.id] });
      setStatusMessage('Day plan saved.');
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

  const selectedDayInfo = DAYS_ORDER.find((d) => d.dayOfWeek === selectedDay);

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
        <Text style={[styles.heading, { color: tokens.ink }]}>Weekly Plan</Text>
        <Text style={[styles.subheading, { color: tokens.mutedText }]}>
          Repeats weekly until edited.
        </Text>

        {/* Day Selector Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dayStrip}
        >
          {DAYS_ORDER.map((day) => {
            const active = day.dayOfWeek === selectedDay;
            const saved = planDays?.find((d) => d.day_of_week === day.dayOfWeek);
            return (
              <Pressable
                key={day.dayOfWeek}
                onPress={() => setSelectedDay(day.dayOfWeek)}
                style={[
                  styles.dayPill,
                  {
                    backgroundColor: active ? tokens.ink : tokens.surface,
                    borderColor: saved ? tokens.accent : tokens.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dayPillText,
                    { color: active ? tokens.surface : tokens.ink },
                  ]}
                >
                  {day.short}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Day Config Card */}
        <View style={[styles.card, { backgroundColor: tokens.surface }]}>
          <View style={styles.cardHeader}>
            <View style={[styles.iconBadge, { backgroundColor: tokens.accentSoft }]}>
              <Calendar size={18} color={tokens.accent} />
            </View>
            <Text style={[styles.cardTitle, { color: tokens.ink }]}>
              {selectedDayInfo?.full}
            </Text>
          </View>

          <View style={styles.switchRow}>
            <Text style={[styles.label, { color: tokens.ink }]}>Rest Day</Text>
            <Switch
              value={isRestDay}
              onValueChange={setIsRestDay}
              trackColor={{ false: tokens.border, true: tokens.accent }}
              thumbColor="#FFFFFF"
            />
          </View>

          <Text style={[styles.label, { color: tokens.mutedText }]}>
            Workout Name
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
            value={workoutName}
            onChangeText={setWorkoutName}
            placeholder={isRestDay ? 'Rest Day' : 'e.g. Push Day, Upper Body'}
            placeholderTextColor={tokens.mutedText}
          />
        </View>

        {/* Exercises Card */}
        {!isRestDay ? (
          <View style={[styles.card, { backgroundColor: tokens.surface }]}>
            <View style={styles.cardHeader}>
              <View style={[styles.iconBadge, { backgroundColor: tokens.accentSoft }]}>
                <Dumbbell size={18} color={tokens.accent} />
              </View>
              <Text style={[styles.cardTitle, { color: tokens.ink }]}>
                Exercises ({exercises.length})
              </Text>
            </View>

            {exercises.length === 0 ? (
              <Text style={[styles.emptyText, { color: tokens.mutedText }]}>
                No exercises added for this day yet.
              </Text>
            ) : (
              exercises.map((ex, idx) => (
                <View
                  key={`${ex.name}-${idx}`}
                  style={[
                    styles.exerciseRow,
                    { backgroundColor: tokens.surfaceElevated },
                  ]}
                >
                  <View style={styles.exerciseInfo}>
                    <Text style={[styles.exerciseName, { color: tokens.ink }]}>
                      {ex.name}
                    </Text>
                    <Text style={[styles.exerciseMeta, { color: tokens.mutedText }]}>
                      {ex.target_sets} sets x {ex.target_reps} reps
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => handleRemoveExercise(idx)}
                    style={[
                      styles.circleAction,
                      { backgroundColor: tokens.dangerSoft },
                    ]}
                    accessibilityLabel="Remove exercise"
                  >
                    <Trash2 size={16} color={tokens.danger} />
                  </Pressable>
                </View>
              ))
            )}

            <View style={styles.addForm}>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: tokens.surfaceElevated,
                    borderColor: tokens.border,
                    color: tokens.ink,
                  },
                ]}
                value={newExName}
                onChangeText={setNewExName}
                placeholder="Exercise name (e.g. Bench Press)"
                placeholderTextColor={tokens.mutedText}
              />
              <View style={styles.row}>
                <View style={styles.halfField}>
                  <Text style={[styles.label, { color: tokens.mutedText }]}>
                    Target Sets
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
                    value={newExSets}
                    onChangeText={setNewExSets}
                    keyboardType="numeric"
                  />
                </View>
                <View style={styles.halfField}>
                  <Text style={[styles.label, { color: tokens.mutedText }]}>
                    Target Reps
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
                    value={newExReps}
                    onChangeText={setNewExReps}
                    keyboardType="numeric"
                  />
                </View>
              </View>
              <Pressable
                style={[
                  styles.secondaryButton,
                  { backgroundColor: tokens.secondaryButton },
                ]}
                onPress={handleAddExercise}
              >
                <Plus size={16} color={tokens.secondaryButtonText} />
                <Text
                  style={[
                    styles.secondaryButtonText,
                    { color: tokens.secondaryButtonText },
                  ]}
                >
                  Add Exercise
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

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
              Save {selectedDayInfo?.short} Plan
            </Text>
          )}
        </Pressable>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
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
  },
  dayStrip: {
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  dayPill: {
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  dayPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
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
    fontSize: 17,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  input: {
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  exerciseInfo: {
    flex: 1,
    gap: 2,
  },
  exerciseName: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
  },
  exerciseMeta: {
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  circleAction: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addForm: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  halfField: {
    flex: 1,
    gap: 4,
  },
  secondaryButton: {
    flexDirection: 'row',
    borderRadius: radii.pill,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  secondaryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
  statusText: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  primaryButton: {
    borderRadius: radii.pill,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
  },
});
