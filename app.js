import {
  DEFAULT_ACTIVE_MINUTES,
  calculateOrderSubtotal,
  calculateOrderTotal,
  calculateStarter,
  calculateUnitCost,
  createInitialState,
  nextId,
  normalizeState,
  scaleRecipe,
  sumIngredients
} from "./core.js?v=6";

const STORAGE_KEY = "breadledger-v5";
const LEGACY_KEYS = ["breadledger-v4", "breadledger-v3", "breadledger-v2", "breadledger-v1"];
const STAGES = ["Mixed", "Fold 1", "Fold 2", "Fold 3", "Fold 4", "Bulk check", "Refrigerated", "Shaped", "Final proof", "Baked", "Completed"];
const VIEW_COPY = {
  dashboard: ["Today", "Your bake, at a glance"],
  recipes: ["Recipe book", "Scale every batch with confidence"],
  batches: ["Batch journal", "A clear record from mix to bake"],
  starter: ["Starter calculator", "Build exactly what your recipes need"],
  orders: ["Customer orders", "Keep pickups and payments together"],
  costs: ["Ingredient costs", "Know the margin in every piece"],
  backup: ["Backup & restore", "Keep your bakery records safe"]
};

const app = document.querySelector("#app");
const dialog = document.querySelector("#app-dialog");
const dialogContent = document.querySelector("#dialog-content");
const toastElement = document.querySelector("#toast");
let toastTimer;
let deferredInstallPrompt;

function loadState() {
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current) return normalizeState(JSON.parse(current));
    for (const key of LEGACY_KEYS) {
      const legacy = localStorage.getItem(key);
      if (legacy) return normalizeState(JSON.parse(legacy));
    }
  } catch (error) {
    console.warn("Could not read saved Bread Ledger data", error);
  }
  return createInitialState();
}

let state = loadState();
state.batches = state.batches.map((batch) => ({ ...batch, id: batch.id || nextId("batch"), events: Array.isArray(batch.events) ? batch.events : [] }));
state.orders = state.orders.map((order) => ({ ...order, id: order.id || nextId("order") }));

const ui = {
  view: "dashboard",
  recipeIndex: 0,
  scale: { mode: "count", amount: 22, pieceWeight: state.settings.defaultPieceWeight || 96 },
  starter: { needed: 462, reserve: 38, seed: 100 },
  costRecipeIndex: 0,
  costPieceWeight: state.settings.defaultPieceWeight || 96
};

function saveState(message = "") {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (message) toast(message);
  } catch (error) {
    console.error(error);
    toast("Storage is full. Export a backup, then remove large batch photos.");
  }
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[character]);
}

function fmt(value, digits = 1) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(number);
}

function money(value) {
  return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(Number(value) || 0);
}

function formatDate(value, options = {}) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not scheduled";
  return new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", year: options.year ? "numeric" : undefined,
    hour: options.time ? "numeric" : undefined, minute: options.time ? "2-digit" : undefined
  }).format(date);
}

function orderItems(order) {
  if (Array.isArray(order?.items) && order.items.length) return order.items;
  if (!order?.product) return [];
  const legacySubtotal = Number.isFinite(Number(order.subtotal))
    ? Number(order.subtotal)
    : Number(order.units || 0) * Number(order.price || 0);
  return [{ product: order.product, units: Number(order.units) || 1, subtotal: legacySubtotal }];
}

function orderItemsSummary(order) {
  const items = orderItems(order);
  return items.length ? items.map((item) => `${Number(item.units) || 0} × ${item.product}`).join(" · ") : "No items";
}

function orderItemsSubtotal(order) {
  return orderItems(order).reduce((total, item) => total + (Number(item.subtotal) || 0), 0);
}

function pageHead(view, action = "") {
  const [eyebrow, title] = VIEW_COPY[view];
  return `<header class="page-head"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1></div>${action}</header>`;
}

function toast(message) {
  clearTimeout(toastTimer);
  toastElement.textContent = message;
  toastElement.classList.add("show");
  toastTimer = setTimeout(() => toastElement.classList.remove("show"), 3200);
}

