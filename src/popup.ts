import { loadPreferences, savePreferences, loadStats, DEFAULT_PREFS } from "./storage/settings";
import { type FilteringPreferences, type FilterMode } from "./shared/types";

// DOM Elements
const modeToggles = document.querySelectorAll<HTMLElement>(".pg-toggle");
const strictToggle = document.querySelector<HTMLElement>('.pg-toggle[data-mode="strict"]');
const customToggle = document.querySelector<HTMLElement>('.pg-toggle[data-mode="custom"]');
const openSettingsBtn = document.getElementById("open-settings");
const postsAnalyzedEl = document.getElementById("posts-analyzed");
const postsFilteredEl = document.getElementById("posts-filtered");

// State
let preferences: FilteringPreferences = { ...DEFAULT_PREFS };

// Initialize
async function init() {
  // Load preferences and stats
  const prefs = await loadPreferences();
  const stats = await loadStats();

  // Update UI
  updateModeUI(prefs.mode);
  updateStatsUI(stats);

  // Set up toggle handlers
  modeToggles.forEach((toggle) => {
    toggle.addEventListener("click", () => {
      const mode = toggle.dataset.mode as FilterMode;
      toggleMode(mode);
    });
  });

  // Open settings
  if (openSettingsBtn) {
    openSettingsBtn.addEventListener("click", () => {
      chrome.runtime.openOptionsPage?.();
    });
  }
}

/**
 * Toggle between STRICT and CUSTOM modes
 */
function toggleMode(mode: FilterMode) {
  preferences.mode = mode;
  savePreferences({ mode });

  updateModeUI(mode);
}

/**
 * Update mode UI
 */
function updateModeUI(mode: FilterMode) {
  if (mode === "STRICT") {
    strictToggle?.classList.add("pg-toggle--active");
    customToggle?.classList.remove("pg-toggle--active");
  } else {
    customToggle?.classList.add("pg-toggle--active");
    strictToggle?.classList.remove("pg-toggle--active");
  }
}

/**
 * Update stats UI
 */
function updateStatsUI(stats: { postsAnalyzed: number; postsFiltered: number }) {
  if (postsAnalyzedEl) {
    postsAnalyzedEl.textContent = (stats.postsAnalyzed || 0).toString();
  }
  if (postsFilteredEl) {
    postsFilteredEl.textContent = (stats.postsFiltered || 0).toString();
  }
}

// Initialize the extension
init().catch(console.error);