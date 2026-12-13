import {
  type FilteringPreferences,
  type ClassificationResult,
  type PostMetadata,
  type DetailedClassification,
} from "../shared/types";
import {
  detectContentType,
  extractMediaElements,
  extractUsername,
  applyStrictRules,
  formatClassificationResult,
} from "./content-extractor";

import { classifyImageElements } from "../ai/model-loader";

// WeakMap for tracking processed elements to avoid reprocessing
const processedElements = new WeakMap<HTMLElement, boolean>();

// Instagram selectors - abstraction layer for DOM stability
export const INSTAGRAM_SELECTORS = {
  // Home feed posts
  POST_CONTAINER: "[data-testid='feedUnit']",
  POST_LINK: "a[href*='/p/']",

  // Reels
  REEL_CONTAINER: "[data-testid='reel']",
  REEL_VIDEO: "video,x1lliihq [data-testid='video']",

  // Profile grid
  PROFILE_CONTAINER: "[data-testid='socialUser']",
  PROFILE_AVATAR: "img[_aagw]",

  // Explore
  EXPLORE_ARTICLE: "[data-testid='exploreArticle']",

  // Suggested posts
  SUGGESTED_POST: "[data-testid='suggestedPost']",

  // Search results
  SEARCH_RESULT: "[data-testid='searchResult']",

  // Account/username elements
  USERNAME_LINK: "a[href^='/']:not([href*='/p/']):not([href*='/reel/'])",
};

// Content type detectors using selectors
export function detectContentTypeFromElement(
  element: HTMLElement
): "post" | "reel" | "profile_grid" | "explore" | "suggested" | "search" | "account" | null {
  // Check for reel
  if (element.closest(INSTAGRAM_SELECTORS.REEL_CONTAINER)) {
    return "reel";
  }

  // Check for explore
  if (element.closest(INSTAGRAM_SELECTORS.EXPLORE_ARTICLE)) {
    return "explore";
  }

  // Check for suggested post
  if (element.closest(INSTAGRAM_SELECTORS.SUGGESTED_POST)) {
    return "suggested";
  }

  // Check for search result
  if (element.closest(INSTAGRAM_SELECTORS.SEARCH_RESULT)) {
    return "search";
  }

  // Check for profile grid
  if (element.closest(INSTAGRAM_SELECTORS.PROFILE_CONTAINER)) {
    return "profile_grid";
  }

  // Check for post container
  if (element.closest(INSTAGRAM_SELECTORS.POST_CONTAINER)) {
    return "post";
  }

  // Fallback to content-extractor detection
  return detectContentType(element);
}

// Extract post metadata with selector-aware logic
export function extractPostMetadataSecure(
  container: HTMLElement,
  _preferences: unknown
): PostMetadata {
  // Use the selector-aware post ID extraction
  const postId = container.dataset.id || extractPostIdWithSelectors(container);

  // Detect content type using selector layer
  const contentType = detectContentTypeFromElement(container) || "post";

  return {
    postId,
    url: window.location.href,
    contentType,
    timestamp: Date.now(),
  };
}

// Extract post ID using multiple selector strategies
function extractPostIdWithSelectors(container: HTMLElement): string {
  // Try data-testid first (most stable)
  const testId = container.getAttribute("data-testid");
  if (testId) {
    return `post_${testId}`;
  }

  // Try closest post container selector
  const postContainer = container.closest(INSTAGRAM_SELECTORS.POST_CONTAINER);
  if (postContainer) {
    const testId = postContainer.getAttribute("data-testid");
    if (testId) {
      return `post_${testId}`;
    }
  }

  // Fallback to URL-based ID
  const href = container.querySelector("a")?.getAttribute("href") || "";
  if (href) {
    const uniquePart = href.substring(href.lastIndexOf("/") + 1).replace(/[^a-z0-9]/gi, "_");
    return `post_${uniquePart}_${Date.now()}`;
  }

  // Fallback to hash-based ID
  const attrs: string[] = [];
  if (container.id) attrs.push(`id="${container.id}"`);
  if (container.dataset.testid) attrs.push(`data-testid="${container.dataset.testid}"`);
  if (container.dataset.username) attrs.push(`username="${container.dataset.username}"`);

  const attrString = attrs.join(" ");
  return `post_${container.dataset.hash || Date.now()}_${attrString}`;
}

// Extract username using selector-aware methods
export function extractUsernameSecure(
  container: HTMLElement,
  blockedAccounts: Set<string>,
  allowlist: Set<string>
): { username: string | null; isBlocked: boolean; isAllowlisted: boolean } {
  const username = extractUsername(container);

  if (!username) {
    return { username: null, isBlocked: false, isAllowlisted: false };
  }

  const isBlocked = blockedAccounts.has(username);
  const isAllowlisted = allowlist.has(username);

  return { username, isBlocked, isAllowlisted };
}

