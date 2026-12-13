import {
  loadPreferences,
  savePreferences,
  loadAllowlist,
  addToAllowlist,
  removeFromAllowlist,
  loadStats,
  updateStats,
} from "./storage/settings";
import {
  extractPostMetadata,
  classifyDecision,
  formatClassificationResult,
} from "./content/content-extractor";
import { FILTER_MODE, DEFAULT_PREFS, type FilteringPreferences } from "./shared/types";

// Core state
let preferences: FilteringPreferences = { ...DEFAULT_PREFS };
let postsAnalyzed = 0;
let postsFiltered = 0;
let reelsFiltered = 0;
let accountsBlocked = 0;
let allowlist: Set<string> = new Set();
let blockedAccounts: Set<string> = new Set();
let hiddenPosts = 0;

// Initialize service worker
async function init() {
  // Load preferences
  preferences = await loadPreferences();

  // Load allowlist
  const allowlistItems = await loadAllowlist();
  allowlist = new Set(allowlistItems.map((item) => item.username));

  // Load blocked accounts
  const blockedItems = await loadBlockedAccounts();
  blockedAccounts = new Set(blockedItems.map((item) => item.username));

  // Load stats
  const stats = await loadStats();
  postsAnalyzed = stats.postsAnalyzed || 0;
  postsFiltered = stats.postsFiltered || 0;
  reelsFiltered = stats.reelsFiltered || 0;
  accountsBlocked = stats.accountsBlocked || 0;

  console.log("Instagram Clean Feed service worker initialized");
  console.log("Preferences:", preferences);
  console.log("Allowlist size:", allowlist.size);
  console.log("Blocked accounts size:", blockedAccounts.size);
}

// Handle messages from content script or popup
chrome.runtime.onMessage.addListener(
  async (message: { type: string; data?: unknown }, sender, sendResponse) => {
    try {
      switch (message.type) {
        case "GET_PREFS":
          sendResponse({ type: "PREFS", preferences });
          break;

        case "UPDATE_PREFS":
          if (message.preferences) {
            preferences = { ...preferences, ...message.preferences };
            await savePreferences(preferences);
            sendResponse({ type: "OK" });
          }
          break;

        case "GET_STATS":
          sendResponse({
            type: "STATS",
            postsAnalyzed,
            postsFiltered,
            reelsFiltered,
            accountsBlocked,
          });
          break;

        case "INCREMENT_ANALYZED":
          postsAnalyzed++;
          await updateStats({ postsAnalyzed });
          sendResponse({ type: "OK" });
          break;

        case "INCREMENT_FILTERED":
          postsFiltered++;
          await updateStats({ postsFiltered });
          sendResponse({ type: "OK" });
          break;

        case "INCREMENT_REELS":
          reelsFiltered++;
          await updateStats({ reelsFiltered });
          sendResponse({ type: "OK" });
          break;

        case "TOGGLE_ALLOWLIST":
          if (message.username) {
            if (allowlist.has(message.username)) {
              allowlist.delete(message.username);
              await removeFromAllowlist(message.username);
            } else {
              allowlist.add(message.username);
              await addToAllowlist({ username: message.username, reason: "Added from UI" });
            }
            sendResponse({ type: "OK", allowlist: Array.from(allowlist) });
          }
          break;

        case "PROCESS_CONTENT":
          if (message.container && preferences.mode) {
            const container = message.container as Element;
            const { shouldHide, classification, detailed, filterReason } = await runClassificationOnContainer(
              container,
              preferences,
              blockedAccounts,
              allowlist
            );

            if (shouldHide) {
              postsFiltered++;
              hiddenPosts++;
              await updateStats({ postsFiltered });
            }

            // Hide content if needed
            if (shouldHide) {
              container.classList.add("igf-hidden");
              container.setAttribute(
                "aria-label",
                `${container.getAttribute("aria-label") || ""} Hidden by Instagram Clean Feed`
              );
            }

            sendResponse({
              type: "PROCESS_RESULT",
              shouldHide,
              classification,
              detailed,
              filterReason,
            });
          }
          break;

        default:
          sendResponse({ type: "ERROR", message: "Unknown message type" });
      }
    } catch (error) {
      console.error("Service worker error:", error);
      sendResponse({ type: "ERROR", message: error instanceof Error ? error.message : String(error) });
    }
    return true; // Keep message channel open for async response
  }
);

