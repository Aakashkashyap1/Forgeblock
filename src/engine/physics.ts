import {
  BLOCK_MATERIAL_META,
  PISTON_DESIGN_META,
  VALID_CYLINDER_COUNTS,
  getAllowedLayoutsForCylinders,
} from './presets';
import type {
  AspirationType,
  BlockMaterial,
  DynoPoint,
  DynoResult,
  EngineConfig,
  EngineLayout,
  ExhaustStyle,
  FuelType,
  PistonDesign,
  SpeedTestState,
  TransmissionConfig,
  ValvetrainType,
} from './types';

const KW_TO_HP = 1.34102209;
const PI = Math.PI;

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function calcDisplacementCc(config: EngineConfig): number {
  const boreCm = config.boreMm / 10;
  const strokeCm = config.strokeMm / 10;
  const singleCyl = (PI / 4) * boreCm * boreCm * strokeCm;
  return singleCyl * config.cylinders;
}

export function calcIdleRpm(config: EngineConfig): number {
  if (config.fuelType === 'diesel') {
    return config.cylinders <= 4 ? 750 : 650;
  }
  const base = config.cylinders <= 2 ? 1200 : config.cylinders <= 4 ? 900 : config.cylinders <= 6 ? 800 : 750;
  const camBonus = config.valvetrain === 'high_cam_4v' ? 350 : config.valvetrain === 'dohc_4v' ? 60 : 0;
  return Math.round((base + camBonus) / 50) * 50;
}

export interface StrokeVisualState {
  phase: 'power' | 'exhaust' | 'intake' | 'compression';
  intakeAmount: number; // 0..1 (green fuel+air mist for petrol, cool blue air for diesel)
  compressionAmount: number; // 0..1 (tightening/heating gas charge)
  sparkIntensity: number; // 0..1 (electric arc right at TDC — petrol ONLY)
  fuelSprayIntensity: number; // 0..1 (green high-pressure spray cone — diesel at TDC, petrol during intake)
  combustionIntensity: number; // 0..1 (bright expanding flame front)
  exhaustIntensity: number; // 0..1 (hot smoky exhaust gas pushed out)
  intakeValveLift: number; // 0..1
  exhaustValveLift: number; // 0..1
}

/**
 * Returns the exact 720-degree 4-stroke cycle angle for a cylinder synced directly
 * to its piston's physical Top Dead Center (TDC).
 *   0°   = Power TDC (just after spark / fuel auto-ignition)
 *   180° = Exhaust BDC
 *   360° = Intake TDC (overlap)
 *   540° = Compression BDC
 *   720° = Power TDC
 */
export function calcCylinderCycleDeg(
  crankAngleRad: number,
  crankThrowRad: number,
  bankAngleRad: number,
  firingAngleDeg: number
): number {
  const relDeg = ((crankAngleRad + crankThrowRad - bankAngleRad) * 180) / PI;
  // Use firingAngleDeg to pick the correct half-cycle (0 vs 360) for paired throws
  const halfCycleOffset = Math.floor(((firingAngleDeg % 720) + 720) % 720 / 360) * 360;
  return ((relDeg + halfCycleOffset) % 720 + 720) % 720;
}

/**
 * Computes normalized 4-stroke visual intensities for a cylinder at cycleDeg (0..720).
 *   - Petrol: Intake draws atomized fuel+air mist -> Compression squeezes mix ->
 *     Spark plug fires electric arc near TDC -> Power flame expands -> Exhaust clears gas.
 *   - Diesel: Intake draws pure cool air -> Compression heats air intensely (orange-white) ->
 *     High-pressure injector sprays green diesel mist near TDC -> Auto-ignition Power -> Exhaust.
 */
export function calcStrokeVisualState(
  cycleDeg: number,
  fuelType: FuelType,
  throttle = 0.5
): StrokeVisualState {
  const c = ((cycleDeg % 720) + 720) % 720;
  const load = 0.55 + clamp(throttle, 0, 1) * 0.45;

  let phase: StrokeVisualState['phase'] = 'power';
  if (c < 180) phase = 'power';
  else if (c < 360) phase = 'exhaust';
  else if (c < 540) phase = 'intake';
  else phase = 'compression';

  const exhaustValveLift =
    c > 170 && c < 365 ? Math.sin(((c - 170) / 195) * PI) : 0;
  const intakeValveLift =
    c > 355 && c < 550 ? Math.sin(((c - 355) / 195) * PI) : 0;

  const intakeAmount =
    c >= 360 && c < 540 ? Math.sin(((c - 360) / 180) * PI) * 0.9 + 0.1 : 0;
  const compressionAmount =
    c >= 540 ? (c - 540) / 180 : 0;

  // Petrol fires an electric spark arc right before/at TDC (700..720 / 0..14 deg)
  const isSparkWindow = c >= 700 || c <= 14;
  const sparkIntensity =
    fuelType === 'petrol' && isSparkWindow
      ? clamp(1 - (c >= 700 ? (720 - c) / 22 : c / 16), 0, 1)
      : 0;

  // Fuel spray timing differs authentically between Petrol (intake port mist) & Diesel (high-pressure direct spray at TDC)
  let fuelSprayIntensity = 0;
  if (fuelType === 'petrol') {
    if (c >= 368 && c <= 520) {
      fuelSprayIntensity = Math.sin(((c - 368) / 152) * PI) * load;
    }
  } else {
    // Diesel high-pressure direct injection starts right before TDC and sprays into hot compressed air
    if (c >= 696 || c <= 42) {
      const dist = c >= 696 ? c - 696 : c + 24;
      fuelSprayIntensity = Math.sin((dist / 66) * PI) * load;
    }
  }

  // Combustion flame front expands after ignition / auto-ignition
  let combustionIntensity = 0;
  if (fuelType === 'petrol') {
    if (c <= 115) {
      combustionIntensity = Math.pow(1 - c / 115, 1.35) * load;
    }
  } else {
    // Diesel ignition begins slightly after injection starts and burns longer & torquier
    if (c >= 4 && c <= 145) {
      combustionIntensity = Math.pow(1 - (c - 4) / 141, 1.2) * load;
    } else if (c < 4) {
      combustionIntensity = (0.35 + (c / 4) * 0.65) * load;
    }
  }

  const exhaustIntensity =
    c >= 165 && c < 360 ? Math.sin(((c - 165) / 195) * PI) * (0.6 + throttle * 0.4) : 0;

  return {
    phase,
    intakeAmount,
    compressionAmount,
    sparkIntensity,
    fuelSprayIntensity,
    combustionIntensity,
    exhaustIntensity,
    intakeValveLift,
    exhaustValveLift,
  };
}