function render() {
  const views = {
    dashboard: dashboardView,
    recipes: recipesView,
    batches: batchesView,
    starter: starterView,
    orders: ordersView,
    costs: costsView,
    backup: backupView
  };
  app.innerHTML = views[ui.view]();
  document.querySelectorAll(".app-nav [data-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === ui.view);
    if (button.dataset.view === ui.view) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  document.title = `${VIEW_COPY[ui.view][0]} · The Bread Ledger`;
}

function dashboardView() {
  const activeBatches = state.batches.filter((batch) => batch.stage !== "Completed");
  const openOrders = state.orders.filter((order) => !order.done);
  const openRevenue = openOrders.reduce((total, order) => total + calculateOrderTotal(order), 0);
  const upcomingOrders = [...openOrders]
    .sort((a, b) => String(a.pickup || "9999").localeCompare(String(b.pickup || "9999")))
    .slice(0, 4);

  return `${pageHead("dashboard", `<button class="button primary" data-action="install">Install app</button>`)}
    <p class="lede">Everything you need for the next mix, fold, pickup, and bake—without digging through old notes.</p>
    <section class="stats" aria-label="Bakery overview">
      <div class="stat"><span>Active batches</span><strong>${activeBatches.length}</strong><em>${activeBatches.length ? "In production" : "Ready for a new bake"}</em></div>
      <div class="stat"><span>Open orders</span><strong>${openOrders.length}</strong><em>${openOrders.filter((order) => !order.paid).length} awaiting payment</em></div>
      <div class="stat"><span>Open revenue</span><strong>${money(openRevenue)}</strong><em>Before ingredient costs</em></div>
    </section>

    <section class="panel">
      <div class="panel-head"><div><p class="eyebrow">Quick start</p><h2>What are you working on?</h2></div></div>
      <div class="quick-grid">
        <button class="quick-action" data-view="recipes"><span class="quick-icon" aria-hidden="true">◫</span><b>Scale a recipe</b><span>Choose yield, starter, or flour</span></button>
        <button class="quick-action" data-view="batches"><span class="quick-icon" aria-hidden="true">◷</span><b>Log a batch</b><span>Record folds and fermentation</span></button>
        <button class="quick-action" data-view="orders"><span class="quick-icon" aria-hidden="true">◇</span><b>Add an order</b><span>Track payment and pickup</span></button>
      </div>
    </section>

    <div class="grid" style="margin-top:18px">
      <section class="panel flat">
        <div class="panel-head"><div><p class="eyebrow">In production</p><h2>Active batches</h2></div><button class="button small-button ghost" data-view="batches">View all</button></div>
        ${activeBatches.length ? `<div class="list">${activeBatches.slice(0, 4).map((batch) => `
          <div class="list-item"><div><strong>${esc(batch.name)}</strong><p>${formatDate(batch.created, { time: true })} · ${fmt(sumIngredients(batch.ingredients))}g</p></div><span class="badge">${esc(batch.stage || "Mixed")}</span></div>`).join("")}</div>` : emptyInline("No active batches", "Scale a recipe and start a batch when you're ready.")}
      </section>
      <section class="panel flat">
        <div class="panel-head"><div><p class="eyebrow">Next up</p><h2>Upcoming pickups</h2></div><button class="button small-button ghost" data-view="orders">View all</button></div>
        ${upcomingOrders.length ? `<div class="list">${upcomingOrders.map((order) => `
          <div class="list-item"><div><strong>${esc(order.customer)}</strong><p>${esc(orderItemsSummary(order))} · ${formatDate(order.pickup, { time: true })}</p></div><span class="badge ${order.paid ? "" : "warm"}">${order.paid ? "Paid" : "Unpaid"}</span></div>`).join("")}</div>` : emptyInline("No open pickups", "New customer orders will appear here.")}
      </section>
    </div>`;
}

function emptyInline(title, text) {
  return `<div class="empty"><div class="empty-symbol" aria-hidden="true">⌁</div><h3>${title}</h3><p>${text}</p></div>`;
}

function selectedRecipe() {
  if (!state.recipes[ui.recipeIndex]) ui.recipeIndex = 0;
  return state.recipes[ui.recipeIndex];
}

function currentScale() {
  return scaleRecipe(selectedRecipe(), ui.scale);
}

function scaleResultMarkup() {
  try {
    const result = currentScale();
    return `<div class="scale-summary">
      <div><span>Yield</span><strong>${fmt(result.yieldCount)} pieces</strong></div>
      <div><span>Piece weight</span><strong>${fmt(result.pieceWeight)}g</strong></div>
      <div><span>Total dough</span><strong>${fmt(result.total)}g</strong></div>
    </div>
    <table class="ingredient-list"><thead><tr><th>Ingredient</th><th>Weight</th></tr></thead><tbody>
      ${Object.entries(result.ingredients).map(([name, grams]) => `<tr><td>${esc(name)}</td><td>${fmt(grams)} g</td></tr>`).join("")}
    </tbody></table>
    ${Object.keys(result.finishingIngredients).length ? `<h3 style="margin:22px 0 4px">Finishing glaze</h3><p class="muted small" style="margin-top:0">Scaled separately and not included in the target dough weight.</p><table class="ingredient-list"><tbody>${Object.entries(result.finishingIngredients).map(([name, grams]) => `<tr><td>${esc(name)}</td><td>${fmt(grams)} g</td></tr>`).join("")}</tbody></table>` : ""}
    <p class="muted small">${fmt(result.hydration)}% hydration (starter assumed 100% hydration). ${ui.scale.mode === "count" ? "" : "Yield is rounded to the nearest even count."}</p>`;
  } catch (error) {
    return `<div class="callout"><div aria-hidden="true">!</div><p>${esc(error.message)}</p></div>`;
  }
}

function recipesView() {
  const recipe = selectedRecipe();
  const amountLabel = ui.scale.mode === "count" ? "Number of pieces" : ui.scale.mode === "starter" ? "Available starter (g)" : "Available flour (g)";
  return `${pageHead("recipes", `<button class="button" data-action="print">Print recipe</button>`)}
    <div class="grid">
      <section class="panel">
        <div class="field"><label for="recipe-select">Recipe</label><select id="recipe-select">
          ${state.recipes.map((item, index) => `<option value="${index}" ${index === ui.recipeIndex ? "selected" : ""}>${esc(item.name)}</option>`).join("")}
        </select></div>
        <h2 class="recipe-title">${esc(recipe.name)}</h2>
        <span class="badge warm">${esc(recipe.status || "Recipe")}</span>

        <div class="field" style="margin-top:24px"><label>Scale by</label><div class="segmented" role="group" aria-label="Scale recipe by">
          ${[["count", "Yield"], ["starter", "Starter"], ["flour", "Flour"]].map(([value, label]) => `<button type="button" class="${ui.scale.mode === value ? "active" : ""}" data-action="scale-mode" data-mode="${value}">${label}</button>`).join("")}
        </div></div>
        <div class="form-grid">
          <div class="field"><label for="scale-amount">${amountLabel}</label><input id="scale-amount" type="number" min="0.1" step="0.1" value="${esc(ui.scale.amount)}"></div>
          <div class="field"><label for="scale-weight">Target piece weight (g)</label><input id="scale-weight" type="number" min="1" step="1" value="${esc(ui.scale.pieceWeight)}"></div>
        </div>
        <div id="scale-result">${scaleResultMarkup()}</div>
        <div class="actions"><button class="button primary" data-action="start-batch">Start this batch</button><button class="button" data-action="save-variation">Save as variation</button></div>
      </section>

      <section class="panel flat">
        <div class="panel-head"><div><p class="eyebrow">Method</p><h2>Make it</h2></div></div>
        <p>${esc(recipe.method)}</p>
        <div class="recipe-notes">
          <div class="note-row"><b>Bulk fermentation</b><span>${esc(recipe.bulk)}</span></div>
          <div class="note-row"><b>Oven</b><span>${esc(recipe.oven || recipe.temp)}</span></div>
          <div class="note-row"><b>Internal temperature</b><span>${esc(recipe.internal)}</span></div>
        </div>
      </section>
    </div>`;
}

function batchesView() {
  const sorted = [...state.batches].sort((a, b) => String(b.created).localeCompare(String(a.created)));
  return `${pageHead("batches", `<button class="button primary" data-view="recipes">Start a batch</button>`)}
    ${sorted.length ? `<div class="list">${sorted.map(batchCard).join("")}</div>` : `<section class="panel">${emptyInline("Your journal is ready", "Start from a scaled recipe. Its ingredients and method will be saved with the batch.")}<div class="actions" style="justify-content:center"><button class="button primary" data-view="recipes">Scale a recipe</button></div></section>`}`;
}

function batchCard(batch) {
  const complete = batch.stage === "Completed";
  const events = [...(batch.events || [])].reverse();
  return `<article class="panel batch-card" data-batch-id="${esc(batch.id)}">
    <div class="panel-head"><div><p class="eyebrow">${formatDate(batch.created, { year: true, time: true })}</p><h2>${esc(batch.name)}</h2><div class="batch-meta"><span class="badge ${complete ? "gray" : ""}">${esc(batch.stage || "Mixed")}</span><span class="badge warm">${fmt(sumIngredients(batch.ingredients))}g dough</span></div></div>
      <button class="button small-button ghost" data-action="complete-batch">${complete ? "Reopen" : "Mark complete"}</button>
    </div>
    <details><summary>Recipe snapshot & baking instructions</summary><div class="details-body">
      <table class="ingredient-list"><tbody>${Object.entries(batch.ingredients || {}).map(([name, grams]) => `<tr><td>${esc(name)}</td><td>${fmt(grams)} g</td></tr>`).join("")}</tbody></table>
      ${Object.keys(batch.finishingIngredients || {}).length ? `<h3 style="margin:20px 0 4px">Finishing glaze</h3><table class="ingredient-list"><tbody>${Object.entries(batch.finishingIngredients).map(([name, grams]) => `<tr><td>${esc(name)}</td><td>${fmt(grams)} g</td></tr>`).join("")}</tbody></table>` : ""}
      <p>${esc(batch.recipe?.method)}</p><p><strong>Bulk:</strong> ${esc(batch.recipe?.bulk)}</p><p><strong>Oven:</strong> ${esc(batch.recipe?.oven || batch.recipe?.temp)} · ${esc(batch.recipe?.internal)} internal</p>
    </div></details>
    <div class="batch-controls" style="margin-top:18px">
      <div class="form-grid three">
        <div class="field"><label>Stage</label><select data-field="stage">${STAGES.map((stage) => `<option ${stage === batch.stage ? "selected" : ""}>${stage}</option>`).join("")}</select></div>
        <div class="field"><label>Dough °F</label><input data-field="temperature" type="number" inputmode="decimal" placeholder="Optional"></div>
        <div class="field"><label>Growth %</label><input data-field="rise" type="number" inputmode="decimal" placeholder="Optional"></div>
      </div>
      <button class="button primary" data-action="log-batch">Log stage now</button>
    </div>
    ${events.length ? `<ol class="timeline">${events.map((event) => `<li><strong>${esc(event.stage)}</strong> · ${formatDate(event.time, { time: true })}${event.temp ? ` · ${esc(event.temp)}°F` : ""}${event.rise ? ` · ${esc(event.rise)}% growth` : ""}</li>`).join("")}</ol>` : `<p class="muted small">No stage entries yet.</p>`}
    <div class="field"><label>Results & notes</label><textarea data-field="batch-notes" placeholder="Crumb, timing, changes for next time…">${esc(batch.notes || "")}</textarea></div>
    <div class="field"><label>Batch photo</label><input data-field="batch-photo" type="file" accept="image/*">${batch.photo ? `<img class="batch-photo" src="${esc(batch.photo)}" alt="Photo of ${esc(batch.name)} batch">` : ""}</div>
    <div class="actions"><button class="button danger small-button" data-action="delete-batch">Delete batch</button></div>
  </article>`;
}

function starterResultMarkup() {
  try {
    const result = calculateStarter(ui.starter);
    return `<div class="scale-summary"><div><span>Total starter</span><strong>${fmt(result.target)}g</strong></div><div><span>Flour</span><strong>${fmt(result.flour)}g</strong></div><div><span>Water</span><strong>${fmt(result.water)}g</strong></div></div>
      <table class="ingredient-list"><tbody><tr><td>Existing starter</td><td>${fmt(result.seed)} g</td></tr><tr><td>Water</td><td>${fmt(result.water)} g</td></tr><tr><td>Flour</td><td>${fmt(result.flour)} g</td></tr></tbody></table>
      <p class="muted small">Feeding ratio 1:${fmt(result.ratio)}:${fmt(result.ratio)} · Assumes a 100% hydration starter.</p>`;
  } catch (error) {
    return `<div class="callout"><div aria-hidden="true">!</div><p>${esc(error.message)}</p></div>`;
  }
}

function starterView() {
  return `${pageHead("starter")}
    <div class="grid">
      <section class="panel">
        <div class="field"><label for="starter-needed">Starter needed for recipes (g)</label><input id="starter-needed" type="number" min="0" value="${esc(ui.starter.needed)}"></div>
        <div class="field"><label for="starter-reserve">Reserve after mixing (g)</label><input id="starter-reserve" type="number" min="0" value="${esc(ui.starter.reserve)}"></div>
        <div class="field"><label for="starter-seed">Existing starter (g)</label><input id="starter-seed" type="number" min="0.1" value="${esc(ui.starter.seed)}"></div>
      </section>
      <section class="panel tint"><p class="eyebrow">Your feeding</p><div id="starter-result">${starterResultMarkup()}</div><div class="callout" style="margin-top:20px"><div aria-hidden="true">◷</div><p><b>Timing is flexible</b>Wait until the starter is active and near peak. Temperature and feeding ratio determine how long that takes.</p></div></section>
    </div>`;
}

function suggestedOrderPrice(product, units) {
  try { return calculateOrderSubtotal(units, pricingForRecipe(product)); }
  catch { return { subtotal: 0, bundles: 0, singles: Number(units) || 0, unitPrice: 0, hasBundle: false }; }
}

function orderPriceNote(product, units) {
  const suggestion = suggestedOrderPrice(product, units);
  if (!suggestion.subtotal) return "No saved price yet. Enter this order's subtotal or save pricing under Costs.";
  const parts = [];
  if (suggestion.bundles) parts.push(`${suggestion.bundles} bundle${suggestion.bundles === 1 ? "" : "s"}`);
  if (suggestion.singles) parts.push(`${suggestion.singles} single${suggestion.singles === 1 ? "" : "s"} at ${money(suggestion.unitPrice)}`);
  return `Suggested from saved pricing: ${parts.join(" + ")} = ${money(suggestion.subtotal)}.`;
}

function orderItemMarkup(item) {
  return `<div class="order-line" data-order-item data-item-id="${esc(item.id || nextId("draft"))}">
    <div class="field wide"><label>Recipe</label><select data-field="item-product">${state.recipes.map((recipe) => `<option ${recipe.name === item.product ? "selected" : ""}>${esc(recipe.name)}</option>`).join("")}</select></div>
    <div class="field"><label>Quantity</label><input data-field="item-units" type="number" min="1" step="1" inputmode="numeric" value="${esc(item.units)}" required></div>
    <div class="field"><label>Subtotal ($)</label><input data-field="item-subtotal" type="number" min="0" step="0.01" inputmode="decimal" value="${Number.isFinite(Number(item.subtotal)) ? Number(item.subtotal).toFixed(2) : ""}" required></div>
    <button class="button danger small-button order-line-remove" type="button" data-action="remove-order-item" aria-label="Remove this bread item">Remove</button>
    <p class="muted small order-price-note" data-role="item-pricing-note">${orderPriceNote(item.product, item.units)}</p>
  </div>`;
}

function updateOrderItemSuggestedPrice(row) {
  const product = row?.querySelector('[data-field="item-product"]')?.value;
  const units = row?.querySelector('[data-field="item-units"]')?.value;
  const subtotal = row?.querySelector('[data-field="item-subtotal"]');
  const note = row?.querySelector('[data-role="item-pricing-note"]');
  if (!product || !subtotal || !note) return;
  const suggestion = suggestedOrderPrice(product, units);
  subtotal.value = suggestion.subtotal ? suggestion.subtotal.toFixed(2) : "";
  note.textContent = orderPriceNote(product, units);
}

function ordersView() {
  const sorted = [...state.orders].sort((a, b) => Number(a.done) - Number(b.done) || String(a.pickup || "9999").localeCompare(String(b.pickup || "9999")));
  const openRevenue = state.orders.filter((order) => !order.done).reduce((total, order) => total + calculateOrderTotal(order), 0);
  const extrasTotal = state.orders.reduce((total, order) => total + (Number(order.extra) || 0), 0);
  const defaultProduct = state.recipes[0]?.name || "";
  const defaultUnits = 6;
  const defaultItem = { id: nextId("draft"), product: defaultProduct, units: defaultUnits, subtotal: suggestedOrderPrice(defaultProduct, defaultUnits).subtotal };
  return `${pageHead("orders")}
    <div class="grid">
      <section class="panel">
        <div class="panel-head"><div><p class="eyebrow">New order</p><h2>Add a customer order</h2></div></div>
        <form id="order-form">
          <div class="form-grid"><div class="field"><label for="customer">Customer</label><input id="customer" name="customer" autocomplete="name" required></div><div class="field"><label for="contact">Phone or contact</label><input id="contact" name="contact" autocomplete="tel" placeholder="Optional"></div></div>
          <div class="order-items-head"><div><p class="eyebrow">Bread items</p><p class="muted small">Keep every kind of bread for this customer in one order.</p></div><button class="button small-button" type="button" data-action="add-order-item">Add another item</button></div>
          <div id="order-items">${orderItemMarkup(defaultItem)}</div>
          <div class="form-grid">
            <div class="field"><label for="fulfillment">Fulfillment</label><select id="fulfillment" name="fulfillment"><option>Pickup</option><option>Delivery</option></select></div>
            <div class="field"><label for="pickup">Pickup or delivery time</label><input id="pickup" name="pickup" type="datetime-local"></div>
            <div class="field wide"><label for="address">Delivery address</label><input id="address" name="address" autocomplete="street-address" placeholder="Optional for pickup"></div>
            <div class="field"><label for="delivery-fee">Delivery fee ($)</label><input id="delivery-fee" name="deliveryFee" type="number" min="0" step="0.01" inputmode="decimal" value="0"></div>
            <div class="field"><label for="extra">Extra / tip ($)</label><input id="extra" name="extra" type="number" min="0" step="0.01" inputmode="decimal" value="0"></div>
            <div class="field"><label for="payment-method">Payment method</label><select id="payment-method" name="paymentMethod"><option value="">Not recorded</option><option>Cash</option><option>Venmo</option><option>Zelle</option><option>Card</option><option>Other</option></select></div>
            <div class="field wide"><label for="order-notes">Order notes</label><textarea id="order-notes" name="notes" placeholder="Special requests, where to leave it, packaging, allergies…"></textarea></div>
          </div>
          <button class="button primary" type="submit">Add order</button>
        </form>
      </section>
      <section class="panel flat">
        <p class="eyebrow">Open order revenue</p><p class="revenue">${money(openRevenue)}</p><p class="muted small">Includes recorded extras. Gross revenue before ingredients, packaging, labor, and utilities.</p>
        <p class="eyebrow" style="margin-top:24px">Tips & extras recorded</p><p class="revenue">${money(extrasTotal)}</p>
        <div class="callout" style="margin-top:22px"><div aria-hidden="true">◎</div><p><b>Customer privacy</b>Orders stay only in this browser and are never included in the public GitHub code.</p></div>
      </section>
    </div>
    <section style="margin-top:28px"><div class="panel-head"><div><p class="eyebrow">Order book</p><h2>Pickups, deliveries & payments</h2></div></div>
      ${sorted.length ? `<div class="list">${sorted.map((order) => {
        const extra = Number(order.extra) || 0;
        const deliveryFee = Number(order.deliveryFee) || 0;
        const itemSubtotal = orderItemsSubtotal(order);
        const detailParts = [order.fulfillment || "Pickup", formatDate(order.pickup, { year: true, time: true })];
        if (order.paymentMethod) detailParts.push(order.paymentMethod);
        return `<article class="panel flat" data-order-id="${esc(order.id)}">
          <div class="panel-head"><div><h3>${esc(order.customer)}</h3><p class="muted small">${esc(detailParts.join(" · "))}</p>${order.contact ? `<p class="muted small">${esc(order.contact)}</p>` : ""}</div><strong data-order-total>${money(calculateOrderTotal(order))}</strong></div>
          <div class="order-item-summary-list">${orderItems(order).map((item) => `<div class="order-item-summary"><span>${esc(item.units)} × ${esc(item.product)}</span><strong>${money(item.subtotal)}</strong></div>`).join("")}</div>
          ${order.address ? `<p class="order-detail"><b>Address:</b> ${esc(order.address)}</p>` : ""}
          ${order.notes ? `<p class="order-detail"><b>Notes:</b> ${esc(order.notes)}</p>` : ""}
          ${(deliveryFee || extra) ? `<p class="muted small order-breakdown">${money(itemSubtotal)} bread${deliveryFee ? ` + ${money(deliveryFee)} delivery` : ""}${extra ? ` + ${money(extra)} extra` : ""}</p>` : ""}
          <div class="order-actions"><label class="check-row"><input data-field="order-paid" type="checkbox" ${order.paid ? "checked" : ""}> Paid</label><label class="check-row"><input data-field="order-done" type="checkbox" ${order.done ? "checked" : ""}> Fulfilled</label><label style="margin:0">Extra / tip ($)<input data-field="order-extra" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(extra)}" style="width:110px;margin-left:7px"></label><button class="button danger small-button" data-action="delete-order">Delete</button></div>
        </article>`;
      }).join("")}</div>` : `<section class="panel">${emptyInline("No orders yet", "Add the first customer order with the form above.")}</section>`}
    </section>`;
}

function allIngredientNames() {
  return [...new Set(state.recipes.flatMap((recipe) => [
    ...Object.keys(recipe.ingredients || {}),
    ...Object.keys(recipe.finishingIngredients || {})
  ]))].sort((a, b) => a.localeCompare(b));
}

function selectedCostRecipe() {
  return state.recipes[ui.costRecipeIndex] || state.recipes[0];
}

function pricingForRecipe(name) {
  return state.pricing[name] || { unitPrice: "", bundleQuantity: "", bundlePrice: "" };
}

function selectedPricing() {
  return pricingForRecipe(selectedCostRecipe()?.name);
}

function setSelectedPricing(field, value) {
  const name = selectedCostRecipe().name;
  state.pricing[name] = { ...pricingForRecipe(name), [field]: value };
  saveState();
  updateCostResult();
}

function activeLaborMinutes() {
  return state.labor.minutesByRecipe[selectedCostRecipe()?.name] ?? "";
}

function suggestedActiveLaborMinutes() {
  return DEFAULT_ACTIVE_MINUTES[selectedCostRecipe()?.name] ?? 45;
}

function costResultMarkup() {
  try {
    const recipe = selectedCostRecipe();
    const pricing = selectedPricing();
    const result = calculateUnitCost(recipe, state.costs, ui.costPieceWeight, pricing.unitPrice, {
      hourlyRate: state.labor.hourlyRate,
      activeMinutes: activeLaborMinutes()
    });
    if (result.missing.length) return `<div class="callout"><div aria-hidden="true">i</div><p><b>Add ${result.missing.length} price${result.missing.length === 1 ? "" : "s"} to finish</b>Missing: ${esc(result.missing.join(", "))}</p></div>`;
    const bundleQuantity = Number(pricing.bundleQuantity);
    const bundlePrice = Number(pricing.bundlePrice);
    const hasBundle = Number.isInteger(bundleQuantity) && bundleQuantity > 0 && Number.isFinite(bundlePrice) && bundlePrice >= 0;
    const bundleCost = result.totalUnitCost * bundleQuantity;
    const bundleMargin = bundlePrice - bundleCost;
    const hasUnitPrice = pricing.unitPrice !== "" && Number.isFinite(Number(pricing.unitPrice));
    return `<div class="scale-summary"><div><span>Ingredients</span><strong>${money(result.unitCost)}</strong></div><div><span>Labor</span><strong>${money(result.laborUnitCost)}</strong></div><div><span>True cost</span><strong>${money(result.totalUnitCost)}</strong></div></div>
      ${hasUnitPrice ? `<div class="callout"><div aria-hidden="true">1</div><p><b>${money(result.margin)} margin per single roll</b>${money(pricing.unitPrice)} price · ${money(result.totalUnitCost)} true cost</p></div>` : ""}
      ${hasBundle ? `<div class="callout" style="margin-top:10px"><div aria-hidden="true">${bundleQuantity}</div><p><b>${money(bundleMargin)} margin on ${bundleQuantity} for ${money(bundlePrice)}</b>${money(bundlePrice / bundleQuantity)} effective price per roll · ${money(bundleCost)} true bundle cost</p></div>` : ""}
      ${!hasUnitPrice && !hasBundle ? `<div class="callout"><div aria-hidden="true">$</div><p><b>Add a single or bundle price</b>Saved pricing will also prefill new customer orders.</p></div>` : ""}
      <p class="muted small">${fmt(result.batchYield)} pieces per base batch · ${money(result.laborBatchCost)} labor per batch. Packaging, utilities, transaction fees, and overhead are not yet included.</p>`;
  } catch (error) {
    return `<div class="callout"><div aria-hidden="true">!</div><p>${esc(error.message)}</p></div>`;
  }
}

function costsView() {
  return `${pageHead("costs")}
    <div class="grid">
      <section class="panel">
        <div class="panel-head"><div><p class="eyebrow">Price book</p><h2>Cost per kilogram</h2></div></div>
        <p class="muted small">Use the amount you actually pay, including tax or shipping when helpful. Aquafaba starts at $0 because it is treated as a chickpea byproduct, but you can change it.</p>
        <div class="form-grid">${allIngredientNames().map((name) => `<div class="field"><label>${esc(name)} ($/kg)</label><input data-field="ingredient-cost" data-name="${esc(name)}" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(state.costs[name] ?? "")}" placeholder="0.00"></div>`).join("")}</div>
      </section>
      <section class="panel wheat">
        <div class="panel-head"><div><p class="eyebrow">Margin check</p><h2>Cost per piece</h2></div></div>
        <div class="field"><label for="cost-recipe">Recipe</label><select id="cost-recipe">${state.recipes.map((recipe, index) => `<option value="${index}" ${index === ui.costRecipeIndex ? "selected" : ""}>${esc(recipe.name)}</option>`).join("")}</select></div>
        <div class="form-grid"><div class="field"><label for="cost-weight">Piece weight (g)</label><input id="cost-weight" type="number" min="1" value="${esc(ui.costPieceWeight)}"></div><div class="field"><label for="selling-price">Single-roll price ($)</label><input id="selling-price" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(selectedPricing().unitPrice)}" placeholder="0.00"></div><div class="field"><label for="bundle-quantity">Bundle quantity</label><input id="bundle-quantity" type="number" min="1" step="1" inputmode="numeric" value="${esc(selectedPricing().bundleQuantity)}" placeholder="5"></div><div class="field"><label for="bundle-price">Bundle price ($)</label><input id="bundle-price" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(selectedPricing().bundlePrice)}" placeholder="15.00"></div><div class="field"><label for="hourly-rate">Your hourly rate ($)</label><input id="hourly-rate" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(state.labor.hourlyRate)}" placeholder="25.00"></div><div class="field"><label for="active-minutes">Active labor per batch (minutes)</label><input id="active-minutes" type="number" min="0" step="1" inputmode="numeric" value="${esc(activeLaborMinutes())}" placeholder="${esc(suggestedActiveLaborMinutes())}"><button class="button small-button labor-suggestion" type="button" data-action="use-labor-estimate">Use ${esc(suggestedActiveLaborMinutes())}-minute estimate</button></div></div>
        <p class="muted small">The starting estimate counts hands-on mixing, folds, shaping, finishing, oven handling, and basic cleanup—not fermentation, proofing, or baking time. Adjust it after timing your own process.</p>
        <div id="cost-result">${costResultMarkup()}</div>
      </section>
    </div>`;
}

function storageSize() {
  return new Blob([JSON.stringify(state)]).size;
}

function backupView() {
  const size = storageSize();
  return `${pageHead("backup")}
    <div class="grid">
      <section class="panel">
        <div class="panel-head"><div><p class="eyebrow">Export</p><h2>Download a full backup</h2></div></div>
        <p>Your recipes, batches, notes, orders, pricing, costs, labor settings, and compressed photos will be saved as one JSON file.</p>
        <p class="muted small">Current ledger size: ${size > 1024 * 1024 ? `${fmt(size / 1024 / 1024, 2)} MB` : `${fmt(size / 1024, 1)} KB`}</p>
        <button class="button primary" data-action="export-backup">Download backup</button>
      </section>
      <section class="panel flat">
        <div class="panel-head"><div><p class="eyebrow">Restore</p><h2>Open a previous backup</h2></div></div>
        <p>Restoring replaces the ledger currently saved in this browser. Export the current ledger first if you may need it later.</p>
        <label for="restore-file">Choose a Bread Ledger JSON file</label><input id="restore-file" type="file" accept="application/json,.json">
      </section>
    </div>
    <section class="panel tint" style="margin-top:18px"><div class="panel-head"><div><p class="eyebrow">How storage works</p><h2>Private by default</h2></div></div><p>This app has no account or cloud database. Your bakery records stay in this browser on this device. The public website contains only the app itself and the six starter recipes.</p><p class="muted small">For a new phone or computer: export a backup here, open The Bread Ledger on the new device, then restore the file.</p></section>
    <section class="panel danger-zone" style="margin-top:18px"><div class="panel-head"><div><p class="eyebrow">Danger zone</p><h2>Reset this device</h2></div></div><p>Remove every saved batch, order, custom recipe, cost, and photo from this browser, then restore the six original recipes.</p><button class="button danger" data-action="reset-ledger">Reset all local data</button></section>`;
}

function updateScaleResult() {
  const target = document.querySelector("#scale-result");
  if (target) target.innerHTML = scaleResultMarkup();
}

function updateStarterResult() {
  const target = document.querySelector("#starter-result");
  if (target) target.innerHTML = starterResultMarkup();
}

function updateCostResult() {
  const target = document.querySelector("#cost-result");
  if (target) target.innerHTML = costResultMarkup();
}

function openVariationDialog() {
  const recipe = selectedRecipe();
  let scaled;
  let scaledFinishing;
  try {
    const result = currentScale();
    scaled = result.ingredients;
    scaledFinishing = result.finishingIngredients;
  } catch {
    scaled = recipe.ingredients;
    scaledFinishing = recipe.finishingIngredients || {};
  }
  dialogContent.innerHTML = `<form id="variation-form" class="dialog-body">
    <div class="dialog-head"><div><p class="eyebrow">Custom recipe</p><h2 id="dialog-title">Save this variation</h2><p class="muted small">The scaled quantities become the new recipe's base batch.</p></div><button class="icon-button" type="button" data-action="close-dialog" aria-label="Close">×</button></div>
    <div class="field"><label for="variation-name">Recipe name</label><input id="variation-name" name="name" value="${esc(recipe.name)} variation" required></div>
    <div class="field"><label for="variation-status">Label</label><input id="variation-status" name="status" value="Custom variation"></div>
    <div class="form-grid">${Object.entries(scaled).map(([name, grams]) => `<div class="field"><label>${esc(name)} (g)</label><input data-ingredient="${esc(name)}" type="number" min="0" step="0.1" value="${grams.toFixed(1)}" required></div>`).join("")}</div>
    ${Object.keys(scaledFinishing).length ? `<h3>Finishing glaze</h3><div class="form-grid">${Object.entries(scaledFinishing).map(([name, grams]) => `<div class="field"><label>${esc(name)} (g)</label><input data-finishing-ingredient="${esc(name)}" type="number" min="0" step="0.1" value="${grams.toFixed(1)}" required></div>`).join("")}</div>` : ""}
    <div class="field"><label for="variation-method">Method</label><textarea id="variation-method" name="method">${esc(recipe.method)}</textarea></div>
    <div class="field"><label for="variation-bulk">Bulk fermentation</label><input id="variation-bulk" name="bulk" value="${esc(recipe.bulk)}"></div>
    <div class="field"><label for="variation-oven">Oven</label><input id="variation-oven" name="oven" value="${esc(recipe.oven || recipe.temp)}"></div>
    <div class="field"><label for="variation-internal">Internal temperature</label><input id="variation-internal" name="internal" value="${esc(recipe.internal)}"></div>
    <div class="actions"><button class="button primary" type="submit">Save recipe</button><button class="button" type="button" data-action="close-dialog">Cancel</button></div>
  </form>`;
  dialog.showModal();
  document.querySelector("#variation-name")?.select();
}

async function compressPhoto(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const image = await new Promise((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = reject;
    element.src = dataUrl;
  });
  const max = 1200;
  const scale = Math.min(1, max / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.72);
}

document.addEventListener("click", async (event) => {
  const viewButton = event.target.closest("[data-view]");
  if (viewButton) {
    ui.view = viewButton.dataset.view;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    app.focus({ preventScroll: true });
    return;
  }

  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;

  if (action === "add-order-item") {
    const product = state.recipes[0]?.name || "";
    const units = 1;
    const item = { id: nextId("draft"), product, units, subtotal: suggestedOrderPrice(product, units).subtotal };
    document.querySelector("#order-items")?.insertAdjacentHTML("beforeend", orderItemMarkup(item));
    return;
  }

  if (action === "remove-order-item") {
    const rows = document.querySelectorAll("[data-order-item]");
    if (rows.length <= 1) return toast("An order needs at least one bread item.");
    button.closest("[data-order-item]")?.remove();
    return;
  }

  if (action === "use-labor-estimate") {
    state.labor.minutesByRecipe[selectedCostRecipe().name] = suggestedActiveLaborMinutes();
    saveState();
    render();
    toast("Suggested active labor time applied.");
    return;
  }

  if (action === "scale-mode") {
    ui.scale.mode = button.dataset.mode;
    const recipe = selectedRecipe();
    ui.scale.amount = ui.scale.mode === "count" ? 22 : recipe.ingredients[ui.scale.mode === "starter" ? "Starter" : "Flour"] || 1;
    render();
  }

  if (action === "start-batch") {
    try {
      const recipe = selectedRecipe();
      const result = currentScale();
      state.batches.unshift({
        id: nextId("batch"), name: recipe.name, recipe: structuredClone(recipe),
        ingredients: result.ingredients, finishingIngredients: result.finishingIngredients,
        created: new Date().toISOString(), events: [], notes: "", stage: "Mixed", photo: ""
      });
      saveState();
      ui.view = "batches";
      render();
      toast("Batch started and recipe snapshot saved.");
    } catch (error) { toast(error.message); }
  }

  if (action === "save-variation") openVariationDialog();
  if (action === "close-dialog") dialog.close();
  if (action === "print") window.print();

  const batchCardElement = button.closest("[data-batch-id]");
  if (batchCardElement) {
    const batch = state.batches.find((item) => String(item.id) === batchCardElement.dataset.batchId);
    if (!batch) return;
    if (action === "log-batch") {
      const stage = batchCardElement.querySelector('[data-field="stage"]').value;
      const temp = batchCardElement.querySelector('[data-field="temperature"]').value;
      const rise = batchCardElement.querySelector('[data-field="rise"]').value;
      batch.stage = stage;
      batch.events.push({ time: new Date().toISOString(), stage, temp, rise });
      saveState(); render(); toast(`${stage} logged.`);
    }
    if (action === "complete-batch") {
      batch.stage = batch.stage === "Completed" ? "Baked" : "Completed";
      batch.events.push({ time: new Date().toISOString(), stage: batch.stage, temp: "", rise: "" });
      saveState(); render();
    }
    if (action === "delete-batch" && confirm(`Delete the ${batch.name} batch? This cannot be undone.`)) {
      state.batches = state.batches.filter((item) => item !== batch);
      saveState(); render(); toast("Batch deleted.");
    }
  }

  const orderCard = button.closest("[data-order-id]");
  if (orderCard && action === "delete-order") {
    const order = state.orders.find((item) => item.id === orderCard.dataset.orderId);
    if (order && confirm(`Delete ${order.customer}'s order?`)) {
      state.orders = state.orders.filter((item) => item !== order);
      saveState(); render(); toast("Order deleted.");
    }
  }

  if (action === "export-backup") {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `bread-ledger-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast("Backup downloaded.");
  }

  if (action === "reset-ledger" && confirm("Reset The Bread Ledger on this device? Export a backup first if you may need this data.")) {
    state = createInitialState();
    ui.recipeIndex = 0;
    ui.scale.pieceWeight = 96;
    saveState(); render(); toast("The ledger was reset.");
  }

  if (action === "install") {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = undefined;
    } else if (/iPad|iPhone|iPod/.test(navigator.userAgent)) {
      toast("On iPhone: tap Share, then Add to Home Screen.");
    } else {
      toast("Use your browser menu and choose Install app or Add to Home screen.");
    }
  }
});

document.addEventListener("input", (event) => {
  if (event.target.id === "scale-amount") { ui.scale.amount = event.target.value; updateScaleResult(); }
  if (event.target.id === "scale-weight") {
    ui.scale.pieceWeight = event.target.value;
    state.settings.defaultPieceWeight = Number(event.target.value) || 96;
    saveState(); updateScaleResult();
  }
  if (event.target.id === "starter-needed") { ui.starter.needed = event.target.value; updateStarterResult(); }
  if (event.target.id === "starter-reserve") { ui.starter.reserve = event.target.value; updateStarterResult(); }
  if (event.target.id === "starter-seed") { ui.starter.seed = event.target.value; updateStarterResult(); }
  if (event.target.id === "cost-weight") { ui.costPieceWeight = event.target.value; updateCostResult(); }
  if (event.target.id === "selling-price") setSelectedPricing("unitPrice", event.target.value);
  if (event.target.id === "bundle-quantity") setSelectedPricing("bundleQuantity", event.target.value);
  if (event.target.id === "bundle-price") setSelectedPricing("bundlePrice", event.target.value);
  if (event.target.id === "hourly-rate") {
    state.labor.hourlyRate = event.target.value;
    saveState(); updateCostResult();
  }
  if (event.target.id === "active-minutes") {
    state.labor.minutesByRecipe[selectedCostRecipe().name] = event.target.value;
    saveState(); updateCostResult();
  }
  if (event.target.dataset.field === "ingredient-cost") {
    state.costs[event.target.dataset.name] = event.target.value === "" ? "" : Number(event.target.value);
    saveState(); updateCostResult();
  }
  if (event.target.dataset.field === "batch-notes") {
    const card = event.target.closest("[data-batch-id]");
    const batch = state.batches.find((item) => String(item.id) === card?.dataset.batchId);
    if (batch) { batch.notes = event.target.value; saveState(); }
  }
  if (event.target.dataset.field === "item-units") updateOrderItemSuggestedPrice(event.target.closest("[data-order-item]"));
});

document.addEventListener("change", async (event) => {
  if (event.target.id === "recipe-select") {
    ui.recipeIndex = Number(event.target.value);
    const recipe = selectedRecipe();
    ui.scale.amount = ui.scale.mode === "count" ? ui.scale.amount : recipe.ingredients[ui.scale.mode === "starter" ? "Starter" : "Flour"] || 1;
    render();
  }
  if (event.target.id === "cost-recipe") { ui.costRecipeIndex = Number(event.target.value); render(); }
  if (event.target.dataset.field === "item-product") updateOrderItemSuggestedPrice(event.target.closest("[data-order-item]"));

  const orderCard = event.target.closest("[data-order-id]");
  if (orderCard && ["order-paid", "order-done", "order-extra"].includes(event.target.dataset.field)) {
    const order = state.orders.find((item) => item.id === orderCard.dataset.orderId);
    if (order) {
      if (event.target.dataset.field === "order-paid") order.paid = event.target.checked;
      if (event.target.dataset.field === "order-done") order.done = event.target.checked;
      if (event.target.dataset.field === "order-extra") order.extra = Math.max(0, Number(event.target.value) || 0);
      saveState();
      if (event.target.dataset.field === "order-extra") render();
    }
  }

  if (event.target.dataset.field === "batch-photo" && event.target.files?.[0]) {
    const card = event.target.closest("[data-batch-id]");
    const batch = state.batches.find((item) => String(item.id) === card?.dataset.batchId);
    if (!batch) return;
    try {
      toast("Compressing photo…");
      batch.photo = await compressPhoto(event.target.files[0]);
      saveState(); render(); toast("Batch photo saved.");
    } catch { toast("That photo could not be added."); }
  }

  if (event.target.id === "restore-file" && event.target.files?.[0]) {
    try {
      const restored = normalizeState(JSON.parse(await event.target.files[0].text()));
      if (confirm("Replace the ledger on this device with this backup?")) {
        state = restored;
        state.batches = state.batches.map((batch) => ({ ...batch, id: batch.id || nextId("batch"), events: Array.isArray(batch.events) ? batch.events : [] }));
        state.orders = state.orders.map((order) => ({ ...order, id: order.id || nextId("order") }));
        saveState(); render(); toast("Backup restored.");
      }
    } catch { toast("That file is not a valid Bread Ledger backup."); }
  }
});

document.addEventListener("submit", (event) => {
  if (event.target.id === "order-form") {
    event.preventDefault();
    const form = new FormData(event.target);
    const items = [...event.target.querySelectorAll("[data-order-item]")].map((row) => ({
      id: nextId("line"),
      product: row.querySelector('[data-field="item-product"]').value,
      units: Number(row.querySelector('[data-field="item-units"]').value),
      subtotal: Number(row.querySelector('[data-field="item-subtotal"]').value)
    }));
    const extra = Number(form.get("extra") || 0);
    const deliveryFee = Number(form.get("deliveryFee") || 0);
    const invalidItem = items.some((item) => !item.product || !Number.isInteger(item.units) || item.units <= 0 || !Number.isFinite(item.subtotal) || item.subtotal < 0);
    if (!items.length || invalidItem || !Number.isFinite(extra) || extra < 0 || !Number.isFinite(deliveryFee) || deliveryFee < 0) return toast("Enter valid quantities, subtotals, delivery fee, and extra amount.");
    state.orders.push({
      id: nextId("order"),
      customer: String(form.get("customer")).trim(),
      contact: String(form.get("contact") || "").trim(),
      items,
      fulfillment: String(form.get("fulfillment") || "Pickup"),
      pickup: String(form.get("pickup") || ""),
      address: String(form.get("address") || "").trim(),
      deliveryFee,
      extra,
      paymentMethod: String(form.get("paymentMethod") || ""),
      notes: String(form.get("notes") || "").trim(),
      paid: false,
      done: false
    });
    saveState(); render(); toast("Order added.");
  }

  if (event.target.id === "variation-form") {
    event.preventDefault();
    const form = new FormData(event.target);
    const ingredients = {};
    event.target.querySelectorAll("[data-ingredient]").forEach((input) => { ingredients[input.dataset.ingredient] = Number(input.value); });
    const finishingIngredients = {};
    event.target.querySelectorAll("[data-finishing-ingredient]").forEach((input) => { finishingIngredients[input.dataset.finishingIngredient] = Number(input.value); });
    if ([...Object.values(ingredients), ...Object.values(finishingIngredients)].some((value) => !Number.isFinite(value) || value < 0)) return toast("Use valid ingredient amounts.");
    state.recipes.push({
      name: String(form.get("name")).trim(), status: String(form.get("status")).trim() || "Custom variation", ingredients,
      finishingIngredients,
      method: String(form.get("method")), bulk: String(form.get("bulk")), oven: String(form.get("oven")), internal: String(form.get("internal"))
    });
    ui.recipeIndex = state.recipes.length - 1;
    saveState(); dialog.close(); render(); toast("Recipe variation saved.");
  }
});

dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
});

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  let refreshingForUpdate = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshingForUpdate) return;
    refreshingForUpdate = true;
    location.reload();
  });
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js")
    .then((registration) => registration.update())
    .catch((error) => console.warn("Offline mode unavailable", error)));
}

saveState();
render();
