import { useCallback, useEffect, useState } from 'react';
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
import { router, useFocusEffect } from 'expo-router';
import {
  Check,
  ChevronUp,
  Clock,
  Dumbbell,
  History,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Trash2,
  X,
} from 'lucide-react-native';
import {
  cancelNotificationById,
  scheduleRestNotification,
  sendRestCompleteNow,
} from '../../lib/notifications';
import {
  DEFAULT_MET_TABLE,
  estimateCaloriesBurnt,
  loadMetTable,
  MetEntry,
} from '../../lib/met';
import { getCache, setCache } from '../../lib/offlineDb';
import {
  loadDaySection,
  RoutineSectionKind,
  saveDaySection,
  SectionExercise,
} from '../../lib/routineSections';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { useWorkoutStore } from '../../stores/workoutStore';
import { fonts, radii, spacing, useThemeTokens } from '../../theme/tokens';

interface PlanExercise {
  id: string;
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

interface SessionHistoryRow {
  id: string;
  date: string;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  calories_burnt_est: number | null;
  plan_days: { workout_name: string } | null;
  session_sets: Array<{ id: string }>;
}

function formatDuration(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDurationShort(totalSeconds: number | null): string {
  if (!totalSeconds || totalSeconds <= 0) return '0m';
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function parseTimeToday(hhmm: string): Date | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  const d = new Date();
  d.setHours(hours, minutes, 0, 0);
  return d;
}

export default function TodayScreen() {
  const tokens = useThemeTokens();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const {
    activeSessionId,
    startedAt,
    setsByExercise,
    startWorkout,
    addSet,
    removeLastSet,
    resetWorkout,
  } = useWorkoutStore();

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [restSecondsLeft, setRestSecondsLeft] = useState(0);
  const [restDuration, setRestDuration] = useState(60);
  const [restNotifId, setRestNotifId] = useState<string | null>(null);
  const [repsInputs, setRepsInputs] = useState<Record<string, string>>({});
  const [showManual, setShowManual] = useState(false);
  const [manualStart, setManualStart] = useState('07:00');
  const [manualEnd, setManualEnd] = useState('07:45');
  const [metTable, setMetTable] = useState<MetEntry[]>(DEFAULT_MET_TABLE);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [sectionExercises, setSectionExercises] = useState<
    Record<RoutineSectionKind, SectionExercise[]>
  >({ warmup: [], cooldown: [] });
  const [sectionSets, setSectionSets] = useState<
    Record<RoutineSectionKind, Record<string, number[]>>
  >({ warmup: {}, cooldown: {} });
  const [sectionRepsInputs, setSectionRepsInputs] = useState<
    Record<RoutineSectionKind, Record<string, string>>
  >({ warmup: {}, cooldown: {} });
  const [showAddSection, setShowAddSection] = useState<
    Record<RoutineSectionKind, boolean>
  >({ warmup: false, cooldown: false });
  const [newSectionName, setNewSectionName] = useState<
    Record<RoutineSectionKind, string>
  >({ warmup: '', cooldown: '' });
  const [newSectionReps, setNewSectionReps] = useState<
    Record<RoutineSectionKind, string>
  >({ warmup: '10', cooldown: '10' });
  const [newSectionUnit, setNewSectionUnit] = useState<
    Record<RoutineSectionKind, 'reps' | 'seconds'>
  >({ warmup: 'reps', cooldown: 'reps' });

  const todayDow = new Date().getDay();
  const todayDateStr = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    loadMetTable().then(setMetTable);
    setSectionExercises({
      warmup: loadDaySection('warmup', todayDow),
      cooldown: loadDaySection('cooldown', todayDow),
    });
  }, [todayDow]);

  useFocusEffect(
    useCallback(() => {
      setSectionExercises({
        warmup: loadDaySection('warmup', todayDow),
        cooldown: loadDaySection('cooldown', todayDow),
      });
    }, [todayDow])
  );

