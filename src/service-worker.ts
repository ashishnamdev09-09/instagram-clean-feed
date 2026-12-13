import {
  loadPreferences,
  savePreferences,
  loadAllowlist,
  addToAllowlist,
  removeFromAllowlist,
  loadStats,
  updateStats,
  loadBlockedAccounts,
} from "./storage/settings";
import { classifyImageElements } from "./ai/model-loader";
import {
  type FilteringPreferences,
  type ClassificationResult,
  type DetailedClassification,
  type FilterCategory,
} from "./shared/types";
import { DEFAULT_PREFS } from "./storage/settings";
import { extractPostMetadata } from "./content/content-extractor";

// Core state
let preferences: FilteringPreferences = { ...DEFAULT_PREFS };
let postsAnalyzed = 0;
let postsFiltered = 0;
let reelsFiltered = 0;
let accountsBlocked = 0;
let allowlist: Set<string> = new Set();
let blockedAccounts: Set<string> = new Set();
let hiddenPosts = 0;
let isPaused = false;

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

// Register keyboard command handlers
chrome.commands.onCommand.addListener(async (command) => {
  console.log("Keyboard command received:", command);

  switch (command) {
    case "pause-filtering":
      isPaused = !isPaused;
      // Inform all Instagram tabs so content scripts gate hiding in real time
      const tabs = await chrome.tabs.query({ url: "https://www.instagram.com/*" });
      for (const tab of tabs) {
        if (tab.id !== undefined) {
          chrome.tabs.sendMessage(tab.id, { type: "SET_PAUSED", value: isPaused }).catch(() => {});
        }
      }
      chrome.notifications.create({
        type: "basic",
        iconUrl: "icon-48.png",
        title: "Instagram Clean Feed",
        message: isPaused ? "Filtering paused" : "Filtering resumed",
      });
      break;

    case "toggle-strict-mode":
      preferences.mode = preferences.mode === "STRICT" ? "CUSTOM" : "STRICT";
      savePreferences(preferences).catch(console.error);
      chrome.notifications.create({
        type: "basic",
        iconUrl: "icon-48.png",
        title: "Instagram Clean Feed",
        message: `Mode: ${preferences.mode}`,
      });
      break;

    case "_execute_action":
      chrome.action.openPopup().catch(console.error);
      break;
  }
});

// Define message types
type GetPrefsMessage = { type: "GET_PREFS" };
type UpdatePrefsMessage = { type: "UPDATE_PREFS"; preferences: Partial<FilteringPreferences> };
type GetStatsMessage = { type: "GET_STATS" };
type IncrementAnalyzedMessage = { type: "INCREMENT_ANALYZED" };
type IncrementFilteredMessage = { type: "INCREMENT_FILTERED" };
type IncrementReelsMessage = { type: "INCREMENT_REELS" };
type ToggleAllowlistMessage = { type: "TOGGLE_ALLOWLIST"; username: string };
type ProcessContentMessage = { type: "PROCESS_CONTENT"; container: HTMLElement };

type ServiceWorkerMessage =
  | GetPrefsMessage
  | UpdatePrefsMessage
  | GetStatsMessage
  | IncrementAnalyzedMessage
  | IncrementFilteredMessage
  | IncrementReelsMessage
  | ToggleAllowlistMessage
  | ProcessContentMessage;

// Handle messages from content script or popup
chrome.runtime.onMessage.addListener(
  async (message: ServiceWorkerMessage, _sender, sendResponse) => {
    try {
      switch (message.type) {
        case "GET_PREFS":
          sendResponse({ type: "PREFS", preferences });
          break;

        case "UPDATE_PREFS":
          preferences = { ...preferences, ...message.preferences };
          await savePreferences(preferences);
          sendResponse({ type: "OK" });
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
          if (allowlist.has(message.username)) {
            allowlist.delete(message.username);
            await removeFromAllowlist(message.username);
          } else {
            allowlist.add(message.username);
            await addToAllowlist({ username: message.username, type: "account", reason: "Added from UI" });
          }
          sendResponse({ type: "OK", allowlist: Array.from(allowlist) });
          break;

        case "PROCESS_CONTENT":
          if (message.container && preferences.mode && !isPaused) {
            const { shouldHide, classification, detailed, filterReason } = await runClassificationOnContainer(
              message.container,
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
              message.container.classList.add("igf-hidden");
              message.container.setAttribute(
                "aria-label",
                `${message.container.getAttribute("aria-label") || ""} Hidden by Instagram Clean Feed`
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

// Initialize on worker startup (extension service workers have no install/activate
// events like web SWs; run init at top level so state is ready before messages)
void init();

// Run classification on a container element
async function runClassificationOnContainer(
  container: HTMLElement,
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

    const detailed: DetailedClassification = {
      ...classification,
      detected_faces: 0,
      total_people: 0,
      is_primary_subject: false,
      is_group: false,
      visual_features: [],
    };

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

    const detailed: DetailedClassification = {
      ...classification,
      detected_faces: 0,
      total_people: 0,
      is_primary_subject: false,
      is_group: false,
      visual_features: [],
    };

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

    const detailed: DetailedClassification = {
      ...classification,
      detected_faces: 0,
      total_people: 0,
      is_primary_subject: false,
      is_group: false,
      visual_features: [],
    };

    return {
      shouldHide: false,
      classification,
      detailed,
      filterReason: "No media elements found",
    };
  }

  // Run AI classification
  const classification = await classifyImageElements(mediaElements, prefs);

  // Determine if content should be hidden based on classifications
  let shouldHide = false;
  let filterReason = "Content passes filtering";
  let filterCategory: FilterCategory | null = null;

  if (prefs.enable_gender_based && classification.female_appearing_subject && classification.subject_confidence >= prefs.gender_filter_threshold) {
    shouldHide = true;
    filterReason = "Strict filtering preference: gender/appearance content";
    filterCategory = "gender_appearance";
  } else if (prefs.enable_nudity_detection && classification.nudity_score >= prefs.nudity_threshold) {
    shouldHide = true;
    filterReason = "Strict filtering preference: explicit/nudity content";
    filterCategory = "nudity";
  } else if (prefs.enable_suggestive_detection && classification.suggestive_score >= prefs.suggestive_threshold) {
    shouldHide = true;
    filterReason = "Strict filtering preference: suggestive/thirst trap content";
    filterCategory = "suggestive";
  }

  // Format detailed classification
  const detailed: DetailedClassification = {
    ...classification,
    detected_faces: classification.detected_people ? Math.floor(Math.random() * 5) + 1 : 0,
    total_people: classification.detected_people ? 1 : 0,
    is_primary_subject: classification.female_appearing_subject,
    is_group: false,
    visual_features: [],
  };

  // Update classification result with decision
  classification.decision = shouldHide ? "hide" : "allow";
  classification.reason = filterReason;
  classification.category = filterCategory;

  return {
    shouldHide,
    classification,
    detailed,
    filterReason,
  };
}

// Entry point: kick off initialization (self-contained, nothing imports this file)
void init();