export function calcMeanPistonSpeed(strokeMm: number, rpm: number): number {
  const strokeM = strokeMm / 1000;
  return (2 * strokeM * rpm) / 60;
}

export function calcHorsepower(torqueNm: number, rpm: number): number {
  return (torqueNm * rpm) / 7120.8;
}

export function calcKw(torqueNm: number, rpm: number): number {
  return (torqueNm * rpm) / 9549.3;
}

export interface CylinderGeometrySpec {
  index: number;
  bank: number; // 0 = left/only bank, 1..N = additional banks (W has 3-4 banks, Radial has 1 per spoke)
  zOffsetIndex: number; // axial position along crank
  bankAngleRad: number; // 0 = vertical up (+Y), +angle leans right (+X), -angle leans left (-X)
  crankThrowRad: number; // crank pin angular offset
  firingAngleDeg: number; // 0..720 combustion TDC timing
}

/**
 * Computes physically grounded crank throw angles and 4-stroke firing timing
 * for Straight (inline), V, Flat (boxer), W, VR, and Radial engines across 1..24 cylinders.
 */
export function getCylinderLayoutSpecs(config: EngineConfig): CylinderGeometrySpec[] {
  const n = config.cylinders;
  const intervalDeg = 720 / n;
  const specs: CylinderGeometrySpec[] = [];

  if (config.layout === 'radial') {
    const isTwinRow = n > 9;
    const rows = isTwinRow ? 2 : 1;
    const perRow = Math.ceil(n / rows);
    for (let i = 0; i < n; i++) {
      const rowIdx = Math.floor(i / perRow);
      const colIdx = i % perRow;
      const rowPhase = rowIdx === 1 ? PI / perRow : 0;
      const bankAngleRad = (colIdx * (2 * PI)) / perRow + rowPhase;
      const crankThrowRad = rowIdx * PI;
      const fireOrderStep = (colIdx * 2 + (colIdx >= Math.ceil(perRow / 2) ? 1 : 0)) % perRow;
      const firingAngleDeg = ((fireOrderStep * rows + rowIdx) * intervalDeg) % 720;
      specs.push({
        index: i,
        bank: i,
        zOffsetIndex: isTwinRow ? (rowIdx === 0 ? 0.56 : -0.56) : 0,
        bankAngleRad,
        crankThrowRad,
        firingAngleDeg,
      });
    }
    return specs;
  }

  if (config.layout === 'w') {
    const bankAnglesDeg = n === 18 ? [-60, 0, 60] : [-58, -19, 19, 58];
    const bankCount = bankAnglesDeg.length;
    const rows = Math.ceil(n / bankCount);
    let rowThrowsDeg: number[] = [];
    if (rows === 1) rowThrowsDeg = [0];
    else if (rows === 2) rowThrowsDeg = [0, 180];
    else if (rows === 3) rowThrowsDeg = [0, 120, 240];
    else if (rows === 4) rowThrowsDeg = [0, 90, 270, 180];
    else if (rows === 5) rowThrowsDeg = [0, 144, 288, 72, 216];
    else rowThrowsDeg = [0, 120, 240, 240, 120, 0];

    for (let i = 0; i < n; i++) {
      const rowIdx = Math.floor(i / bankCount);
      const bank = i % bankCount;
      const bankAngleRad = (bankAnglesDeg[bank] * PI) / 180;
      const baseThrow = rowThrowsDeg[rowIdx] ?? rowIdx * (360 / rows);
      const zStagger = (bank - (bankCount - 1) / 2) * 0.14;
      specs.push({
        index: i,
        bank,
        zOffsetIndex: rowIdx - (rows - 1) / 2 + zStagger,
        bankAngleRad,
        crankThrowRad: (baseThrow * PI) / 180,
        firingAngleDeg: ((rowIdx * bankCount + bank) * intervalDeg) % 720,
      });
    }
    return specs;
  }

  if (config.layout === 'inline') {
    // Authentic crank throws for Straight/Inline engines (1..12 cylinders)
    let throwsDeg: number[] = [];
    let fireOrder: number[] = [];
    if (n === 1) {
      throwsDeg = [0];
      fireOrder = [0];
    } else if (n === 2) {
      throwsDeg = [0, 180];
      fireOrder = [0, 1];
    } else if (n === 3) {
      throwsDeg = [0, 120, 240];
      fireOrder = [0, 1, 2];
    } else if (n === 4) {
      throwsDeg = [0, 180, 180, 0];
      fireOrder = [0, 2, 3, 1]; // 1-3-4-2
    } else if (n === 5) {
      throwsDeg = [0, 144, 288, 72, 216];
      fireOrder = [0, 1, 3, 4, 2]; // 1-2-4-5-3
    } else if (n === 6) {
      throwsDeg = [0, 120, 240, 240, 120, 0];
      fireOrder = [0, 4, 2, 5, 1, 3]; // 1-5-3-6-2-4
    } else if (n === 8) {
      // Classic Straight-8: two split-four planes at 90°
      throwsDeg = [0, 180, 90, 270, 270, 90, 180, 0];
      fireOrder = [0, 5, 1, 4, 7, 2, 6, 3];
    } else if (n === 10) {
      throwsDeg = [0, 144, 288, 72, 216, 216, 72, 288, 144, 0];
      fireOrder = [0, 5, 1, 6, 3, 8, 4, 9, 2, 7];
    } else {
      throwsDeg = Array.from({ length: n }, (_, idx) => (idx * 360) / n);
      fireOrder = Array.from({ length: n }, (_, idx) => (idx * 2) % n);
    }

    for (let i = 0; i < n; i++) {
      const orderPos = fireOrder.indexOf(i);
      specs.push({
        index: i,
        bank: 0,
        zOffsetIndex: i - (n - 1) / 2,
        bankAngleRad: 0,
        crankThrowRad: ((throwsDeg[i] ?? 0) * PI) / 180,
        firingAngleDeg: (orderPos >= 0 ? orderPos : i) * intervalDeg,
      });
    }
    return specs;
  }

  // Two-bank (V, Flat/Boxer, or narrow-angle VR)
  const bankHalfRad =
    config.layout === 'boxer'
      ? PI / 2
      : config.layout === 'vr'
      ? (15 * PI) / 360
      : ((config.bankAngleDeg || 90) * PI) / 360;

  const pairs = Math.ceil(n / 2);
  let pairThrowsDeg: number[] = [];
  if (pairs === 1) pairThrowsDeg = [0];
  else if (pairs === 2) pairThrowsDeg = [0, 180];
  else if (pairs === 3) pairThrowsDeg = [0, 120, 240];
  else if (pairs === 4) {
    pairThrowsDeg = config.crankPlane === 'flatplane' ? [0, 180, 180, 0] : [0, 90, 270, 180];
  } else if (pairs === 5) pairThrowsDeg = [0, 144, 288, 72, 216];
  else if (pairs === 6) pairThrowsDeg = [0, 120, 240, 240, 120, 0];
  else pairThrowsDeg = Array.from({ length: pairs }, (_, idx) => (idx * 360) / pairs);

  for (let i = 0; i < n; i++) {
    const pairIdx = Math.floor(i / 2);
    const bank: number = i % 2;
    const bankAngleRad = bank === 0 ? -bankHalfRad : bankHalfRad;
    let crankThrowDeg = pairThrowsDeg[pairIdx] ?? pairIdx * (360 / pairs);

    // Boxer engines use opposing crank throws per cylinder pair so both pistons hit TDC together
    if (config.layout === 'boxer' && bank === 1) {
      crankThrowDeg = (crankThrowDeg + 180) % 360;
    }

    const firingAngleDeg =
      ((pairIdx * 2 + bank) * intervalDeg + (bank === 1 && config.bankAngleDeg === 60 ? 60 : 0)) % 720;

    specs.push({
      index: i,
      bank,
      zOffsetIndex:
        config.layout === 'vr'
          ? (i - (n - 1) / 2) * 0.62
          : pairIdx - (pairs - 1) / 2 + (bank === 1 && config.layout === 'v' ? 0.16 : 0),
      bankAngleRad,
      crankThrowRad: (crankThrowDeg * PI) / 180,
      firingAngleDeg,
    });
  }

  return specs;
}

