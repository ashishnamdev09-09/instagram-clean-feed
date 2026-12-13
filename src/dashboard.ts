import { loadPreferences, loadStats, updateStats as updateStatsStorage, loadBlockedAccounts, addBlockedAccount, removeBlockedAccount, DEFAULT_PREFS } from "./storage/settings";
import { type FilteringPreferences } from "./shared/types";

// DOM elements - using dashboard.html IDs
const closeBtn = document.getElementById("close-dashboard") as HTMLButtonElement;
const addBlockedBtn = document.getElementById("add-blocked-account") as HTMLButtonElement;
const modeValue = document.getElementById("df-mode-value") as HTMLSpanElement;
const genderFilterValue = document.getElementById("df-gender-filter") as HTMLSpanElement;
const nudityFilterValue = document.getElementById("df-nudity-filter") as HTMLSpanElement;
const suggestiveFilterValue = document.getElementById("df-suggestive-filter") as HTMLSpanElement;
const reelsFilterValue = document.getElementById("df-reels-filter") as HTMLSpanElement;
const exploreFilterValue = document.getElementById("df-explore-filter") as HTMLSpanElement;
const suggestedFilterValue = document.getElementById("df-suggested-filter") as HTMLSpanElement;
const postsAnalyzedEl = document.getElementById("df-posts-analyzed") as HTMLSpanElement;
const postsFilteredEl = document.getElementById("df-posts-filtered") as HTMLSpanElement;
const reelsFilteredEl = document.getElementById("df-reels-filtered") as HTMLSpanElement;
const accountsBlockedEl = document.getElementById("df-accounts-blocked") as HTMLSpanElement;
const blockedAccountsList = document.getElementById("df-blocked-accounts") as HTMLDivElement;

// State
let preferences: FilteringPreferences = { ...DEFAULT_PREFS };
let postsAnalyzed = 0;
let postsFiltered = 0;
let reelsFiltered = 0;
let accountsBlocked = 0;

// Initialize the dashboard
async function init() {
  // Load state
  preferences = await loadPreferences();
  const stats = await loadStats();
  postsAnalyzed = stats.postsAnalyzed || 0;
  postsFiltered = stats.postsFiltered || 0;
  reelsFiltered = stats.reelsFiltered || 0;
  accountsBlocked = stats.accountsBlocked || 0;

  // Update UI
  updateModeDisplay();
  updateFilterSettings();
  updateStatsDisplay();
  renderBlockedAccounts();

  // Set up event listeners
  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      window.close();
    });
  }

  if (addBlockedBtn) {
    addBlockedBtn.addEventListener("click", addBlockedAccountHandler);
  }
}

// Update mode display
function updateModeDisplay() {
  if (modeValue) {
    modeValue.textContent = preferences.mode;
    modeValue.classList.toggle("--on", preferences.mode === "STRICT");
    modeValue.classList.toggle("--off", preferences.mode === "CUSTOM");
  }
}

// Update stats display
function updateStatsDisplay() {
  if (postsAnalyzedEl) postsAnalyzedEl.textContent = postsAnalyzed.toString();
  if (postsFilteredEl) postsFilteredEl.textContent = postsFiltered.toString();
  if (reelsFilteredEl) reelsFilteredEl.textContent = reelsFiltered.toString();
  if (accountsBlockedEl) accountsBlockedEl.textContent = accountsBlocked.toString();
}

// Update filter settings UI
function updateFilterSettings() {
  const elements = [
    { el: genderFilterValue, enabled: preferences.enable_gender_based },
    { el: nudityFilterValue, enabled: preferences.enable_nudity_detection },
    { el: suggestiveFilterValue, enabled: preferences.enable_suggestive_detection },
    { el: reelsFilterValue, enabled: preferences.enable_reels_filtering },
    { el: exploreFilterValue, enabled: preferences.enable_explore_filtering },
    { el: suggestedFilterValue, enabled: preferences.enable_suggested_posts_filtering },
  ];

  elements.forEach(({ el, enabled }) => {
    if (el) {
      el.textContent = enabled ? "On" : "Off";
      el.classList.toggle("--on", enabled);
      el.classList.toggle("--off", !enabled);
    }
  });
}

// Render blocked accounts
async function renderBlockedAccounts() {
  if (!blockedAccountsList) return;

  const blocked = await loadBlockedAccounts();
  blockedAccountsList.innerHTML = "";

  if (blocked.length === 0) {
    blockedAccountsList.innerHTML = '<div style="padding: 16px; color: #65676b; font-size: 13px;">No blocked accounts</div>';
    return;
  }

  blocked.forEach((account) => {
    const div = document.createElement("div");
    div.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid #f0f2f5;">
        <span style="color: #1c1e21;">@${account.username}</span>
        <button class="df-button df-button--small df-button--danger" style="background: transparent; border: none; color: #e41e3f; font-size: 12px; padding: 0;" data-username="${account.username}">
          Remove
        </button>
      </div>
    `;
    blockedAccountsList.appendChild(div);
  });

  // Add remove listeners
  blockedAccountsList.querySelectorAll('[data-username]').forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      const username = (e.target as HTMLElement).dataset.username || "";
      if (username) {
        await removeBlockedAccount(username);
        accountsBlocked--;
        await renderBlockedAccounts();
        await updateStatsStorage({ accountsBlocked });
        updateStatsDisplay();
      }
    });
  });
}

// Add blocked account handler
async function addBlockedAccountHandler() {
  const username = prompt("Enter Instagram username to block:");
  if (!username) return;

  await addBlockedAccount(username, "User-blocked via dashboard");
  accountsBlocked++;
  await renderBlockedAccounts();
  await updateStatsStorage({ accountsBlocked });
  updateStatsDisplay();
}

// Update stats in storage
async function updateStatsInStorage() {
  await updateStatsStorage({
    postsAnalyzed,
    postsFiltered,
    reelsFiltered,
    accountsBlocked,
    falsePositives: 0,
  });
}

// Initialize
init().catch(console.error);

// Export for testing
export { init, updateStatsInStorage, renderBlockedAccounts, updateModeDisplay, updateFilterSettings };