  const addSectionExercise = (kind: RoutineSectionKind) => {
    const trimmed = newSectionName[kind].trim();
    if (!trimmed) return;
    const targetReps = Math.max(1, parseInt(newSectionReps[kind], 10) || 10);
    const unit = newSectionUnit[kind];
    const next = [
      ...sectionExercises[kind],
      { id: `${Date.now()}`, name: trimmed, targetReps, unit },
    ];
    setSectionExercises((prev) => ({ ...prev, [kind]: next }));
    saveDaySection(kind, todayDow, next);
    setNewSectionName((prev) => ({ ...prev, [kind]: '' }));
    setNewSectionReps((prev) => ({ ...prev, [kind]: '10' }));
    setShowAddSection((prev) => ({ ...prev, [kind]: false }));
  };

  const removeSectionExercise = (
    kind: RoutineSectionKind,
    id: string,
    name: string
  ) => {
    const next = sectionExercises[kind].filter((ex) => ex.id !== id);
    setSectionExercises((prev) => ({ ...prev, [kind]: next }));
    saveDaySection(kind, todayDow, next);
    setSectionSets((prev) => {
      const copy = { ...prev[kind] };
      delete copy[name];
      return { ...prev, [kind]: copy };
    });
  };

  const addSectionSet = (kind: RoutineSectionKind, name: string, reps: number) => {
    setSectionSets((prev) => ({
      ...prev,
      [kind]: {
        ...prev[kind],
        [name]: [...(prev[kind][name] ?? []), reps],
      },
    }));
  };

  const removeLastSectionSet = (kind: RoutineSectionKind, name: string) => {
    setSectionSets((prev) => {
      const current = prev[kind][name] ?? [];
      if (current.length === 0) return prev;
      return {
        ...prev,
        [kind]: { ...prev[kind], [name]: current.slice(0, -1) },
      };
    });
  };