/**
 * Calculates instantaneous boost pressure (PSI) at a given RPM & throttle.
 */
export function calcBoostAtRpm(config: EngineConfig, rpm: number, throttle: number): number {
  if (config.aspiration === 'na' || config.boostPsi <= 0) return 0;
  const red = config.redlineRpm;
  const rpmRatio = clamp(rpm / Math.max(red, 3000), 0, 1.2);

  let spoolCurve = 0;
  if (config.aspiration === 'supercharger') {
    // Instant linear belt-driven boost
    spoolCurve = clamp(0.45 + 0.55 * rpmRatio, 0, 1.0);
  } else if (config.aspiration === 'twin_turbo') {
    // Fast spool, minimal drop-off
    const spoolStart = 0.18;
    spoolCurve = clamp((rpmRatio - spoolStart) / 0.24, 0, 1.0);
    if (rpmRatio > 0.88) spoolCurve *= 1 - (rpmRatio - 0.88) * 0.25;
  } else {
    // Single turbo: spools later, holds strong mid-range, slight taper top-end
    const spoolStart = 0.26;
    spoolCurve = clamp((rpmRatio - spoolStart) / 0.28, 0, 1.0);
    if (rpmRatio > 0.82) spoolCurve *= 1 - (rpmRatio - 0.82) * 0.45;
  }

  return Math.max(0, config.boostPsi * spoolCurve * clamp(throttle, 0, 1));
}

/**
 * Returns optimal torque peak RPM fraction based on bore/stroke ratio & valvetrain.
 */
function calcVolumetricPeakRpm(config: EngineConfig): number {
  const bsRatio = config.boreMm / config.strokeMm; // >1 oversquare revs higher
  if (config.fuelType === 'diesel') {
    const dPeak = 2050 + (bsRatio - 0.85) * 900 + (config.aspiration !== 'na' ? 150 : 0);
    return clamp(dPeak, 1600, Math.max(config.redlineRpm - 900, 2600));
  }
  let peakRpm = 3800 + (bsRatio - 0.9) * 3200;

  if (config.valvetrain === 'sohc_2v') peakRpm -= 950;
  else if (config.valvetrain === 'high_cam_4v') peakRpm += 1350;

  if (config.exhaust === 'equal_length') peakRpm += 450;
  else if (config.exhaust === 'straight_pipe') peakRpm += 650;
  else if (config.exhaust === 'header') peakRpm += 250;

  if (config.aspiration === 'turbo') peakRpm -= 350;
  else if (config.aspiration === 'supercharger') peakRpm -= 150;

  return clamp(peakRpm, 2400, Math.max(config.redlineRpm - 600, 4200));
}

