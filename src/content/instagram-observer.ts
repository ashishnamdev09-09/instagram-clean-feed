import {
  type PostMetadata,
  type FilteringPreferences,
  type ClassificationResult,
  type FilterCategory,
  type FilterMode,
  type FilterReasons,
  type FilterStats,
  type AllowlistedItem,
  type BlockedAccount,
  type INSTAGRAM_SURFACES,
  type DEFAULT_THRESHOLDS,
  type STORAGE_KEYS,
  type BlockedAccount,
} from "../shared/types";
import { classifyDecision, formatClassificationResult } from "../storage/settings";
import { loadPreferences, savePreferences, loadBlockedAccounts, addBlockedAccount, removeBlockedAccount, loadAllowlist, addToAllowlist, removeFromAllowlist, loadStats, updateStats } from "../storage/settings";

// WeakMap to track processed elements (avoid reprocessing)
const processedElements = new WeakMap<Element, boolean>();

// Track last processed timestamps for debouncing
let lastProcessed = 0;
const DEBOUNCE_MS = 200;

// Statistics tracking
let stats: FilterStats = {
  postsAnalyzed: 0,
  postsFiltered: 0,
  reelsFiltered: 0,
  accountsBlocked: 0,
  falsePositives: 0,
  lastUpdated: Date.now(),
};

// Content cache - track processed post IDs to avoid duplicates
const processedPostIds = new Set<string>();

// MutationObserver configuration
const observerOptions = {
  childList: true,
  subtree: true,
  attributeFilter: ["class", "style", "role"],
};

// IntersectionObserver configuration
const intersectionObserverOptions = {
  root: null,
  rootMargin: "100px",
  threshold: 0.1,
};

/**
 * Selector abstraction layer for Instagram DOM elements.
 * Instagram frequently changes class names and DOM structure,
 * so we maintain stable selectors here.
 */
export const InstagramSelectors = {
  // Post containers - various forms Instagram uses
  postContainer: [
    "article",
    "[data-testid='post']",
    ".x1y1ceton",
    ".x1lliihq",
    ".x1plv8s ._aagw",
  ],

  // Image elements within posts
  postImage: [
    "img",
    "video",
    "[srcset]",
    "[style*='background-image']",
  ],

  // Reel containers
  reelContainer: [
    "[data-testid='reel']",
    ".x1lliihq",
    ".x1n2onr6",
  ],

  // Like button / engagement elements (for detecting post interactions)
  likeButton: [
    "[aria-label='Like']",
    "[aria-label='Unlike']",
    ".x1a2a7pz",
  ],

  // Account name elements
  accountName: [
    "[data-testid='account-name']",
    ".x1a2a7pz",
    ".._ap3a",
  ],

  // Suggested post indicators
  suggestedPost: [
    "[data-testid='suggestedPost']",
    ".x1y1ceton",
    ".x1lliihq",
  ],

  // Explore post containers
  explorePost: [
    "[data-testid='exploreArticle']",
    ".x78zl68",
    ".x1n2onr6",
  ],

  // Search results
  searchResult: [
    "[data-testid='searchResult']",
    ".x1y1ceton",
    ".x1lliihq",
  ],

  // Profile grid items
  profileGridItem: [
    "[data-testid='socialUser']",
    ".x1lliihq",
    ".x1n2onr6",
  ],

  // Account suggestion / follow button
  followButton: [
    "[data-testid='follow']",
    ".x1i10hfl",
    "._acan",
  ],

  // Post header / title
  postHeader: [
    "header",
    "[data-testid='postHeader']",
    "._aagw",
  ],

  // Video element in reels
  reelVideo: [
    "video",
    "[data-testid='video']",
    "._vid",
  ],
};

/**
 * Detect the type of Instagram content element
 */
