import test from 'node:test';
import assert from 'node:assert/strict';
import { ENGINE_PRESETS, TRANSMISSION_PRESETS } from './presets';
import {
  calcCylinderCycleDeg,
  calcDisplacementCc,
  calcFuelFlowLph,
  calcHorsepower,
  calcMechanicalStress,
  calcOilPressurePsi,
  calcStrokeVisualState,
  calcTheoreticalTopSpeedKmh,
  calcWheelSpeedKmh,
  getCylinderLayoutSpecs,
  runDynoSweep,
  sanitizeEngineConfig,
  simulateFullSpeedTest,
} from './physics';

test('fuel flow rises with RPM, throttle, and forced induction', () => {
  const i4 = ENGINE_PRESETS.find((e) => e.id === 'i4-dohc')!;
  const v8 = ENGINE_PRESETS.find((e) => e.id === 'v8-crossplane')!;
  assert.equal(calcFuelFlowLph(i4, 0, 0, 0), 0);
  const idleFlow = calcFuelFlowLph(i4, 900, 0.05, 0);
  const wotFlow = calcFuelFlowLph(i4, 7200, 1.0, 0);
  const v8Flow = calcFuelFlowLph(v8, 6500, 1.0, 10);
  assert.ok(wotFlow > idleFlow * 8);
  assert.ok(v8Flow > wotFlow);
});

test('oil pressure drops when engine stops, overheats, or sump oil runs low', () => {
  assert.equal(calcOilPressurePsi(0, 7000, 90, 100), 0);
  assert.equal(calcOilPressurePsi(3000, 7000, 90, 0), 0);
  const healthy = calcOilPressurePsi(5500, 7000, 90, 100);
  const hot = calcOilPressurePsi(5500, 7000, 122, 100);
  const lowOil = calcOilPressurePsi(5500, 7000, 90, 12);
  assert.ok(healthy > hot);
  assert.ok(healthy > lowOil);
});

test('displacement matches bore x stroke x cylinders formula', () => {
  const i4 = ENGINE_PRESETS.find((e) => e.id === 'i4-dohc')!;
  // 86mm bore, 86mm stroke, 4 cyl => ~1998 cc
  const cc = calcDisplacementCc(i4);
  assert.ok(cc > 1995 && cc < 2002, `expected ~1998cc, got ${cc}`);

  const v12 = ENGINE_PRESETS.find((e) => e.id === 'v12-gt')!;
  assert.ok(calcDisplacementCc(v12) > 6400 && calcDisplacementCc(v12) < 6600);
});

test('horsepower matches torque*rpm/7120.8 identity', () => {
  const hp = calcHorsepower(400, 7120.8);
  assert.ok(Math.abs(hp - 400) < 0.1);
});

test('cylinder layout specs produce correct count and bank angles', () => {
  for (const preset of ENGINE_PRESETS) {
    const specs = getCylinderLayoutSpecs(preset);
    assert.equal(specs.length, preset.cylinders);
    if (preset.layout === 'inline') {
      assert.ok(specs.every((s) => s.bankAngleRad === 0));
    }
    if (preset.layout === 'boxer') {
      assert.ok(specs.every((s) => Math.abs(Math.abs(s.bankAngleRad) - Math.PI / 2) < 0.001));
    }
    if (preset.layout === 'vr') {
      assert.ok(specs.every((s) => Math.abs(Math.abs(s.bankAngleRad) - (15 * Math.PI) / 360) < 0.001));
    }
    if (preset.layout === 'w') {
      const bankCount = new Set(specs.map((s) => s.bank)).size;
      assert.ok(bankCount === 3 || bankCount === 4);
    }
    if (preset.layout === 'radial') {
      assert.equal(new Set(specs.map((s) => s.bank)).size, preset.cylinders);
    }
  }
});

test('new high-cylinder presets compute sensible dyno curves', () => {
  const i8 = ENGINE_PRESETS.find((e) => e.id === 'i8-straight')!;
  const w16 = ENGINE_PRESETS.find((e) => e.id === 'w16-hyper')!;
  const r7 = ENGINE_PRESETS.find((e) => e.id === 'radial-7')!;
  const v24 = ENGINE_PRESETS.find((e) => e.id === 'v24-diesel')!;
  assert.ok(runDynoSweep(i8).peakHp > 350);
  assert.ok(runDynoSweep(w16).peakHp > 950);
  assert.ok(runDynoSweep(r7).peakTorqueNm > 700);
  assert.ok(runDynoSweep(v24).peakTorqueNm > 2000);
});

test('dyno sweep produces sensible peaks and stronger V12 beats Inline-1', () => {
  const i1 = ENGINE_PRESETS.find((e) => e.id === 'i1-moto')!;
  const v12 = ENGINE_PRESETS.find((e) => e.id === 'v12-gt')!;
  const i1Dyno = runDynoSweep(i1);
  const v12Dyno = runDynoSweep(v12);

  assert.ok(i1Dyno.curve.length >= 25);
  assert.ok(v12Dyno.peakHp > i1Dyno.peakHp * 6);
  assert.ok(v12Dyno.peakTorqueNm > i1Dyno.peakTorqueNm * 4);
  assert.ok(v12Dyno.peakHpRpm >= v12Dyno.idleRpm);
});

test('forced induction with fragile flat cast pistons increases mechanical stress', () => {
  const base = { ...ENGINE_PRESETS.find((e) => e.id === 'i4-dohc')! };
  const boostedCast = {
    ...base,
    aspiration: 'turbo' as const,
    boostPsi: 26,
    compressionRatio: 11.8,
    pistonDesign: 'flat_cast' as const,
  };
  const boostedForged = {
    ...boostedCast,
    compressionRatio: 9.0,
    pistonDesign: 'dish_forged' as const,
  };

  assert.ok(calcMechanicalStress(boostedCast, 7500) > calcMechanicalStress(boostedForged, 7500));
});