  const renderRoutineSection = (kind: RoutineSectionKind) => {
    const title = kind === 'warmup' ? 'Warm Up' : 'Cool Down';
    const exercises = sectionExercises[kind];
    const setsMap = sectionSets[kind];
    const repsMap = sectionRepsInputs[kind];
    const isAdding = showAddSection[kind];

    return (
      <View style={[styles.card, { backgroundColor: tokens.surface }]}>
        <View style={styles.cardHeader}>
          <View style={[styles.iconBadge, { backgroundColor: tokens.accentSoft }]}>
            <RotateCcw size={18} color={tokens.accent} />
          </View>
          <Text style={[styles.cardTitle, { color: tokens.ink, flex: 1 }]}>
            {title}
          </Text>
          <Pressable
            onPress={() =>
              setShowAddSection((prev) => ({ ...prev, [kind]: !prev[kind] }))
            }
            style={[styles.circleAction, { backgroundColor: tokens.surfaceElevated }]}
          >
            {isAdding ? (
              <X size={16} color={tokens.ink} />
            ) : (
              <Plus size={16} color={tokens.accent} />
            )}
          </Pressable>
        </View>

        {isAdding && (
          <View style={{ gap: spacing.xs, marginBottom: spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <TextInput
                style={[
                  styles.input,
                  {
                    flex: 2,
                    backgroundColor: tokens.surfaceElevated,
                    color: tokens.ink,
                    borderColor: tokens.border,
                  },
                ]}
                placeholder="Exercise name"
                placeholderTextColor={tokens.mutedText}
                value={newSectionName[kind]}
                onChangeText={(t) =>
                  setNewSectionName((prev) => ({ ...prev, [kind]: t }))
                }
              />
              <TextInput
                style={[
                  styles.input,
                  {
                    flex: 1,
                    backgroundColor: tokens.surfaceElevated,
                    color: tokens.ink,
                    borderColor: tokens.border,
                  },
                ]}
                placeholder={newSectionUnit[kind] === 'seconds' ? 'Seconds' : 'Reps'}
                placeholderTextColor={tokens.mutedText}
                keyboardType="numeric"
                value={newSectionReps[kind]}
                onChangeText={(t) =>
                  setNewSectionReps((prev) => ({ ...prev, [kind]: t }))
                }
              />
            </View>
            <View style={{ flexDirection: 'row', gap: spacing.xs }}>
              {(['reps', 'seconds'] as const).map((u) => {
                const active = newSectionUnit[kind] === u;
                return (
                  <Pressable
                    key={u}
                    onPress={() =>
                      setNewSectionUnit((prev) => ({ ...prev, [kind]: u }))
                    }
                    style={{
                      flex: 1,
                      paddingVertical: 6,
                      borderRadius: radii.sm,
                      alignItems: 'center',
                      backgroundColor: active
                        ? tokens.accentSoft
                        : tokens.surfaceElevated,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontFamily: fonts.medium,
                        color: active ? tokens.accent : tokens.mutedText,
                      }}
                    >
                      {u === 'seconds' ? 'Seconds' : 'Reps'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              style={[styles.primaryButton, { backgroundColor: tokens.primaryButton }]}
              onPress={() => addSectionExercise(kind)}
            >
              <Plus size={16} color={tokens.primaryButtonText} />
              <Text
                style={[
                  styles.primaryButtonText,
                  { color: tokens.primaryButtonText },
                ]}
              >
                Add {title} Exercise
              </Text>
            </Pressable>
          </View>
        )}

        {exercises.length === 0 ? (
          <Text style={[styles.cardBody, { color: tokens.mutedText }]}>
            No {title.toLowerCase()} exercises yet. Tap + or add in Plan.
          </Text>
        ) : (
          exercises.map((ex) => {
            const logged = setsMap[ex.name] ?? [];
            const repsVal = repsMap[ex.name] ?? String(ex.targetReps);
            const unitLabel = ex.unit === 'seconds' ? 'sec' : 'reps';

            return (
              <View
                key={ex.id}
                style={[
                  styles.exerciseBox,
                  { backgroundColor: tokens.surfaceElevated },
                ]}
              >
                <View style={styles.exerciseTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.exerciseName, { color: tokens.ink }]}>
                      {ex.name}
                    </Text>
                    <Text style={[styles.exerciseMeta, { color: tokens.mutedText }]}>
                      Target: {ex.targetReps} {unitLabel}
                    </Text>
                  </View>
                  {logged.length > 0 && (
                    <Pressable
                      onPress={() => removeLastSectionSet(kind, ex.name)}
                      style={[
                        styles.circleAction,
                        { backgroundColor: tokens.surface, marginRight: 6 },
                      ]}
                    >
                      <RotateCcw size={14} color={tokens.mutedText} />
                    </Pressable>
                  )}
                  <Pressable
                    onPress={() => removeSectionExercise(kind, ex.id, ex.name)}
                    style={[styles.circleAction, { backgroundColor: tokens.surface }]}
                  >
                    <Trash2 size={14} color={tokens.mutedText} />
                  </Pressable>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        flex: 1,
                        backgroundColor: tokens.surface,
                        color: tokens.ink,
                        borderColor: tokens.border,
                      },
                    ]}
                    placeholder={ex.unit === 'seconds' ? 'Seconds' : 'Reps'}
                    placeholderTextColor={tokens.mutedText}
                    keyboardType="numeric"
                    value={repsVal}
                    onChangeText={(t) =>
                      setSectionRepsInputs((prev) => ({
                        ...prev,
                        [kind]: { ...prev[kind], [ex.name]: t },
                      }))
                    }
                  />
                  <Pressable
                    onPress={() =>
                      addSectionSet(
                        kind,
                        ex.name,
                        Math.max(1, parseInt(repsVal, 10) || ex.targetReps)
                      )
                    }
                    style={[
                      styles.circleAction,
                      { backgroundColor: tokens.primaryButton },
                    ]}
                  >
                    <Plus size={16} color={tokens.primaryButtonText} />
                  </Pressable>
                </View>

                {logged.length > 0 && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                    {logged.map((reps, idx) => (
                      <View
                        key={`${ex.id}-${kind}-${idx}`}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 4,
                          borderRadius: radii.sm,
                          backgroundColor: tokens.surface,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 12,
                            fontFamily: fonts.medium,
                            color: tokens.ink,
                          }}
                        >
                          {reps} {unitLabel}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            );
          })
        )}
      </View>
    );
  };

  useEffect(() => {
    if (!startedAt) {
      setElapsedSeconds(0);
      return;
    }
    const update = () => {
      const diff = Math.max(
        0,
        Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000)
      );
      setElapsedSeconds(diff);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [startedAt]);

  useEffect(() => {
    if (restSecondsLeft <= 0) return;
    const timer = setInterval(() => {
      setRestSecondsLeft((prev) => {
        if (prev <= 1) {
          void cancelNotificationById(restNotifId);
          setRestNotifId(null);
          void sendRestCompleteNow();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [restSecondsLeft, restNotifId]);

  const startRestTimer = async (seconds: number) => {
    await cancelNotificationById(restNotifId);
    setRestDuration(seconds);
    setRestSecondsLeft(seconds);
    const id = await scheduleRestNotification(seconds);
    setRestNotifId(id);
  };

  const stopRestTimer = async () => {
    await cancelNotificationById(restNotifId);
    setRestNotifId(null);
    setRestSecondsLeft(0);
  };

  const { data: todayPlan, isLoading: planLoading } = useQuery({
    queryKey: ['today_plan', user?.id, todayDow],
    enabled: !!user?.id,
    queryFn: async () => {
      const cacheKey = `today_plan_${user!.id}_${todayDow}`;
      try {
        const { data, error } = await supabase
          .from('plan_days')
          .select('id, day_of_week, workout_name, is_rest_day, plan_exercises(id, name, target_sets, target_reps, sort_order)')
          .eq('user_id', user!.id)
          .eq('day_of_week', todayDow)
          .maybeSingle();
        if (error) throw error;
        if (!data) {
          setCache(cacheKey, null);
          return null;
        }
        const row = data as PlanDayRow;
        row.plan_exercises = [...(row.plan_exercises ?? [])].sort(
          (a, b) => a.sort_order - b.sort_order
        );
        setCache(cacheKey, row);
        return row;
      } catch {
        return getCache<PlanDayRow | null>(cacheKey);
      }
    },
  });

  const startMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id || !todayPlan) throw new Error('No plan for today');
      const nowIso = new Date().toISOString();
      const { data, error } = await supabase
        .from('workout_sessions')
        .insert({
          user_id: user.id,
          plan_day_id: todayPlan.id,
          date: todayDateStr,
          started_at: nowIso,
        })
        .select('id')
        .single();
      if (error) throw error;
      return { sessionId: data.id as string, startedAt: nowIso };
    },
    onSuccess: ({ sessionId, startedAt: startIso }) => {
      setStatusMessage(null);
      startWorkout({
        sessionId,
        planDayId: todayPlan?.id ?? null,
        workoutName: todayPlan?.workout_name || 'Workout',
        startedAt: startIso,
      });
    },
    onError: (err: Error) => setStatusMessage(err.message),
  });

  const finishMutation = useMutation({
    mutationFn: async () => {
      if (!activeSessionId || !startedAt) throw new Error('No active session');
      const endedAt = new Date().toISOString();
      const durationSeconds = Math.max(
        0,
        Math.floor((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000)
      );

      const { data: prof } = await supabase
        .from('profiles')
        .select('weight_kg')
        .eq('user_id', user!.id)
        .maybeSingle();
      const weightKg = Number(prof?.weight_kg) || 75;
      const metEntry =
        metTable.find((m) => m.key === 'weight_training') ?? metTable[0];
      const caloriesBurntEst = estimateCaloriesBurnt(
        metEntry.met,
        weightKg,
        durationSeconds
      );

      const { error: updError } = await supabase
        .from('workout_sessions')
        .update({
          ended_at: endedAt,
          duration_seconds: durationSeconds,
          met_value: metEntry.met,
          calories_burnt_est: caloriesBurntEst,
        })
        .eq('id', activeSessionId);
      if (updError) throw updError;

      const allSets = Object.entries(setsByExercise).flatMap(
        ([exerciseName, sets]) =>
          sets.map((s) => ({
            session_id: activeSessionId,
            exercise_name: exerciseName,
            set_number: s.setNumber,
            reps: s.reps,
            weight_kg: s.weightKg,
          }))
      );

      if (allSets.length > 0) {
        const { error: setsError } = await supabase
          .from('session_sets')
          .insert(allSets);
        if (setsError) throw setsError;
      }
    },
    onSuccess: () => {
      resetWorkout();
      setStatusMessage('Workout finished and saved. Check Recent Sessions in Settings.');
      queryClient.invalidateQueries({ queryKey: ['workout_history', user?.id] });
    },
    onError: (err: Error) => setStatusMessage(err.message),
  });

  const manualSaveMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error('Not signed in');
      const startDt = parseTimeToday(manualStart);
      const endDt = parseTimeToday(manualEnd);
      if (!startDt || !endDt) {
        throw new Error('Enter valid 24h times like 07:00 and 07:45.');
      }
      if (endDt.getTime() <= startDt.getTime()) {
        throw new Error('End time must be after start time.');
      }
      const durationSeconds = Math.floor(
        (endDt.getTime() - startDt.getTime()) / 1000
      );

      const { data: sessionData, error: insError } = await supabase
        .from('workout_sessions')
        .insert({
          user_id: user.id,
          plan_day_id: todayPlan?.id ?? null,
          date: todayDateStr,
          started_at: startDt.toISOString(),
          ended_at: endDt.toISOString(),
          duration_seconds: durationSeconds,
        })
        .select('id')
        .single();
      if (insError) throw insError;

      const allSets = Object.entries(setsByExercise).flatMap(
        ([exerciseName, sets]) =>
          sets.map((s) => ({
            session_id: sessionData.id as string,
            exercise_name: exerciseName,
            set_number: s.setNumber,
            reps: s.reps,
            weight_kg: s.weightKg,
          }))
      );
      if (allSets.length > 0) {
        const { error: setsError } = await supabase
          .from('session_sets')
          .insert(allSets);
        if (setsError) throw setsError;
      }
    },
    onSuccess: () => {
      setShowManual(false);
      resetWorkout();
      setStatusMessage('Manual workout session saved. Check Recent Sessions in Settings.');
      queryClient.invalidateQueries({ queryKey: ['workout_history', user?.id] });
    },
    onError: (err: Error) => setStatusMessage(err.message),
  });

  const totalSetsLogged = Object.values(setsByExercise).reduce(
    (sum, arr) => sum + arr.length,
    0
  );

  if (planLoading) {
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
          <Text style={[styles.heading, { color: tokens.ink }]}>Today</Text>

          {/* Active Timer Stat Chip Bar */}
          {activeSessionId ? (
            <View style={[styles.statBar, { backgroundColor: tokens.navBackground }]}>
              <View style={styles.statChip}>
                <Clock size={15} color={tokens.accent} />
                <Text style={styles.statChipText}>
                  {formatDuration(elapsedSeconds)}
                </Text>
              </View>
              <View style={styles.statChip}>
                <Dumbbell size={15} color={tokens.accent} />
                <Text style={styles.statChipText}>
                  {totalSetsLogged} {totalSetsLogged === 1 ? 'set' : 'sets'}
                </Text>
              </View>
            </View>
          ) : null}

          {/* Rest Timer Bar */}
          {activeSessionId ? (
            <View style={[styles.card, { backgroundColor: tokens.surface, paddingVertical: spacing.md }]}>
              <View style={{ gap: spacing.sm }}>
                <View style={styles.statChip}>
                  <Timer size={18} color={tokens.accent} />
                  <Text style={[styles.cardTitle, { color: tokens.ink }]}>
                    {restSecondsLeft > 0
                      ? `Rest: ${formatDuration(restSecondsLeft)}`
                      : 'Rest Timer'}
                  </Text>
                </View>
                <View style={[styles.restPresets, { flexWrap: 'wrap' }]}>
                  {[45, 60, 90].map((sec) => (
                    <Pressable
                      key={sec}
                      onPress={() => setRestDuration(sec)}
                      style={[
                        styles.presetPill,
                        {
                          backgroundColor:
                            restDuration === sec
                              ? tokens.accentSoft
                              : tokens.surfaceElevated,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetText,
                          {
                            color:
                              restDuration === sec
                                ? tokens.accent
                                : tokens.mutedText,
                          },
                        ]}
                      >
                        {sec}s
                      </Text>
                    </Pressable>
                  ))}
                  {restSecondsLeft > 0 ? (
                    <Pressable
                      onPress={stopRestTimer}
                      style={[
                        styles.presetPill,
                        { backgroundColor: tokens.dangerSoft },
                      ]}
                      accessibilityLabel="Stop rest timer"
                    >
                      <Text style={{ color: tokens.danger, fontSize: 12, fontWeight: '600' }}>Stop</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() => startRestTimer(restDuration)}
                      style={[
                        styles.presetPill,
                        { backgroundColor: tokens.accent },
                      ]}
                    >
                      <Text style={[styles.presetText, { color: '#FFFFFF' }]}>
                        Rest
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            </View>
          ) : null}

          {/* Today's Plan Card */}
          {activeSessionId ? renderRoutineSection('warmup') : null}

          {!todayPlan ? (
            <View style={[styles.card, { backgroundColor: tokens.surface }]}>
              <Text style={[styles.cardTitle, { color: tokens.ink }]}>
                No workout planned for today
              </Text>
              <Text style={[styles.cardBody, { color: tokens.mutedText }]}>
                Set up your weekly schedule in the Plan tab.
              </Text>
              <Pressable
                style={[
                  styles.secondaryButton,
                  { backgroundColor: tokens.secondaryButton },
                ]}
                onPress={() => router.push('/(tabs)/plan')}
              >
                <Text
                  style={[
                    styles.secondaryButtonText,
                    { color: tokens.secondaryButtonText },
                  ]}
                >
                  Open Weekly Plan
                </Text>
              </Pressable>
            </View>
          ) : todayPlan.is_rest_day ? (
            <View style={[styles.card, { backgroundColor: tokens.surface }]}>
              <Text style={[styles.cardTitle, { color: tokens.ink }]}>
                {todayPlan.workout_name || 'Rest Day'}
              </Text>
              <Text style={[styles.cardBody, { color: tokens.mutedText }]}>
                Scheduled rest day. Recover and hit your nutrition targets.
              </Text>
            </View>
          ) : (
            <View style={[styles.card, { backgroundColor: tokens.surface }]}>
              <View style={styles.cardHeader}>
                <View style={[styles.iconBadge, { backgroundColor: tokens.accentSoft }]}>
                  <Dumbbell size={18} color={tokens.accent} />
                </View>
                <Text style={[styles.cardTitle, { color: tokens.ink }]}>
                  {todayPlan.workout_name || 'Workout'}
                </Text>
              </View>

              {!activeSessionId ? (
                <Pressable
                  style={[
                    styles.primaryButton,
                    { backgroundColor: tokens.primaryButton },
                  ]}
                  onPress={() => startMutation.mutate()}
                  disabled={startMutation.isPending}
                >
                  <Play size={16} color={tokens.primaryButtonText} />
                  <Text
                    style={[
                      styles.primaryButtonText,
                      { color: tokens.primaryButtonText },
                    ]}
                  >
                    Start Workout
                  </Text>
                </Pressable>
              ) : null}

              {/* Exercises List */}
              {todayPlan.plan_exercises.length === 0 ? (
                <Text style={[styles.cardBody, { color: tokens.mutedText }]}>
                  No exercises in today&apos;s plan.
                </Text>
              ) : (
                todayPlan.plan_exercises.map((ex) => {
                  const logged = setsByExercise[ex.name] ?? [];
                  const repsVal = repsInputs[ex.name] ?? String(ex.target_reps);

                  return (
                    <View
                      key={ex.id}
                      style={[
                        styles.exerciseBox,
                        { backgroundColor: tokens.surfaceElevated },
                      ]}
                    >
                      <View style={styles.exerciseTop}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.exerciseName, { color: tokens.ink }]}>
                            {ex.name}
                          </Text>
                          <Text style={[styles.exerciseMeta, { color: tokens.mutedText }]}>
                            Target: {ex.target_sets} x {ex.target_reps}
                          </Text>
                        </View>
                        {logged.length > 0 ? (
                          <Pressable
                            onPress={() => removeLastSet(ex.name)}
                            style={[
                              styles.circleAction,
                              { backgroundColor: tokens.surface },
                            ]}
                            accessibilityLabel="Undo last set"
                          >
                            <RotateCcw size={15} color={tokens.mutedText} />
                          </Pressable>
                        ) : null}
                      </View>

                      {logged.map((s) => (
                        <Text
                          key={s.setNumber}
                          style={[styles.loggedSetText, { color: tokens.ink }]}
                        >
                          Set {s.setNumber}: {s.reps} reps
                        </Text>
                      ))}

                      {activeSessionId ? (
                        <View style={styles.setInputRow}>
                          <TextInput
                            style={[
                              styles.smallInput,
                              {
                                backgroundColor: tokens.surface,
                                borderColor: tokens.border,
                                color: tokens.ink,
                              },
                            ]}
                            value={repsVal}
                            onChangeText={(v) =>
                              setRepsInputs((prev) => ({ ...prev, [ex.name]: v }))
                            }
                            placeholder="Reps"
                            placeholderTextColor={tokens.mutedText}
                            keyboardType="numeric"
                          />
                          <Pressable
                            style={[
                              styles.logSetBtn,
                              { backgroundColor: tokens.ink },
                            ]}
                            onPress={() => {
                              const r = Math.max(0, parseInt(repsVal, 10) || 0);
                              addSet(ex.name, r, 0);
                            }}
                          >
                            <Plus size={15} color={tokens.surface} />
                            <Text
                              style={[
                                styles.logSetBtnText,
                                { color: tokens.surface },
                              ]}
                            >
                              Set
                            </Text>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  );
                })
              )}

              {activeSessionId ? renderRoutineSection('cooldown') : null}

              {activeSessionId ? (
                <Pressable
                  style={[
                    styles.primaryButton,
                    { backgroundColor: tokens.primaryButton, marginTop: spacing.md },
                  ]}
                  onPress={() => finishMutation.mutate()}
                  disabled={finishMutation.isPending}
                >
                  <Text
                    style={[
                      styles.primaryButtonText,
                      { color: tokens.primaryButtonText },
                    ]}
                  >
                    Finish Workout
                  </Text>
                </Pressable>
              ) : null}

              {/* Manual Time Entry Toggle */}
              {!activeSessionId ? (
                <Pressable
                  style={styles.linkBtn}
                  onPress={() => setShowManual((v) => !v)}
                >
                  <Text style={[styles.linkBtnText, { color: tokens.accent }]}>
                    {showManual
                      ? 'Hide manual time entry'
                      : 'Forgot to press Start? Enter times manually'}
                  </Text>
                </Pressable>
              ) : null}

              {showManual && !activeSessionId ? (
                <View style={styles.manualBox}>
                  <View style={styles.row}>
                    <View style={styles.halfField}>
                      <Text style={[styles.label, { color: tokens.mutedText }]}>
                        Start (HH:MM)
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
                        value={manualStart}
                        onChangeText={setManualStart}
                        placeholder="07:00"
                        placeholderTextColor={tokens.mutedText}
                      />
                    </View>
                    <View style={styles.halfField}>
                      <Text style={[styles.label, { color: tokens.mutedText }]}>
                        End (HH:MM)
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
                        value={manualEnd}
                        onChangeText={setManualEnd}
                        placeholder="07:45"
                        placeholderTextColor={tokens.mutedText}
                      />
                    </View>
                  </View>
                  <Pressable
                    style={[
                      styles.secondaryButton,
                      { backgroundColor: tokens.secondaryButton },
                    ]}
                    onPress={() => manualSaveMutation.mutate()}
                    disabled={manualSaveMutation.isPending}
                  >
                    <Text
                      style={[
                        styles.secondaryButtonText,
                        { color: tokens.secondaryButtonText },
                      ]}
                    >
                      Save Manual Session
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          )}

          {statusMessage ? (
            <Text style={[styles.statusText, { color: tokens.accent }]}>
              {statusMessage}
            </Text>
          ) : null}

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
  statBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radii.pill,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
  },
  statChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statChipText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  finishChipBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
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
  cardBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
  },
  primaryButton: {
    flexDirection: 'row',
    borderRadius: radii.pill,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  primaryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
  },
  secondaryButton: {
    borderRadius: radii.pill,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
  exerciseBox: {
    borderRadius: radii.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  exerciseTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loggedSetText: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  setInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: 4,
  },
  smallInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 9,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  logSetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    gap: 4,
  },
  logSetBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
  },
  linkBtn: {
    paddingVertical: 4,
  },
  linkBtnText: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  manualBox: {
    gap: spacing.sm,
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  halfField: {
    flex: 1,
    gap: 4,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  input: {
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  statusText: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  durationBadge: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  restRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  restPresets: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  presetPill: {
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  presetText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
  },
});
