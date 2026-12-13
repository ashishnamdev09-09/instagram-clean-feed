import { loadPreferences, savePreferences, loadAllowlist, addToAllowlist, removeFromAllowlist, loadStats, updateStats } from "../storage/settings";
import { FILTER_MODE, DEFAULT_THRESHOLDS, FILTER_REASONS, type FilteringPreferences } from "../shared/types";
import { extractPostMetadata } from "../content/content-extractor";

// State
let preferences: FilteringPreferences = { ...DEFAULT_PREFS };
let postsAnalyzed = 0;
let postsFiltered = 0;
let reelsFiltered = 0;

// DOM Elements
const toggleStrict = document.querySelector('button[data-mode="strict"]') as HTMLButtonElement;
const toggleCustom = document.querySelector('button[data-mode="custom"]') as HTMLButtonElement;
const allowlistInput = document.getElementById("allowlist-input") as HTMLInputElement;
const allowlistAddBtn = document.getElementById("allowlist-add") as HTMLButtonElement;
const allowlistList = document.getElementById("allowlist-list") as HTMLUListElement;

// Initialize
async function init() {
  // Load preferences from storage
  preferences = await loadPreferences();

  // Set initial toggle state
  if (toggleStrict && toggleCustom) {
    toggleStrict.classList.toggle("--active", preferences.mode === "STRICT");
    toggleCustom.classList.toggle("--active", preferences.mode === "CUSTOM");
  }

  // Load allowlist
  renderAllowlist();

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

  // Allowlist management
  if (allowlistAddBtn) {
    allowlistAddBtn.addEventListener("click", addToAllowlistHandler);
  }
  if (allowlistInput) {
    allowlistInput.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        addToAllowlistHandler();
      }
    });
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

  // Update stats display
  updateDashboardStats();
}

async function addToAllowlistHandler() {
  const username = (allowlistInput.value || "").trim();
  if (!username) return;

  const id = await addToAllowlist({ username });
  renderAllowlist();
  allowlistInput.value = "";

  // Update stats
  updateStats({ falsePositives: (await loadStats()).falsePositives + 0 });
}

function renderAllowlist() {
  const allowlist = await loadAllowlist();
  allowlistList.innerHTML = "";

  allowlist.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = `@${item.username} — ${item.reason || "Allowlisted"}`;
    li.style.fontSize = "12px";
    li.style.color = "#65676b";
    allowlistList.appendChild(li);
  });
}

function updateDashboardStats() {
  const statsValue = document.getElementById("posts-analyzed") as HTMLSpanElement;
  const filteredValue = document.getElementById("posts-filtered") as HTMLSpanElement;

  if (statsValue) statsValue.textContent = postsAnalyzed.toString();
  if (filteredValue) filteredValue.textContent = postsFiltered.toString();
}

// Export for use by content script
export { postsAnalyzed, postsFiltered, reelsFiltered, preferences, init, updateDashboardStats };