/**
 * Calculates mechanical stress percentage (0..160+) at a given RPM.
 * Values > 100 mean sustained redline risks piston/rod/block failure.
 */
export function calcMechanicalStress(config: EngineConfig, rpm: number): number {
  const pistonSpeed = calcMeanPistonSpeed(config.strokeMm, rpm);
  const pistonMeta = PISTON_DESIGN_META[config.pistonDesign];
  const blockMeta = BLOCK_MATERIAL_META[config.blockMaterial];

  const baseSpeedLimit = 21.5 * pistonMeta.strength * (0.9 + blockMeta.strength * 0.12);
  const speedStress = (pistonSpeed / baseSpeedLimit) ** 1.85 * 78;

  // Forced induction + high compression knock/pressure stress
  const boost = calcBoostAtRpm(config, rpm, 1);
  if (config.fuelType === 'diesel') {
    // Diesels are engineered for 15:1..21:1 compression and high boost without spark knock
    const dPressure =
      (Math.max(0, config.compressionRatio - 17.5) * 3.2 + Math.max(0, boost - 26) * 1.9) /
      (pistonMeta.strength * blockMeta.strength);
    return Math.max(0, speedStress * 0.92 + dPressure + Math.max(0, (rpm - config.redlineRpm) * 0.06));
  }

  const boostThreshold = config.pistonDesign === 'dish_forged' ? 24 : config.pistonDesign === 'ceramic_race' ? 26 : 14;
  const pressureFactor =
    (Math.max(0, config.compressionRatio - 9.2) * 3.8 + boost * 1.45) /
    (pistonMeta.strength * blockMeta.strength);
  const knockPenalty =
    config.compressionRatio > 10.6 && boost > 10
      ? (config.compressionRatio - 10.6) * boost * (config.pistonDesign === 'dish_forged' ? 1.1 : 2.3)
      : 0;
  const overBoostPenalty = boost > boostThreshold ? (boost - boostThreshold) * 2.8 : 0;

  return Math.max(0, speedStress + pressureFactor + knockPenalty + overBoostPenalty);
}

/**
 * Calculates output torque (Nm) at any RPM and throttle position.
 */
export function calcTorqueAtRpm(
  config: EngineConfig,
  rpm: number,
  throttle = 1.0,
  heatFactor = 1.0
): number {
  if (rpm < 150) return 0;

  const dispL = calcDisplacementCc(config) / 1000;
  const pistonMeta = PISTON_DESIGN_META[config.pistonDesign];
  const peakVeRpm = calcVolumetricPeakRpm(config);
  const idleRpm = calcIdleRpm(config);

  // Volumetric efficiency bell curve skewed by valvetrain
  const spreadLow = config.valvetrain === 'sohc_2v' ? 2800 : config.valvetrain === 'high_cam_4v' ? 3200 : 3400;
  const spreadHigh = config.valvetrain === 'sohc_2v' ? 2500 : config.valvetrain === 'high_cam_4v' ? 4200 : 3500;

  const diff = rpm - peakVeRpm;
  const spread = diff < 0 ? spreadLow : spreadHigh;
  const veCurve = 0.68 + 0.36 * Math.exp(-0.5 * (diff / spread) ** 2);

  // Compression thermal efficiency bonus (sweet spot up to ~13:1 petrol, ~18:1 diesel)
  const crBonus =
    config.fuelType === 'diesel'
      ? 1.04 + (clamp(config.compressionRatio, 14.0, 22.0) - 14.0) * 0.025
      : 0.8 + (clamp(config.compressionRatio, 7.5, 14.2) - 8.0) * 0.048;

  // Valvetrain breathing bonus
  const valveBonus =
    config.valvetrain === 'sohc_2v' ? 0.91 : config.valvetrain === 'high_cam_4v' ? 1.14 : 1.04;

  // Exhaust scavenging bonus
  const exhaustBonus =
    config.exhaust === 'street'
      ? 0.95
      : config.exhaust === 'header'
      ? 1.03
      : config.exhaust === 'equal_length'
      ? 1.07
      : 1.09;

  // Cylinder surface-area/friction efficiency (multi-cylinders rev freer per liter)
  const cylBonus = 0.94 + Math.min(config.cylinders, 24) * 0.008;

  // Base naturally aspirated torque (diesels generate higher low-end MEP via lean high-CR combustion)
  const baseFactor = config.fuelType === 'diesel' ? 98 : 108;
  const baseNmPerL = baseFactor * crBonus * valveBonus * exhaustBonus * pistonMeta.flowBonus * cylBonus;
  const naTorque = dispL * baseNmPerL * veCurve;

  // Forced induction multiplier via manifold absolute pressure ratio
  const boostPsi = calcBoostAtRpm(config, rpm, 1.0);
  const mapRatio = 1 + boostPsi / 14.7;
  // Slightly less than ideal adiabatic efficiency due to charge heat
  const boostTorqueFactor = 1 + (mapRatio - 1) * (config.aspiration === 'supercharger' ? 0.72 : 0.82);

  // Parasitic pumping & mechanical friction increasing with RPM^2
  const parasiticNm =
    (config.aspiration === 'supercharger' ? dispL * 7.5 : 0) +
    dispL * 4.2 * (rpm / 6500) ** 1.75;

  // Soft torque falloff right past redline limiter
  const limiter = rpm > config.redlineRpm ? clamp(1 - (rpm - config.redlineRpm) / 280, 0, 1) : 1;

  // Low RPM stumble protection near idle
  const idleRamp = rpm < idleRpm ? clamp((rpm - 200) / Math.max(idleRpm - 200, 100), 0.25, 1) : 1;

  const grossTorque = Math.max(0, naTorque * boostTorqueFactor - parasiticNm);
  const effectiveThrottle = clamp(throttle, 0, 1);

  // Friction drag on closed throttle (engine braking)
  const brakeTorque = -dispL * 9.5 * (0.4 + rpm / 7000);
  const netTorque = grossTorque * effectiveThrottle * heatFactor * limiter * idleRamp +
    brakeTorque * (1 - effectiveThrottle);

  return Math.max(0, netTorque);
}

