export type FilterMode = "STRICT" | "CUSTOM";

export type ContentType =
  | "post"
  | "reel"
  | "profile_grid"
  | "explore"
  | "suggested"
  | "search"
  | "account";

export type FilterCategory =
  | "gender_appearance"
  | "nudity"
  | "suggestive"
  | "reels"
  | "explore"
  | "suggested_posts";

export interface FilteringPreferences {
  mode: FilterMode;
  enable_gender_based: boolean;
  enable_nudity_detection: boolean;
  enable_suggestive_detection: boolean;
  enable_reels_filtering: boolean;
  enable_explore_filtering: boolean;
  enable_suggested_posts_filtering: boolean;
  gender_filter_threshold: number;
  nudity_threshold: number;
  suggestive_threshold: number;
}

export interface ClassificationResult {
  content_type: ContentType;
  detected_people: boolean;
  female_appearing_subject: boolean;
  subject_confidence: number;
  nudity_score: number;
  suggestive_score: number;
  decision: "hide" | "allow";
  reason: string;
  category: FilterCategory | null;
}

export interface PostMetadata {
  postId: string;
  url: string;
  contentType: ContentType;
  timestamp: number;
}

export interface DetailedClassification
  extends ClassificationResult {
  detected_faces: number;
  total_people: number;
  is_primary_subject: boolean;
  is_group: boolean;
  visual_features: string[];
}

export interface BlockedAccount {
  username: string;
  reason: string;
  addedAt: number;
}

export interface AllowlistedItem {
  id: string;
  username: string;
  type: "account" | "hashtag" | "keyword";
  reason: string;
  addedAt: number;
}

export interface FilterStats {
  postsAnalyzed: number;
  postsFiltered: number;
  reelsFiltered: number;
  accountsBlocked: number;
  falsePositives: number;
  lastUpdated: number;
}

export const STORAGE_KEYS = {
  preferences: "igf_preferences",
  blocked_accounts: "igf_blocked_accounts",
  allowlist: "igf_allowlist",
  stats: "igf_stats",
  version: "igf_version",
};

export const DEFAULT_THRESHOLDS = {
  gender_filter: 0.65,
  nudity: 0.15,
  suggestive: 0.25,
};

export const INSTAGRAM_SURFACES = {
  HOME_FEED: "home_feed",
  EXPLORE: "explore",
  REELS: "reels",
  SEARCH: "search",
  SUGGESTED: "suggested",
  PROFILE: "profile",
};

export const FILTER_REASONS = {
  GENDER_APPEARANCE: "Strict filtering preference: gender/appearance content",
  NUDITY: "Strict filtering preference: explicit/nudity content",
  SUGGESTIVE: "Strict filtering preference: suggestive/thirst trap content",
  REELS: "Strict filtering preference: Reels content",
  EXPLORE: "Strict filtering preference: Explore recommendations",
  SUGGESTED_POSTS: "Strict filtering preference: Suggested posts",
  ALLOWLIST: "Allowlisted account/content",
  FALSE_POSITIVE: "User-reported false positive",
};