export function detectContentType(element: Element): "post" | "reel" | "profile_grid" | "explore" | "suggested" | "search" | "account" | null {
  const tagName = element.tagName.toLowerCase();

  // Check for reel indicators first
  if (InstagramSelectors.reelContainer.some((sel) => element.matches(sel)) || element.closest("[data-testid='reel']")) {
    return "reel";
  }

  // Check for profile grid
  if (element.closest(".x1lliihq") && element.matches("[data-testid='socialUser'], ._aagw")) {
    return "profile_grid";
  }

  // Check for suggested post
  if (element.closest("[data-testid='suggestedPost']") || element.matches(".x1y1ceton")) {
    return "suggested";
  }

  // Check for explore
  if (element.closest("[data-testid='exploreArticle']") || element.matches(".x78zl68")) {
    return "explore";
  }

  // Check for search result
  if (element.matches("[data-testid='searchResult']") || element.matches(".x1y1ceton")) {
    return "search";
  }

  // Check for post container
  if (element.matches(InstagramSelectors.postContainer.join(",")) || element.closest("article")) {
    return "post";
  }

  return null;
}

/**
 * Extract image/video sources from a post container
 */
export function extractMediaElements(container: Element): HTMLImageElement[] {
  const images: HTMLImageElement[] = [];

  // Direct img elements
  const imgElements = container.querySelectorAll("img");
  imgElements.forEach((img) => {
    if (img instanceof HTMLImageElement) {
      images.push(img);
    }
  });

  // Video elements
  const videoElements = container.querySelectorAll("video");
  videoElements.forEach((video) => {
    if (video instanceof HTMLVideoElement) {
      images.push(video as HTMLImageElement); // Treat video as image for now
    }
  });

  // Elements with background-image style
  const bgElements = container.querySelectorAll("[style*='background-image']");
  bgElements.forEach((el) => {
    const style = el.getAttribute("style") || "";
    if (style.includes("background-image")) {
      // Create a synthetic image marker
      const syntheticImg: HTMLImageElement = document.createElement("img");
      syntheticImg.setAttribute("data-bg-image", style);
      images.push(syntheticImg);
    }
  });

  return images;
}

/**
 * Extract account username from post metadata
 */
