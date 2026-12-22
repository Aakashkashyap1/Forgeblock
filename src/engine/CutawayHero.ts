import * as THREE from 'three';
import { calcStrokeVisualState } from './physics';
import type { ProceduralTextureSet } from './textures';
import type { EngineConfig } from './types';

function createHelicalSpringGeometry(
  radius: number,
  height: number,
  turns: number,
  wireRadius: number
): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = turns * 18;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(angle) * radius, t * height, Math.sin(angle) * radius));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, steps, wireRadius, 8, false);
}

function createPoppetValveGeometry(headRadius: number, stemRadius: number, stemLength: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(headRadius, 0.015),
    new THREE.Vector2(headRadius * 0.96, 0.04),
    new THREE.Vector2(headRadius * 0.48, 0.14),
    new THREE.Vector2(stemRadius * 1.35, 0.25),
    new THREE.Vector2(stemRadius, 0.32),
    new THREE.Vector2(stemRadius, stemLength),
    new THREE.Vector2(0, stemLength),
  ];
  return new THREE.LatheGeometry(pts, 20);
}

/**
 * Photorealistic CAD cross-section engine cutaway hero rig:
 *  - Thick CNC-machined aluminum cutaway walls with vertical red cooling/oil jackets
 *  - Open-top circular crankcase housing flange with perimeter mounting bolt holes
 *  - Recessed half-sectioned intake (-X) & heat-tinted exhaust (+X) gas port tunnels
 *  - Angled twin overhead poppet valves (+/- 23.5°) with real 3D helical coiled springs
 *  - Central stepped glazed-ceramic spark plug (Petrol) or common-rail solenoid injector (Diesel)
 *  - Blazing white-yellow-orange mushroom fireball plume + dual warm amber chamber PointLights
 *  - 3-ring piston, hollow wrist pin, forged I-beam rod & circular crank counterweight drum
 */
export class CutawayHero {
  public readonly group = new THREE.Group();

  private crankPivot = new THREE.Group();
  private pistonGroup = new THREE.Group();
  private rodGroup = new THREE.Group();

  private intakeValvePivot = new THREE.Group();
  private intakeValveStem = new THREE.Group();
  private intakeSpringMesh!: THREE.Mesh;

  private exhaustValvePivot = new THREE.Group();
  private exhaustValveStem = new THREE.Group();
  private exhaustSpringMesh!: THREE.Mesh;

  private chamberLight!: THREE.PointLight;
  private crownLight!: THREE.PointLight;
  private sparkGroup = new THREE.Group();
  private sparkGlowMat!: THREE.SpriteMaterial;
  private sparkArcMat!: THREE.MeshBasicMaterial;
  private dieselSprayGroup = new THREE.Group();
  private dieselSprayMats: THREE.MeshBasicMaterial[] = [];

  private flameGroup = new THREE.Group();
  private flameJetSprites: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private flameLobes: { sprite: THREE.Sprite; mat: THREE.SpriteMaterial; baseX: number; baseY: number; phase: number; baseScale: number }[] = [];
  private chamberTintMesh!: THREE.Mesh;
  private chamberTintMat!: THREE.MeshBasicMaterial;
  private intakeMistMesh!: THREE.Sprite;
  private intakeMistMat!: THREE.SpriteMaterial;
  private exhaustMistMesh!: THREE.Sprite;
  private exhaustMistMat!: THREE.SpriteMaterial;

  private oilJacketMeshes: THREE.Mesh[] = [];
  private textures: ProceduralTextureSet;

  private crankCenterY = 0.96;
  private strokeHalf = 0.35;
  private rodLength = 0.98;
  private boreRadius = 0.56;
  private deckY = 2.66;
  private springBaseHeight = 0.44;
  private activeFuelType: 'petrol' | 'diesel' = 'petrol';
  private builtKey = '';

  constructor(textures: ProceduralTextureSet) {
    this.textures = textures;
  }

  public ensureBuilt(config: EngineConfig) {
    const key = `${config.fuelType}|${Math.round(config.boreMm)}|${Math.round(config.strokeMm)}|${config.pistonDesign}`;
    if (this.builtKey === key) return;
    this.builtKey = key;
    this.activeFuelType = config.fuelType;
    this.rebuild(config);
  }

