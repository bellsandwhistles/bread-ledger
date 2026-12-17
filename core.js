export const DEFAULT_RECIPES = [
  {
    name: "Regular sourdough rolls",
    status: "Trial · 72% hydration",
    ingredients: { Starter: 400, Water: 1307, Flour: 1893, Salt: 42 },
    oven: "475°F for 10 min with steam; 425°F for 10–15 min without",
    internal: "205–210°F",
    bulk: "60–70% growth at 70°F; optional cold bulk 18–24 hours",
    method: "Mix starter and water; add flour and salt together. Rest 30 minutes; slap folds 5 minutes; four folds 30 minutes apart. Divide, shape, and proof until puffy. Score and bake."
  },
  {
    name: "Plain sourdough loaf",
    status: "Trial · 76% hydration",
    ingredients: { Starter: 222, Water: 733, Flour: 1000, Salt: 22 },
    oven: "475°F · 20 min covered + 20–25 min uncovered",
    internal: "205–210°F",
    bulk: "60–75% growth at 70°F",
    method: "Mix starter and water; add flour and salt together. Rest 30 minutes, slap folds 5 minutes, then four folds 30 minutes apart. Preshape, rest 20 minutes, shape, and cold proof 12–18 hours. Use cassava dusting and a sheet pan below the Dutch oven."
  },
  {
    name: "Challah buns",
    status: "Established dough · egg-free",
    ingredients: { Starter: 400, Water: 460, Flour: 1000, Salt: 24, Honey: 120, "Avocado oil": 84 },
    finishingIngredients: { "Maple syrup": 40, Aquafaba: 30, "Olive oil": 9 },
    oven: "375°F · 18–23 min",
    internal: "195–200°F",
    bulk: "75–100% growth",
    method: "Mix starter, water, and honey; add flour and salt together, then oil. Knead 5–8 minutes; rest 30 minutes; two folds 30 minutes apart. Shape and proof until puffy at 76°F. Wash before baking with maple syrup, aquafaba, and olive oil in a 40:30:9 ratio."
  },
  {
    name: "Raisin challah buns",
    status: "Established dough · egg-free",
    ingredients: { Starter: 400, Water: 460, Flour: 1000, Salt: 24, Honey: 120, "Avocado oil": 84, "Golden raisins": 330 },
    finishingIngredients: { "Maple syrup": 40, Aquafaba: 30, "Olive oil": 9 },
    oven: "375°F · 18–23 min",
    internal: "195–200°F",
    bulk: "75–100% growth",
    method: "Use the challah method. Soak raisins 15 minutes, drain and pat dry, then add during the first fold. Tuck raisins inside while shaping. Wash with maple syrup, aquafaba, and olive oil in a 40:30:9 ratio. Actual dough weight may increase after soaking."
  },
  {
    name: "Pretzel buns",
    status: "Established · Laugenbrötchen",
    ingredients: { Starter: 240, Water: 630, Flour: 1200, Salt: 26, Honey: 20, "Avocado oil": 66 },
    oven: "425°F · 18–23 min",
    internal: "200–205°F",
    bulk: "50–60% growth; optional cold bulk",
    method: "Mix starter, water, and honey; add flour and salt together, then oil. Knead 8–10 minutes; rest 30 minutes; two folds 30 minutes apart. Shape, proof until puffy, then chill uncovered 45–60 minutes. Dip 30 seconds in a baked-baking-soda bath (40g sodium carbonate per liter of water). Use gloves, goggles, stainless steel, and a gentle simmer. Score, salt, and bake without steam."
  },
  {
    name: "Croissant buns",
    status: "Trial · salted grated butter",
    ingredients: { Starter: 240, Water: 610, Flour: 1000, Salt: 20, "Salted butter": 226 },
    oven: "Trial: 425°F for 10 min; 350°F for 15–20 min, checking early",
    internal: "200–205°F",
    bulk: "60–70% growth; keep below 75°F",
    method: "Mix starter and water; add flour and salt together. Knead 5 minutes; rest 30 minutes; four folds 30 minutes apart. Add half of the frozen grated butter at the second fold and half at the third. Shape gently; proof until puffy, then chill covered overnight. Bake cold if fully proofed. Schedule is experimental."
  }
];

const clone = (value) => JSON.parse(JSON.stringify(value));

export const DEFAULT_ACTIVE_MINUTES = {
  "Regular sourdough rolls": 50,
  "Plain sourdough loaf": 30,
  "Challah buns": 50,
  "Raisin challah buns": 55,
  "Pretzel buns": 60,
  "Croissant buns": 50
};

