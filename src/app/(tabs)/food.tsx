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
import { Plus, Search, Trash2, Utensils } from 'lucide-react-native';
import {
  NormalizedFood,
  searchOpenFoodFacts,
  searchUsdaFoods,
} from '../../lib/nutrition';
import { supabase } from '../../lib/supabase';
import { ActivityLevel, calculateTargets, Goal, Sex } from '../../lib/targets';
import { useAuth } from '../../providers/AuthProvider';
import { fonts, radii, spacing, useThemeTokens } from '../../theme/tokens';

type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
type SearchProvider = 'usda' | 'openfoodfacts';

const MEALS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

const MICRO_KEYS = [
  { key: 'iron', col: 'iron_mg_per_100g', label: 'Iron' },
  { key: 'zinc', col: 'zinc_mg_per_100g', label: 'Zinc' },
  { key: 'vitamin_d', col: 'vitamin_d_mcg_per_100g', label: 'Vitamin D' },
  { key: 'vitamin_b12', col: 'vitamin_b12_mcg_per_100g', label: 'Vitamin B12' },
  { key: 'vitamin_c', col: 'vitamin_c_mg_per_100g', label: 'Vitamin C' },
  { key: 'vitamin_a', col: 'vitamin_a_mcg_per_100g', label: 'Vitamin A' },
  { key: 'folate', col: 'folate_mcg_per_100g', label: 'Folate' },
  { key: 'biotin', col: 'biotin_mcg_per_100g', label: 'Biotin' },
  { key: 'omega3', col: 'omega3_g_per_100g', label: 'Omega-3' },
] as const;

interface NutrientRefRow {
  nutrient: string;
  daily_value: number;
  unit: string;
  source_note: string;
}

interface FoodLogRow {
  id: string;
  meal: MealType;
  grams: number;
  logged_at: string;
  foods: NormalizedFood & { id: string };
}

function sourceLabel(source: string): string {
  if (source === 'usda') return 'USDA';
  if (source === 'openfoodfacts') return 'Open Food Facts';
  return 'Custom';
}

