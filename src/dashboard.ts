import {
  type FilteringPreferences,
  type FilterStats,
  loadPreferences,
  savePreferences,
  loadStats,
  updateStats,
  loadBlockedAccounts,
  addBlockedAccount,
  removeBlockedAccount,
  loadAllowlist,
  addToAllowlist,
  removeFromAllowlist,
} from "../shared/types";

// DOM elements
const closeBtn = document.getElementById("close-dashboard") as HTMLButtonElement;
const addBlockedBtn = document.getElementById("add-blocked-account") as HTMLButtonElement;
const dfModeValue = document.getElementById("df-mode-value") as HTMLSpanElement;
const dfGenderFilter = document.getElementById("df-gender-filter") as HTMLSpanElement;
const dfNudityFilter = document.getElementById("df-nudity-filter") as HTMLSpanElement;
const dfSuggestiveFilter = document.getElementById("df-suggestive-filter") as HTMLSpanElement;
const dfReelsFilter = document.getElementById("df-reels-filter") as HTMLSpanElement;
const dfExploreFilter = document.getElementById("df-explore-filter") as HTMLSpanElement;
const dfSuggestedFilter = document.getElementById("df-suggested-filter") as HTMLSpanElement;
const dfPostsAnalyzed = document.getElementById("df-posts-analyzed") as HTMLSpanElement;
const dfPostsFiltered = document.getElementById("df-posts-filtered") as HTMLSpanElement;
const dfReelsFiltered = document.getElementById("df-reels-filtered") as HTMLSpanElement;
const dfAccountsBlocked = document.getElementById("df-accounts-blocked") as HTMLDivElement;
const dfBlockedAccounts: HTMLDivElement = dfAccountsBlocked;

// State
let prefs: FilteringPreferences;
let stats: FilterStats;
let blockedAccounts: string[] = [];
let allowlist: any[] = [];

// Initialize the dashboard
async function init() {
  // Load state
  prefs = await loadPreferences();
  stats = await loadStats();
  blockedAccounts = await loadBlockedAccounts();
  allowlist = await loadAllowlist();

  // Update UI
  updateModeDisplay();
  updateStatsDisplay();
  updateFilterSettings();
  renderBlockedAccounts();

  // Set up event listeners
  closeBtn?.addEventListener("click", () => {
    window.close();
  });

  addBlockedBtn?.addEventListener("click", openAddAccountDialog);

  // Observe stats changes
  const statsObserver = new MutationObserver(() => {
    updateStatsDisplay();
  });
  statsObserver.observe(stats, { childList: true, subtree: true });
}

// Update mode display
function updateModeDisplay() {
  dfModeValue.textContent = prefs.mode;
  dfModeValue.classList.toggle("--on", prefs.mode === "STRICT");
  dfModeValue.classList.toggle("--off", prefs.mode === "CUSTOM");
}

// Update stats display
function updateStatsDisplay() {
  if (dfPostsAnalyzed) dfPostsAnalyzed.textContent = stats.postsAnalyzed?.toString() || "0";
  if (dfPostsFiltered) dfPostsFiltered.textContent = stats.postsFiltered?.toString() || "0";
  if (dfReelsFiltered) dfReelsFiltered.textContent = stats.reelsFiltered?.toString() || "0";
  if (dfAccountsBlocked) dfAccountsBlocked.textContent = stats.accountsBlocked?.toString() || "0";
}

// Update filter settings UI
function updateFilterSettings() {
  // Gender-based filtering
  dfGenderFilter.textContent = prefs.enable_gender_based ? "On" : "Off";
  dfGenderFilter.classList.toggle("--on", prefs.enable_gender_based);
  dfGenderFilter.classList.toggle("--off", !prefs.enable_gender_based);

  // Nudity detection
  dfNudityFilter.textContent = prefs.enable_nudity_detection ? "On" : "Off";
  dfNudityFilter.classList.toggle("--on", prefs.enable_nudity_detection);
  dfNudityFilter.classList.toggle("--off", !prefs.enable_nudity_detection);

  // Suggestive content
  dfSuggestiveFilter.textContent = prefs.enable_suggestive_detection ? "On" : "Off";
  dfSuggestiveFilter.classList.toggle("--on", prefs.enable_suggestive_detection);
  dfSuggestiveFilter.classList.toggle("--off", !prefs.enable_suggestive_detection);

  // Reels filtering
  dfReelsFilter.textContent = prefs.enable_reels_filtering ? "On" : "Off";
  dfReelsFilter.classList.toggle("--on", prefs.enable_reels_filtering);
  dfReelsFilter.classList.toggle("--off", !prefs.enable_reels_filtering);

  // Explore filtering
  dfExploreFilter.textContent = prefs.enable_explore_filtering ? "On" : "Off";
  dfExploreFilter.classList.toggle("--on", prefs.enable_explore_filtering);
  dfExploreFilter.classList.toggle("--off", !prefs.enable_explore_filtering);

  // Suggested posts filtering
  dfSuggestedFilter.textContent = prefs.enable_suggested_posts_filtering ? "On" : "Off";
  dfSuggestedFilter.classList.toggle("--on", prefs.enable_suggested_posts_filtering);
  dfSuggestedFilter.classList.toggle("--off", !prefs.enable_suggested_posts_filtering);
}

// Render blocked accounts
function renderBlockedAccounts() {
  if (!dfAccountsBlocked) return;

  if (blockedAccounts.length === 0) {
    dfAccountsBlocked.innerHTML = `
      <div style="padding: 16px; color: #65676b; font-size: 13px;">
        No blocked accounts
      </div>
    `;
    return;
  }

  dfAccountsBlocked.innerHTML = blockedAccounts
    .map(
      (username) => `
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid #f0f2f5;">
        <span style="color: #1c1e21;">${username}</span>
        <button
          class="df-button df-button--small df-button--danger"
          style="background: transparent; border: none; color: #e41e3f; font-size: 12px; padding: 0;"
          data-username="${username}"
        >
          Unblock
        </button>
      </div>
    `
    )
    .join("");

  // Add unblock listeners
  dfAccountsBlocked.querySelectorAll('[data-username]').forEach((btn) => {
    btn.addEventListener("click", () => {
      const username = btn.dataset.username || "";
      removeBlockedAccount(username).then(() => {
        blockedAccounts = blockedAccounts.filter((u) => u !== username);
        renderBlockedAccounts();
        updateStats();
      });
    });
  });
}

// Update stats in storage
async function updateStats() {
  await updateStats({
    postsAnalyzed: (stats.postsAnalyzed || 0) + 0, // no-op placeholder
    postsFiltered: stats.postsFiltered || 0,
    reelsFiltered: stats.reelsFiltered || 0,
    accountsBlocked: blockedAccounts.length,
    falsePositives: stats.falsePositives || 0,
  });
}

// Open add account dialog
function openAddAccountDialog() {
  const username = prompt("Enter the Instagram username to block:");
  if (username) {
    addBlockedAccount(username, "User-blocked via dashboard").then(() => {
      blockedAccounts.push(username);
      renderBlockedAccounts();
      updateStats();
    });
  }
}

// Initialize
init().catch(console.error);

// Export for testing
export { init, updateStats, renderBlockedAccounts };
