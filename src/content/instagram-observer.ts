import {
  type FilteringPreferences,
  type ClassificationResult,
  type PostMetadata,
  type FilterCategory,
} from "../shared/types";
import {
  type BlockedAccount,
  type AllowlistedItem,
} from "../storage/settings";
import {
  extractPostMetadata,
  detectContentType,
  extractMediaElements,
  extractUsername,
  isAllowlistedAccount,
  isBlockedAccount,
  applyStrictRules,
  formatClassificationResult,
  getFilterSummary,
} from "./content-extractor";

import { classifyImageElements } from "../ai/model-loader";

// WeakMap for tracking processed elements to avoid reprocessing
const processedElements = new WeakMap<Element, boolean>();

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
  element: Element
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
  container: Element,
  preferences: FilteringPreferences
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
function extractPostIdWithSelectors(container: Element): string {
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
  container: Element,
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
  container: Element,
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

    const detailed = formatClassificationResult(classification, preferences);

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

  // Skip blocked accounts check for now - will be handled separately
  // The actual blocking will be done by applyModerationRules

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

    const detailed = formatClassificationResult(classification, preferences);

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
  const detailed = formatClassificationResult(classification, preferences);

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

// Create a MutationObserver configuration
export function createMutationObserverConfig(): MutationObserverInit {
  return {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "style", "data-testid"],
  };
}

// Create an IntersectionObserver configuration
export function createIntersectionObserverConfig(): IntersectionObserverInit {
  return {
    root: null,
    rootMargin: "0px 0px 0px 0px",
    threshold: 0.1,
  };
}

// Observer factory for home feed
export function createHomeFeedObserver(
  onContentProcessed: (postMetadata: PostMetadata, shouldHide: boolean) => void,
  preferences: FilteringPreferences,
  blockedAccounts: Set<string>,
  allowlist: Set<string>
): MutationObserver {
  const observer = new MutationObserver((mutations) => {
    let shouldProcess = false;

    for (const mutation of mutations) {
      if (mutation.addedNodes) {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const element = node as Element;
            // Check if this is a post container
            if (element.matches(INSTAGRAM_SELECTORS.POST_CONTAINER) ||
                element.closest(INSTAGRAM_SELECTORS.POST_CONTAINER)) {
              shouldProcess = true;
              break;
            }
            // Check for reels
            if (element.matches(INSTAGRAM_SELECTORS.REEL_CONTAINER) ||
                element.closest(INSTAGRAM_SELECTORS.REEL_CONTAINER)) {
              shouldProcess = true;
              break;
            }
          }
        }
        if (shouldProcess) break;
      }
    }

    if (shouldProcess) {
      // Process all post containers in the feed
      const postContainers = document.querySelectorAll(
        INSTAGRAM_SELECTORS.POST_CONTAINER + ", " + INSTAGRAM_SELECTORS.REEL_CONTAINER
      );

      for (const container of postContainers) {
        // Skip already processed elements
        if (processedElements.has(container)) continue;

        const result = runClassificationOnContainer(
          container,
          preferences,
          blockedAccounts,
          allowlist
        );

        // Mark as processed
        processedElements.set(container, true);

        // Call handler
        onContentProcessed(result.postMetadata, result.shouldHide);

        // Hide content if needed
        if (result.shouldHide) {
          hideContent(container);
        }
      }
    }
  });

  return observer;
}

// Observer factory for explore page
export function createExploreObserver(
  onContentProcessed: (postMetadata: PostMetadata, shouldHide: boolean) => void,
  preferences: FilteringPreferences,
  blockedAccounts: Set<string>,
  allowlist: Set<string>
): MutationObserver {
  const observer = new MutationObserver((mutations) => {
    // Process explore articles
    const exploreArticles = document.querySelectorAll(
      INSTAGRAM_SELECTORS.EXPLORE_ARTICLE
    );

    for (const article of exploreArticles) {
      if (processedElements.has(article)) continue;

      const result = runClassificationOnContainer(
        article,
        preferences,
        blockedAccounts,
        allowlist
      );

      processedElements.set(article, true);

      onContentProcessed(result.postMetadata, result.shouldHide);

      if (result.shouldHide) {
        hideContent(article);
      }
    }
  });

  return observer;
}

