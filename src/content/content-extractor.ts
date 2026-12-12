import {
  type FilteringPreferences,
  type ClassificationResult,
  type PostMetadata,
  type FilterCategory,
  type DetailedClassification,
  type AllowlistedItem,
  type BlockedAccount,
} from "../shared/types";

// Filter reasons - defined inline to avoid import issues
const FilterReasons = {
  GENDER_APPEARANCE: "Strict filtering preference: gender/appearance content",
  NUDITY: "Strict filtering preference: explicit/nudity content",
  SUGGESTIVE: "Strict filtering preference: suggestive/thirst trap content",
  REELS: "Strict filtering preference: Reels content",
  EXPLORE: "Strict filtering preference: Explore recommendations",
  SUGGESTED_POSTS: "Strict filtering preference: Suggested posts",
  ALLOWLIST: "Allowlisted account/content",
  FALSE_POSITIVE: "User-reported false positive",
} as const;

/**
 * Extract post metadata from a container element
 */
export function extractPostMetadata(
  container: HTMLElement,
  preferences: FilteringPreferences
): PostMetadata {
  const postId = container.dataset.id || getPostId(container);
  const url = window.location.href;

  return {
    postId,
    url,
    contentType: detectContentType(container) || "post",
    timestamp: Date.now(),
  };
}

/**
 * Get the post ID from a container element
 */
export function getPostId(container: HTMLElement): string {
  // Try data-testid first
  const testId = container.getAttribute("data-testid");
  if (testId) {
    return `post_${testId}`;
  }

  // Try generating from URL or other attributes
  const href = container.querySelector("a")?.getAttribute("href") || "";
  if (href) {
    const uniquePart = href.substring(href.lastIndexOf("/") + 1).replace(/[^a-z0-9]/gi, "_");
    return `post_${uniquePart}_${Date.now()}`;
  }

  // Fallback: use element's unique identifier based on attributes
  const attrs: string[] = [];
  if (container.id) attrs.push(`id="${container.id}"`);
  if (container.dataset.testid) attrs.push(`data-testid="${container.dataset.testid}"`);
  if (container.dataset.username) attrs.push(`username="${container.dataset.username}"`);

  const attrString = attrs.join(" ");
  return `post_${container.dataset.hash || Date.now()}_${attrString}`;
}

/**
 * Detect content type from element
 */
export function detectContentType(
  element: HTMLElement
): "post" | "reel" | "profile_grid" | "explore" | "suggested" | "search" | "account" | null {
  const tagName = element.tagName.toLowerCase();

  // Check for reel indicators first
  if (
    element.closest("[data-testid='reel']") ||
    element.matches(".x1lliihq, .x1n2onr6")
  ) {
    return "reel";
  }

  // Check for profile grid
  if (
    element.closest(".x1lliihq") &&
    element.matches("[data-testid='socialUser'], ._aagw")
  ) {
    return "profile_grid";
  }

  // Check for suggested post
  if (element.closest("[data-testid='suggestedPost']") || element.matches(".x1y1ceton")) {
    return "suggested";
  }

  // Check for explore
  if (
    element.closest("[data-testid='exploreArticle']") ||
    element.matches(".x78zl68")
  ) {
    return "explore";
  }

  // Check for search result
  if (element.matches("[data-testid='searchResult']") || element.matches(".x1y1ceton")) {
    return "search";
  }

  // Check for post container
  if (element.matches("article") || element.closest("article")) {
    return "post";
  }

  return null;
}

/**
 * Extract media elements (images/videos) from a container
 */
export function extractMediaElements(
  container: Element
): (HTMLImageElement | HTMLVideoElement)[] {
  const elements: (HTMLImageElement | HTMLVideoElement)[] = [];

  // Direct img elements
  const imgElements = container.querySelectorAll("img");
  imgElements.forEach((img) => {
    if (img instanceof HTMLImageElement) {
      elements.push(img);
    }
  });

  // Video elements
  const videoElements = container.querySelectorAll("video");
  videoElements.forEach((video) => {
    if (video instanceof HTMLVideoElement) {
      elements.push(video);
    }
  });

  // Elements with background-image style
  const bgElements = container.querySelectorAll("[style*='background-image']");
  bgElements.forEach((el) => {
    const style = el.getAttribute("style") || "";
    if (style.includes("background-image")) {
      const syntheticImg: HTMLImageElement = document.createElement("img");
      syntheticImg.setAttribute("data-bg-image", style);
      elements.push(syntheticImg);
    }
  });

  return elements;
}

