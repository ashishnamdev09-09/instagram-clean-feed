import {
  type FilteringPreferences,
  type ClassificationResult,
  type FilterCategory,
  type FilterMode,
  type FILTER_REASONS,
} from "../shared/types";

export function applyStrictRules(
  prefs: FilteringPreferences,
  result: ClassificationResult
): {
  decision: "hide" | "allow";
  reason: string;
  category: FilterCategory | null;
} {
  if (prefs.mode !== "STRICT") {
    return { decision: "allow", reason: "Not strict mode", category: null };
  }

  // Category A: Gender/Appearance
  if (prefs.enable_gender_based && result.female_appearing_subject) {
    if (result.subject_confidence >= prefs.gender_filter_threshold) {
      return {
        decision: "hide",
        reason: FILTER_REASONS.GENDER_APPEARANCE,
        category: "gender_appearance" as FilterCategory,
      };
    }
  }

  // Category B: Nudity
  if (prefs.enable_nudity_detection && result.nudity_score >= prefs.nudity_threshold) {
    return {
      decision: "hide",
      reason: FILTER_REASONS.NUDITY,
      category: "nudity" as FilterCategory,
    };
  }

  // Category C: Suggestive
  if (prefs.enable_suggestive_detection && result.suggestive_score >= prefs.suggestive_threshold) {
    return {
      decision: "hide",
      reason: FILTER_REASONS.SUGGESTIVE,
      category: "suggestive" as FilterCategory,
    };
  }

  return {
    decision: "allow",
    reason: "Content passes strict filtering",
    category: null,
  };
}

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
  const strictResult = applyStrictRules(prefs, result);

  if (strictResult.decision === "hide") {
    return {
      ...strictResult,
      shouldBlockAccount: false,
    };
  }

  return {
    decision: "allow",
    reason: "Content passes filtering",
    category: null,
    shouldBlockAccount: false,
  };
}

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

  if (blockedAccounts.has(username)) {
    return {
      shouldBlock: true,
      reason: `Account ${username} is on the blocked list`,
    };
  }

  return { shouldBlock: false };
}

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
