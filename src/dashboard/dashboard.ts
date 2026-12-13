import {
  loadPreferences,
  loadStats,
  updateStats as updateStatsStorage,
  loadBlockedAccounts,
  addBlockedAccount,
  removeBlockedAccount,
  loadFilterHistory,
  clearFilterHistory,
  exportSettings,
  importSettings,
  DEFAULT_PREFS,
} from "../storage/settings";
import { type FilteringPreferences } from "../shared/types";

// State
let preferences: FilteringPreferences = { ...DEFAULT_PREFS };
let postsAnalyzed = 0;
let postsFiltered = 0;
let reelsFiltered = 0;
let accountsBlocked = 0;

// DOM Elements
const modeValue = document.getElementById("df-mode-value") as HTMLSpanElement;
const genderFilterValue = document.getElementById("df-gender-filter") as HTMLSpanElement;
const nudityFilterValue = document.getElementById("df-nudity-filter") as HTMLSpanElement;
const suggestiveFilterValue = document.getElementById("df-suggestive-filter") as HTMLSpanElement;
const reelsFilterValue = document.getElementById("df-reels-filter") as HTMLSpanElement;
const exploreFilterValue = document.getElementById("df-explore-filter") as HTMLSpanElement;
const suggestedFilterValue = document.getElementById("df-suggested-filter") as HTMLSpanElement;
const dfPostsAnalyzed = document.getElementById("df-posts-analyzed") as HTMLSpanElement;
const dfPostsFiltered = document.getElementById("df-posts-filtered") as HTMLSpanElement;
const dfReelsFiltered = document.getElementById("df-reels-filtered") as HTMLSpanElement;
const dfAccountsBlocked = document.getElementById("df-accounts-blocked") as HTMLSpanElement;
const blockedAccountsList = document.getElementById("df-blocked-accounts") as HTMLDivElement;
const addBlockedAccountBtn = document.getElementById("add-blocked-account") as HTMLButtonElement;
const clearHistoryBtn = document.getElementById("clear-history") as HTMLButtonElement;
const filterHistoryList = document.getElementById("df-filter-history") as HTMLDivElement;
const exportSettingsBtn = document.getElementById("export-settings") as HTMLButtonElement;
const importSettingsBtn = document.getElementById("import-settings") as HTMLButtonElement;

// Initialize
async function init() {
  // Load preferences from storage
  preferences = await loadPreferences();

  // Load stats from storage
  const stats = await loadStats();
  postsAnalyzed = stats.postsAnalyzed || 0;
  postsFiltered = stats.postsFiltered || 0;
  reelsFiltered = stats.reelsFiltered || 0;
  accountsBlocked = stats.accountsBlocked || 0;

  // Update mode display
  updateModeDisplay();

  // Update filter values
  updateFilterValues();

  // Update dashboard stats
  updateDashboardStats();

  // Update blocked accounts list
  await renderBlockedAccounts();

  // Update filter history
  await renderFilterHistory();

  // Set up event listeners
  setupEventListeners();
}

function setupEventListeners() {
  // Add blocked account
  if (addBlockedAccountBtn) {
    addBlockedAccountBtn.addEventListener("click", addBlockedAccountHandler);
  }
  // Clear history
  if (clearHistoryBtn) {
    clearHistoryBtn.addEventListener("click", async () => {
      await clearFilterHistory();
      await renderFilterHistory();
    });
  }
  // Export settings
  if (exportSettingsBtn) {
    exportSettingsBtn.addEventListener("click", handleExportSettings);
  }
  // Import settings
  if (importSettingsBtn) {
    importSettingsBtn.addEventListener("click", handleImportSettings);
  }
}

async function handleExportSettings() {
  try {
    const data = await exportSettings();
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "instagram-clean-feed-settings.json";
    a.click();
    URL.revokeObjectURL(url);
  } catch (error) {
    alert("Failed to export settings: " + (error as Error).message);
  }
}

async function handleImportSettings() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";

  input.onchange = async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      await importSettings(text);
      alert("Settings imported successfully! Please reload the dashboard.");
    } catch (error) {
      alert("Failed to import settings: " + (error as Error).message);
    }
  };

  input.click();
}

