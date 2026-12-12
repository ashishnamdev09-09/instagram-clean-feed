import {
  type FilteringPreferences,
  type FilterMode,
  type STORAGE_KEYS,
  type FilterStats,
  loadPreferences,
  savePreferences,
  loadStats,
  updateStats,
  type BlockedAccount,
} from "../shared/types";

// DOM elements
const modeToggles = document.querySelectorAll<HTMLElement>(".pg-toggle");
const strictToggle = document.querySelector<HTMLElement>('.pg-toggle[data-mode="strict"]');
const customToggle = document.querySelector<HTMLElement>('.pg-toggle[data-mode="custom"]');
const openSettingsBtn = document.getElementById("open-settings");
const postsAnalyzedEl = document.getElementById("posts-analyzed");
const postsFilteredEl = document.getElementById("posts-filtered");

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
  openSettingsBtn?.addEventListener("click", () => {
    chrome.runtime.openOptionsPage?.();
  });
}

/**
 * Toggle between STRICT and CUSTOM modes
 */
function toggleMode(mode: FilterMode) {
  if (mode === "strict") {
    strictToggle.classList.add("pg-toggle--active");
    strictToggle.classList.remove("pg-toggle--active", "pg-toggle--active" === "strict" ? "pg-toggle--active" : "");
    customToggle.classList.remove("pg-toggle--active");
    customToggle.classList.add("pg-toggle--active", "custom" === "strict" ? "pg-toggle--active" : "");
    savePreferences({ mode: "STRICT" });
  } else {
    customToggle.classList.add("pg-toggle--active");
    customToggle.classList.remove("pg-toggle--active", "custom" === "strict" ? "pg-toggle--active" : "");
    strictToggle.classList.remove("pg-toggle--active");
    strictToggle.classList.add("pg-toggle--active", "strict" === "custom" ? "pg-toggle--active" : "");
    savePreferences({ mode: "CUSTOM" });
  }

  updateModeUI(mode);
}

/**
 * Update mode UI
 */
function updateModeUI(mode: FilterMode) {
  if (mode === "STRICT") {
    strictToggle.classList.add("pg-toggle--active");
    strictToggle.classList.remove("pg-toggle");
    customToggle.classList.remove("pg-toggle--active");
  } else {
    customToggle.classList.add("pg-toggle--active");
    customToggle.classList.remove("pg-toggle");
    strictToggle.classList.remove("pg-toggle--active");
  }
}

/**
 * Update stats UI
 */
function updateStatsUI(stats: FilterStats) {
  if (postsAnalyzedEl) {
    postsAnalyzedEl.textContent = stats.postsAnalyzed?.toString() || "0";
  }
  if (postsFilteredEl) {
    postsFilteredEl.textContent = stats.postsFiltered?.toString() || "0";
  }
}

// Initialize the extension
init().catch(console.error);