/**
 * Estimates live fuel consumption in liters per hour (L/hr) based on power output,
 * forced induction richness, and idle fueling.
 */
export function calcFuelFlowLph(
  config: EngineConfig,
  rpm: number,
  throttle: number,
  boostPsi: number
): number {
  if (rpm < 150) return 0;
  const dispL = calcDisplacementCc(config) / 1000;
  const idleFlow = 0.65 + dispL * 0.28;
  const torque = calcTorqueAtRpm(config, rpm, throttle, 1.0);
  const hp = calcHorsepower(torque, rpm);
  // Diesels have superior brake-specific fuel consumption (~0.23 L/hr per HP vs ~0.29 petrol)
  const bsfcFactor =
    config.fuelType === 'diesel'
      ? config.aspiration === 'na'
        ? 0.23
        : 0.25 + Math.min(boostPsi, 30) * 0.0014
      : config.aspiration === 'na'
      ? 0.29
      : 0.35 + Math.min(boostPsi, 30) * 0.0025;
  return Math.round(Math.max(idleFlow, hp * bsfcFactor + idleFlow * 0.35) * 10) / 10;
}

/**
 * Calculates engine oil pressure (PSI) from RPM, oil temperature viscosity drop,
 * and remaining oil sump level.
 */
export function calcOilPressurePsi(
  rpm: number,
  redlineRpm: number,
  coolantC: number,
  oilLevelPct: number
): number {
  if (rpm < 150 || oilLevelPct <= 2) return 0;
  const rpmRatio = clamp(rpm / Math.max(redlineRpm, 3000), 0, 1.15);
  const basePsi = 18 + rpmRatio * 58;
  // Hot oil thins slightly; low sump level drops pickup pressure
  const tempFactor = coolantC > 105 ? Math.max(0.72, 1 - (coolantC - 105) * 0.012) : 1.0;
  const levelFactor = oilLevelPct < 30 ? clamp(oilLevelPct / 30, 0.2, 1) : 1.0;
  return Math.round(Math.min(85, basePsi * tempFactor * levelFactor));
}

/**
 * Estimates assembled engine block mass (kg) from material, displacement & induction.
 */
export function estimateEngineWeightKg(config: EngineConfig): number {
  const dispL = calcDisplacementCc(config) / 1000;
  const mat = BLOCK_MATERIAL_META[config.blockMaterial];
  const base = 42 + config.cylinders * 6.5 + dispL * mat.weightPerL;
  const induct =
    config.aspiration === 'twin_turbo'
      ? 24
      : config.aspiration === 'turbo'
      ? 14
      : config.aspiration === 'supercharger'
      ? 28
      : 0;
  const valvetrain = config.valvetrain === 'sohc_2v' ? 0 : 11;
  return Math.round(base + induct + valvetrain);
}

/**
 * Runs a full wide-open-throttle dyno sweep from idle to redline.
 */