function updateModeDisplay() {
  if (modeValue) {
    modeValue.textContent = preferences.mode;
    modeValue.classList.toggle("--on", preferences.mode === "STRICT");
    modeValue.classList.toggle("--off", preferences.mode === "CUSTOM");
  }
}

function updateFilterValues() {
  if (genderFilterValue) {
    genderFilterValue.textContent = preferences.enable_gender_based ? "On" : "Off";
    genderFilterValue.classList.toggle("--on", preferences.enable_gender_based);
    genderFilterValue.classList.toggle("--off", !preferences.enable_gender_based);
  }
  if (nudityFilterValue) {
    nudityFilterValue.textContent = preferences.enable_nudity_detection ? "On" : "Off";
    nudityFilterValue.classList.toggle("--on", preferences.enable_nudity_detection);
    nudityFilterValue.classList.toggle("--off", !preferences.enable_nudity_detection);
  }
  if (suggestiveFilterValue) {
    suggestiveFilterValue.textContent = preferences.enable_suggestive_detection ? "On" : "Off";
    suggestiveFilterValue.classList.toggle("--on", preferences.enable_suggestive_detection);
    suggestiveFilterValue.classList.toggle("--off", !preferences.enable_suggestive_detection);
  }
  if (reelsFilterValue) {
    reelsFilterValue.textContent = preferences.enable_reels_filtering ? "On" : "Off";
    reelsFilterValue.classList.toggle("--on", preferences.enable_reels_filtering);
    reelsFilterValue.classList.toggle("--off", !preferences.enable_reels_filtering);
  }
  if (exploreFilterValue) {
    exploreFilterValue.textContent = preferences.enable_explore_filtering ? "On" : "Off";
    exploreFilterValue.classList.toggle("--on", preferences.enable_explore_filtering);
    exploreFilterValue.classList.toggle("--off", !preferences.enable_explore_filtering);
  }
  if (suggestedFilterValue) {
    suggestedFilterValue.textContent = preferences.enable_suggested_posts_filtering ? "On" : "Off";
    suggestedFilterValue.classList.toggle("--on", preferences.enable_suggested_posts_filtering);
    suggestedFilterValue.classList.toggle("--off", !preferences.enable_suggested_posts_filtering);
  }
}

async function addBlockedAccountHandler() {
  const username = prompt("Enter Instagram username to block:");
  if (!username) return;

  await addBlockedAccount(username, "User-blocked via dashboard");
  accountsBlocked++;
  await renderBlockedAccounts();
  await updateStatsStorage({ accountsBlocked });
  updateDashboardStats();
}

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
        updateDashboardStats();
      }
    });
  });
}

function updateDashboardStats() {
  if (dfPostsAnalyzed) dfPostsAnalyzed.textContent = postsAnalyzed.toString();
  if (dfPostsFiltered) dfPostsFiltered.textContent = postsFiltered.toString();
  if (dfReelsFiltered) dfReelsFiltered.textContent = reelsFiltered.toString();
  if (dfAccountsBlocked) dfAccountsBlocked.textContent = accountsBlocked.toString();
}

async function renderFilterHistory() {
  if (!filterHistoryList) return;

  const history = await loadFilterHistory();

  if (history.length === 0) {
    filterHistoryList.innerHTML =
      '<div style="padding: 16px; color: #65676b; font-size: 13px;">No filtering history yet</div>';
    return;
  }

  filterHistoryList.innerHTML = "";

  history.forEach((entry) => {
    const timeAgo = Math.floor((Date.now() - entry.timestamp) / 1000);
    const timeStr =
      timeAgo < 60
        ? `${timeAgo}s ago`
        : timeAgo < 3600
        ? `${Math.floor(timeAgo / 60)}m ago`
        : `${Math.floor(timeAgo / 3600)}h ago`;

    const entryDiv = document.createElement("div");
    entryDiv.className = `df-history-item df-history-${entry.decision}`;
    entryDiv.innerHTML = `
      <div style="flex: 1;">
        <span style="font-weight: 500;">${entry.postId.substring(0, 30)}...</span>
        <span class="df-history-reason">${entry.reason}</span>
      </div>
      <span class="df-history-time">${timeStr}</span>
    `;
    filterHistoryList.appendChild(entryDiv);
  });
}

// Initialize
init().catch(console.error);

// Export for testing
export { init, updateDashboardStats, renderBlockedAccounts, updateModeDisplay, updateFilterValues };