// Batch process on install/activate
self.addEventListener("install", async () => {
  console.log("Service worker installing");
  await init();
  self.skipWaiting();
});

self.addEventListener("activate", async () => {
  console.log("Service worker activating");
  await init();

  // Claim clients immediately
  const client = await clients.claim();
  console.log("Service worker claimed clients");
});

// Run classification on a container element
async function runClassificationOnContainer(
  container: Element,
  prefs: FilteringPreferences,
  blocked: Set<string>,
  allowlist: Set<string>
) {
  // Extract post metadata
  const postMetadata = extractPostMetadata(container, prefs);

  // Extract username and check block/allow status
  let username: string | null = null;
  const links = container.querySelectorAll("a");
  for (const link of links) {
    const href = link.getAttribute("href") || "";
    if (href.startsWith("/") && !href.includes("/p/") && !href.includes("/reel/")) {
      const potentialUsername = href.replace("/", "").trim();
      if (potentialUsername && potentialUsername.length > 0 && potentialUsername.length < 30) {
        username = potentialUsername;
        break;
      }
    }
  }

  // Skip if account is allowlisted - always show allowlisted content
  if (username && allowlist.has(username)) {
    const classification: ClassificationResult = {
      content_type: postMetadata.contentType,
      detected_people: false,
      female_appearing_subject: false,
      subject_confidence: 0,
      nudity_score: 0,
      suggestive_score: 0,
      decision: "allow",
      reason: "Allowlisted account",
      category: null,
    };

    const detailed = formatClassificationResult(classification, prefs);

    return {
      shouldHide: false,
      classification,
      detailed,
      filterReason: "Allowlisted account",
    };
  }

  // Skip blocked accounts - content from blocked accounts is always hidden
  if (username && blocked.has(username)) {
    const classification: ClassificationResult = {
      content_type: postMetadata.contentType,
      detected_people: false,
      female_appearing_subject: false,
      subject_confidence: 0,
      nudity_score: 1.0,
      suggestive_score: 0,
      decision: "hide",
      reason: "Blocked account",
      category: "gender_appearance",
    };

    const detailed = formatClassificationResult(classification, prefs);

    return {
      shouldHide: true,
      classification,
      detailed,
      filterReason: "Blocked account",
    };
  }

  // Extract media elements for classification
  const mediaElements: (HTMLImageElement | HTMLVideoElement)[] = [];

  const imgElements = container.querySelectorAll("img");
  imgElements.forEach((img) => {
    if (img instanceof HTMLImageElement) {
      mediaElements.push(img);
    }
  });

  const videoElements = container.querySelectorAll("video");
  videoElements.forEach((video) => {
    if (video instanceof HTMLVideoElement) {
      mediaElements.push(video);
    }
  });

  if (mediaElements.length === 0) {
    const classification: ClassificationResult = {
      content_type: postMetadata.contentType,
      detected_people: false,
      female_appearing_subject: false,
      subject_confidence: 0,
      nudity_score: 0,
      suggestive_score: 0,
      decision: "allow",
      reason: "No media elements found",
      category: null,
    };

    const detailed = formatClassificationResult(classification, prefs);

    return {
      shouldHide: false,
      classification,
      detailed,
      filterReason: "No media elements found",
    };
  }

  // Run AI classification
  const classification = await classifyImageElements(mediaElements, prefs);

  // Apply strict moderation rules
  const rulesResult = classifyDecision(prefs, classification);

  // Format detailed classification
  const detailed = formatClassificationResult(classification, prefs);

  // Determine if content should be hidden
  const shouldHide = rulesResult.decision === "hide";

  return {
    shouldHide,
    classification,
    detailed,
    filterReason: rulesResult.reason,
  };
}

// Helper: load blocked accounts from storage
async function loadBlockedAccounts(): Promise<{ username: string; reason: string; addedAt: number }[]> {
  const result = await chrome.storage.local.get(["igf_blocked_accounts"]);
  return result.igf_blocked_accounts || [];
}

// Export init for use
export { init, runClassificationOnContainer };