test('wheel speed scales proportionally with RPM and inversely with final drive', () => {
  const s1 = calcWheelSpeedKmh(3000, 1.0, 3.5, 18);
  const s2 = calcWheelSpeedKmh(6000, 1.0, 3.5, 18);
  const s3 = calcWheelSpeedKmh(6000, 1.0, 4.2, 18);
  assert.ok(Math.abs(s2 / s1 - 2) < 0.01);
  assert.ok(s3 < s2);
});

test('full speed test reaches 0-100 and quarter-mile faster with V12 than I3', () => {
  const i3 = ENGINE_PRESETS.find((e) => e.id === 'i3-turbo')!;
  const v12 = ENGINE_PRESETS.find((e) => e.id === 'v12-gt')!;
  const dct = TRANSMISSION_PRESETS['7dct'];

  const i3Run = simulateFullSpeedTest(i3, dct);
  const v12Run = simulateFullSpeedTest(v12, dct);

  assert.ok(i3Run.time0to100 !== null);
  assert.ok(v12Run.time0to100 !== null);
  assert.ok(v12Run.time0to100! < i3Run.time0to100!);
  assert.ok(v12Run.quarterMileSec! < i3Run.quarterMileSec!);
  assert.ok(calcTheoreticalTopSpeedKmh(v12, dct) > calcTheoreticalTopSpeedKmh(i3, dct));
});

test('4-stroke combustion cycle distinguishes Petrol spark ignition vs Diesel compression spray', () => {
  // Paired cylinders sharing a throw (firing 360° apart) must stay 360° out of phase
  const c0 = calcCylinderCycleDeg(0, 0, 0, 0);
  const c360 = calcCylinderCycleDeg(0, 0, 0, 360);
  assert.equal(c0, 0);
  assert.equal(c360, 360);

  // At TDC ignition (0 deg): Petrol fires spark, Diesel sprays high-pressure fuel with NO spark
  const petrolTdc = calcStrokeVisualState(0, 'petrol', 0.8);
  const dieselTdc = calcStrokeVisualState(0, 'diesel', 0.8);
  assert.ok(petrolTdc.sparkIntensity > 0.8);
  assert.equal(petrolTdc.fuelSprayIntensity, 0);
  assert.equal(dieselTdc.sparkIntensity, 0);
  assert.ok(dieselTdc.fuelSprayIntensity > 0.4);

  // At Intake mid-stroke (450 deg): Petrol sprays fuel+air mist, Diesel draws pure air (no fuel spray)
  const petrolIntake = calcStrokeVisualState(450, 'petrol', 0.8);
  const dieselIntake = calcStrokeVisualState(450, 'diesel', 0.8);
  assert.ok(petrolIntake.fuelSprayIntensity > 0.5);
  assert.equal(dieselIntake.fuelSprayIntensity, 0);
  assert.ok(dieselIntake.intakeAmount > 0.8);

  // Compression peak (700 deg): intense compression buildup
  const dieselComp = calcStrokeVisualState(700, 'diesel', 0.8);
  assert.ok(dieselComp.compressionAmount > 0.85);
});

test('diesel presets have high compression, lower redline, and strong low-end torque', () => {
  const v8Diesel = ENGINE_PRESETS.find((e) => e.id === 'v8-diesel')!;
  assert.equal(v8Diesel.fuelType, 'diesel');
  assert.ok(v8Diesel.compressionRatio >= 15);
  assert.ok(v8Diesel.redlineRpm <= 5200);
  const dyno = runDynoSweep(v8Diesel);
  assert.ok(dyno.peakTorqueNm > 700);
  assert.ok(dyno.peakTorqueRpm < 3000);
});

test('sanitizeEngineConfig clamps out-of-range AI outputs and enforces valid layout and diesel ranges', () => {
  const fallback = ENGINE_PRESETS[0];
  const sanitized = sanitizeEngineConfig(
    {
      name: 'Insane Build',
      fuelType: 'petrol',
      cylinders: 16,
      layout: 'inline', // invalid for 16 cyl -> coerced to v
      boreMm: 999,
      strokeMm: 10,
      compressionRatio: 25,
      aspiration: 'turbo',
      boostPsi: 100,
      redlineRpm: 40000,
    },
    fallback
  );

  assert.equal(sanitized.cylinders, 16);
  assert.equal(sanitized.layout, 'v');
  assert.equal(sanitized.boreMm, 112);
  assert.equal(sanitized.strokeMm, 55);
  assert.equal(sanitized.compressionRatio, 14);
  assert.equal(sanitized.boostPsi, 32);
  assert.equal(sanitized.redlineRpm, 11500);

  // Straight-8 is now a valid classic inline engine layout
  const straight8 = sanitizeEngineConfig({ cylinders: 8, layout: 'inline' }, fallback);
  assert.equal(straight8.cylinders, 8);
  assert.equal(straight8.layout, 'inline');

  // V-angle supports 45..120 degrees
  const v45 = sanitizeEngineConfig({ cylinders: 2, layout: 'v', bankAngleDeg: 45 }, fallback);
  assert.equal(v45.bankAngleDeg, 45);

  const dieselSan = sanitizeEngineConfig(
    {
      fuelType: 'diesel',
      compressionRatio: 9,
      redlineRpm: 9000,
    },
    fallback
  );
  assert.equal(dieselSan.fuelType, 'diesel');
  assert.equal(dieselSan.compressionRatio, 14);
  assert.equal(dieselSan.redlineRpm, 5800);
});
