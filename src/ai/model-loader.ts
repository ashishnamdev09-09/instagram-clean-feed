import {
  type ClassificationResult,
  type FilteringPreferences,
} from "../shared/types";
import type { ImageClassification, ClassifierOptions } from "./model-loader-types";

export interface ModelMetadata {
  name: string;
  version: string;
  sizeMB: number;
  framework: "onnx" | "tfjs" | "custom";
  ready: boolean;
}

export async function loadVisionModel(
  modelPathOrName: string
): Promise<{ model: any; metadata: ModelMetadata } | null> {
  try {
    console.log(`Model loading placeholder: ${modelPathOrName}`);
    return null;
  } catch (error) {
    console.error(`Failed to load model ${modelPathOrName}:`, error);
    return null;
  }
}

export async function classifyImageElements(
  mediaElements: (HTMLImageElement | HTMLVideoElement)[],
  preferences: FilteringPreferences,
  options?: ClassifierOptions
): Promise<ClassificationResult> {
  const genderThresh = options?.genderThreshold ?? preferences.gender_filter_threshold;
  const nudityThresh = options?.nudityThreshold ?? preferences.nudity_threshold;
  const suggestiveThresh = options?.suggestiveThreshold ?? preferences.suggestive_threshold;
  const detectPeople = options?.detectPeople ?? true;

  let hasPeople = false;
  let personCount = 0;
  let genderAppearing = false;
  let genderConfidence = 0.0;
  let nudityScore = 0.0;
  let suggestiveScore = 0.0;
  let explicitScore = 0.0;
  let totalVisualFeatures: string[] = [];

  // ImageClassification is used internally via analyzeMediaElement return type

  for (let i = 0; i < mediaElements.length; i++) {
    const el = mediaElements[i];
    if (!el) continue;

    const result = await analyzeMediaElement(el, detectPeople);
    if (!result) continue;

    if (result.hasPeople) {
      hasPeople = true;
      personCount = Math.max(personCount, result.personCount);
      totalVisualFeatures.push(...result.visualFeatures);

      if (!genderAppearing && result.genderConfidence >= genderThresh) {
        genderAppearing = result.genderAppearance === "female";
        genderConfidence = result.genderConfidence;
      }
    }

    nudityScore = Math.max(nudityScore, result.nudityScore);
    suggestiveScore = Math.max(suggestiveScore, result.suggestiveScore);
    explicitScore = Math.max(explicitScore, result.explicitScore);
  }

  // Determine category
  let category: ClassificationResult["category"] = null;
  if (preferences.enable_gender_based && genderAppearing) {
    if (genderConfidence >= genderThresh) {
      category = "gender_appearance";
    }
  }
  if (preferences.enable_nudity_detection && nudityScore >= nudityThresh) {
    category = category || "nudity";
  }
  if (preferences.enable_suggestive_detection && suggestiveScore >= suggestiveThresh) {
    category = category || "suggestive";
  }

  return {
    content_type: "post",
    detected_people: hasPeople,
    female_appearing_subject: genderAppearing,
    subject_confidence: genderConfidence,
    nudity_score: nudityScore,
    suggestive_score: suggestiveScore,
    decision: "allow",
    reason: "Classification pending",
    category,
  };
}

async function analyzeMediaElement(
  el: HTMLImageElement | HTMLVideoElement,
  detectPeople: boolean
): Promise<{
  hasPeople: boolean;
  personCount: number;
  genderAppearance: "male" | "female" | "androgynous" | "unknown";
  genderConfidence: number;
  nudityScore: number;
  suggestiveScore: number;
  explicitScore: number;
  visualFeatures: string[];
} | null> {
  if (!(el instanceof HTMLImageElement) && !(el instanceof HTMLVideoElement)) {
    return null;
  }

  const src = el.getAttribute("src") || "";
  const alt = el.getAttribute("alt") || "";
  const lowerSrc = src.toLowerCase();
  const lowerAlt = alt.toLowerCase();

  let hasPeople = false;
  let personCount = 0;
  let genderAppearance: "male" | "female" | "androgynous" | "unknown" = "unknown";
  let genderConfidence = 0.0;
  let nudityScore = 0.0;
  let suggestiveScore = 0.0;
  let explicitScore = 0.0;
  const visualFeatures: string[] = [];

  const personKeywords = ["person", "people", "portrait", "human", "family"];
  const femaleKeywords = ["woman", "girl", "female", "lady", "her"];
  const maleKeywords = ["man", "boy", "male", "him"];
  const bikiniKeywords = ["bikini", "swimsuit"];
  const lingerieKeywords = ["lingerie", "underwear"];

  if (detectPeople) {
    for (const kw of personKeywords) {
      if (lowerSrc.includes(kw) || lowerAlt.includes(kw)) {
        hasPeople = true;
        personCount++;
        break;
      }
    }

    for (const kw of femaleKeywords) {
      if (lowerAlt.includes(kw) || lowerSrc.includes(kw)) {
        genderAppearance = "female";
        genderConfidence = 0.5;
        break;
      }
    }

    if (genderAppearance === "unknown") {
      for (const kw of maleKeywords) {
        if (lowerAlt.includes(kw) || lowerSrc.includes(kw)) {
          genderAppearance = "male";
          genderConfidence = 0.5;
          break;
        }
      }
    }
  }

  for (const kw of bikiniKeywords) {
    if (lowerSrc.includes(kw) || lowerAlt.includes(kw)) {
      suggestiveScore = 0.5;
      visualFeatures.push("bikini");
      break;
    }
  }

  for (const kw of lingerieKeywords) {
    if (lowerSrc.includes(kw) || lowerAlt.includes(kw)) {
      suggestiveScore = Math.max(suggestiveScore, 0.6);
      visualFeatures.push("lingerie");
      break;
    }
  }

  const explicitKeywords = ["nude", "nsfw", "explicit"];
  for (const kw of explicitKeywords) {
    if (lowerSrc.includes(kw) || lowerAlt.includes(kw)) {
      nudityScore = 0.8;
      explicitScore = 0.8;
      break;
    }
  }

  if (!hasPeople && !nudityScore && !suggestiveScore && el.src) {
    hasPeople = false;
    personCount = 0;
  }

  return {
    hasPeople,
    personCount,
    genderAppearance,
    genderConfidence,
    nudityScore,
    suggestiveScore,
    explicitScore,
    visualFeatures,
  };
}

// Re-export types for convenience (not as re-declarations)
export * from "./model-loader-types";
