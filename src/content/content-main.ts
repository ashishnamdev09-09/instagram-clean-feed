/**
 * Content script entry point.
 * Loads preferences and account lists, runs the classification pipeline on
 * Instagram content containers, and stays in sync with popup/dashboard changes.
 */
import {
  loadPreferences,
  loadBlockedAccounts,
  loadAllowlist,
  loadStats,
  addFilterEntry,
  updateStats,
  BLOCKED_ACCOUNTS_KEY,
  ALLOWLIST_KEY,
  type FilterEntry,
} from "../storage/settings";
import { STORAGE_KEYS } from "../shared/types";
import {
  createBatchProcessor,
  processAllContainers,
  hideContent,
  type ContainerResult,
} from "./instagram-observer";
import type { FilteringPreferences, PostMetadata } from "../shared/types";

// Cast PostMetadata.contentType to the narrower union FilterEntry expects
function toHistoryContentType(ct: PostMetadata["contentType"]): FilterEntry["contentType"] {
  switch (ct) {
    case "post":
    case "reel":
    case "profile_grid":
    case "explore":
    case "suggested":
    case "search":
      return ct;
    case "account":
      return "post"; // Account entries are logged as post for simplicity
  }
}

(async function init() {
  // Load preferences and account lists in parallel
  const [preferences, blockedList, allowList] = await Promise.all([
    loadPreferences(),
    loadBlockedAccounts(),
    loadAllowlist(),
  ]);

  // Mutable objects/sets shared with the batch processor
  let prefs: FilteringPreferences = preferences;
  const blockedAccounts = new Set(blockedList.map((b) => b.username));
  const allowlist = new Set(allowList.map((a) => a.username));

  let isPaused = false;

  // Keep state in sync when the popup/dashboard updates storage
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;

    if (changes[STORAGE_KEYS.preferences]) {
      const next = changes[STORAGE_KEYS.preferences].newValue;
      if (next) prefs = next;
    }
    if (changes[BLOCKED_ACCOUNTS_KEY]) {
      blockedAccounts.clear();
      for (const b of changes[BLOCKED_ACCOUNTS_KEY].newValue ?? []) {
        blockedAccounts.add(b.username);
      }
    }
    if (changes[ALLOWLIST_KEY]) {
      allowlist.clear();
      for (const a of changes[ALLOWLIST_KEY].newValue ?? []) {
        allowlist.add(a.username);
      }
    }
  });

  // Toggle pause via message from the service worker (keyboard shortcut)
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "SET_PAUSED") {
      isPaused = message.value === true;
    }
    return false;
  });

  // Called after each container is classified — owns all side effects so the
  // pause flag gates hiding, stats, and history in one place.
  const onProcessed = async (
    postMetadata: PostMetadata,
    shouldHide: boolean,
    container: HTMLElement,
    result: ContainerResult
  ) => {
    if (isPaused) return; // filtering paused — leave content visible

    if (shouldHide) {
      hideContent(container);
      const stats = await loadStats();
      void updateStats({ postsFiltered: stats.postsFiltered + 1 });
      if (postMetadata.contentType === "reel") {
        void updateStats({ reelsFiltered: stats.reelsFiltered + 1 });
      }
    }

    void addFilterEntry({
      postId: postMetadata.postId,
      timestamp: postMetadata.timestamp,
      contentType: toHistoryContentType(postMetadata.contentType),
      decision: shouldHide ? "hide" : "allow",
      reason: result.filterReason,
      category: result.classification.category,
      url: postMetadata.url,
    });
  };

  // Batch processor: re-scans for containers on every DOM mutation
  const batchObserver = createBatchProcessor(prefs, blockedAccounts, allowlist, onProcessed);
  batchObserver.observe(document.body, { childList: true, subtree: true });

  // Initial pass for anything already on the page
  await processAllContainers(prefs, blockedAccounts, allowlist, onProcessed);

  console.log("[Instagram Clean Feed] Content script initialized");
})();