export default function FoodScreen() {
  const tokens = useThemeTokens();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [queryText, setQueryText] = useState('');
  const [provider, setProvider] = useState<SearchProvider>('usda');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<NormalizedFood[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [selectedFood, setSelectedFood] = useState<NormalizedFood | null>(null);
  const [grams, setGrams] = useState('100');
  const [meal, setMeal] = useState<MealType>('lunch');

  const [showCustom, setShowCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customCal, setCustomCal] = useState('');
  const [customPro, setCustomPro] = useState('');
  const [customCarb, setCustomCarb] = useState('');
  const [customFat, setCustomFat] = useState('');

  const todayStartIso = useMemo(() => {
    const d = new Date();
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

  const { data: nutrientRefs } = useQuery({
    queryKey: ['nutrient_references'],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('nutrient_references')
        .select('*');
      if (error) throw error;
      return (data ?? []) as NutrientRefRow[];
    },
  });

  const { data: todayLogs, isLoading: logsLoading } = useQuery({
    queryKey: ['food_logs_today', user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('food_logs')
        .select('id, meal, grams, logged_at, foods(*)')
        .eq('user_id', user!.id)
        .gte('logged_at', todayStartIso)
        .order('logged_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as FoodLogRow[];
    },
  });

  const targets = useMemo(() => {
    if (!profile) {
      return { targetCalories: 2000, proteinTargetG: 120 };
    }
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

  const dailyTotals = useMemo(() => {
    let calories = 0;
    let protein = 0;
    let carbs = 0;
    let fat = 0;

    for (const log of todayLogs ?? []) {
      const factor = log.grams / 100;
      calories += (log.foods.calories_per_100g ?? 0) * factor;
      protein += (log.foods.protein_per_100g ?? 0) * factor;
      carbs += (log.foods.carbs_per_100g ?? 0) * factor;
      fat += (log.foods.fat_per_100g ?? 0) * factor;
    }

    return {
      calories: Math.round(calories),
      protein: Math.round(protein),
      carbs: Math.round(carbs),
      fat: Math.round(fat),
    };
  }, [todayLogs]);

  const microTotals = useMemo(() => {
    const map: Record<string, { sum: number; hasData: boolean }> = {};
    for (const m of MICRO_KEYS) {
      map[m.key] = { sum: 0, hasData: false };
    }
    for (const log of todayLogs ?? []) {
      const factor = log.grams / 100;
      for (const m of MICRO_KEYS) {
        const val = log.foods[m.col];
        if (typeof val === 'number') {
          map[m.key].hasData = true;
          map[m.key].sum += val * factor;
        }
      }
    }
    return map;
  }, [todayLogs]);

  const handleSearch = async () => {
    const trimmed = queryText.trim();
    if (!trimmed) return;
    setSearching(true);
    setSearchError(null);

    try {
      const { data: cached } = await supabase
        .from('foods')
        .select('*')
        .ilike('name', `%${trimmed}%`)
        .limit(10);

      const live =
        provider === 'usda'
          ? await searchUsdaFoods(trimmed)
          : await searchOpenFoodFacts(trimmed);

      const combined: NormalizedFood[] = [...(cached ?? [])];
      const seen = new Set(
        combined.map((f) => `${f.source}:${f.source_id ?? f.name}`)
      );
      for (const item of live) {
        const k = `${item.source}:${item.source_id ?? item.name}`;
        if (!seen.has(k)) {
          seen.add(k);
          combined.push(item);
        }
      }
      setSearchResults(combined);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setSearching(false);
    }
  };

  const logFoodMutation = useMutation({
    mutationFn: async (foodToLog: NormalizedFood) => {
      if (!user?.id) throw new Error('Not signed in');
      const g = Math.max(1, parseFloat(grams) || 100);

      let foodId = foodToLog.id;
      if (!foodId) {
        if (foodToLog.source !== 'custom' && foodToLog.source_id) {
          const { data: upserted, error: upErr } = await supabase
            .from('foods')
            .upsert(
              {
                source: foodToLog.source,
                source_id: foodToLog.source_id,
                name: foodToLog.name,
                calories_per_100g: foodToLog.calories_per_100g,
                protein_per_100g: foodToLog.protein_per_100g,
                carbs_per_100g: foodToLog.carbs_per_100g,
                fat_per_100g: foodToLog.fat_per_100g,
                iron_mg_per_100g: foodToLog.iron_mg_per_100g,
                zinc_mg_per_100g: foodToLog.zinc_mg_per_100g,
                vitamin_d_mcg_per_100g: foodToLog.vitamin_d_mcg_per_100g,
                vitamin_b12_mcg_per_100g: foodToLog.vitamin_b12_mcg_per_100g,
                vitamin_c_mg_per_100g: foodToLog.vitamin_c_mg_per_100g,
                vitamin_a_mcg_per_100g: foodToLog.vitamin_a_mcg_per_100g,
                folate_mcg_per_100g: foodToLog.folate_mcg_per_100g,
                biotin_mcg_per_100g: foodToLog.biotin_mcg_per_100g,
                omega3_g_per_100g: foodToLog.omega3_g_per_100g,
                created_by: null,
              },
              { onConflict: 'source,source_id' }
            )
            .select('id')
            .single();
          if (upErr) throw upErr;
          foodId = upserted.id as string;
        } else {
          const { data: inserted, error: insErr } = await supabase
            .from('foods')
            .insert({
              ...foodToLog,
              created_by: user.id,
            })
            .select('id')
            .single();
          if (insErr) throw insErr;
          foodId = inserted.id as string;
        }
      }

      const { error: logErr } = await supabase.from('food_logs').insert({
        user_id: user.id,
        food_id: foodId,
        meal,
        grams: g,
      });
      if (logErr) throw logErr;
    },
    onSuccess: () => {
      setSelectedFood(null);
      setGrams('100');
      queryClient.invalidateQueries({ queryKey: ['food_logs_today', user?.id] });
    },
  });

  const deleteLogMutation = useMutation({
    mutationFn: async (logId: string) => {
      const { error } = await supabase.from('food_logs').delete().eq('id', logId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['food_logs_today', user?.id] });
    },
  });

  const handleCreateCustomFood = () => {
    const name = customName.trim();
    if (!name) return;
    const food: NormalizedFood = {
      source: 'custom',
      source_id: null,
      name,
      calories_per_100g: parseFloat(customCal) || 0,
      protein_per_100g: parseFloat(customPro) || 0,
      carbs_per_100g: parseFloat(customCarb) || 0,
      fat_per_100g: parseFloat(customFat) || 0,
      iron_mg_per_100g: null,
      zinc_mg_per_100g: null,
      vitamin_d_mcg_per_100g: null,
      vitamin_b12_mcg_per_100g: null,
      vitamin_c_mg_per_100g: null,
      vitamin_a_mcg_per_100g: null,
      folate_mcg_per_100g: null,
      biotin_mcg_per_100g: null,
      omega3_g_per_100g: null,
    };
    setSelectedFood(food);
    setShowCustom(false);
    setCustomName('');
    setCustomCal('');
    setCustomPro('');
    setCustomCarb('');
    setCustomFat('');
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: tokens.background }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.heading, { color: tokens.ink }]}>Food</Text>

        {/* Daily Totals Card */}
        <View style={[styles.card, { backgroundColor: tokens.surface }]}>
          <View style={styles.cardHeader}>
            <View style={[styles.iconBadge, { backgroundColor: tokens.accentSoft }]}>
              <Utensils size={18} color={tokens.accent} />
            </View>
            <Text style={[styles.cardTitle, { color: tokens.ink }]}>
              Today&apos;s Totals
            </Text>
          </View>
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={[styles.statLabel, { color: tokens.mutedText }]}>
                Calories
              </Text>
              <Text style={[styles.statValue, { color: tokens.accent }]}>
                {dailyTotals.calories} / {targets.targetCalories}
              </Text>
            </View>
            <View style={styles.statBox}>
              <Text style={[styles.statLabel, { color: tokens.mutedText }]}>
                Protein
              </Text>
              <Text style={[styles.statValue, { color: tokens.ink }]}>
                {dailyTotals.protein} / {targets.proteinTargetG} g
              </Text>
            </View>
          </View>
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={[styles.statLabel, { color: tokens.mutedText }]}>
                Carbs
              </Text>
              <Text style={[styles.statValue, { color: tokens.ink }]}>
                {dailyTotals.carbs} g
              </Text>
            </View>
            <View style={styles.statBox}>
              <Text style={[styles.statLabel, { color: tokens.mutedText }]}>
                Fat
              </Text>
              <Text style={[styles.statValue, { color: tokens.ink }]}>
                {dailyTotals.fat} g
              </Text>
            </View>
          </View>
        </View>

        {/* Search Card */}
        <View style={[styles.card, { backgroundColor: tokens.surface }]}>
          <View style={styles.pillGroup}>
            {(
              [
                { key: 'usda', label: 'USDA' },
                { key: 'openfoodfacts', label: 'Open Food Facts' },
              ] as { key: SearchProvider; label: string }[]
            ).map((p) => {
              const active = provider === p.key;
              return (
                <Pressable
                  key={p.key}
                  onPress={() => setProvider(p.key)}
                  style={[
                    styles.smallPill,
                    {
                      backgroundColor: active
                        ? tokens.ink
                        : tokens.surfaceElevated,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.smallPillText,
                      { color: active ? tokens.surface : tokens.mutedText },
                    ]}
                  >
                    {p.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.searchRow}>
            <TextInput
              style={[
                styles.searchInput,
                {
                  backgroundColor: tokens.surfaceElevated,
                  borderColor: tokens.border,
                  color: tokens.ink,
                },
              ]}
              value={queryText}
              onChangeText={setQueryText}
              placeholder="Search food (e.g. chicken breast, paneer)"
              placeholderTextColor={tokens.mutedText}
              onSubmitEditing={handleSearch}
              returnKeyType="search"
            />
            <Pressable
              style={[styles.searchBtn, { backgroundColor: tokens.accent }]}
              onPress={handleSearch}
              disabled={searching}
            >
              {searching ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Search size={18} color="#FFFFFF" />
              )}
            </Pressable>
          </View>

          {searchError ? (
            <Text style={[styles.errorText, { color: tokens.danger }]}>
              {searchError}
            </Text>
          ) : null}

          {searchResults.map((item, idx) => (
            <Pressable
              key={`${item.source}-${item.source_id ?? idx}`}
              onPress={() => setSelectedFood(item)}
              style={[
                styles.resultRow,
                { backgroundColor: tokens.surfaceElevated },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.resultName, { color: tokens.ink }]}>
                  {item.name}
                </Text>
                <Text style={[styles.resultMeta, { color: tokens.mutedText }]}>
                  {sourceLabel(item.source)} ·{' '}
                  {Math.round(item.calories_per_100g ?? 0)} kcal ·{' '}
                  {Math.round(item.protein_per_100g ?? 0)}g P per 100g
                </Text>
              </View>
              <Plus size={18} color={tokens.accent} />
            </Pressable>
          ))}

          <Pressable onPress={() => setShowCustom((v) => !v)}>
            <Text style={[styles.linkText, { color: tokens.accent }]}>
              {showCustom ? 'Hide custom food form' : 'Add custom food manually'}
            </Text>
          </Pressable>

          {showCustom ? (
            <View style={styles.customBox}>
              <TextInput
                style={[
                  styles.input,
                  {
                    backgroundColor: tokens.surfaceElevated,
                    borderColor: tokens.border,
                    color: tokens.ink,
                  },
                ]}
                value={customName}
                onChangeText={setCustomName}
                placeholder="Food name"
                placeholderTextColor={tokens.mutedText}
              />
              <View style={styles.row}>
                <TextInput
                  style={[
                    styles.input,
                    styles.halfField,
                    {
                      backgroundColor: tokens.surfaceElevated,
                      borderColor: tokens.border,
                      color: tokens.ink,
                    },
                  ]}
                  value={customCal}
                  onChangeText={setCustomCal}
                  placeholder="kcal / 100g"
                  placeholderTextColor={tokens.mutedText}
                  keyboardType="numeric"
                />
                <TextInput
                  style={[
                    styles.input,
                    styles.halfField,
                    {
                      backgroundColor: tokens.surfaceElevated,
                      borderColor: tokens.border,
                      color: tokens.ink,
                    },
                  ]}
                  value={customPro}
                  onChangeText={setCustomPro}
                  placeholder="Protein g / 100g"
                  placeholderTextColor={tokens.mutedText}
                  keyboardType="numeric"
                />
              </View>
              <View style={styles.row}>
                <TextInput
                  style={[
                    styles.input,
                    styles.halfField,
                    {
                      backgroundColor: tokens.surfaceElevated,
                      borderColor: tokens.border,
                      color: tokens.ink,
                    },
                  ]}
                  value={customCarb}
                  onChangeText={setCustomCarb}
                  placeholder="Carbs g / 100g"
                  placeholderTextColor={tokens.mutedText}
                  keyboardType="numeric"
                />
                <TextInput
                  style={[
                    styles.input,
                    styles.halfField,
                    {
                      backgroundColor: tokens.surfaceElevated,
                      borderColor: tokens.border,
                      color: tokens.ink,
                    },
                  ]}
                  value={customFat}
                  onChangeText={setCustomFat}
                  placeholder="Fat g / 100g"
                  placeholderTextColor={tokens.mutedText}
                  keyboardType="numeric"
                />
              </View>
              <Pressable
                style={[
                  styles.secondaryButton,
                  { backgroundColor: tokens.secondaryButton },
                ]}
                onPress={handleCreateCustomFood}
              >
                <Text
                  style={[
                    styles.secondaryButtonText,
                    { color: tokens.secondaryButtonText },
                  ]}
                >
                  Use Custom Food
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* Selected Food Portion Card */}
        {selectedFood ? (
          <View style={[styles.card, { backgroundColor: tokens.surface }]}>
            <Text style={[styles.cardTitle, { color: tokens.ink }]}>
              {selectedFood.name}
            </Text>
            <Text style={[styles.resultMeta, { color: tokens.mutedText }]}>
              Source: {sourceLabel(selectedFood.source)}
            </Text>

            <View style={styles.pillGroup}>
              {MEALS.map((m) => {
                const active = meal === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => setMeal(m)}
                    style={[
                      styles.smallPill,
                      {
                        backgroundColor: active
                          ? tokens.ink
                          : tokens.surfaceElevated,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.smallPillText,
                        { color: active ? tokens.surface : tokens.mutedText },
                      ]}
                    >
                      {m.charAt(0).toUpperCase() + m.slice(1)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.statLabel, { color: tokens.mutedText }]}>
              Portion (grams)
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
              value={grams}
              onChangeText={setGrams}
              keyboardType="numeric"
            />

            <Text style={[styles.resultMeta, { color: tokens.ink }]}>
              Portion:{' '}
              {Math.round(
                ((selectedFood.calories_per_100g ?? 0) * (parseFloat(grams) || 0)) /
                  100
              )}{' '}
              kcal ·{' '}
              {Math.round(
                ((selectedFood.protein_per_100g ?? 0) * (parseFloat(grams) || 0)) /
                  100
              )}
              g protein
            </Text>

            <Pressable
              style={[
                styles.primaryButton,
                { backgroundColor: tokens.primaryButton },
              ]}
              onPress={() => logFoodMutation.mutate(selectedFood)}
              disabled={logFoodMutation.isPending}
            >
              <Text
                style={[
                  styles.primaryButtonText,
                  { color: tokens.primaryButtonText },
                ]}
              >
                Log Food
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Today's Food Log */}
        <View style={[styles.card, { backgroundColor: tokens.surface }]}>
          <Text style={[styles.cardTitle, { color: tokens.ink }]}>
            Logged Today
          </Text>
          {logsLoading ? (
            <ActivityIndicator color={tokens.accent} />
          ) : !todayLogs || todayLogs.length === 0 ? (
            <Text style={[styles.resultMeta, { color: tokens.mutedText }]}>
              No food logged today.
            </Text>
          ) : (
            todayLogs.map((log) => {
              const factor = log.grams / 100;
              return (
                <View
                  key={log.id}
                  style={[
                    styles.resultRow,
                    { backgroundColor: tokens.surfaceElevated },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.resultName, { color: tokens.ink }]}>
                      {log.foods.name}
                    </Text>
                    <Text style={[styles.resultMeta, { color: tokens.mutedText }]}>
                      {log.meal} · {log.grams}g ·{' '}
                      {Math.round((log.foods.calories_per_100g ?? 0) * factor)}{' '}
                      kcal ·{' '}
                      {Math.round((log.foods.protein_per_100g ?? 0) * factor)}g P
                      · {sourceLabel(log.foods.source)}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => deleteLogMutation.mutate(log.id)}
                    style={[
                      styles.circleAction,
                      { backgroundColor: tokens.dangerSoft },
                    ]}
                    accessibilityLabel="Delete food log"
                  >
                    <Trash2 size={15} color={tokens.danger} />
                  </Pressable>
                </View>
              );
            })
          )}
        </View>

        {/* Micronutrients Card */}
        <View style={[styles.card, { backgroundColor: tokens.surface }]}>
          <Text style={[styles.cardTitle, { color: tokens.ink }]}>
            Micronutrients (% Daily Reference)
          </Text>
          <Text style={[styles.resultMeta, { color: tokens.mutedText }]}>
            Informational only, not medical advice.
          </Text>

          {MICRO_KEYS.map((m) => {
            const refRow = nutrientRefs?.find((r) => r.nutrient === m.key);
            const entry = microTotals[m.key];
            const pct =
              entry?.hasData && refRow
                ? Math.round((entry.sum / refRow.daily_value) * 100)
                : null;

            return (
              <View key={m.key} style={styles.microRow}>
                <Text style={[styles.microLabel, { color: tokens.ink }]}>
                  {m.label}
                </Text>
                <Text style={[styles.microValue, { color: tokens.mutedText }]}>
                  {entry?.hasData && refRow
                    ? `${entry.sum.toFixed(1)} / ${refRow.daily_value} ${refRow.unit} (${pct}%)`
                    : 'no data'}
                </Text>
              </View>
            );
          })}
        </View>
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
    fontSize: 17,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  statBox: { flex: 1 },
  statLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  statValue: {
    fontFamily: fonts.bold,
    fontSize: 16,
    marginTop: 2,
  },
  pillGroup: {
    flexDirection: 'row',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  smallPill: {
    flex: 1,
    minWidth: 70,
    borderRadius: radii.pill,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  smallPillText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
  },
  searchRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  searchBtn: {
    width: 46,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    gap: spacing.sm,
  },
  resultName: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
  resultMeta: {
    fontFamily: fonts.regular,
    fontSize: 12,
    marginTop: 2,
  },
  linkText: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  customBox: {
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  halfField: { flex: 1 },
  input: {
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  primaryButton: {
    borderRadius: radii.pill,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
  },
  secondaryButton: {
    borderRadius: radii.pill,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
  },
  circleAction: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  microRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  microLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  microValue: {
    fontFamily: fonts.regular,
    fontSize: 13,
  },
});