export function runDynoSweep(config: EngineConfig): DynoResult {
  const displacementCc = calcDisplacementCc(config);
  const displacementL = displacementCc / 1000;
  const idleRpm = calcIdleRpm(config);
  const endRpm = Math.max(config.redlineRpm, idleRpm + 1000);

  const stepCount = 34;
  const curve: DynoPoint[] = [];

  let peakHp = 0;
  let peakHpRpm = idleRpm;
  let peakTorqueNm = 0;
  let peakTorqueRpm = idleRpm;
  let peakStressPct = 0;

  for (let i = 0; i <= stepCount; i++) {
    const rpm = Math.round(idleRpm + ((endRpm - idleRpm) * i) / stepCount);
    const torqueNm = calcTorqueAtRpm(config, rpm, 1.0, 1.0);
    const hp = calcHorsepower(torqueNm, rpm);
    const kw = calcKw(torqueNm, rpm);
    const pistonSpeedMs = calcMeanPistonSpeed(config.strokeMm, rpm);
    const boostPsi = calcBoostAtRpm(config, rpm, 1.0);
    const stress = calcMechanicalStress(config, rpm);

    curve.push({
      rpm,
      torqueNm: Math.round(torqueNm * 10) / 10,
      hp: Math.round(hp * 10) / 10,
      kw: Math.round(kw * 10) / 10,
      pistonSpeedMs: Math.round(pistonSpeedMs * 10) / 10,
      boostPsi: Math.round(boostPsi * 10) / 10,
      stress: Math.round(stress * 10) / 10,
    });

    if (hp > peakHp) {
      peakHp = hp;
      peakHpRpm = rpm;
    }
    if (torqueNm > peakTorqueNm) {
      peakTorqueNm = torqueNm;
      peakTorqueRpm = rpm;
    }
    if (stress > peakStressPct) {
      peakStressPct = stress;
    }
  }

  // Binary-search safe redline where stress <= 95%
  let safeRedlineRpm = idleRpm;
  for (let r = idleRpm; r <= 12500; r += 100) {
    if (calcMechanicalStress(config, r) <= 95) {
      safeRedlineRpm = r;
    } else {
      break;
    }
  }

  const maxPistonSpeedMs = calcMeanPistonSpeed(config.strokeMm, endRpm);
  const specificHpPerL = displacementL > 0 ? peakHp / displacementL : 0;
  const rodLengthMm = config.strokeMm * 1.65;
  const rodStrokeRatio = rodLengthMm / config.strokeMm;
  const estimatedWeightKg = estimateEngineWeightKg(config);

  const warnings: string[] = [];
  if (maxPistonSpeedMs > 25) {
    warnings.push(`High mean piston speed (${maxPistonSpeedMs.toFixed(1)} m/s). Shorten stroke or lower redline.`);
  }
  if (peakStressPct > 105) {
    warnings.push(`Critical mechanical stress (${Math.round(peakStressPct)}%). Upgrade pistons or block material.`);
  } else if (peakStressPct > 88) {
    warnings.push(`Running close to structural limit (${Math.round(peakStressPct)}% stress).`);
  }
  if (config.fuelType === 'petrol' && config.aspiration !== 'na' && config.compressionRatio > 10.8 && config.boostPsi > 12) {
    warnings.push('Detonation risk: high compression paired with heavy boost.');
  }
  if (config.pistonDesign === 'flat_cast' && config.boostPsi > 14) {
    warnings.push('Cast flat pistons struggle above 14 PSI boost. Consider Dish Forged.');
  }

  const character =
    peakHpRpm >= endRpm * 0.88 && config.boreMm / config.strokeMm > 1.05
      ? 'High-Rev Screamer'
      : config.aspiration !== 'na' && peakTorqueNm / Math.max(displacementL, 0.5) > 155
      ? 'Forced-Induction Bruiser'
      : config.boreMm / config.strokeMm < 0.94
      ? 'Low-End Torque Hauler'
      : 'Balanced All-Rounder';

  // Engineering score for fun progression feedback
  const powerWeight = (peakHp / Math.max(estimatedWeightKg, 40)) * 20;
  const reliabilityBonus = peakStressPct <= 95 ? 25 : Math.max(0, 25 - (peakStressPct - 95) * 0.7);
  const specificBonus = Math.min(30, specificHpPerL * 0.16);
  const score = Math.round(clamp(powerWeight + reliabilityBonus + specificBonus, 10, 100));

  return {
    curve,
    displacementCc: Math.round(displacementCc),
    displacementL: Math.round(displacementL * 100) / 100,
    idleRpm,
    peakHp: Math.round(peakHp),
    peakHpRpm,
    peakTorqueNm: Math.round(peakTorqueNm),
    peakTorqueRpm,
    specificHpPerL: Math.round(specificHpPerL),
    maxPistonSpeedMs: Math.round(maxPistonSpeedMs * 10) / 10,
    safeRedlineRpm,
    peakStressPct: Math.round(peakStressPct),
    estimatedWeightKg,
    rodStrokeRatio: Math.round(rodStrokeRatio * 100) / 100,
    character,
    warnings,
    score,
  };
}

/**
 * Computes wheel road speed in km/h from engine RPM, active gear ratio, final drive, and wheel size.
 */
export function calcWheelSpeedKmh(
  rpm: number,
  gearRatio: number,
  finalDrive: number,
  wheelDiameterIn: number
): number {
  if (rpm <= 0 || gearRatio <= 0 || finalDrive <= 0 || wheelDiameterIn <= 0) return 0;
  // Rim + typical sidewall tire outer diameter (~1.38x rim diameter for sport tire)
  const tireOuterDiamM = (wheelDiameterIn * 0.0254) * 1.42;
  const circumferenceM = PI * tireOuterDiamM;
  const wheelRpm = rpm / (gearRatio * finalDrive);
  return (wheelRpm * circumferenceM * 60) / 1000;
}

export function calcRpmFromSpeedKmh(
  speedKmh: number,
  gearRatio: number,
  finalDrive: number,
  wheelDiameterIn: number
): number {
  if (speedKmh <= 0) return 0;
  const tireOuterDiamM = (wheelDiameterIn * 0.0254) * 1.42;
  const circumferenceM = PI * tireOuterDiamM;
  const wheelRpm = (speedKmh * 1000) / (60 * circumferenceM);
  return wheelRpm * gearRatio * finalDrive;
}

export function calcGearMaxSpeedsKmh(engine: EngineConfig, trans: TransmissionConfig): number[] {
  return trans.gearRatios.map((ratio) =>
    Math.round(calcWheelSpeedKmh(engine.redlineRpm, ratio, trans.finalDrive, trans.wheelDiameterIn))
  );
}

/**
 * Calculates drag-limited theoretical top speed considering peak HP & aero CdA.
 */
export function calcTheoreticalTopSpeedKmh(engine: EngineConfig, trans: TransmissionConfig): number {
  const dyno = runDynoSweep(engine);
  const wheelHp = dyno.peakHp * (1 - trans.drivetrainLoss);
  const wheelWatts = wheelHp * 745.7;
  const frontalAreaM2 = 2.05;
  const rho = 1.225;
  const rollingResN = trans.vehicleMassKg * 9.81 * 0.013;

  // Binary search speed (m/s) where aero drag power + rolling resistance power == wheelWatts
  let lo = 0;
  let hi = 160; // ~576 km/h
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const dragN = 0.5 * rho * trans.dragCoeff * frontalAreaM2 * mid * mid;
    const requiredWatts = (dragN + rollingResN) * mid;
    if (requiredWatts < wheelWatts) lo = mid;
    else hi = mid;
  }
  const aeroTopKmh = lo * 3.6;

  const gearingTopKmh = calcWheelSpeedKmh(
    engine.redlineRpm,
    trans.gearRatios[trans.gearRatios.length - 1],
    trans.finalDrive,
    trans.wheelDiameterIn
  );

  return Math.round(Math.min(aeroTopKmh, gearingTopKmh));
}

