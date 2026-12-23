export type EngineLayout = 'inline' | 'v' | 'boxer' | 'w' | 'vr' | 'radial';

export type PistonDesign = 'flat_cast' | 'dish_forged' | 'dome_billet' | 'ceramic_race';

export type AspirationType = 'na' | 'turbo' | 'twin_turbo' | 'supercharger';

export type BlockMaterial = 'cast_iron' | 'aluminum' | 'billet_steel' | 'titanium_alloy';

export type ExhaustStyle = 'street' | 'header' | 'equal_length' | 'straight_pipe';

export type ValvetrainType = 'sohc_2v' | 'dohc_4v' | 'high_cam_4v';

export type FuelType = 'petrol' | 'diesel';

export type TransmissionType = '5mt' | '6mt_close' | '7dct' | '8at';

export type CameraView = 'hero' | 'front' | 'side' | 'top' | 'transmission' | 'combustion' | 'cutaway';

export type WorkspaceTab = 'design' | 'assemble' | 'dyno' | 'speed' | 'ai';

export type AppPhase = 'title' | 'playing' | 'paused' | 'gameover';

export interface EngineConfig {
  id: string;
  name: string;
  subtitle: string;
  fuelType: FuelType;
  layout: EngineLayout;
  cylinders: number; // 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 24
  bankAngleDeg: number; // 0 for inline, 15 for vr, 45/60/72/90/120 for v, 72 for w, 180 for boxer, 360 for radial
  boreMm: number; // 65..112
  strokeMm: number; // 55..112
  pistonDesign: PistonDesign;
  compressionRatio: number; // 8.0..14.0 petrol, 14.5..22.0 diesel
  aspiration: AspirationType;
  boostPsi: number; // 0..32 (used when forced induction)
  blockMaterial: BlockMaterial;
  valvetrain: ValvetrainType;
  exhaust: ExhaustStyle;
  redlineRpm: number; // 3800..5800 diesel, 5000..11500 petrol
  blockColor: string;
  valveCoverColor: string;
  crankPlane: 'crossplane' | 'flatplane';
}

export interface TransmissionConfig {
  type: TransmissionType;
  label: string;
  gearRatios: number[];
  finalDrive: number; // 2.8..5.1
  wheelDiameterIn: number; // 16..22
  shiftTimeMs: number; // 60..320
  drivetrainLoss: number; // 0.11..0.18
  vehicleMassKg: number; // 650..2400
  dragCoeff: number; // 0.24..0.48
}

export interface DynoPoint {
  rpm: number;
  torqueNm: number;
  hp: number;
  kw: number;
  pistonSpeedMs: number;
  boostPsi: number;
  stress: number; // 0..100+
}

export interface DynoResult {
  curve: DynoPoint[];
  displacementCc: number;
  displacementL: number;
  idleRpm: number;
  peakHp: number;
  peakHpRpm: number;
  peakTorqueNm: number;
  peakTorqueRpm: number;
  specificHpPerL: number;
  maxPistonSpeedMs: number;
  safeRedlineRpm: number;
  peakStressPct: number;
  estimatedWeightKg: number;
  rodStrokeRatio: number;
  character: string;
  warnings: string[];
  score: number;
}

export interface SpeedTestState {
  running: boolean;
  finished: boolean;
  elapsedSec: number;
  distanceM: number;
  speedKmh: number;
  accelG: number;
  gear: number; // 1..N
  rpm: number;
  shiftingTimerSec: number;
  time0to100: number | null;
  time0to200: number | null;
  quarterMileSec: number | null;
  quarterMileTrapKmh: number | null;
  peakSpeedKmh: number;
  shiftCount: number;
  maxGearSpeedsKmh: number[];
  autoShift: boolean;
}

export interface SpeedTestSummary {
  time0to100: number | null;
  time0to200: number | null;
  quarterMileSec: number | null;
  quarterMileTrapKmh: number | null;
  theoreticalTopSpeedKmh: number;
  actualTopSpeedKmh: number;
  gearMaxSpeedsKmh: number[];
  completedAt: string;
}

export interface BuildStageMeta {
  index: number;
  key: string;
  title: string;
  shortTitle: string;
  detail: string;
}

export interface SavedBuildRecord {
  id: string;
  savedAt: string;
  engine: EngineConfig;
  transmission: TransmissionConfig;
  peakHp: number;
  peakTorqueNm: number;
  time0to100: number | null;
  quarterMileSec: number | null;
  topSpeedKmh: number;
}

export interface AiCritiqueResponse {
  summary: string;
  verdict: string;
  strengths: string[];
  bottlenecks: string[];
  recommendations: string[];
  recommendedTweaks?: {
    boreMm?: number;
    strokeMm?: number;
    compressionRatio?: number;
    boostPsi?: number;
    redlineRpm?: number;
    finalDrive?: number;
    pistonDesign?: PistonDesign;
    aspiration?: AspirationType;
    valvetrain?: ValvetrainType;
    exhaust?: ExhaustStyle;
    fuelType?: FuelType;
  };
}

export interface AiDesignResponse {
  engine: Partial<EngineConfig>;
  transmission?: Partial<TransmissionConfig>;
  engineerNotes: string;
}