export function extractUsername(container: Element): string | null {
  // Try multiple selector strategies
  const usernameSelectors = InstagramSelectors.accountName;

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
export function isAllowlistedAccount(username: string, allowlist: AllowlistedItem[]): boolean {
  return allowlist.some((item) => item.username === username && item.type === "account");
}

/**
 * Check if an account is blocked
 */
export function isBlockedAccount(username: string, blocked: BlockedAccount[]): boolean {
  return blocked.some((b) => b.username === username);
}

/**
 * Get the post ID from a container element
 */
export function getPostId(container: Element): string {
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

  // Fallback: use element's unique identifier
  return `post_${container.dataset.hash || Date.now()}`;
}

/**
 * Main content processing function
 * This is called when new content is detected via MutationObserver
 */
export async function processNewContent(
  container: Element,
  preferences: FilteringPreferences,
  statsRef: FilterStats
): Promise<"analyzed" | "skipped"> {
  const now = Date.now();

  // Debounce: don't process too frequently
  if (now - lastProcessed < DEBOUNCE_MS) {
    return "skipped";
  }
  lastProcessed = now;

  // Determine content type
  const contentType = detectContentType(container);
  if (!contentType) {
    return "skipped";
  }

  // Get post ID and check if already processed
  const postId = getPostId(container);
  if (processedPostIds.has(postId)) {
    return "skipped";
  }
  processedPostIds.add(postId);

  // Increment stats
  statsRef.postsAnalyzed = (statsRef.postsAnalyzed || 0) + 1;

  // Extract media elements
  const mediaElements = extractMediaElements(container);

  // Extract username if available
  const username = extractUsername(container);

  // Check allowlist first - if account is allowlisted, skip filtering
  const allowlist = await loadAllowlist();
  if (username && isAllowlistedAccount(username, allowlist)) {
    processedPostIds.delete(postId); // keep in cache but don't filter
    return "analyzed";
  }

  // Check blocked accounts
  const blocked = await loadBlockedAccounts();
  if (username && isBlockedAccount(username, blocked)) {
    processedPostIds.delete(postId);
    return "analyzed";
  }

  // Run AI classification (placeholder - will be integrated in Phase 3)
  const classification = await runClassification(mediaElements, contentType, preferences);

  // Apply moderation rules
  const { decision, reason } = classifyDecision(prefs, classification);

  // Apply the decision
  if (decision === "hide") {
    hideContent(container, classification, reason);
    statsRef.postsFiltered = (statsRef.postsFiltered || 0) + 1;
    return "analyzed";
  }

  // Clean - no filtering needed
  processedPostIds.delete(postId);
  return "analyzed";
}

/**
 * Placeholder classification function
 * In Phase 3, this will be replaced with ONNX model inference
 */
async function runClassification(
  mediaElements: HTMLImageElement[],
  contentType: "post" | "reel" | "profile_grid" | "explore" | "suggested" | "search" | "account",
  preferences: FilteringPreferences
): Promise<ClassificationResult> {
  // TODO: Phase 3 - Integrate ONNX model inference
  // For now, return a default classification

  // Sample analysis: check if any images have src suggesting certain content
  let femaleAppearingSubject = false;
  let nudityScore = 0.0;
  let suggestiveScore = 0.0;
  let detectedPeople = false;
  let subjectConfidence = 0.0;
  let totalPeople = 0;

  // Simple heuristic checks based on image attributes
  for (const img of mediaElements) {
    if (!(img instanceof HTMLImageElement)) continue;

    const src = img.getAttribute("src") || "";
    const alt = img.getAttribute("alt") || "";

    // Very basic heuristic: check for certain keywords in alt text or URL
    const lowerSrc = src.toLowerCase();
    const lowerAlt = alt.toLowerCase();

    // If alt text contains female-related terms
    if (
      lowerAlt.includes("woman") ||
      lowerAlt.includes("girl") ||
      lowerAlt.includes("female") ||
      lowerAlt.includes("lady") ||
      lowerSrc.includes("portrait") ||
      lowerSrc.includes("person")
    ) {
      detectedPeople = true;
      totalPeople++;
      subjectConfidence = 0.5; // low confidence for basic heuristic
    }

    // Check for bikini/lingerie keywords
    if (
      lowerSrc.includes("bikini") ||
      lowerSrc.includes("lingerie") ||
      lowerAlt.includes("bikini") ||
      lowerAlt.includes("lingerie")
    ) {
      suggestiveScore = 0.6;
    }

    // Check for nude/nsfw keywords
    if (lowerSrc.includes("nude") || lowerAlt.includes("nude")) {
      nudityScore = 0.8;
    }
  }

  // If we have media, assume there might be people
  if (mediaElements.length > 0) {
    detectedPeople = true;
    subjectConfidence = 0.4; // low confidence placeholder
  }

  // Build classification result
  const result: ClassificationResult = {
    content_type: contentType,
    detected_people: detectedPeople,
    female_appearing_subject: femaleAppearingSubject,
    subject_confidence: subjectConfidence,
    nudity_score: nudityScore,
    suggestive_score: suggestiveScore,
    decision: "allow", // will be determined by rules engine
    reason: "Classification pending",
  };

  // Format into detailed classification
  const detailed = formatClassificationResult(result, preferences);

  return result;
}

/**
 * Hide content by replacing with placeholder
 */
export function hideContent(
  container: Element,
  classification: ClassificationResult,
  reason: string
): void {
  try {
    // Store the original content data attribute for potential "Show Once"
    container.setAttribute("data-igf-original-reason", reason);
    container.setAttribute("data-igf-classification", JSON.stringify(classification));

    // Create placeholder element
    const placeholder = document.createElement("div");
    placeholder.setAttribute("class", "igf-placeholder");
    placeholder.setAttribute("role", "alert");
    placeholder.setAttribute("aria-live", "polite");
    placeholder.innerHTML = `
      <div style="
        width: 100%;
        height: 100%;
        background: var(--color-fill-compact, #f0f2f5);
        border-radius: 4px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--color-tertiary, #65676b);
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
        font-size: 14px;
        min-height: 200px;
        min-width: 260px;
      ">
        <span style="opacity: 0.7;">Content hidden by Instagram Clean Feed.</span>
      </div>
    `;

    // Replace the container content with placeholder
    // But keep the container itself, just replace inner content
    const originalInner = container.innerHTML;

    // Only replace if not already replaced
    if (!container.querySelector(".igf-placeholder")) {
      container.innerHTML = "";
      container.appendChild(placeholder);
    }

    // Update stats
    updateStats({ postsFiltered: (stats.postsFiltered || 0) + 1 }).catch(() => {});
  } catch (error) {
    console.error("Failed to hide content:", error);
  }
}

/**
 * Create Show Once button for hidden content
 */
export function createShowOnceButton(
  container: Element,
  onShow: () => void
): HTMLButtonElement {
  const button = document.createElement("button");
  button.setAttribute("class", "igf-show-once-btn");
  button.setAttribute("type", "button");
  button.textContent = "Show Once";
  button.style.cssText = `
    margin-top: 8px;
    padding: 6px 12px;
    background: #1a7c3e;
    color: white;
    border: none;
    border-radius: 4px;
    font-size: 13px;
    cursor: pointer;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  `;

  button.addEventListener("click", () => {
    onShow();
    button.remove();
  });

  return button;
}

/**
 * Create Report False Positive button
 */
export function createReportFPButton(
  container: Element,
  onReport: () => void
): HTMLButtonElement {
  const button = document.createElement("button");
  button.setAttribute("class", "igf-report-fp-btn");
  button.setAttribute("type", "button");
  button.textContent = "Report FP";
  button.style.cssText = `
    margin-top: 8px;
    padding: 6px 12px;
    background: #2d2d2d;
    color: #fff;
    border: none;
    border-radius: 4px;
    font-size: 13px;
    cursor: pointer;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
  `;

  button.addEventListener("click", async () => {
    onReport();
    // Add to allowlist to prevent future filtering
    if (container.dataset.postUsername) {
      await addToAllowlist({
        username: container.dataset.postUsername,
        type: "account",
        reason: "User-reported false positive",
      });
      button.remove();
    }
  });

  return button;
}

/**
 * Initialize the content observer and start monitoring Instagram
 */
export function initContentObserver(
  onContentProcessed?: (result: "analyzed" | "skipped") => void
): MutationObserver {
  const observer = new MutationObserver(async (mutations) => {
    let shouldProcess = false;

    for (const mutation of mutations) {
      if (mutation.type === "childList") {
        // Get all added nodes
        const addedNodes = Array.from(mutation.addedNodes);

        // Filter to elements that might be Instagram posts
        for (const node of addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          const element = node as Element;

          // Check if this looks like a post container
          const contentType = detectContentType(element);
          if (contentType) {
            shouldProcess = true;
            break;
          }
        }

        if (shouldProcess) break;
      }
    }

    if (shouldProcess) {
      // Load preferences
      const preferences = await loadPreferences();

      // Process all detected post containers
      const postContainers = document.querySelectorAll(
        InstagramSelectors.postContainer.join(",")
      );

      for (const container of postContainers) {
        // Skip if already processed (WeakMap check)
        if (processedElements.has(container)) continue;
        processedElements.set(container, true);

        try {
          const result = await processNewContent(container, preferences, stats);
          onContentProcessed?.(result);
        } catch (error) {
          console.error("Error processing content:", error);
        }
      }
    }
  });

  observer.observe(document.body, observerOptions);
  return observer;
}

/**
 * Initialize IntersectionObserver for near-visible content
 */
export function initIntersectionObserver(
  onContentEnter: (element: Element) => void
): IntersectionObserver {
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          onContentEnter(entry.target as Element);
        }
      }
    },
    intersectionObserverOptions
  );

  // Observe all potential post containers
  const containers = document.querySelectorAll(
    InstagramSelectors.postContainer.join(",")
  );

  containers.forEach((container) => {
    // Don't re-observe if already tracked
    if (!processedElements.has(container)) {
      io.observe(container);
      processedElements.set(container, true);
    }
  });

  return io;
}