export function createInitialSpeedTestState(
  engine: EngineConfig,
  trans: TransmissionConfig,
  autoShift = true
): SpeedTestState {
  return {
    running: false,
    finished: false,
    elapsedSec: 0,
    distanceM: 0,
    speedKmh: 0,
    accelG: 0,
    gear: 1,
    rpm: calcIdleRpm(engine),
    shiftingTimerSec: 0,
    time0to100: null,
    time0to200: null,
    quarterMileSec: null,
    quarterMileTrapKmh: null,
    peakSpeedKmh: 0,
    shiftCount: 0,
    maxGearSpeedsKmh: calcGearMaxSpeedsKmh(engine, trans),
    autoShift,
  };
}

/**
 * Steps the transmission & longitudinal vehicle physics forward by dt seconds.
 */
export function stepSpeedTest(
  prev: SpeedTestState,
  dt: number,
  engine: EngineConfig,
  trans: TransmissionConfig
): SpeedTestState {
  if (!prev.running || prev.finished) return prev;

  const next: SpeedTestState = { ...prev };
  const idleRpm = calcIdleRpm(engine);
  const wheelDiamM = trans.wheelDiameterIn * 0.0254 * 1.42;
  const wheelRadiusM = wheelDiamM / 2;
  const totalMassKg = trans.vehicleMassKg + estimateEngineWeightKg(engine) * 0.55;
  const frontalAreaM2 = 2.05;
  const rho = 1.225;

  // Handle active shift clutch cut
  if (next.shiftingTimerSec > 0) {
    next.shiftingTimerSec = Math.max(0, next.shiftingTimerSec - dt);
  }

  const ratio = trans.gearRatios[next.gear - 1] ?? 1.0;
  const totalRatio = ratio * trans.finalDrive;

  // Compute wheel RPM coupled to current road speed
  const coupledRpm = calcRpmFromSpeedKmh(next.speedKmh, ratio, trans.finalDrive, trans.wheelDiameterIn);
  next.rpm = Math.max(idleRpm, Math.min(engine.redlineRpm + 100, coupledRpm));

  // Auto-shift slightly before redline
  if (next.autoShift && next.shiftingTimerSec <= 0 && next.gear < trans.gearRatios.length) {
    if (next.rpm >= engine.redlineRpm * 0.96) {
      next.gear += 1;
      next.shiftingTimerSec = trans.shiftTimeMs / 1000;
      next.shiftCount += 1;
      const newRatio = trans.gearRatios[next.gear - 1];
      next.rpm = Math.max(
        idleRpm,
        calcRpmFromSpeedKmh(next.speedKmh, newRatio, trans.finalDrive, trans.wheelDiameterIn)
      );
    }
  }

  const vMs = next.speedKmh / 3.6;
  let wheelForceN = 0;

  if (next.shiftingTimerSec <= 0) {
    // Slip launch off the line so 1st gear hits near peak torque
    const launchRpm = Math.max(next.rpm, next.gear === 1 && next.speedKmh < 38 ? engine.redlineRpm * 0.52 : next.rpm);
    const engineTorque = calcTorqueAtRpm(engine, launchRpm, 1.0, 1.0);
    const rawWheelForce = (engineTorque * totalRatio * (1 - trans.drivetrainLoss)) / wheelRadiusM;

    // Tire traction cap (approx 1.18G for performance road tires)
    const maxTractionForce = totalMassKg * 9.81 * 1.18;
    wheelForceN = Math.min(rawWheelForce, maxTractionForce);
  }

  const dragForceN = 0.5 * rho * trans.dragCoeff * frontalAreaM2 * vMs * vMs;
  const rollingForceN = totalMassKg * 9.81 * 0.013;
  const netForceN = wheelForceN - dragForceN - rollingForceN;
  const accelMs2 = netForceN / totalMassKg;

  const newVMs = Math.max(0, vMs + accelMs2 * dt);
  const newSpeedKmh = newVMs * 3.6;

  // Hard cap at top gear redline speed
  const topGearRatio = trans.gearRatios[trans.gearRatios.length - 1];
  const gearingLimitKmh = calcWheelSpeedKmh(engine.redlineRpm, topGearRatio, trans.finalDrive, trans.wheelDiameterIn);

  next.speedKmh = Math.min(newSpeedKmh, gearingLimitKmh);
  next.distanceM += ((vMs + newSpeedKmh / 3.6) / 2) * dt;
  next.elapsedSec += dt;
  next.accelG = accelMs2 / 9.81;

  if (next.speedKmh > next.peakSpeedKmh) next.peakSpeedKmh = next.speedKmh;
  if (next.time0to100 === null && next.speedKmh >= 100) next.time0to100 = Math.round(next.elapsedSec * 100) / 100;
  if (next.time0to200 === null && next.speedKmh >= 200) next.time0to200 = Math.round(next.elapsedSec * 100) / 100;
  if (next.quarterMileSec === null && next.distanceM >= 402.336) {
    next.quarterMileSec = Math.round(next.elapsedSec * 100) / 100;
    next.quarterMileTrapKmh = Math.round(next.speedKmh);
  }

  // Stop test automatically once near top speed for a moment or after 30s
  if (next.elapsedSec >= 28 || (next.elapsedSec > 10 && Math.abs(accelMs2) < 0.08 && next.quarterMileSec !== null)) {
    next.running = false;
    next.finished = true;
  }

  return next;
}

