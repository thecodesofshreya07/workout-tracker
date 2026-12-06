export type FoodSource = 'usda' | 'openfoodfacts' | 'custom';

export interface NormalizedFood {
  id?: string;
  source: FoodSource;
  source_id: string | null;
  name: string;
  calories_per_100g: number | null;
  protein_per_100g: number | null;
  carbs_per_100g: number | null;
  fat_per_100g: number | null;
  iron_mg_per_100g: number | null;
  zinc_mg_per_100g: number | null;
  vitamin_d_mcg_per_100g: number | null;
  vitamin_b12_mcg_per_100g: number | null;
  vitamin_c_mg_per_100g: number | null;
  vitamin_a_mcg_per_100g: number | null;
  folate_mcg_per_100g: number | null;
  biotin_mcg_per_100g: number | null;
  omega3_g_per_100g: number | null;
}

const USDA_API_KEY = process.env.EXPO_PUBLIC_USDA_API_KEY ?? '';

interface UsdaNutrient {
  nutrientId: number;
  value?: number;
}

interface UsdaFoodItem {
  fdcId: number;
  description: string;
  brandOwner?: string;
  foodNutrients?: UsdaNutrient[];
}

function getUsdaNutrient(nutrients: UsdaNutrient[] | undefined, id: number): number | null {
  if (!nutrients) return null;
  const found = nutrients.find((n) => n.nutrientId === id);
  return typeof found?.value === 'number' ? found.value : null;
}

export async function searchUsdaFoods(query: string): Promise<NormalizedFood[]> {
  const trimmed = query.trim();
  if (!trimmed || !USDA_API_KEY) return [];

  const url = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(
    USDA_API_KEY
  )}&query=${encodeURIComponent(trimmed)}&pageSize=15`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`USDA search failed (${res.status})`);
  }
  const json = await res.json();
  const foods: UsdaFoodItem[] = json.foods ?? [];

  return foods.map((item) => {
    const n = item.foodNutrients;
    const ala = getUsdaNutrient(n, 1404);
    const epa = getUsdaNutrient(n, 1278);
    const dha = getUsdaNutrient(n, 1271);
    const omega3 =
      ala !== null || epa !== null || dha !== null
        ? (ala ?? 0) + (epa ?? 0) + (dha ?? 0)
        : null;

    const label = item.brandOwner
      ? `${item.description} (${item.brandOwner})`
      : item.description;

    return {
      source: 'usda',
      source_id: String(item.fdcId),
      name: label,
      calories_per_100g: getUsdaNutrient(n, 1008),
      protein_per_100g: getUsdaNutrient(n, 1003),
      carbs_per_100g: getUsdaNutrient(n, 1005),
      fat_per_100g: getUsdaNutrient(n, 1004),
      iron_mg_per_100g: getUsdaNutrient(n, 1089),
      zinc_mg_per_100g: getUsdaNutrient(n, 1095),
      vitamin_d_mcg_per_100g: getUsdaNutrient(n, 1114),
      vitamin_b12_mcg_per_100g: getUsdaNutrient(n, 1178),
      vitamin_c_mg_per_100g: getUsdaNutrient(n, 1162),
      vitamin_a_mcg_per_100g: getUsdaNutrient(n, 1106),
      folate_mcg_per_100g: getUsdaNutrient(n, 1177),
      biotin_mcg_per_100g: getUsdaNutrient(n, 1176),
      omega3_g_per_100g: omega3,
    };
  });
}

function numOrNull(val: unknown): number | null {
  return typeof val === 'number' && !Number.isNaN(val) ? val : null;
}

export async function searchOpenFoodFacts(query: string): Promise<NormalizedFood[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
    trimmed
  )}&search_simple=1&action=process&json=1&page_size=15`;

  const res = await fetch(url, {
    headers: { 'User-Agent': 'WorkoutTrackerApp/1.0 (Android)' },
  });
  if (!res.ok) {
    throw new Error(`Open Food Facts search failed (${res.status})`);
  }
  const json = await res.json();
  const products: Array<Record<string, any>> = json.products ?? [];

  return products
    .filter((p) => p.product_name && p.code)
    .map((p) => {
      const m = p.nutriments ?? {};
      const ironG = numOrNull(m.iron_100g);
      const zincG = numOrNull(m.zinc_100g);
      const vitDG = numOrNull(m['vitamin-d_100g']);
      const vitB12G = numOrNull(m['vitamin-b12_100g']);
      const vitCG = numOrNull(m['vitamin-c_100g']);
      const vitAG = numOrNull(m['vitamin-a_100g']);
      const folateG = numOrNull(m['vitamin-b9_100g']);
      const biotinG = numOrNull(m.biotin_100g);

      return {
        source: 'openfoodfacts' as const,
        source_id: String(p.code),
        name: p.brands ? `${p.product_name} (${p.brands})` : p.product_name,
        calories_per_100g: numOrNull(m['energy-kcal_100g']),
        protein_per_100g: numOrNull(m.proteins_100g),
        carbs_per_100g: numOrNull(m.carbohydrates_100g),
        fat_per_100g: numOrNull(m.fat_100g),
        iron_mg_per_100g: ironG !== null ? ironG * 1000 : null,
        zinc_mg_per_100g: zincG !== null ? zincG * 1000 : null,
        vitamin_d_mcg_per_100g: vitDG !== null ? vitDG * 1_000_000 : null,
        vitamin_b12_mcg_per_100g: vitB12G !== null ? vitB12G * 1_000_000 : null,
        vitamin_c_mg_per_100g: vitCG !== null ? vitCG * 1000 : null,
        vitamin_a_mcg_per_100g: vitAG !== null ? vitAG * 1_000_000 : null,
        folate_mcg_per_100g: folateG !== null ? folateG * 1_000_000 : null,
        biotin_mcg_per_100g: biotinG !== null ? biotinG * 1_000_000 : null,
        omega3_g_per_100g: numOrNull(m['omega-3-fat_100g']),
      };
    });
}