// Observer factory for reels
export function createReelsObserver(
  onContentProcessed: (postMetadata: PostMetadata, shouldHide: boolean) => void,
  preferences: FilteringPreferences,
  blockedAccounts: Set<string>,
  allowlist: Set<string>
): MutationObserver {
  const observer = new MutationObserver((mutations) => {
    // Process reel containers
    const reelContainers = document.querySelectorAll(
      INSTAGRAM_SELECTORS.REEL_CONTAINER
    );

    for (const reel of reelContainers) {
      if (processedElements.has(reel)) continue;

      const result = runClassificationOnContainer(
        reel,
        preferences,
        blockedAccounts,
        allowlist
      );

      processedElements.set(reel, true);

      onContentProcessed(result.postMetadata, result.shouldHide);

      if (result.shouldHide) {
        hideContent(reel);
      }
    }
  });

  return observer;
}

// Observer factory for suggested posts
export function createSuggestedPostsObserver(
  onContentProcessed: (postMetadata: PostMetadata, shouldHide: boolean) => void,
  preferences: FilteringPreferences,
  blockedAccounts: Set<string>,
  allowlist: Set<string>
): MutationObserver {
  const observer = new MutationObserver((mutations) => {
    // Process suggested posts
    const suggestedPosts = document.querySelectorAll(
      INSTAGRAM_SELECTORS.SUGGESTED_POST
    );

    for (const post of suggestedPosts) {
      if (processedElements.has(post)) continue;

      const result = runClassificationOnContainer(
        post,
        preferences,
        blockedAccounts,
        allowlist
      );

      processedElements.set(post, true);

      onContentProcessed(result.postMetadata, result.shouldHide);

      if (result.shouldHide) {
        hideContent(post);
      }
    }
  });

  return observer;
}

// Hide content by adding hidden class and aria-label
export function hideContent(container: Element): void {
  // Add hidden class
  container.classList.add("igf-hidden");

  // Add aria-label for accessibility
  const existingLabel = container.getAttribute("aria-label");
  container.setAttribute(
    "aria-label",
    `${existingLabel ? existingLabel + " " : ""}Hidden by Instagram Clean Feed`
  );

  // Optionally remove from DOM after delay (commented out for user control)
  // setTimeout(() => {
  //   container.style.display = "none";
  // }, 300);
}

// Reset processed elements tracking (called when navigating)
export function resetProcessedElements(): void {
  processedElements.clear();
}

// Batch process new content entering the DOM
export async function batchProcessNewContent(
  preferences: FilteringPreferences,
  blockedAccounts: Set<string>,
  allowlist: Set<string>,
  onProcessed: (postMetadata: PostMetadata, shouldHide: boolean) => void
): Promise<void> {
  // Collect all potential content containers
  const allContainers = [
    ...document.querySelectorAll(INSTAGRAM_SELECTORS.POST_CONTAINER),
    ...document.querySelectorAll(INSTAGRAM_SELECTORS.REEL_CONTAINER),
    ...document.querySelectorAll(INSTAGRAM_SELECTORS.EXPLORE_ARTICLE),
    ...document.querySelectorAll(INSTAGRAM_SELECTORS.SUGGESTED_POST),
    ...document.querySelectorAll(INSTAGRAM_SELECTORS.SEARCH_RESULT),
    ...document.querySelectorAll(INSTAGRAM_SELECTORS.PROFILE_CONTAINER),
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
      onProcessed(result.postMetadata, result.shouldHide);

      if (result.shouldHide) {
        hideContent(container);
      }
    } catch (error) {
      console.error("Error processing content container:", error);
    }
  }
}
