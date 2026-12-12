import { type ClassificationResult, type FilteringPreferences } from "../shared/types";

/**
 * Model loader for browser vision models (ONNX Runtime Web, etc.)
 *
 * Phase 3: Will integrate actual ONNX model loading here.
 * Currently provides a placeholder interface that the content observer
 * can call without knowing implementation details.
 */

export interface ModelMetadata {
  name: string;
  version: string;
  sizeMB: number;
  framework: "onnx" | "tfjs" | "custom";
  ready: boolean;
}

/**
 * Load a vision model for content classification
 * In production, this would load an ONNX model or similar
 */
export async function loadVisionModel(
  modelPathOrName: string
): Promise<{ model: any; metadata: ModelMetadata } | null> {
  try {
    // Placeholder: in Phase 3, this will load ONNX models via onnxruntime-web
    // Example: const model = await onnx.InferenceSession.create(modelPath);
    // For now, return null to indicate model not loaded yet
    console.log(`Model loading placeholder: ${modelPathOrName}`);
    return null;
  } catch (error) {
    console.error(`Failed to load model ${modelPathOrName}:`, error);
    return null;
  }
}

/**
 * Classify a single image element using the loaded model
 */
export interface ImageClassification {
  hasPeople: boolean;
  personCount: number;
  genderAppearance: "male" | "female" | "androgynous" | "unknown";
  genderConfidence: number;
  nudityScore: number; // 0.0 - 1.0, higher = more likely nudity
  suggestiveScore: number; // 0.0 - 1.0, higher = more suggestive
  explicitScore: number; // 0.0 - 1.0, higher = explicit content
  overallScore: number; // 0.0 - 1.0, overall "risk" score
  visualFeatures: string[]; // detected features like "bikini", "lingerie", etc.
}

export interface ClassifierOptions {
  /**
   * Confidence threshold for gender appearance detection
   * Lower = more aggressive (hide more content)
   * Default: 0.65 for STRICT mode
   */
  genderThreshold?: number;

  /**
   * Confidence threshold for nudity detection
   * Default: 0.15 for STRICT mode
   */
  nudityThreshold?: number;

  /**
   * Confidence threshold for suggestive content
   * Default: 0.25 for STRICT mode
   */
  suggestiveThreshold?: number;

  /**
   * Whether to detect people at all (for performance optimization)
   * When false, skips person detection entirely
   */
  detectPeople?: boolean;
}

/**
 * Classify media elements and return structured results
 * This is the main API called by the content observer
 */
export async function classifyImageElements(
  mediaElements: NodeListOf<HTMLImageElement | HTMLVideoElement>,
  preferences: FilteringPreferences,
  options?: ClassifierOptions
): Promise<ClassificationResult> {
  // Default options
  const genderThresh = options?.genderThreshold ?? preferences.gender_filter_threshold;
  const nudityThresh = options?.nudityThreshold ?? preferences.nudity_threshold;
  const suggestiveThresh = options?.suggestiveThreshold ?? preferences.suggestive_threshold;
  const detectPeople = options?.detectPeople ?? true;

  // Analyze media elements
  let hasPeople = false;
  let personCount = 0;
  let genderAppearing = false;
  let genderConfidence = 0.0;
  let nudityScore = 0.0;
  let suggestiveScore = 0.0;
  let explicitScore = 0.0;
  let totalVisualFeatures: string[] = [];

  // Process each media element
  for (let i = 0; i < mediaElements.length; i++) {
    const el = mediaElements[i];
    if (!el) continue;

    const result = await analyzeMediaElement(el, detectPeople);
    if (!result) continue;

    // Aggregate people detection
    if (result.hasPeople) {
      hasPeople = true;
      personCount = Math.max(personCount, result.personCount);
      totalVisualFeatures.push(...result.visualFeatures);

      // Check gender appearance (only if not already detected)
      if (!genderAppearing && result.genderConfidence >= genderThresh) {
        genderAppearing = result.genderAppearance === "female";
        genderConfidence = result.genderConfidence;
      }
    }

    // Aggregate scores (take maximum)
    nudityScore = Math.max(nudityScore, result.nudityScore);
    suggestiveScore = Math.max(suggestiveScore, result.suggestiveScore);
    explicitScore = Math.max(explicitScore, result.explicitScore);
  }

  // Determine decision using the rules engine
  const { decision, reason } = classifyDecision(preferences, {
    content_type: "post" as const,
    detected_people: hasPeople,
    female_appearing_subject: genderAppearing,
    subject_confidence: genderConfidence,
    nudity_score: nudityScore,
    suggestive_score: suggestiveScore,
    decision: "allow", // placeholder
    reason: "Classification pending",
  });

  return {
    content_type: "post",
    detected_people: hasPeople,
    female_appearing_subject: genderAppearing,
    subject_confidence: genderConfidence,
    nudity_score: nudityScore,
    suggestive_score: suggestiveScore,
    decision,
    reason,
  };
}

/**
 * Analyze a single media element for content features
 * In Phase 3, this will use ONNX model inference
 */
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
  // Placeholder: basic heuristic analysis
  // In Phase 3, replace with actual model inference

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

  // Heuristic: check for person-related keywords in alt text or URL
  const personKeywords = ["person", "people", "portrait", "human", "family"];
  const femaleKeywords = ["woman", "girl", "female", "lady", "her"];
  const maleKeywords = ["man", "boy", "male", "him"];
  const bikiniKeywords = ["bikini", "swimsuit"];
  const lingerieKeywords = ["lingerie", "underwear"];

  // Check for people detection
  if (detectPeople) {
    for (const kw of personKeywords) {
      if (lowerSrc.includes(kw) || lowerAlt.includes(kw)) {
        hasPeople = true;
        personCount++;
        break;
      }
    }

    // Check for gender appearance
    for (const kw of femaleKeywords) {
      if (lowerAlt.includes(kw) || lowerSrc.includes(kw)) {
        genderAppearance = "female";
        genderConfidence = 0.5; // low confidence for heuristic
        break;
      }
    }

    // Check for male gender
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

  // Check for bikini/lingerie content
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

  // Check for nude/explicit content
  const explicitKeywords = ["nude", "nsfw", "explicit"];
  for (const kw of explicitKeywords) {
    if (lowerSrc.includes(kw) || lowerAlt.includes(kw)) {
      nudityScore = 0.8;
      explicitScore = 0.8;
      break;
    }
  }

  // If no specific features detected but we have an image, assume generic content
  if (!hasPeople && !nudityScore && !suggestiveScore && el.src) {
    // Generic image - no specific features detected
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

export { type ImageClassification, type ClassifierOptions };