  private clear() {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        obj.geometry?.dispose?.();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m?.dispose?.();
      }
    });
    this.group.clear();
    this.crankPivot = new THREE.Group();
    this.pistonGroup = new THREE.Group();
    this.rodGroup = new THREE.Group();
    this.intakeValvePivot = new THREE.Group();
    this.intakeValveStem = new THREE.Group();
    this.exhaustValvePivot = new THREE.Group();
    this.exhaustValveStem = new THREE.Group();
    this.sparkGroup = new THREE.Group();
    this.dieselSprayGroup = new THREE.Group();
    this.dieselSprayMats = [];
    this.flameGroup = new THREE.Group();
    this.flameJetSprites = [];
    this.flameLobes = [];
    this.oilJacketMeshes = [];
  }

  private rebuild(config: EngineConfig) {
    this.clear();
    const isDiesel = config.fuelType === 'diesel';

    const boreFactor = THREE.MathUtils.clamp(config.boreMm / 88, 0.84, 1.18);
    const strokeFactor = THREE.MathUtils.clamp(config.strokeMm / 88, 0.82, 1.18);
    this.boreRadius = 0.56 * boreFactor;
    this.strokeHalf = 0.35 * strokeFactor;
    this.rodLength = Math.max(0.95, this.strokeHalf * 2.75);
    this.crankCenterY = 0.96;
    const pistonCrownOffset = 0.23;
    const tdcCrownY = this.crankCenterY + this.strokeHalf + this.rodLength + pistonCrownOffset;
    this.deckY = tdcCrownY + (isDiesel ? 0.14 : 0.22);

    const r = this.boreRadius;

    // ---- Studio Cutaway Materials ----
    const cutFaceMat = new THREE.MeshStandardMaterial({
      color: '#aeb5bf',
      map: this.textures.cutawayMachinedMap,
      roughness: 0.36,
      metalness: 0.78,
      bumpMap: this.textures.brushedMetalBump,
      bumpScale: 0.004,
    });
    const castAlumMat = new THREE.MeshStandardMaterial({
      color: '#78808c',
      roughness: 0.48,
      metalness: 0.74,
      bumpMap: this.textures.castMetalBump,
      bumpScale: 0.009,
    });
    const darkCavityMat = new THREE.MeshStandardMaterial({
      color: '#1e2228',
      roughness: 0.72,
      metalness: 0.45,
      bumpMap: this.textures.castMetalBump,
      bumpScale: 0.01,
    });
    const honedLinerMat = new THREE.MeshStandardMaterial({
      color: '#6b7280',
      map: this.textures.honedBoreMap,
      roughness: 0.34,
      metalness: 0.82,
      side: THREE.DoubleSide,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#d8dee6',
      roughness: 0.2,
      metalness: 0.96,
      bumpMap: this.textures.brushedMetalBump,
      bumpScale: 0.004,
    });
    const springSteelMat = new THREE.MeshStandardMaterial({
      color: '#4e5560',
      roughness: 0.3,
      metalness: 0.9,
    });
    const forgedRodMat = new THREE.MeshStandardMaterial({
      color: '#7c8490',
      roughness: 0.36,
      metalness: 0.88,
      bumpMap: this.textures.castMetalBump,
      bumpScale: 0.007,
    });
    const crankMat = new THREE.MeshStandardMaterial({
      color: '#454a52',
      roughness: 0.48,
      metalness: 0.84,
      bumpMap: this.textures.castMetalBump,
      bumpScale: 0.01,
    });
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#2d333b',
      roughness: 0.28,
      metalness: 0.92,
    });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: '#c48642',
      roughness: 0.32,
      metalness: 0.86,
    });
    const porcelainMat = new THREE.MeshPhysicalMaterial({
      color: '#f8fafc',
      roughness: 0.14,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
    });
    const oilJacketMat = new THREE.MeshStandardMaterial({
      color: '#dc2626',
      map: this.textures.oilFlowMap,
      emissive: '#7f1d1d',
      emissiveIntensity: 0.28,
      roughness: 0.16,
      metalness: 0.15,
    });
    const fuelGreenMat = new THREE.MeshStandardMaterial({
      color: '#16a34a',
      emissive: '#14532d',
      emissiveIntensity: 0.28,
      roughness: 0.18,
      metalness: 0.2,
    });

    // ---- 1. Seamless Back Half-Cylinder Honed Bore Liner & Open-Top Crankcase ----
    const boreBottomY = this.crankCenterY + this.rodLength * 0.56;
    const boreHeight = this.deckY - boreBottomY + 0.06;
    const linerArc = new THREE.Mesh(
      new THREE.CylinderGeometry(r + 0.008, r + 0.008, boreHeight, 36, 1, true, Math.PI, Math.PI),
      honedLinerMat
    );
    linerArc.rotation.y = -Math.PI * 0.5;
    linerArc.position.set(0, boreBottomY + boreHeight * 0.5, 0);
    this.group.add(linerArc);

    const rearWall = new THREE.Mesh(
      new THREE.BoxGeometry(r * 2.68, boreHeight + 0.28, 0.24),
      darkCavityMat
    );
    rearWall.position.set(0, boreBottomY + boreHeight * 0.5, -r - 0.14);
    this.group.add(rearWall);

    const caseRadius = this.strokeHalf + 0.54;
    const rearCaseBack = new THREE.Mesh(
      new THREE.CylinderGeometry(caseRadius + 0.02, caseRadius + 0.02, 0.16, 40),
      darkCavityMat
    );
    rearCaseBack.rotation.x = Math.PI / 2;
    rearCaseBack.position.set(0, this.crankCenterY, -0.44);
    this.group.add(rearCaseBack);

    const outerR = caseRadius + 0.22;
    const throatHalf = r + 0.02;
    const throatOuterHalf = r + 0.34;
    const throatAngleInner = Math.acos(Math.min(0.95, throatHalf / caseRadius));
    const throatAngleOuter = Math.acos(Math.min(0.95, throatOuterHalf / outerR));
    const topJoinY = boreBottomY - this.crankCenterY + 0.04;

    const caseShape = new THREE.Shape();
    caseShape.moveTo(throatOuterHalf, topJoinY);
    caseShape.absarc(0, 0, outerR, throatAngleOuter, Math.PI - throatAngleOuter, true);
    caseShape.lineTo(-throatOuterHalf, topJoinY);
    caseShape.lineTo(-throatHalf, topJoinY);
    caseShape.absarc(0, 0, caseRadius - 0.03, Math.PI - throatAngleInner, throatAngleInner, false);
    caseShape.lineTo(throatHalf, topJoinY);
    caseShape.closePath();

    const caseRingGeo = new THREE.ExtrudeGeometry(caseShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.018,
      bevelSegments: 2,
    });
    caseRingGeo.translate(0, 0, -0.36);
    const caseRing = new THREE.Mesh(caseRingGeo, cutFaceMat);
    caseRing.position.set(0, this.crankCenterY, 0);
    this.group.add(caseRing);

    const boltAngles = [-2.52, -2.02, -1.12, -0.58, 0.08, Math.PI - 0.08];
    for (const ba of boltAngles) {
      const bx = Math.cos(ba) * (outerR + 0.03);
      const by = this.crankCenterY + Math.sin(ba) * (outerR + 0.03);
      const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.36, 18), castAlumMat);
      ear.rotation.x = Math.PI / 2;
      ear.position.set(bx, by, -0.15);
      const earCut = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.06, 18), cutFaceMat);
      earCut.rotation.x = Math.PI / 2;
      earCut.position.set(bx, by, 0.04);
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.44, 14), darkCavityMat);
      hole.rotation.x = Math.PI / 2;
      hole.position.set(bx, by, -0.13);
      this.group.add(ear, earCut, hole);
    }

    // ---- 2. Thick CNC-Machined Cylinder Walls + Vertical Red Oil Cooling Jackets ----
    const wallTopY = this.deckY + 0.08;
    const wallH = wallTopY - boreBottomY;
    for (const sx of [-1, 1]) {
      const innerWall = new THREE.Mesh(new THREE.BoxGeometry(0.095, wallH, 0.56), cutFaceMat);
      innerWall.position.set(sx * (r + 0.05), boreBottomY + wallH * 0.5, -0.16);
      const outerWall = new THREE.Mesh(new THREE.BoxGeometry(0.115, wallH, 0.58), castAlumMat);
      outerWall.position.set(sx * (r + 0.275), boreBottomY + wallH * 0.5, -0.16);
      const outerCut = new THREE.Mesh(new THREE.BoxGeometry(0.11, wallH, 0.07), cutFaceMat);
      outerCut.position.set(sx * (r + 0.275), boreBottomY + wallH * 0.5, 0.095);
      const jCapTop = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.56), cutFaceMat);
      jCapTop.position.set(sx * (r + 0.165), wallTopY - 0.04, -0.16);
      const jCapBot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.56), cutFaceMat);
      jCapBot.position.set(sx * (r + 0.165), boreBottomY + 0.045, -0.16);
      this.group.add(innerWall, outerWall, outerCut, jCapTop, jCapBot);

      const jacketBack = new THREE.Mesh(new THREE.BoxGeometry(0.145, wallH - 0.18, 0.22), darkCavityMat);
      jacketBack.position.set(sx * (r + 0.16), boreBottomY + wallH * 0.5, -0.16);
      const oilStream = new THREE.Mesh(new THREE.BoxGeometry(0.105, wallH - 0.2, 0.13), oilJacketMat);
      oilStream.position.set(sx * (r + 0.16), boreBottomY + wallH * 0.5, -0.02);
      this.group.add(jacketBack, oilStream);
      this.oilJacketMeshes.push(oilStream);
    }

    // ---- 3. Sculpted Cross-Section Pent-Roof Cylinder Head & Half-Sectioned Gas Ports ----
    const headBaseY = this.deckY + 0.08;
    const headH = 0.88;
    const headBack = new THREE.Mesh(new THREE.BoxGeometry(r * 2.95, headH + 0.04, 0.26), darkCavityMat);
    headBack.position.set(0, headBaseY + headH * 0.5, -0.34);
    this.group.add(headBack);

    for (const sx of [-1, 1]) {
      const lowerDeck = new THREE.Shape();
      lowerDeck.moveTo(sx * r, 0);
      lowerDeck.lineTo(sx * (r + 0.42), 0);
      lowerDeck.lineTo(sx * (r + 0.72), 0.07);
      lowerDeck.lineTo(sx * (r + 0.72), 0.14);
      lowerDeck.lineTo(sx * (r + 0.12), 0.14);
      lowerDeck.lineTo(sx * r, 0.09);
      lowerDeck.closePath();
      const lGeo = new THREE.ExtrudeGeometry(lowerDeck, { depth: 0.28, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 });
      lGeo.translate(0, 0, -0.32);
      const lMesh = new THREE.Mesh(lGeo, cutFaceMat);
      lMesh.position.set(0, headBaseY, 0);
      this.group.add(lMesh);

      const upperSide = new THREE.Shape();
      upperSide.moveTo(sx * (r + 0.12), 0.4);
      upperSide.lineTo(sx * (r + 0.74), 0.4);
      upperSide.lineTo(sx * (r + 0.74), 0.47);
      upperSide.lineTo(sx * (r + 0.62), 0.52);
      upperSide.lineTo(sx * (r + 0.5), 0.86);
      upperSide.lineTo(sx * (r + 0.22), 0.86);
      upperSide.lineTo(sx * (r + 0.08), 0.5);
      upperSide.closePath();
      const sideGeo = new THREE.ExtrudeGeometry(upperSide, { depth: 0.28, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 2 });
      sideGeo.translate(0, 0, -0.32);
      const sideMesh = new THREE.Mesh(sideGeo, cutFaceMat);
      sideMesh.position.set(0, headBaseY, 0);
      this.group.add(sideMesh);

      const portCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * r * 0.36, headBaseY + 0.18, -0.17),
        new THREE.Vector3(sx * (r + 0.18), headBaseY + 0.27, -0.17),
        new THREE.Vector3(sx * (r + 0.8), headBaseY + 0.27, -0.17),
      ]);
      const portMat =
        sx < 0
          ? new THREE.MeshStandardMaterial({ color: '#5c6470', roughness: 0.5, metalness: 0.72, side: THREE.DoubleSide })
          : new THREE.MeshStandardMaterial({ color: '#8f654a', map: this.textures.heatTintMap, roughness: 0.42, metalness: 0.78, side: THREE.DoubleSide });
      const portChannel = new THREE.Mesh(
        new THREE.TubeGeometry(portCurve, 18, 0.135, 16, false),
        portMat
      );
      portChannel.scale.z = 0.62;
      portChannel.position.z = -0.06;
      this.group.add(portChannel);

      const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.055, 18), cutFaceMat);
      flange.rotation.z = Math.PI / 2;
      flange.scale.z = 0.68;
      flange.position.set(sx * (r + 0.8), headBaseY + 0.27, -0.16);
      const innerMouth = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 16), darkCavityMat);
      innerMouth.rotation.z = Math.PI / 2;
      innerMouth.scale.z = 0.62;
      innerMouth.position.set(sx * (r + 0.81), headBaseY + 0.27, -0.16);
      this.group.add(flange, innerMouth);
    }

    const pentShape = new THREE.Shape();
    pentShape.moveTo(-r * 0.98, 0.04);
    pentShape.lineTo(-r * 0.24, 0.24);
    pentShape.lineTo(r * 0.24, 0.24);
    pentShape.lineTo(r * 0.98, 0.04);
    pentShape.lineTo(r * 0.98, 0.44);
    pentShape.lineTo(0.24, 0.8);
    pentShape.lineTo(-0.24, 0.8);
    pentShape.lineTo(-r * 0.98, 0.44);
    pentShape.closePath();
    const pentGeo = new THREE.ExtrudeGeometry(pentShape, { depth: 0.24, bevelEnabled: false });
    pentGeo.translate(0, 0, -0.34);
    const pentMesh = new THREE.Mesh(pentGeo, castAlumMat);
    pentMesh.position.set(0, headBaseY, 0);
    this.group.add(pentMesh);

    const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.28, 16), castAlumMat);
    stub.rotation.z = Math.PI / 2;
    stub.position.set(r + 0.48, wallTopY - 0.16, -0.22);
    const stubHole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 14), darkCavityMat);
    stubHole.rotation.z = Math.PI / 2;
    stubHole.position.set(r + 0.49, wallTopY - 0.16, -0.22);
    this.group.add(stub, stubHole);

    // ---- 4. Twin Angled Overhead Valves (+/- 23.5°) with Real Helical Coiled Springs ----
    const valveAngle = 0.41;
    const buildValveAssembly = (pivot: THREE.Group, stemGrp: THREE.Group, side: -1 | 1): THREE.Mesh => {
      pivot.position.set(side * (r * 0.44), headBaseY + 0.16, -0.04);
      pivot.rotation.z = -side * valveAngle;

      const guide = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.34, 14), bronzeMat);
      guide.position.y = 0.42;
      const guideSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.055, 16), castAlumMat);
      guideSeat.position.y = 0.54;
      pivot.add(guide, guideSeat);

      const valveMesh = new THREE.Mesh(createPoppetValveGeometry(0.21, 0.036, 1.02), steelMat);
      const retainer = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.125, 0.055, 16), cutFaceMat);
      retainer.position.y = 0.99;
      const tappetCap = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.085, 16), steelMat);
      tappetCap.position.y = 1.06;
      const hexNut = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 6), bronzeMat);
      hexNut.position.y = 1.115;
      stemGrp.add(valveMesh, retainer, tappetCap, hexNut);
      pivot.add(stemGrp);

      const spring = new THREE.Mesh(
        createHelicalSpringGeometry(0.125, this.springBaseHeight, 7, 0.022),
        springSteelMat
      );
      spring.position.y = 0.55;
      pivot.add(spring);

      this.group.add(pivot);
      return spring;
    };

    this.intakeSpringMesh = buildValveAssembly(this.intakeValvePivot, this.intakeValveStem, -1);
    this.exhaustSpringMesh = buildValveAssembly(this.exhaustValvePivot, this.exhaustValveStem, 1);

    // ---- 5. Center Spark Plug (Petrol) OR Common-Rail Solenoid Injector (Diesel) ----
    if (!isDiesel) {
      const plug = new THREE.Group();
      plug.position.set(0, headBaseY + 0.36, -0.02);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.28, 16), crankMat);
      barrel.position.y = -0.02;
      const threads = new THREE.Group();
      for (let t = 0; t < 6; t++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.097, 0.01, 6, 16), steelMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = -0.14 + t * 0.036;
        threads.add(ring);
      }
      const washer = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.03, 16), bronzeMat);
      washer.position.y = 0.12;
      const hex = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.13, 6), steelMat);
      hex.position.y = 0.2;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.1, 16), cutFaceMat);
      collar.position.y = 0.31;
      const insulator = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.088, 0.32, 16), porcelainMat);
      insulator.position.y = 0.51;
      for (let rb = 0; rb < 4; rb++) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.014, 8, 16), porcelainMat);
        rib.rotation.x = Math.PI / 2;
        rib.position.y = 0.42 + rb * 0.056;
        plug.add(rib);
      }
      const terminal = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.1, 12), steelMat);
      terminal.position.y = 0.72;
      const termNut = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.04, 12), cutFaceMat);
      termNut.position.y = 0.77;
      const centerElec = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.085, 8), bronzeMat);
      centerElec.position.y = -0.19;
      const groundArm = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.022), steelMat);
      groundArm.position.set(0.075, -0.2, 0);
      const groundFoot = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.02, 0.022), steelMat);
      groundFoot.position.set(0.035, -0.255, 0);
      plug.add(barrel, threads, washer, hex, collar, insulator, terminal, termNut, centerElec, groundArm, groundFoot);
      this.group.add(plug);

      this.sparkGroup.position.set(0, headBaseY + 0.14, 0.02);
      this.sparkArcMat = new THREE.MeshBasicMaterial({
        color: '#e0f2fe',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.1, 6), this.sparkArcMat);
      b1.rotation.z = 0.5;
      const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.085, 6), this.sparkArcMat);
      b2.rotation.z = -0.55;
      b2.position.x = 0.018;
      this.sparkGlowMat = new THREE.SpriteMaterial({
        map: this.textures.softGlowSprite,
        color: '#93c5fd',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sparkSprite = new THREE.Sprite(this.sparkGlowMat);
      sparkSprite.scale.set(0.45, 0.45, 1);
      this.sparkGroup.add(b1, b2, sparkSprite);
      this.group.add(this.sparkGroup);
    } else {
      const inj = new THREE.Group();
      inj.position.set(0, headBaseY + 0.36, -0.02);
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.105, 0.06, 16), bronzeMat);
      seat.position.y = -0.09;
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.024, 0.2, 14), crankMat);
      tip.position.y = -0.17;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.102, 0.42, 16), steelMat);
      body.position.y = 0.16;
      const emeraldBand = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.08, 16), fuelGreenMat);
      emeraldBand.position.y = 0.38;
      const solenoid = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.112, 0.19, 14), darkCavityMat);
      solenoid.position.y = 0.52;
      const railPort = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 10), bronzeMat);
      railPort.rotation.z = Math.PI / 2;
      railPort.position.set(0.14, 0.36, 0);
      const fuelPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.28, 10), fuelGreenMat);
      fuelPipe.rotation.z = Math.PI / 2;
      fuelPipe.position.set(0.32, 0.36, 0);
      inj.add(seat, tip, body, emeraldBand, solenoid, railPort, fuelPipe);
      this.group.add(inj);

      this.dieselSprayGroup.position.set(0, headBaseY + 0.11, 0.02);
      for (const ang of [-0.75, -0.26, 0.26, 0.75]) {
        const sMat = new THREE.MeshBasicMaterial({
          color: '#4ade80',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        this.dieselSprayMats.push(sMat);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(r * 0.19, r * 1.15, 12, 1, true), sMat);
        cone.rotation.z = ang;
        cone.position.set(Math.sin(ang) * 0.14, -Math.cos(ang) * 0.18, 0);
        cone.renderOrder = 6;
        this.dieselSprayGroup.add(cone);
      }
      this.group.add(this.dieselSprayGroup);
    }

    // ---- 6. Blazing Combustion Fireball Plume + Dual Warm Orange PointLights ----
    this.chamberLight = new THREE.PointLight('#ff9422', 0, 4.4, 1.4);
    this.chamberLight.position.set(0, this.deckY - 0.08, 0.48);
    this.group.add(this.chamberLight);

    this.crownLight = new THREE.PointLight('#ff6d0a', 0, 3.6, 1.5);
    this.crownLight.position.set(0, this.deckY - 0.45, 0.36);
    this.group.add(this.crownLight);

    this.chamberTintMat = new THREE.MeshBasicMaterial({
      color: '#ff941a',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.chamberTintMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.94, r * 0.94, 1.0, 24, 1, false),
      this.chamberTintMat
    );
    this.chamberTintMesh.renderOrder = 4;
    this.group.add(this.chamberTintMesh);

    for (let j = 0; j < 2; j++) {
      const jMat = new THREE.MeshBasicMaterial({
        map: this.textures.flameJetMap,
        color: j === 0 ? '#ffffff' : '#fde047',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const jMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.92), jMat);
      jMesh.position.set(0, headBaseY - 0.25, 0.06 + j * 0.015);
      jMesh.renderOrder = 7;
      this.flameGroup.add(jMesh);
      this.flameJetSprites.push({ mesh: jMesh, mat: jMat });
    }

    const lobeDefs = [
      { x: 0, y: -0.02, scale: 1.08, phase: 0.0, color: '#fffbe6' },
      { x: -0.34, y: -0.06, scale: 0.86, phase: 0.2, color: '#fef08a' },
      { x: 0.34, y: -0.06, scale: 0.86, phase: 0.4, color: '#fef08a' },
      { x: -0.22, y: 0.14, scale: 0.72, phase: 0.62, color: '#fdba74' },
      { x: 0.22, y: 0.14, scale: 0.72, phase: 0.84, color: '#fdba74' },
      { x: 0, y: 0.16, scale: 0.68, phase: 0.5, color: '#ffffff' },
    ];
    for (const def of lobeDefs) {
      const lMat = new THREE.SpriteMaterial({
        map: this.textures.flameWispMap,
        color: def.color,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(lMat);
      sp.renderOrder = 8;
      this.flameGroup.add(sp);
      this.flameLobes.push({
        sprite: sp,
        mat: lMat,
        baseX: def.x * boreFactor,
        baseY: def.y,
        phase: def.phase,
        baseScale: def.scale * boreFactor,
      });
    }
    this.group.add(this.flameGroup);

    this.intakeMistMat = new THREE.SpriteMaterial({
      map: this.textures.softGlowSprite,
      color: isDiesel ? '#38bdf8' : '#4ade80',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.intakeMistMesh = new THREE.Sprite(this.intakeMistMat);
    this.intakeMistMesh.position.set(-r * 0.48, headBaseY + 0.05, 0.04);
    this.intakeMistMesh.scale.set(0.75, 0.75, 1);
    this.intakeMistMesh.renderOrder = 5;
    this.group.add(this.intakeMistMesh);

    this.exhaustMistMat = new THREE.SpriteMaterial({
      map: this.textures.softGlowSprite,
      color: '#cbd5e1',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.exhaustMistMesh = new THREE.Sprite(this.exhaustMistMat);
    this.exhaustMistMesh.position.set(r * 0.56, headBaseY + 0.2, 0.04);
    this.exhaustMistMesh.scale.set(0.78, 0.55, 1);
    this.exhaustMistMesh.renderOrder = 5;
    this.group.add(this.exhaustMistMesh);

    // ---- 7. 3-Ring Piston, Hollow Wrist Pin & Forged I-Beam Connecting Rod ----
    const crownColor =
      config.pistonDesign === 'ceramic_race'
        ? '#c7a46c'
        : config.pistonDesign === 'dome_billet'
        ? '#d8dfe8'
        : '#aeb6c2';
    const pistonMat = new THREE.MeshStandardMaterial({
      color: crownColor,
      roughness: config.pistonDesign === 'ceramic_race' ? 0.38 : 0.24,
      metalness: config.pistonDesign === 'ceramic_race' ? 0.58 : 0.9,
      bumpMap: this.textures.brushedMetalBump,
      bumpScale: 0.005,
    });

    const pBody = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, 0.46, 32), pistonMat);
    this.pistonGroup.add(pBody);

    for (let gi = 0; gi < 3; gi++) {
      const gy = 0.165 - gi * 0.052;
      const groove = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.968, r * 0.968, 0.022, 32),
        gi === 2 ? bronzeMat : ringMat
      );
      groove.position.y = gy;
      this.pistonGroup.add(groove);
    }

    const skirtCut = new THREE.Mesh(new THREE.BoxGeometry(r * 1.15, 0.25, r * 0.42), castAlumMat);
    skirtCut.position.set(0, -0.09, r * 0.72);
    const pinOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, r * 1.98, 18), steelMat);
    pinOuter.rotation.x = Math.PI / 2;
    pinOuter.position.set(0, -0.05, 0);
    const pinHole = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, r * 2.02, 16), darkCavityMat);
    pinHole.rotation.x = Math.PI / 2;
    pinHole.position.set(0, -0.05, 0);
    this.pistonGroup.add(skirtCut, pinOuter, pinHole);

    if (config.pistonDesign === 'dome_billet') {
      const dome = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.9, 0.065, 24), pistonMat);
      dome.position.y = 0.255;
      this.pistonGroup.add(dome);
    }
    this.group.add(this.pistonGroup);

    const rodBeam = new THREE.Mesh(new THREE.BoxGeometry(0.19, this.rodLength, 0.14), forgedRodMat);
    rodBeam.position.y = this.rodLength * 0.5;
    const rodWeb = new THREE.Mesh(new THREE.BoxGeometry(0.075, this.rodLength * 0.64, 0.16), darkCavityMat);
    rodWeb.position.y = this.rodLength * 0.5;
    const bigEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.18, 22), forgedRodMat);
    bigEnd.rotation.x = Math.PI / 2;
    const bigEndBearing = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.2, 20), bronzeMat);
    bigEndBearing.rotation.x = Math.PI / 2;
    const bigEndHole = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.22, 18), crankMat);
    bigEndHole.rotation.x = Math.PI / 2;
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.14), forgedRodMat);
      ear.position.set(sx * 0.23, 0, 0);
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.34, 6), steelMat);
      bolt.position.set(sx * 0.23, 0, 0);
      this.rodGroup.add(ear, bolt);
    }
    const smallEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 18), forgedRodMat);
    smallEnd.rotation.x = Math.PI / 2;
    smallEnd.position.y = this.rodLength;
    this.rodGroup.add(rodBeam, rodWeb, bigEnd, bigEndBearing, bigEndHole, smallEnd);
    this.group.add(this.rodGroup);

    // ---- 8. Circular Crank Counterweight Drum inside Dark Crankcase ----
    this.crankPivot.position.set(0, this.crankCenterY, -0.18);
    const crankShape = new THREE.Shape();
    const cwR = this.strokeHalf + 0.34;
    crankShape.absarc(0, 0, cwR, 0, Math.PI * 2, false);
    const cwHole = new THREE.Path();
    cwHole.absarc(-cwR * 0.56, 0, 0.085, 0, Math.PI * 2, true);
    crankShape.holes.push(cwHole);
    const cwGeo = new THREE.ExtrudeGeometry(crankShape, {
      depth: 0.2,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    cwGeo.translate(0, 0, -0.1);
    const cwDisc = new THREE.Mesh(cwGeo, crankMat);
    const cheek = new THREE.Mesh(
      new THREE.CylinderGeometry(cwR * 0.92, cwR * 0.92, 0.24, 24, 1, false, Math.PI, Math.PI),
      forgedRodMat
    );
    cheek.rotation.x = Math.PI / 2;
    cheek.position.set(0, 0, 0.02);
    const crankPin = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.38, 18), steelMat);
    crankPin.rotation.x = Math.PI / 2;
    crankPin.position.set(0, this.strokeHalf, 0.18);
    this.crankPivot.add(cwDisc, cheek, crankPin);
    this.group.add(this.crankPivot);
  }

  public update(crankAngleRad: number, throttle: number, activeCombustion: boolean, dt: number, oilMoving: boolean) {
    this.crankPivot.rotation.z = -crankAngleRad;

    const pinX = Math.sin(crankAngleRad) * this.strokeHalf;
    const pinY = this.crankCenterY + Math.cos(crankAngleRad) * this.strokeHalf;

    const horiz = -pinX;
    const vert = Math.sqrt(Math.max(0.01, this.rodLength * this.rodLength - horiz * horiz));
    const wristY = pinY + vert;
    const crownY = wristY + 0.23;

    this.pistonGroup.position.set(0, wristY + 0.05, 0);
    this.rodGroup.position.set(pinX, pinY, 0.0);
    this.rodGroup.rotation.z = Math.atan2(pinX, vert);

    const cycleDeg = ((crankAngleRad * 180) / Math.PI) % 720;
    const normDeg = cycleDeg < 0 ? cycleDeg + 720 : cycleDeg;
    const stroke = calcStrokeVisualState(normDeg, this.activeFuelType, activeCombustion ? throttle : 0);

    const inLift = stroke.intakeValveLift * 0.22;
    const exLift = stroke.exhaustValveLift * 0.22;
    this.intakeValveStem.position.y = -inLift;
    this.intakeSpringMesh.scale.y = Math.max(0.55, 1 - inLift / this.springBaseHeight);
    this.exhaustValveStem.position.y = -exLift;
    this.exhaustSpringMesh.scale.y = Math.max(0.55, 1 - exLift / this.springBaseHeight);

    const chamberTopY = this.deckY + 0.22;
    const chamberH = Math.max(0.14, chamberTopY - crownY);
    this.chamberTintMesh.scale.y = chamberH;
    this.chamberTintMesh.position.set(0, crownY + chamberH * 0.5, 0.02);

    if (oilMoving) {
      this.textures.oilFlowMap.offset.x -= 0.9 * dt;
    }
    for (const om of this.oilJacketMeshes) {
      om.visible = true;
    }

    if (this.activeFuelType === 'petrol') {
      const spk = activeCombustion ? stroke.sparkIntensity : 0;
      if (this.sparkArcMat) this.sparkArcMat.opacity = spk;
      if (this.sparkGlowMat) this.sparkGlowMat.opacity = spk * 0.95;
      this.sparkGroup.visible = spk > 0.05;
    } else {
      const dSpray = activeCombustion ? stroke.fuelSprayIntensity : 0;
      this.dieselSprayGroup.visible = dSpray > 0.04;
      for (const m of this.dieselSprayMats) m.opacity = dSpray * 0.88;
    }

    if (!activeCombustion) {
      this.chamberTintMat.opacity = 0;
      this.chamberLight.intensity = 0;
      this.crownLight.intensity = 0;
      this.intakeMistMat.opacity = 0;
      this.exhaustMistMat.opacity = 0;
      this.flameGroup.visible = false;
      return;
    }

    const comb = stroke.combustionIntensity;
    if (stroke.phase === 'intake') {
      this.chamberTintMat.color.set(this.activeFuelType === 'diesel' ? '#38bdf8' : '#22c55e');
      this.chamberTintMat.opacity = stroke.intakeAmount * 0.26;
      this.intakeMistMat.opacity = stroke.intakeAmount * 0.72;
      this.exhaustMistMat.opacity = 0;
    } else if (stroke.phase === 'compression') {
      if (this.activeFuelType === 'diesel') {
        const heatColor = new THREE.Color('#38bdf8').lerp(new THREE.Color('#ff8c1a'), stroke.compressionAmount);
        this.chamberTintMat.color.copy(heatColor);
        this.chamberTintMat.opacity = 0.2 + stroke.compressionAmount * 0.44;
      } else {
        this.chamberTintMat.color.set('#4ade80');
        this.chamberTintMat.opacity = 0.14 + stroke.compressionAmount * 0.24;
      }
      this.intakeMistMat.opacity = 0;
      this.exhaustMistMat.opacity = 0;
    } else if (stroke.phase === 'power') {
      this.chamberTintMat.color.set('#ff8811');
      this.chamberTintMat.opacity = Math.max(0.2, comb * 0.56);
      this.intakeMistMat.opacity = 0;
      this.exhaustMistMat.opacity = 0;
    } else {
      this.chamberTintMat.color.set('#94a3b8');
      this.chamberTintMat.opacity = stroke.exhaustIntensity * 0.22;
      this.intakeMistMat.opacity = 0;
      this.exhaustMistMat.opacity = stroke.exhaustIntensity * 0.52;
    }

    const flicker = 0.9 + Math.sin(performance.now() * 0.045) * 0.1;
    const powerFloor = stroke.phase === 'power' ? Math.max(0.68, comb) : comb;
    const fireLevel = Math.max(powerFloor, stroke.sparkIntensity * 0.75);
    this.flameGroup.visible = fireLevel > 0.05;
    this.chamberLight.intensity = fireLevel * (12.0 + throttle * 6.5) * flicker;
    this.chamberLight.position.y = Math.min(this.deckY + 0.04, crownY + chamberH * 0.72);
    this.crownLight.intensity = fireLevel * (8.5 + throttle * 4.5) * flicker;
    this.crownLight.position.y = crownY + Math.min(0.22, chamberH * 0.28);

    const jetHeight = Math.max(0.36, chamberH * 0.98);
    for (let i = 0; i < this.flameJetSprites.length; i++) {
      const jf = this.flameJetSprites[i];
      jf.mesh.position.y = chamberTopY - jetHeight * 0.5 - 0.04;
      jf.mesh.scale.set(0.8 + fireLevel * 0.58, jetHeight / 0.92, 1);
      jf.mat.opacity = Math.min(1, fireLevel * 1.25 * flicker);
    }

    const crownFlameY = crownY + Math.min(0.32, chamberH * 0.34);
    const tSec = performance.now() * 0.008;
    for (const lobe of this.flameLobes) {
      const pulse = 0.86 + Math.sin(tSec + lobe.phase * Math.PI * 2) * 0.16;
      const spread = 0.72 + (1 - Math.min(1, fireLevel)) * 0.38;
      lobe.sprite.position.set(
        lobe.baseX * spread + Math.sin(tSec * 1.7 + lobe.phase * 10) * 0.03,
        crownFlameY + lobe.baseY * Math.min(1.25, chamberH),
        0.1
      );
      const s = lobe.baseScale * (0.72 + fireLevel * 0.65) * pulse;
      lobe.sprite.scale.set(s * 1.18, s * 0.9, 1);
      lobe.mat.opacity = Math.min(1, fireLevel * 1.12 * flicker);
    }
  }
}
