export type ArrowDirection = 'up' | 'down' | 'left' | 'right';

export type SampleCell = {
  id: string;
  row: number;
  col: number;
  color: string;
  rgb: [number, number, number];
  brightness: number;
  isRevealed: boolean;
  isFlying: boolean;
  isPlayable: boolean;
  direction: ArrowDirection;
  tier: number;
  importance: number;
};

export type DetectedBounds = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type SampleResult = {
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  cells: SampleCell[];
  playableCount: number;
  detectedBounds: DetectedBounds;
  detailScore: number;
  centroid: {
    x: number;
    y: number;
  };
};

export type GameConfig = {
  minLongSide: number;
  maxLongSide: number;
  cropPadding: number;
  alphaThreshold: number;
  fillThreshold: number;
  backgroundTolerance: number;
  importanceThreshold: number;
};

export type GameplayState = {
  score: number;
  clearedCount: number;
  totalCount: number;
  isComplete: boolean;
};
