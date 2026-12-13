import { loadPreferences, savePreferences, loadAllowlist, addToAllowlist, removeFromAllowlist, loadStats, updateStats } from "../storage/settings";
import { DEFAULT_PREFS, type FilteringPreferences } from "../shared/types";
import { extractPostMetadata } from "../content/content-extractor";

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
const blockedAccountsList = document.getElementById("df-blocked-accounts") as HTMLDivElement;
const addBlockedAccountBtn = document.getElementById("add-blocked-account") as HTMLButtonElement;
const blockedAccountInput = document.getElementById("blocked-account-input") as HTMLInputElement;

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

  // Update blocked accounts list
  renderBlockedAccounts();

  // Set up event listeners
  setupEventListeners();
}

function setupEventListeners() {
  // Add blocked account
  if (addBlockedAccountBtn && blockedAccountInput) {
    addBlockedAccountBtn.addEventListener("click", () => addBlockedAccountHandler());
    blockedAccountInput.addEventListener("keypress", (e) => {
      if (e.key === "Enter") {
        addBlockedAccountHandler();
      }
    });
  }
}

function updateModeDisplay() {
  if (modeValue) {
    modeValue.textContent = preferences.mode;
    modeValue.classList.toggle("--on", preferences.mode === "STRICT");
    modeValue.classList.toggle("--off", preferences.mode === "CUSTOM");
  }
}

function updateFilterValues() {
  if (genderFilterValue) genderFilterValue.textContent = preferences.enable_gender_based ? "On" : "Off";
  if (nudityFilterValue) nudityFilterValue.textContent = preferences.enable_nudity_detection ? "On" : "Off";
  if (suggestiveFilterValue) suggestiveFilterValue.textContent = preferences.enable_suggestive_detection ? "On" : "Off";
  if (reelsFilterValue) reelsFilterValue.textContent = preferences.enable_reels_filtering ? "On" : "Off";
  if (exploreFilterValue) exploreFilterValue.textContent = preferences.enable_explore_filtering ? "On" : "Off";
  if (suggestedFilterValue) suggestedFilterValue.textContent = preferences.enable_suggested_posts_filtering ? "On" : "Off";
}

async function addBlockedAccountHandler() {
  const username = (blockedAccountInput.value || "").trim();
  if (!username) return;

  await addBlockedAccount(username, "User-blocked account");
  accountsBlocked++;
  renderBlockedAccounts();
  await updateStats({ accountsBlocked: accountsBlocked });

  blockedAccountInput.value = "";
  updateDashboardStats();
}

function renderBlockedAccounts() {
  // Reload from storage
  const blocked = await loadBlockedAccounts();
  blockedAccountsList.innerHTML = "";

  blocked.forEach((account) => {
    const div = document.createElement("div");
    div.textContent = `@${account.username} — ${account.reason || "Blocked"}`;
    div.style.fontSize = "12px";
    div.style.color = "#ff6b6b";
    blockedAccountsList.appendChild(div);
  });
}

function loadBlockedAccounts(): Promise<{ username: string; reason: string; addedAt: number }[]> {
  return new Promise((resolve) => {
    chrome.storage.local.get(["igf_blocked_accounts"], (result) => {
      resolve(result.igf_blocked_accounts || []);
    });
  });
}

function updateDashboardStats() {
  const dfPostsAnalyzed = document.getElementById("df-posts-analyzed") as HTMLSpanElement;
  const dfPostsFiltered = document.getElementById("df-posts-filtered") as HTMLSpanElement;
  const dfReelsFiltered = document.getElementById("df-reels-filtered") as HTMLSpanElement;
  const dfAccountsBlocked = document.getElementById("df-accounts-blocked") as HTMLSpanElement;

  if (dfPostsAnalyzed) dfPostsAnalyzed.textContent = postsAnalyzed.toString();
  if (dfPostsFiltered) dfPostsFiltered.textContent = postsFiltered.toString();
  if (dfReelsFiltered) dfReelsFiltered.textContent = reelsFiltered.toString();
  if (dfAccountsBlocked) dfAccountsBlocked.textContent = accountsBlocked.toString();
}

// Export for use by other modules
export { init, postsAnalyzed, postsFiltered, reelsFiltered, accountsBlocked, preferences };
