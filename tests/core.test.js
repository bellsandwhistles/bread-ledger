import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_RECIPES,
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
  assert.ok(result.margin > 1.38);
});

test("normalizes legacy state and fills settings", () => {
  const state = normalizeState({ recipes: DEFAULT_RECIPES, batches: [], orders: [], costs: {} });
  assert.equal(state.version, 2);
  assert.equal(state.settings.defaultPieceWeight, 96);
  assert.equal(sumIngredients(state.recipes[0].ingredients), 3642);
});