export function createInitialState() {
  return {
    version: 5,
    recipes: clone(DEFAULT_RECIPES),
    batches: [],
    orders: [],
    costs: { Aquafaba: 0 },
    labor: { hourlyRate: "", minutesByRecipe: clone(DEFAULT_ACTIVE_MINUTES) },
    pricing: {
      "Regular sourdough rolls": { unitPrice: "", bundleQuantity: 5, bundlePrice: 15 }
    },
    settings: { defaultPieceWeight: 96 }
  };
}

export function normalizeState(candidate) {
  const fallback = createInitialState();
  if (!candidate || typeof candidate !== "object") return fallback;

  const recipes = Array.isArray(candidate.recipes)
    ? candidate.recipes
      .filter((recipe) => recipe && typeof recipe.name === "string" && recipe.ingredients && typeof recipe.ingredients === "object")
      .map((recipe) => {
        const migrated = clone(recipe);
        if (["Challah buns", "Raisin challah buns"].includes(migrated.name) && !migrated.finishingIngredients) {
          migrated.finishingIngredients = { "Maple syrup": 40, Aquafaba: 30, "Olive oil": 9 };
        }
        return migrated;
      })
    : [];

  if (!recipes.length) return fallback;

  const costs = candidate.costs && typeof candidate.costs === "object" ? { ...candidate.costs } : {};
  if (costs.Aquafaba === undefined) costs.Aquafaba = 0;

  const pricing = candidate.pricing && typeof candidate.pricing === "object" ? clone(candidate.pricing) : {};
  if (!pricing["Regular sourdough rolls"]) {
    pricing["Regular sourdough rolls"] = { unitPrice: "", bundleQuantity: 5, bundlePrice: 15 };
  }

  const orders = Array.isArray(candidate.orders) ? candidate.orders.map((order) => {
    const legacySubtotal = Number.isFinite(Number(order.subtotal))
      ? Number(order.subtotal)
      : Number(order.units || 0) * Number(order.price || 0);
    const items = Array.isArray(order.items) && order.items.length
      ? order.items.map((item) => ({
        id: item.id || nextId("line"),
        product: String(item.product || ""),
        units: Number(item.units) || 1,
        subtotal: Number(item.subtotal) || 0
      }))
      : order.product ? [{ id: nextId("line"), product: order.product, units: Number(order.units) || 1, subtotal: legacySubtotal }] : [];
    return {
      ...order,
      items,
      fulfillment: order.fulfillment || "Pickup",
      contact: order.contact || "",
      address: order.address || "",
      deliveryFee: Number(order.deliveryFee) || 0,
      extra: Number(order.extra) || 0,
      paymentMethod: order.paymentMethod || "",
      notes: order.notes || ""
    };
  }) : [];

  return {
    version: 5,
    recipes,
    batches: Array.isArray(candidate.batches) ? candidate.batches : [],
    orders,
    costs,
    labor: {
      hourlyRate: candidate.labor?.hourlyRate ?? "",
      minutesByRecipe: candidate.labor?.minutesByRecipe && typeof candidate.labor.minutesByRecipe === "object"
        ? { ...DEFAULT_ACTIVE_MINUTES, ...candidate.labor.minutesByRecipe }
        : clone(DEFAULT_ACTIVE_MINUTES)
    },
    pricing,
    settings: {
      defaultPieceWeight: positiveNumber(candidate.settings?.defaultPieceWeight, 96)
    }
  };
}

export function positiveNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

export function sumIngredients(ingredients) {
  return Object.values(ingredients || {}).reduce((total, value) => total + (Number(value) || 0), 0);
}

export function scaleRecipe(recipe, { mode = "count", amount, pieceWeight = 96 }) {
  if (!recipe?.ingredients) throw new Error("Choose a valid recipe.");
  const requestedAmount = positiveNumber(amount);
  const targetWeight = positiveNumber(pieceWeight);
  if (!requestedAmount || !targetWeight) throw new Error("Enter positive amounts.");

  const totalBase = sumIngredients(recipe.ingredients);
  const scaleKey = mode === "starter" ? "Starter" : "Flour";
  const baseAmount = Number(recipe.ingredients[scaleKey]);

  if (mode !== "count" && !(baseAmount > 0)) {
    throw new Error(`This recipe has no ${scaleKey.toLowerCase()} amount to scale from.`);
  }

  const factor = mode === "count"
    ? requestedAmount * targetWeight / totalBase
    : requestedAmount / baseAmount;
  const ingredients = Object.fromEntries(
    Object.entries(recipe.ingredients).map(([name, value]) => [name, Number(value) * factor])
  );
  const finishingIngredients = Object.fromEntries(
    Object.entries(recipe.finishingIngredients || {}).map(([name, value]) => [name, Number(value) * factor])
  );
  const total = sumIngredients(ingredients);
  const finishingTotal = sumIngredients(finishingIngredients);
  const yieldCount = mode === "count"
    ? requestedAmount
    : Math.max(2, Math.round(total / targetWeight / 2) * 2);
  const starter = Number(ingredients.Starter) || 0;
  const flour = Number(ingredients.Flour) || 0;
  const water = Number(ingredients.Water) || 0;
  const hydration = flour + starter / 2 > 0
    ? (water + starter / 2) / (flour + starter / 2) * 100
    : 0;

  return {
    ingredients,
    finishingIngredients,
    total,
    finishingTotal,
    yieldCount,
    pieceWeight: total / yieldCount,
    hydration,
    factor
  };
}