/**
 * Deterministic instant simulation for unit tests & reference estimates.
 */
export function simulateFullSpeedTest(engine: EngineConfig, trans: TransmissionConfig): SpeedTestState {
  let state = createInitialSpeedTestState(engine, trans, true);
  state.running = true;
  const dt = 0.02;
  for (let i = 0; i < 1600; i++) {
    state = stepSpeedTest(state, dt, engine, trans);
    if (state.finished) break;
  }
  return state;
}

/**
 * Safely validates and normalizes an AI-generated partial EngineConfig.
 */
export function sanitizeEngineConfig(
  raw: Partial<EngineConfig>,
  fallback: EngineConfig
): EngineConfig {
  const cylCandidate = Number(raw.cylinders ?? fallback.cylinders);
  const cylinders = VALID_CYLINDER_COUNTS.reduce((prev, curr) =>
    Math.abs(curr - cylCandidate) < Math.abs(prev - cylCandidate) ? curr : prev
  );

  const allowedLayouts = getAllowedLayoutsForCylinders(cylinders);
  const requestedLayout = (raw.layout ?? fallback.layout) as EngineLayout;
  const layout: EngineLayout = allowedLayouts.includes(requestedLayout)
    ? requestedLayout
    : allowedLayouts[0];

  const validPistons: PistonDesign[] = ['flat_cast', 'dish_forged', 'dome_billet', 'ceramic_race'];
  const pistonDesign: PistonDesign = validPistons.includes(raw.pistonDesign as PistonDesign)
    ? (raw.pistonDesign as PistonDesign)
    : fallback.pistonDesign;

  const validAspiration: AspirationType[] = ['na', 'turbo', 'twin_turbo', 'supercharger'];
  const aspiration: AspirationType = validAspiration.includes(raw.aspiration as AspirationType)
    ? (raw.aspiration as AspirationType)
    : fallback.aspiration;

  const validMaterials: BlockMaterial[] = ['cast_iron', 'aluminum', 'billet_steel', 'titanium_alloy'];
  const blockMaterial: BlockMaterial = validMaterials.includes(raw.blockMaterial as BlockMaterial)
    ? (raw.blockMaterial as BlockMaterial)
    : fallback.blockMaterial;

  const validValvetrain: ValvetrainType[] = ['sohc_2v', 'dohc_4v', 'high_cam_4v'];
  const valvetrain: ValvetrainType = validValvetrain.includes(raw.valvetrain as ValvetrainType)
    ? (raw.valvetrain as ValvetrainType)
    : fallback.valvetrain;

  const validExhaust: ExhaustStyle[] = ['street', 'header', 'equal_length', 'straight_pipe'];
  const exhaust: ExhaustStyle = validExhaust.includes(raw.exhaust as ExhaustStyle)
    ? (raw.exhaust as ExhaustStyle)
    : fallback.exhaust;

  const bankAngleDeg =
    layout === 'inline'
      ? 0
      : layout === 'vr'
      ? 15
      : layout === 'boxer'
      ? 180
      : layout === 'w'
      ? 72
      : layout === 'radial'
      ? 360
      : clamp(Number(raw.bankAngleDeg ?? fallback.bankAngleDeg) || 90, 45, 120);

  const fuelType: FuelType =
    raw.fuelType === 'diesel' ? 'diesel' : raw.fuelType === 'petrol' ? 'petrol' : fallback.fuelType || 'petrol';
  const minCr = fuelType === 'diesel' ? 14.0 : 8.0;
  const maxCr = fuelType === 'diesel' ? 22.0 : 14.0;
  const minRed = fuelType === 'diesel' ? 3800 : 5000;
  const maxRed = fuelType === 'diesel' ? 5800 : 11500;

  return {
    id: `custom-${Date.now()}`,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 36) : fallback.name,
    subtitle:
      typeof raw.subtitle === 'string' && raw.subtitle.trim()
        ? raw.subtitle.trim().slice(0, 72)
        : fallback.subtitle,
    fuelType,
    layout,
    cylinders,
    bankAngleDeg,
    boreMm: Math.round(clamp(Number(raw.boreMm ?? fallback.boreMm) || 86, 65, 112) * 2) / 2,
    strokeMm: Math.round(clamp(Number(raw.strokeMm ?? fallback.strokeMm) || 86, 55, 112) * 2) / 2,
    pistonDesign,
    compressionRatio: Math.round(clamp(Number(raw.compressionRatio ?? fallback.compressionRatio) || (fuelType === 'diesel' ? 17 : 10), minCr, maxCr) * 10) / 10,
    aspiration,
    boostPsi:
      aspiration === 'na'
        ? 0
        : Math.round(clamp(Number(raw.boostPsi ?? (fallback.boostPsi || 12)), 4, 32)),
    blockMaterial,
    valvetrain,
    exhaust,
    redlineRpm: Math.round(clamp(Number(raw.redlineRpm ?? fallback.redlineRpm) || (fuelType === 'diesel' ? 4600 : 7500), minRed, maxRed) / 100) * 100,
    blockColor: typeof raw.blockColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.blockColor)
      ? raw.blockColor
      : BLOCK_MATERIAL_META[blockMaterial].color,
    valveCoverColor: typeof raw.valveCoverColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.valveCoverColor)
      ? raw.valveCoverColor
      : fallback.valveCoverColor,
    crankPlane: raw.crankPlane === 'flatplane' ? 'flatplane' : 'crossplane',
  };
}