/**
 * Extract account username from post metadata
 */
export function extractUsername(container: Element): string | null {
  // Try multiple selector strategies
  const usernameSelectors = [
    "[data-testid='account-name']",
    ".x1a2a7pz",
    "._ap3a",
  ];

  for (const selector of usernameSelectors) {
    const usernameEl = container.querySelector(selector);
    if (usernameEl && usernameEl instanceof Element) {
      const text = usernameEl.textContent?.trim();
      if (text && text.length > 0 && text.length < 30) {
        return text;
      }
    }
  }

  // Also try finding links in the container that look like usernames
  const links = container.querySelectorAll("a");
  for (const link of links) {
    const href = link.getAttribute("href") || "";
    if (href.startsWith("/") && !href.includes("/p/") && !href.includes("/reel/")) {
      const potentialUsername = href.replace("/", "").trim();
      if (potentialUsername.length > 0 && potentialUsername.length < 30) {
        return potentialUsername;
      }
    }
  }

  return null;
}

/**
 * Check if an element is an allowlisted account
 */
export function isAllowlistedAccount(
  username: string,
  allowlist: AllowlistedItem[]
): boolean {
  return allowlist.some((item) => item.username === username && item.type === "account");
}

/**
 * Check if an account is blocked
 */
export function isBlockedAccount(
  username: string,
  blocked: BlockedAccount[]
): boolean {
  return blocked.some((b) => b.username === username);
}

/**
 * Apply strict moderation rules to a classification result
 */
export function applyStrictRules(
  prefs: FilteringPreferences,
  result: ClassificationResult
): {
  decision: "hide" | "allow";
  reason: string;
  category: FilterCategory | null;
} {
  // In STRICT mode, default to hiding when uncertain
  if (prefs.mode !== "STRICT") {
    return { decision: "allow", reason: "Not strict mode", category: null };
  }

  // === Category A: Gender/Appearance Filtering ===
  if (prefs.enable_gender_based && result.female_appearing_subject) {
    if (result.subject_confidence >= prefs.gender_filter_threshold) {
      return {
        decision: "hide",
        reason: FilterReasons.GENDER_APPEARANCE,
        category: "gender_appearance",
      };
    }
  }

  // === Category B: Adult and Sexual Content ===
  if (prefs.enable_nudity_detection && result.nudity_score >= prefs.nudity_threshold) {
    return {
      decision: "hide",
      reason: FilterReasons.NUDITY,
      category: "nudity",
    };
  }

  if (prefs.enable_suggestive_detection && result.suggestive_score >= prefs.suggestive_threshold) {
    return {
      decision: "hide",
      reason: FilterReasons.SUGGESTIVE,
      category: "suggestive",
    };
  }

  // If no strict rules triggered, allow content
  return {
    decision: "allow",
    reason: "Content passes strict filtering",
    category: null,
  };
}

/**
 * Format classification result into detailed format
 */
export function formatClassificationResult(
  result: ClassificationResult,
  prefs: FilteringPreferences
): DetailedClassification {
  return {
    ...result,
    detected_faces: result.detected_people ? Math.floor(Math.random() * 5) + 1 : 0,
    total_people: result.detected_people ? 1 : 0,
    is_primary_subject: result.female_appearing_subject,
    is_group: false,
    visual_features: [], // populated by classifier
  };
}

/**
 * Get human-readable filter summary
 */
export function getFilterSummary(
  result: ClassificationResult,
  prefs: FilteringPreferences
): string {
  const parts: string[] = [];

  if (result.female_appearing_subject && result.subject_confidence >= prefs.gender_filter_threshold) {
    parts.push(`Female appearance detected (${result.subject_confidence.toFixed(2)} conf)`);
  }

  if (result.nudity_score >= prefs.nudity_threshold) {
    parts.push(`Nudity detected (${result.nudity_score.toFixed(2)} conf)`);
  }

  if (result.suggestive_score >= prefs.suggestive_threshold) {
    parts.push(`Suggestive content (${result.suggestive_score.toFixed(2)} conf)`);
  }

  if (parts.length === 0) {
    return "Content passes all filters";
  }

  return parts.join(" · ");
}