export function calculateStarter({ needed, reserve, seed }) {
  const recipeNeed = Number(needed);
  const savedReserve = Number(reserve);
  const existing = Number(seed);
  const target = recipeNeed + savedReserve;
  if (![recipeNeed, savedReserve, existing].every(Number.isFinite) || recipeNeed < 0 || savedReserve < 0 || existing <= 0 || existing > target) {
    throw new Error("Use a positive seed amount no larger than the total starter target.");
  }
  const flour = (target - existing) / 2;
  return {
    target,
    seed: existing,
    flour,
    water: flour,
    ratio: flour / existing
  };
}

export function calculateUnitCost(recipe, costs, pieceWeight, sellingPrice = 0, labor = {}) {
  if (!recipe?.ingredients) throw new Error("Choose a valid recipe.");
  const weight = positiveNumber(pieceWeight);
  if (!weight) throw new Error("Enter a positive piece weight.");

  const costedIngredients = { ...recipe.ingredients, ...(recipe.finishingIngredients || {}) };
  const missing = Object.keys(costedIngredients).filter((name) => costs[name] === undefined || costs[name] === "");
  const batchCost = Object.entries(costedIngredients).reduce(
    (total, [name, grams]) => total + Number(grams) * (Number(costs[name]) || 0) / 1000,
    0
  );
  const batchYield = sumIngredients(recipe.ingredients) / weight;
  const unitCost = batchCost / batchYield;
  const hourlyRate = Math.max(0, Number(labor.hourlyRate) || 0);
  const activeMinutes = Math.max(0, Number(labor.activeMinutes) || 0);
  const laborBatchCost = hourlyRate * activeMinutes / 60;
  const laborUnitCost = laborBatchCost / batchYield;
  const totalUnitCost = unitCost + laborUnitCost;
  return {
    missing,
    unitCost,
    laborUnitCost,
    laborBatchCost,
    totalUnitCost,
    batchYield,
    margin: Number(sellingPrice || 0) - totalUnitCost
  };
}

export function calculateOrderSubtotal(units, pricing = {}) {
  const quantity = Number(units);
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Error("Enter a positive whole-number quantity.");

  const bundleQuantity = Number(pricing.bundleQuantity);
  const bundlePrice = Number(pricing.bundlePrice);
  const enteredUnitPrice = pricing.unitPrice === "" || pricing.unitPrice === undefined ? NaN : Number(pricing.unitPrice);
  const hasBundle = Number.isInteger(bundleQuantity) && bundleQuantity > 0 && Number.isFinite(bundlePrice) && bundlePrice >= 0;
  const unitPrice = Number.isFinite(enteredUnitPrice) && enteredUnitPrice >= 0
    ? enteredUnitPrice
    : hasBundle ? bundlePrice / bundleQuantity : 0;
  const bundles = hasBundle ? Math.floor(quantity / bundleQuantity) : 0;
  const singles = hasBundle ? quantity % bundleQuantity : quantity;
  const subtotal = bundles * bundlePrice + singles * unitPrice;

  return { subtotal, bundles, singles, unitPrice, bundleQuantity, bundlePrice, hasBundle };
}

export function calculateOrderTotal(order) {
  const legacySubtotal = Number(order?.units || 0) * Number(order?.price || 0);
  const subtotal = Array.isArray(order?.items) && order.items.length
    ? order.items.reduce((total, item) => total + (Number(item.subtotal) || 0), 0)
    : Number.isFinite(Number(order?.subtotal)) ? Number(order.subtotal) : legacySubtotal;
  return subtotal + (Number(order?.deliveryFee) || 0) + (Number(order?.extra) || 0);
}

export function nextId(prefix = "item") {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID()}`;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
