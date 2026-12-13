import { loadPreferences, savePreferences, loadStats, DEFAULT_PREFS } from "../storage/settings";
import { type FilteringPreferences } from "../shared/types";

// State
let preferences: FilteringPreferences = { ...DEFAULT_PREFS };
let postsAnalyzed = 0;
let postsFiltered = 0;
let reelsFiltered = 0;

// DOM Elements
const toggleStrict = document.querySelector('button[data-mode="strict"]') as HTMLButtonElement;
const toggleCustom = document.querySelector('button[data-mode="custom"]') as HTMLButtonElement;
const statsValue = document.getElementById("posts-analyzed") as HTMLSpanElement;
const filteredValue = document.getElementById("posts-filtered") as HTMLSpanElement;

// Initialize
async function init() {
  // Load preferences from storage
  preferences = await loadPreferences();

  // Set initial toggle state
  if (toggleStrict && toggleCustom) {
    toggleStrict.classList.toggle("--active", preferences.mode === "STRICT");
    toggleCustom.classList.toggle("--active", preferences.mode === "CUSTOM");
  }

  // Load stats
  const stats = await loadStats();
  postsAnalyzed = stats.postsAnalyzed || 0;
  postsFiltered = stats.postsFiltered || 0;
  reelsFiltered = stats.reelsFiltered || 0;
  updateDashboardStats();

  // Set up event listeners
  setupEventListeners();
}

function setupEventListeners() {
  // Mode toggles
  if (toggleStrict) {
    toggleStrict.addEventListener("click", () => setMode("STRICT"));
  }
  if (toggleCustom) {
    toggleCustom.addEventListener("click", () => setMode("CUSTOM"));
  }
}

async function setMode(mode: "STRICT" | "CUSTOM") {
  preferences.mode = mode;
  await savePreferences(preferences);

  // Update UI
  if (toggleStrict && toggleCustom) {
    toggleStrict.classList.toggle("--active", mode === "STRICT");
    toggleCustom.classList.toggle("--active", mode === "CUSTOM");
  }
}

function updateDashboardStats() {
  if (statsValue) statsValue.textContent = postsAnalyzed.toString();
  if (filteredValue) filteredValue.textContent = postsFiltered.toString();
}

// Initialize
init().catch(console.error);

// Export for use by content script
export { postsAnalyzed, postsFiltered, reelsFiltered, preferences, init, updateDashboardStats };