// Run classification on media elements from a container
export async function runClassificationOnContainer(
  container: HTMLElement,
  preferences: FilteringPreferences,
  blockedAccounts: Set<string>,
  allowlist: Set<string>
): Promise<{
  shouldHide: boolean;
  classification: ClassificationResult;
  detailed: DetailedClassification;
  filterReason: string;
  postMetadata: PostMetadata;
  username: string | null;
  isBlocked: boolean;
  isAllowlisted: boolean;
}> {
  // Extract post metadata
  const postMetadata = extractPostMetadataSecure(container, preferences);

  // Extract username and check block status
  const { username, isBlocked, isAllowlisted } = extractUsernameSecure(
    container,
    blockedAccounts,
    allowlist
  );

  // Skip if account is allowlisted - always show allowlisted content
  if (isAllowlisted) {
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

    const detailed = formatClassificationResult(classification);

    return {
      shouldHide: false,
      classification,
      detailed,
      filterReason: "Allowlisted account",
      postMetadata,
      username,
      isBlocked: false,
      isAllowlisted: true,
    };
  }

  // Check if account is blocked
  if (isBlocked) {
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

    const detailed = formatClassificationResult(classification);

    return {
      shouldHide: true,
      classification,
      detailed,
      filterReason: "Blocked account",
      postMetadata,
      username,
      isBlocked: true,
      isAllowlisted: false,
    };
  }

  // Extract media elements for classification
  const mediaElements = extractMediaElements(container);

  if (mediaElements.length === 0) {
    // No media elements found, allow content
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

    const detailed = formatClassificationResult(classification);

    return {
      shouldHide: false,
      classification,
      detailed,
      filterReason: "No media elements found",
      postMetadata,
      username,
      isBlocked: false,
      isAllowlisted: false,
    };
  }

  // Run AI classification
  const classification = await classifyImageElements(
    mediaElements,
    preferences
  );

  // Apply strict moderation rules
  const rulesResult = applyStrictRules(preferences, classification);

  // Format detailed classification
  const detailed = formatClassificationResult(classification);

  // Determine if content should be hidden
  const shouldHide = rulesResult.decision === "hide";

  return {
    shouldHide,
    classification,
    detailed,
    filterReason: rulesResult.reason,
    postMetadata,
    username,
    isBlocked: false,
    isAllowlisted: false,
  };
}

// Result shape returned by runClassificationOnContainer
export type ContainerResult = Awaited<ReturnType<typeof runClassificationOnContainer>>;

// Callback invoked after a container has been classified. The callback owns all
// side effects (hiding, stats, history) so callers can gate them (e.g. pause).
export type ProcessedCallback = (
  postMetadata: PostMetadata,
  shouldHide: boolean,
  container: HTMLElement,
  result: ContainerResult
) => void;

// Scan the document for unprocessed content containers and classify each one.
export async function processAllContainers(
  preferences: FilteringPreferences,
  blockedAccounts: Set<string>,
  allowlist: Set<string>,
  onProcessed: ProcessedCallback
): Promise<void> {
  // Collect all potential content containers that might have been added
  const allContainers = [
    ...document.querySelectorAll<HTMLElement>(INSTAGRAM_SELECTORS.POST_CONTAINER),
    ...document.querySelectorAll<HTMLElement>(INSTAGRAM_SELECTORS.REEL_CONTAINER),
    ...document.querySelectorAll<HTMLElement>(INSTAGRAM_SELECTORS.EXPLORE_ARTICLE),
    ...document.querySelectorAll<HTMLElement>(INSTAGRAM_SELECTORS.SUGGESTED_POST),
    ...document.querySelectorAll<HTMLElement>(INSTAGRAM_SELECTORS.SEARCH_RESULT),
  ];

  for (const container of allContainers) {
    if (processedElements.has(container)) continue;

    try {
      const result = await runClassificationOnContainer(
        container,
        preferences,
        blockedAccounts,
        allowlist
      );

      processedElements.set(container, true);
      onProcessed(result.postMetadata, result.shouldHide, container, result);
    } catch (error) {
      console.error("Error processing content container:", error);
    }
  }
}

// Create a MutationObserver that re-scans for content containers on DOM
// changes. Call observer.observe(document.body, { childList: true, subtree: true })
// to start it.
export function createBatchProcessor(
  preferences: FilteringPreferences,
  blockedAccounts: Set<string>,
  allowlist: Set<string>,
  onProcessed: ProcessedCallback
): MutationObserver {
  return new MutationObserver(() => {
    void processAllContainers(preferences, blockedAccounts, allowlist, onProcessed);
  });
}

// Hide content by adding hidden class and aria-label
export function hideContent(container: HTMLElement): void {
  // Add hidden class
  container.classList.add("igf-hidden");

  // Add aria-label for accessibility
  const existingLabel = container.getAttribute("aria-label");
  container.setAttribute(
    "aria-label",
    `${existingLabel ? existingLabel + " " : ""}Hidden by Instagram Clean Feed`
  );
}

// Note: WeakMap cannot be truly cleared. The processedElements
// tracking is scoped to the document lifecycle. For navigation resets,
// the WeakMap entries will be garbage collected when elements are removed.