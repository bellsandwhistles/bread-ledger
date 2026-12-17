import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ACTIVE_MINUTES,
  DEFAULT_RECIPES,
  calculateOrderSubtotal,
  calculateOrderTotal,
  calculateStarter,
  calculateUnitCost,
  createInitialState,
  normalizeState,
  scaleRecipe,
  sumIngredients
} from "../core.js";

test("creates an independent initial state", () => {
  const first = createInitialState();
  const second = createInitialState();
  first.recipes[0].name = "Changed";
  assert.equal(second.recipes[0].name, "Regular sourdough rolls");
  assert.equal(first.settings.defaultPieceWeight, 96);
});

test("scales a recipe to exact count and piece weight", () => {
  const result = scaleRecipe(DEFAULT_RECIPES[0], { mode: "count", amount: 22, pieceWeight: 96 });
  assert.equal(Math.round(result.total), 2112);
  assert.equal(result.yieldCount, 22);
  assert.equal(Math.round(result.pieceWeight), 96);
  assert.ok(result.hydration > 71 && result.hydration < 73);
});

test("scales challah glaze without reducing target dough weight", () => {
  const result = scaleRecipe(DEFAULT_RECIPES[2], { mode: "count", amount: 22, pieceWeight: 96 });
  assert.equal(Math.round(result.total), 2112);
  assert.equal(result.yieldCount, 22);
  assert.ok(result.finishingTotal > 70);
  assert.ok(result.finishingIngredients["Maple syrup"] > 40);
});

test("scales by starter and rounds yield to an even number", () => {
  const result = scaleRecipe(DEFAULT_RECIPES[2], { mode: "starter", amount: 200, pieceWeight: 96 });
  assert.equal(result.ingredients.Starter, 200);
  assert.equal(result.yieldCount % 2, 0);
});

test("rejects invalid scaling inputs", () => {
  assert.throws(() => scaleRecipe(DEFAULT_RECIPES[0], { mode: "count", amount: 0, pieceWeight: 96 }), /positive/i);
});

test("calculates a 100 percent hydration starter feeding", () => {
  const result = calculateStarter({ needed: 462, reserve: 38, seed: 100 });
  assert.deepEqual(result, { target: 500, seed: 100, flour: 200, water: 200, ratio: 2 });
});

test("calculates ingredient cost per piece", () => {
  const recipe = { ingredients: { Flour: 1000, Water: 700, Salt: 20 } };
  const result = calculateUnitCost(recipe, { Flour: 2, Water: 0, Salt: 1 }, 100, 1.5);
  assert.equal(result.missing.length, 0);
  assert.ok(result.unitCost > 0.11 && result.unitCost < 0.12);
  assert.equal(result.totalUnitCost, result.unitCost);
  assert.ok(result.margin > 1.38);
});

test("includes finishing ingredients and active labor in true cost", () => {
  const recipe = {
    ingredients: { Flour: 1000, Water: 700, Salt: 20 },
    finishingIngredients: { "Maple syrup": 40 }
  };
  const result = calculateUnitCost(
    recipe,
    { Flour: 2, Water: 0, Salt: 1, "Maple syrup": 10 },
    100,
    3,
    { hourlyRate: 30, activeMinutes: 60 }
  );
  assert.ok(result.unitCost > 0.14 && result.unitCost < 0.15);
  assert.ok(result.laborUnitCost > 1.74 && result.laborUnitCost < 1.75);
  assert.ok(result.totalUnitCost > 1.88 && result.totalUnitCost < 1.90);
  assert.ok(result.margin > 1.10 && result.margin < 1.12);
});

test("prices bundle orders and remaining single rolls", () => {
  const five = calculateOrderSubtotal(5, { unitPrice: "", bundleQuantity: 5, bundlePrice: 15 });
  assert.deepEqual(five, { subtotal: 15, bundles: 1, singles: 0, unitPrice: 3, bundleQuantity: 5, bundlePrice: 15, hasBundle: true });
  const six = calculateOrderSubtotal(6, { unitPrice: 3.5, bundleQuantity: 5, bundlePrice: 15 });
  assert.equal(six.subtotal, 18.5);
  assert.equal(six.bundles, 1);
  assert.equal(six.singles, 1);
});

test("adds delivery fees and extras to multi-item and legacy order totals", () => {
  assert.equal(calculateOrderTotal({ items: [{ subtotal: 15 }, { subtotal: 9 }], deliveryFee: 4, extra: 5 }), 33);
  assert.equal(calculateOrderTotal({ subtotal: 15, extra: 5 }), 20);
  assert.equal(calculateOrderTotal({ units: 6, price: 3, extra: 2 }), 20);
});

test("normalizes legacy state and fills settings", () => {
  const state = normalizeState({ recipes: DEFAULT_RECIPES, batches: [], orders: [], costs: {} });
  assert.equal(state.version, 5);
  assert.equal(state.settings.defaultPieceWeight, 96);
  assert.equal(state.costs.Aquafaba, 0);
  assert.deepEqual(state.labor, { hourlyRate: "", minutesByRecipe: DEFAULT_ACTIVE_MINUTES });
  assert.deepEqual(state.pricing["Regular sourdough rolls"], { unitPrice: "", bundleQuantity: 5, bundlePrice: 15 });
  assert.equal(sumIngredients(state.recipes[0].ingredients), 3642);
});

test("migrates a single-item order into a delivery-ready order", () => {
  const state = normalizeState({
    recipes: DEFAULT_RECIPES,
    orders: [{ id: "old", customer: "Bella", product: "Regular sourdough rolls", units: 5, subtotal: 15 }]
  });
  assert.equal(state.orders[0].items.length, 1);
  assert.deepEqual(
    { product: state.orders[0].items[0].product, units: state.orders[0].items[0].units, subtotal: state.orders[0].items[0].subtotal },
    { product: "Regular sourdough rolls", units: 5, subtotal: 15 }
  );
  assert.equal(state.orders[0].fulfillment, "Pickup");
  assert.equal(state.orders[0].deliveryFee, 0);
});

test("preserves a custom labor time while filling other recipe estimates", () => {
  const state = normalizeState({
    recipes: DEFAULT_RECIPES,
    labor: { hourlyRate: 30, minutesByRecipe: { "Regular sourdough rolls": 42 } }
  });
  assert.equal(state.labor.minutesByRecipe["Regular sourdough rolls"], 42);
  assert.equal(state.labor.minutesByRecipe["Pretzel buns"], 60);
});

test("adds challah finishing glaze when migrating an older ledger", () => {
  const legacyRecipe = { ...DEFAULT_RECIPES[2] };
  delete legacyRecipe.finishingIngredients;
  const state = normalizeState({ recipes: [legacyRecipe], batches: [], orders: [], costs: {} });
  assert.deepEqual(state.recipes[0].finishingIngredients, { "Maple syrup": 40, Aquafaba: 30, "Olive oil": 9 });
});
