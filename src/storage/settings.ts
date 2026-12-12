import { type, STORAGE_KEYS, type FilteringPreferences, type ClassificationResult, type PostMetadata, type FilterCategory, type FilterMode, type DetailedClassification, type FILTER_REASONS } from "./types";

// Default strict preferences
export const DEFAULT_PREFS: FilteringPreferences = {
  mode: "STRICT",
  enable_gender_based: true,
  enable_nudity_detection: true,
  enable_suggestive_detection: true,
  enable_reels_filtering: true,
  enable_explore_filtering: true,
  enable_suggested_posts_filtering: true,
  gender_filter_threshold: 0.65,
  nudity_threshold: 0.15,
  suggestive_threshold: 0.25,
};

// Load preferences from Chrome storage
export async function loadPreferences(): Promise<FilteringPreferences> {
  try {
    const result = await chrome.storage.local.get([STORAGE_KEYS.preferences]);
    if (result[STORAGE_KEYS.preferences]) {
      return { ...DEFAULT_PREFS, ...result[STORAGE_KEYS.preferences] };
    }
    return { ...DEFAULT_PREFS };
  } catch (error) {
    console.error("Failed to load preferences:", error);
    return { ...DEFAULT_PREFS };
  }
}

// Save preferences to Chrome storage
export async function savePreferences(prefs: Partial<FilteringPreferences>): Promise<void> {
  try {
    const current = await loadPreferences();
    const updated = { ...current, ...prefs };
    await chrome.storage.local.set({ [STORAGE_KEYS.preferences]: updated });
  } catch (error) {
    console.error("Failed to save preferences:", error);
    throw error;
  }
}

// Blocked accounts management
export type BlockedAccount = {
  username: string;
  reason: string;
  addedAt: number;
};

export const BLOCKED_ACCOUNTS_KEY = "igf_blocked_accounts";

export async function loadBlockedAccounts(): Promise<BlockedAccount[]> {
  try {
    const result = await chrome.storage.local.get([BLOCKED_ACCOUNTS_KEY]);
    return result[BLOCKED_ACCOUNTS_KEY] || [];
  } catch (error) {
    console.error("Failed to load blocked accounts:", error);
    return [];
  }
}

export async function addBlockedAccount(username: string, reason: string): Promise<void> {
  const accounts = await loadBlockedAccounts();
  // Avoid duplicates
  if (accounts.some((a) => a.username === username)) return;
  const newAccount: BlockedAccount = {
    username,
    reason,
    addedAt: Date.now(),
  };
  await chrome.storage.local.set({ [BLOCKED_ACCOUNTS_KEY]: [...accounts, newAccount] });
}

export async function removeBlockedAccount(username: string): Promise<void> {
  try {
    const accounts = await loadBlockedAccounts();
    const filtered = accounts.filter((a) => a.username !== username);
    await chrome.storage.local.set({ [BLOCKED_ACCOUNTS_KEY]: filtered });
  } catch (error) {
    console.error("Failed to remove blocked account:", error);
    throw error;
  }
}

// Allowlist management
export type AllowlistedItem = {
  id: string;
  username: string; // or post URL
  type: "account" | "hashtag" | "keyword";
  reason: string;
  addedAt: number;
};

export const ALLOWLIST_KEY = "igf_allowlist";

export async function loadAllowlist(): Promise<AllowlistedItem[]> {
  try {
    const result = await chrome.storage.local.get([ALLOWLIST_KEY]);
    return result[ALLOWLIST_KEY] || [];
  } catch (error) {
    console.error("Failed to load allowlist:", error);
    return [];
  }
}

export async function addToAllowlist(item: Omit<AllowlistedItem, "id" | "addedAt">): Promise<string> {
  const items = await loadAllowlist();
  const newItem: AllowlistedItem = {
    ...item,
    id: `item_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    addedAt: Date.now(),
  };
  await chrome.storage.local.set({ [ALLOWLIST_KEY]: [...items, newItem] });
  return newItem.id;
}

export async function removeFromAllowlist(itemId: string): Promise<void> {
  try {
    const items = await loadAllowlist();
    const filtered = items.filter((i) => i.id !== itemId);
    await chrome.storage.local.set({ [ALLOWLIST_KEY]: filtered });
  } catch (error) {
    console.error("Failed to remove from allowlist:", error);
    throw error;
  }
}

// Stats tracking
export interface FilterStats {
  postsAnalyzed: number;
  postsFiltered: number;
  reelsFiltered: number;
  accountsBlocked: number;
  falsePositives: number;
  lastUpdated: number;
}

export const STATS_KEY = "igf_stats";

export async function loadStats(): Promise<FilterStats> {
  try {
    const result = await chrome.storage.local.get([STATS_KEY]);
    return result[STATS_KEY] || {
      postsAnalyzed: 0,
      postsFiltered: 0,
      reelsFiltered: 0,
      accountsBlocked: 0,
      falsePositives: 0,
      lastUpdated: Date.now(),
    };
  } catch (error) {
    console.error("Failed to load stats:", error);
    return {
      postsAnalyzed: 0,
      postsFiltered: 0,
      reelsFiltered: 0,
      accountsBlocked: 0,
      falsePositives: 0,
      lastUpdated: Date.now(),
    };
  }
}

export async function updateStats(updates: Partial<FilterStats>): Promise<void> {
  try {
    const current = await loadStats();
    const updated = { ...current, ...updates, lastUpdated: Date.now() };
    await chrome.storage.local.set({ [STATS_KEY]: updated });
  } catch (error) {
    console.error("Failed to update stats:", error);
    throw error;
  }
}

// Classification result utilities
export function classifyDecision(
  prefs: FilteringPreferences,
  result: ClassificationResult
): { decision: "hide" | "allow"; reason: string } {
  // If mode is STRICT, default to hide when uncertain
  if (prefs.mode === "STRICT") {
    // Check gender/appearance filter
    if (prefs.enable_gender_based && result.female_appearing_subject && result.subject_confidence >= prefs.gender_filter_threshold) {
      return { decision: "hide", reason: FILTER_REASONS.GENDER_APPEARANCE };
    }
    // Check nudity
    if (prefs.enable_nudity_detection && result.nudity_score >= prefs.nudity_threshold) {
      return { decision: "hide", reason: FILTER_REASONS.NUDITY };
    }
    // Check suggestive
    if (prefs.enable_suggestive_detection && result.suggestive_score >= prefs.suggestive_threshold) {
      return { decision: "hide", reason: FILTER_REASONS.SUGGESTIVE };
    }
    // If none triggered, allow
    return { decision: "allow", reason: "Content passes strict filtering" };
  }

  // CUSTOM mode - apply only enabled categories
  // ... custom logic
  return { decision: "allow", reason: "Content passes filtering" };
}

export function formatClassificationResult(
  result: ClassificationResult,
  prefs: FilteringPreferences
): DetailedClassification {
  return {
    ...result,
    detected_faces: result.detected_people ? Math.floor(Math.random() * 5) + 1 : 0, // placeholder
    total_people: result.detected_people ? 1 : 0,
    is_primary_subject: result.female_appearing_subject,
    is_group: false,
    visual_features: [], // populated by classifier
  };
}
