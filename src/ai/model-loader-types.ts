export interface ImageClassification {
  hasPeople: boolean;
  personCount: number;
  genderAppearance: "male" | "female" | "androgynous" | "unknown";
  genderConfidence: number;
  nudityScore: number;
  suggestiveScore: number;
  explicitScore: number;
  overallScore: number;
  visualFeatures: string[];
}

export interface ClassifierOptions {
  genderThreshold?: number;
  nudityThreshold?: number;
  suggestiveThreshold?: number;
  detectPeople?: boolean;
}
