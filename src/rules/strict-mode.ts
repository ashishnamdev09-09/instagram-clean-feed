import {
  type FilteringPreferences,
  type ClassificationResult,
  type FilterCategory,
  type FILTER_REASONS,
  type FilterMode,
  type FilterStats,
  type STORAGE_KEYS,
  type PostMetadata,
} from "../shared/types";
import { updateStats } from "../storage/settings";

// Strict mode moderation rules engine
// Applies the user's STRICT filtering preferences to classification results

/**
 * Apply strict filtering rules to a classification result
 * Returns { decision, reason, category }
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
      // Woman as main subject or significant presence
      return {
        decision: "hide",
        reason: FILTER_REASONS.GENDER_APPEARANCE,
        category: "gender_appearance",
      };
    }

    // Below threshold - may be incidental, check other categories
    // But in STRICT, we still consider it if other signals are strong
  }

  // === Category B: Adult and Sexual Content ===
  if (prefs.enable_nudity_detection && result.nudity_score >= prefs.nudity_threshold) {
    return {
      decision: "hide",
      reason: FILTER_REASONS.NUDITY,
      category: "nudity",
    };
  }

  if (prefs.enable_suggestive_detection && result.suggestive_score >= prefs.suggestive_threshold) {
    return {
      decision: "hide",
      reason: FILTER_REASONS.SUGGESTIVE,
      category: "suggestive",
    };
  }

  // === Category C: Unwanted Recommendations ===
  // These are handled at the surface level (Explore, Reels, Suggested Posts)
  // but we can check here too

  // If no strict rules triggered, allow content
  return {
    decision: "allow",
    reason: "Content passes strict filtering",
    category: null,
  };
}

/**
 * Apply comprehensive moderation including all categories
 */
export function applyModerationRules(
  prefs: FilteringPreferences,
  result: ClassificationResult,
  contentType: "post" | "reel" | "profile_grid" | "explore" | "suggested" | "search" | "account"
): {
  decision: "hide" | "allow";
  reason: string;
  category: FilterCategory | null;
  shouldBlockAccount: boolean;
} {
  // Start with strict rules
  const strictResult = applyStrictRules(prefs, result);

  // If strict mode hides it, return early
  if (strictResult.decision === "hide") {
    return {
      ...strictResult,
      shouldBlockAccount: false,
    };
  }

  // Custom mode rules would go here
  // For now, just strict mode

  return {
    decision: "allow",
    reason: "Content passes filtering",
    category: null,
    shouldBlockAccount: false,
  };
}

/**
 * Check if content should be blocked based on account history
 * In Phase 4, this will use the blocked accounts list
 */
export function shouldBlockBasedOnAccount(
  username: string | null,
  prefs: FilteringPreferences,
  blockedAccounts: Set<string>
): {
  shouldBlock: boolean;
  reason?: string;
} {
  if (!username || prefs.mode !== "STRICT") {
    return { shouldBlock: false };
  }

  // Check if account is in blocked list
  if (blockedAccounts.has(username)) {
    return {
      shouldBlock: true,
      reason: `Account ${username} is on the blocked list`,
    };
  }

  // In STRICT mode with gender filtering, repeat offenders from filtered categories
  // could be added to blocked list manually by user
  return { shouldBlock: false };
}

/**
 * Generate a human-readable summary of the filtering decision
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

export { type FilterCategory };
