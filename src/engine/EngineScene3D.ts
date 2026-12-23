import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CutawayHero } from './CutawayHero';
import { calcCylinderCycleDeg, calcStrokeVisualState, getCylinderLayoutSpecs } from './physics';
import { BLOCK_MATERIAL_META } from './presets';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import type { CameraView, EngineConfig, TransmissionConfig } from './types';

export interface LiveEngineState {
  running: boolean;
  rpm: number;
  throttle: number; // 0..1
  exhaustHeat: number; // 0..1
  boostPsi: number;
  gear: number;
  gearRatio: number;
  finalDrive: number;
  speedKmh: number;
  stressPct: number;
  blown: boolean;
  assembledStage: number; // 0..6
  explodeAmount: number; // 0..1
  titleShowcase: boolean;
  fuelPct: number; // 0..100 (GREEN)
  oilLevelPct: number; // 0..100 (RED)
  timeScale?: number; // 0.1..1.0 slow-motion inspection
  cutawayMode?: boolean; // true = photorealistic CAD cross-section cutaway view
}

interface AnimatedCylinderRig {
  index: number;
  bankAngleRad: number;
  crankThrowRad: number;
  firingAngleDeg: number;
  crankPinLocal: THREE.Vector3;
  zPos: number;
  pistonGroup: THREE.Group;
  rodGroup: THREE.Group;
  chamberGasMesh: THREE.Mesh;
  chamberGasMat: THREE.MeshBasicMaterial;
  flashMesh: THREE.Mesh;
  flashMat: THREE.MeshBasicMaterial;
  flameSprite?: THREE.Sprite;
  flameSpriteMat?: THREE.SpriteMaterial;
  intakeSprayMesh: THREE.Mesh;
  intakeSprayMat: THREE.MeshBasicMaterial;
  sparkArcGroup?: THREE.Group;
  sparkGlowSprite?: THREE.Sprite;
  dieselSprayGroup?: THREE.Group;
  dieselSprayMats?: THREE.MeshBasicMaterial[];
  intakeValve?: THREE.Mesh;
  exhaustValve?: THREE.Mesh;
}

interface OilJetStream {
  mesh: THREE.Mesh;
  mat: THREE.MeshPhysicalMaterial;
  phase: number;
}

interface StageContainer {
  group: THREE.Group;
  assembledOffset: THREE.Vector3;
  explodedOffset: THREE.Vector3;
  hiddenOffset: THREE.Vector3;
  currentOffset: THREE.Vector3;
  currentOpacity: number;
}

interface CameraPreset {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

const CAMERA_PRESETS: Record<CameraView, CameraPreset> = {
  hero: { pos: new THREE.Vector3(6.45, 3.2, 7.35), target: new THREE.Vector3(0.05, 0.85, -0.35) },
  front: { pos: new THREE.Vector3(0, 2.15, 8.2), target: new THREE.Vector3(0, 0.9, 0) },
  side: { pos: new THREE.Vector3(8.8, 2.05, 0.05), target: new THREE.Vector3(0, 0.85, -0.35) },
  top: { pos: new THREE.Vector3(0.2, 9.2, 3.2), target: new THREE.Vector3(0, 0.85, -0.15) },
  transmission: { pos: new THREE.Vector3(6.3, 2.9, -7.2), target: new THREE.Vector3(0, 0.88, -0.85) },
  combustion: { pos: new THREE.Vector3(4.35, 2.85, 5.15), target: new THREE.Vector3(0.05, 1.52, 0.05) },
  cutaway: { pos: new THREE.Vector3(0.72, 1.48, 10.25), target: new THREE.Vector3(0, 1.24, 0) },
};

// Scratch math objects to avoid per-frame GC allocation
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _tempVec = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2') || probe.getContext('webgl');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) ?? '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class EngineScene3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private textures: ProceduralTextureSet;
  private isSoftwareGl: boolean;
  private resizeObserver: ResizeObserver;

  private engineRoot = new THREE.Group();
  private standGroup = new THREE.Group();
  private bayGroup = new THREE.Group();
  private crankGroup = new THREE.Group();
  private flywheelMesh: THREE.Object3D | null = null;
  private outputShaftMesh: THREE.Object3D | null = null;
  private pulleyMeshes: THREE.Object3D[] = [];
  private camMeshes: THREE.Object3D[] = [];
  private turboSpinners: THREE.Object3D[] = [];
  private exhaustMaterials: THREE.MeshStandardMaterial[] = [];
  private oilFluidMesh: THREE.Mesh | null = null;
  private oilFluidMat: THREE.MeshStandardMaterial | null = null;
  private oilLineMat: THREE.MeshStandardMaterial | null = null;
  private fuelLineMat: THREE.MeshStandardMaterial | null = null;
  private fuelFluidMesh: THREE.Mesh | null = null;
  private cylinderRigs: AnimatedCylinderRig[] = [];
  private stages: StageContainer[] = [];

  // Continuous pressurized liquid stream meshes (RED oil cooling + GREEN fuel flow — zero floating beads)
  private oilStreamMeshes: THREE.Mesh[] = [];
  private fuelStreamMeshes: THREE.Mesh[] = [];
  private oilJetStreams: OilJetStream[] = [];

  // Particle smoke pool for blown engine & subtle running exhaust haze
  private smokePool: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number; maxLife: number; isExhaust: boolean }[] = [];
  private smokeSpawnTimer = 0;
  private exhaustSpawnTimer = 0;
  private exhaustTipPos = new THREE.Vector3(0.8, 1.4, -1.6);

  // Dynamic state
  private crankAngleRad = 0;
  private lastTimeMs = 0;
  private frameId = 0;
  private disposed = false;
  private strokeScaled = 0.28;
  private rodLengthScaled = 0.72;
  private pistonHeightScaled = 0.2;
  private headBaseDistScaled = 1.25;
  private crankCenterY = 1.18;
  private activeConfig: EngineConfig;
  private activeTrans: TransmissionConfig;
  private liveState: LiveEngineState;

  // Camera transition state
  private cameraTransitionActive = false;
  private targetCameraPreset: CameraPreset = CAMERA_PRESETS.hero;
  private heroDistScale = 1.0;
  private titleOrbitAngle = 0;
  private cutawayHero!: CutawayHero;
  private engineCombustionLight!: THREE.PointLight;
  private bayBgColor = new THREE.Color('#181c22');
  private cutawayBgColor = new THREE.Color('#3b3f45');
  private wasCutaway = false;

  private onContextLost?: () => void;

  constructor(
    container: HTMLElement,
    initialConfig: EngineConfig,
    initialTrans: TransmissionConfig,
    initialState: LiveEngineState,
    onContextLost?: () => void
  ) {
    this.container = container;
    this.activeConfig = initialConfig;
    this.activeTrans = initialTrans;
    this.liveState = initialState;
    this.onContextLost = onContextLost;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 240);
    this.renderer.setSize(w, h);
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute('data-testid', 'engine-canvas');

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#10141a');
    this.scene.fog = new THREE.FogExp2('#10141a', 0.022);

    // Mandatory studio environment map for crisp metallic reflections on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 120);
    this.camera.position.copy(CAMERA_PRESETS.hero.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(CAMERA_PRESETS.hero.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 0.85;
    this.controls.maxDistance = 24.0;
    this.controls.zoomSpeed = 1.25;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.addEventListener('start', () => {
      this.cameraTransitionActive = false;
    });
    this.controls.update();

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.setupLightingAndBay();
    this.buildSmokePool();

    this.scene.add(this.standGroup);
    this.scene.add(this.engineRoot);

    this.cutawayHero = new CutawayHero(this.textures);
    this.cutawayHero.group.visible = false;
    this.scene.add(this.cutawayHero.group);

    this.engineCombustionLight = new THREE.PointLight('#ff8c1a', 0, 4.5, 1.6);
    this.engineCombustionLight.position.set(0, 1.9, 0.6);
    this.scene.add(this.engineCombustionLight);

    this.buildEngine(initialConfig, initialTrans);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastTimeMs = performance.now();
    this.scheduleNextTick();
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.onContextLost?.();
  };

  private handleResize() {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 320);
    const h = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private setupLightingAndBay() {
    // High-contrast motorsport studio / dyno bay lighting rig
    const hemi = new THREE.HemisphereLight('#9fbfe6', '#16120e', 0.56);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff2de', 2.75);
    keyLight.position.set(5.5, 8.5, 6.2);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -5;
      keyLight.shadow.camera.right = 5;
      keyLight.shadow.camera.top = 5;
      keyLight.shadow.camera.bottom = -5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#6e9ae0', 0.62);
    fillLight.position.set(-6, 4, -2);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#ffbe70', 1.65);
    rimLight.position.set(-2, 4.5, -6.5);
    this.scene.add(rimLight);

    // Dyno cell concrete floor sitting at y = 0
    const floorGeo = new THREE.PlaneGeometry(80, 80);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.floorAlbedo,
      roughnessMap: this.textures.floorRoughness,
      roughness: 0.85,
      metalness: 0.12,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    this.bayGroup.add(floor);

    // Subtle dyno pit raised circular steel plinth
    const plinthGeo = new THREE.CylinderGeometry(3.2, 3.35, 0.06, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: '#1f252e',
      roughness: 0.55,
      metalness: 0.65,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.set(0, 0.03, -0.15);
    plinth.receiveShadow = true;
    this.bayGroup.add(plinth);

    // Plinth chamfer brass trim ring
    const ringGeo = new THREE.TorusGeometry(3.2, 0.022, 10, 64);
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#b45309',
      roughness: 0.35,
      metalness: 0.85,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.062, -0.15);
    this.bayGroup.add(ring);

    // Soft radial contact shadow disc directly under the engine stand
    const shadowGeo = new THREE.PlaneGeometry(5.6, 5.6);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
    });
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.set(0, 0.064, -0.15);
    this.bayGroup.add(shadowDisc);
    this.scene.add(this.bayGroup);
  }

  private buildSmokePool() {
    const geo = new THREE.IcosahedronGeometry(0.14, 1);
    for (let i = 0; i < 32; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#9ca3af',
        roughness: 1,
        metalness: 0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.smokePool.push({
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1.5,
        isExhaust: false,
      });
    }
  }

  private clearGroup(group: THREE.Group) {
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m?.dispose());
      }
    });
    group.clear();
  }

  private buildStand(lengthZ: number) {
    this.clearGroup(this.standGroup);
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#232933',
      roughness: 0.58,
      metalness: 0.72,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      color: '#d97706',
      roughness: 0.42,
      metalness: 0.25,
    });

    const halfZ = Math.max(1.15, lengthZ * 0.55);
    const railX = 0.86;
    const baseY = 0.14;

    // Two longitudinal steel base rails
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, halfZ * 2 + 0.5), steelMat);
      rail.position.set(sx * railX, baseY, -0.15);
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.standGroup.add(rail);

      // Feet pads sitting flush on plinth (y = 0.06)
      for (const sz of [-1, 1]) {
        const foot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.24), hazardMat);
        foot.position.set(sx * railX, 0.08, -0.15 + sz * halfZ);
        this.standGroup.add(foot);
      }
    }

    // Upright engine mount arms angled toward block rails
    const mountTopY = this.crankCenterY > 1.55 ? this.crankCenterY - 0.14 : 0.94;
    const armLen = Math.max(0.9, mountTopY - baseY + 0.05);
    const armZOff = this.crankCenterY > 1.55 ? -halfZ * 0.58 : 0;
    for (const sx of [-1, 1]) {
      const zFracs = this.crankCenterY > 1.55 ? [-0.25] : [-0.55, 0.55];
      for (const zFrac of zFracs) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, armLen, 0.09), steelMat);
        arm.position.set(sx * 0.69, baseY + armLen * 0.5, zFrac * halfZ + armZOff);
        arm.rotation.z = sx * 0.22;
        arm.castShadow = true;
        this.standGroup.add(arm);

        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.08, 12), hazardMat);
        pad.rotation.z = Math.PI / 2;
        pad.position.set(sx * 0.52, mountTopY, zFrac * halfZ + armZOff);
        this.standGroup.add(pad);
      }
    }

    // Crossbeams connecting rails
    for (const zPos of [-halfZ - 0.1, halfZ - 0.2]) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(railX * 2, 0.09, 0.11), steelMat);
      cross.position.set(0, baseY, zPos);
      this.standGroup.add(cross);
    }
  }

  public updateConfig(config: EngineConfig, trans: TransmissionConfig) {
    this.activeConfig = config;
    this.activeTrans = trans;
    this.buildEngine(config, trans);
  }

  public updateLiveState(state: LiveEngineState) {
    this.liveState = state;
  }

  public setCameraPreset(view: CameraView) {
    const base = CAMERA_PRESETS[view];
    if (view === 'combustion') {
      this.targetCameraPreset = { pos: base.pos.clone(), target: base.target.clone() };
    } else {
      const offset = base.pos.clone().sub(base.target).multiplyScalar(this.heroDistScale);
      this.targetCameraPreset = { pos: base.target.clone().add(offset), target: base.target.clone() };
    }
    this.cameraTransitionActive = true;
  }

  public zoomBy(scaleFactor: number) {
    this.cameraTransitionActive = false;
    _tempVec.copy(this.camera.position).sub(this.controls.target);
    const currentDist = Math.max(0.01, _tempVec.length());
    const nextDist = THREE.MathUtils.clamp(
      currentDist * scaleFactor,
      this.controls.minDistance,
      this.controls.maxDistance
    );
    _tempVec.setLength(nextDist);
    this.camera.position.copy(this.controls.target).add(_tempVec);
    this.controls.update();
  }

  public buildEngine(config: EngineConfig, trans: TransmissionConfig) {
    this.clearGroup(this.engineRoot);
    this.cylinderRigs = [];
    this.pulleyMeshes = [];
    this.camMeshes = [];
    this.turboSpinners = [];
    this.exhaustMaterials = [];
    this.oilFluidMesh = null;
    this.oilFluidMat = null;
    this.oilLineMat = null;
    this.fuelLineMat = null;
    this.fuelFluidMesh = null;
    this.oilStreamMeshes = [];
    this.fuelStreamMeshes = [];
    this.oilJetStreams = [];
    this.stages = [];
    this.flywheelMesh = null;
    this.outputShaftMesh = null;

    const specs = getCylinderLayoutSpecs(config);
    const blockMeta = BLOCK_MATERIAL_META[config.blockMaterial];
    const isDiesel = config.fuelType === 'diesel';

    const isRadial = config.layout === 'radial';
    const isW = config.layout === 'w';
    const isVr = config.layout === 'vr';

    // Normalized 3D scale factors from real millimeter specs
    const boreScale = (config.boreMm / 86) * (isRadial ? 0.23 : 0.27); // cylinder radius in world units
    const strokeHalf = (config.strokeMm / 86) * (isRadial ? 0.18 : 0.21); // crank throw radius
    this.strokeScaled = strokeHalf;
    const rodLength = Math.max(strokeHalf * 2.55, isRadial ? 0.48 : 0.54);
    this.rodLengthScaled = rodLength;
    const pistonHeight = boreScale * 0.72;
    this.pistonHeightScaled = pistonHeight;
    const cylSpacing = isRadial
      ? Math.max(boreScale * 2.35, 0.58)
      : isVr
      ? Math.max(boreScale * 1.95, 0.46)
      : Math.max(boreScale * 2.55, 0.62);
    const pairs = isRadial
      ? config.cylinders > 9
        ? 2
        : 1
      : isW
      ? Math.ceil(config.cylinders / (config.cylinders === 18 ? 3 : 4))
      : isVr
      ? Math.ceil(config.cylinders * 0.62)
      : config.layout === 'inline'
      ? config.cylinders
      : Math.ceil(config.cylinders / 2);
    const engineLength = isRadial
      ? Math.max(1.2, pairs * cylSpacing + 0.5)
      : Math.max(1.35, pairs * cylSpacing + 0.35);
    const headBaseDist = rodLength + strokeHalf + pistonHeight * 0.72 + 0.22;
    this.headBaseDistScaled = headBaseDist;

    const visualSpan = isRadial
      ? (headBaseDist + 0.95) * 1.9
      : config.layout === 'boxer'
      ? Math.max(engineLength + 1.4, (headBaseDist + 0.9) * 1.75)
      : engineLength + 1.4;
    this.heroDistScale = THREE.MathUtils.clamp(visualSpan / 4.6, 0.88, 2.35);

    this.crankCenterY = isRadial
      ? Math.max(1.88, headBaseDist + 0.62)
      : 1.08 + (config.layout === 'boxer' ? 0.08 : 0);
    this.buildStand(engineLength + 0.65);

    // Reusable high-realism PBR Materials with procedural bump/roughness maps
    const machinedSteelMat = new THREE.MeshStandardMaterial({
      color: '#d4dce6',
      roughness: 0.19,
      metalness: 0.95,
      bumpMap: this.textures.brushedMetalBump,
      bumpScale: 0.005,
    });
    const radialSteelMat = new THREE.MeshStandardMaterial({
      color: '#c8d1dc',
      roughness: 0.24,
      metalness: 0.92,
      bumpMap: this.textures.radialMachinedBump,
      bumpScale: 0.008,
    });
    const forgedCrankMat = new THREE.MeshStandardMaterial({
      color: '#6b7380',
      roughness: 0.42,
      metalness: 0.86,
      bumpMap: this.textures.castMetalBump,
      bumpScale: 0.006,
    });
    const bronzeBearingMat = new THREE.MeshStandardMaterial({
      color: '#c9883e',
      roughness: 0.3,
      metalness: 0.88,
    });
    const copperGasketMat = new THREE.MeshStandardMaterial({
      color: '#c46b3b',
      roughness: 0.28,
      metalness: 0.9,
    });
    const porcelainMat = new THREE.MeshPhysicalMaterial({
      color: '#f1f5f9',
      roughness: 0.16,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
    });
    const pistonCrownColor =
      config.pistonDesign === 'ceramic_race'
        ? '#d4a359'
        : config.pistonDesign === 'dome_billet'
        ? '#e5eaf0'
        : config.pistonDesign === 'dish_forged'
        ? '#b8c0c9'
        : '#9aa2ab';
    const pistonMat = new THREE.MeshStandardMaterial({
      color: pistonCrownColor,
      roughness: config.pistonDesign === 'ceramic_race' ? 0.44 : 0.2,
      metalness: config.pistonDesign === 'ceramic_race' ? 0.48 : 0.93,
      bumpMap: this.textures.brushedMetalBump,
      bumpScale: 0.006,
    });
    const blockMat = new THREE.MeshStandardMaterial({
      color: config.blockColor || blockMeta.color,
      roughness: Math.min(0.85, blockMeta.roughness + 0.06),
      metalness: blockMeta.metalness,
      bumpMap: this.textures.castMetalBump,
      bumpScale: 0.012,
    });
    const sleeveGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#e0f2fe',
      map: this.textures.honedBoreMap,
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.19,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: '#9aa5b4',
      roughness: 0.34,
      metalness: 0.84,
      bumpMap: this.textures.castMetalBump,
      bumpScale: 0.008,
    });
    const vcBaseColor = new THREE.Color(config.valveCoverColor).multiplyScalar(0.84);
    const valveCoverMat = new THREE.MeshPhysicalMaterial({
      color: vcBaseColor,
      roughness: 0.42,
      metalness: 0.34,
      clearcoat: 0.45,
      clearcoatRoughness: 0.32,
      bumpMap: this.textures.wrinkleBump,
      bumpScale: 0.016,
    });
    const intakeMat = new THREE.MeshStandardMaterial({
      color: '#282e37',
      roughness: 0.46,
      metalness: 0.72,
      bumpMap: this.textures.castMetalBump,
      bumpScale: 0.007,
    });
    const exhaustMat = new THREE.MeshStandardMaterial({
      color: '#d4c9be',
      map: this.textures.heatTintMap,
      roughness: 0.32,
      metalness: 0.9,
      emissive: '#ff3800',
      emissiveIntensity: 0,
    });
    this.exhaustMaterials.push(exhaustMat);

    // Build 6 logical assembly stages for Build-from-Scratch & Explode View
    const makeStage = (
      assembledOffset: THREE.Vector3,
      explodedOffset: THREE.Vector3,
      hiddenOffset: THREE.Vector3
    ): StageContainer => {
      const group = new THREE.Group();
      this.engineRoot.add(group);
      const sc: StageContainer = {
        group,
        assembledOffset,
        explodedOffset,
        hiddenOffset,
        currentOffset: assembledOffset.clone(),
        currentOpacity: 1,
      };
      this.stages.push(sc);
      return sc;
    };

    const s1Crank = makeStage(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.35, 0), new THREE.Vector3(0, -2.5, 0));
    const s2Pistons = makeStage(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(0, 2.8, 0));
    const s3Block = makeStage(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 2.8, 0));
    const s4Head = makeStage(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.85, 0), new THREE.Vector3(0, 3.6, 0));
    const s5Induction = makeStage(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1.35, 0), new THREE.Vector3(0, 4.2, 0));
    const s6Trans = makeStage(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1.15), new THREE.Vector3(0, 0, -4.0));

    // ---- STAGE 1: Crankshaft, Main Journals, Counterweights & Front Pulley ----
    this.crankGroup = new THREE.Group();
    this.crankGroup.position.set(0, this.crankCenterY, 0);
    s1Crank.group.add(this.crankGroup);

    const crankShaftAxisLen = engineLength + 0.38;
    const mainShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.115, crankShaftAxisLen, 20),
      forgedCrankMat
    );
    mainShaft.rotation.x = Math.PI / 2;
    this.crankGroup.add(mainShaft);

    // Front harmonic damper pulley
    const pulley = new THREE.Group();
    pulley.position.set(0, 0, crankShaftAxisLen * 0.5 + 0.08);
    const pulleyDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.11, 28), intakeMat);
    pulleyDisc.rotation.x = Math.PI / 2;
    const pulleyHub = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.135, 16), machinedSteelMat);
    pulleyHub.rotation.x = Math.PI / 2;
    pulley.add(pulleyDisc, pulleyHub);
    for (let b = 0; b < 6; b++) {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.15, 6), bronzeBearingMat);
      bolt.rotation.x = Math.PI / 2;
      const a = (b / 6) * Math.PI * 2;
      bolt.position.set(Math.cos(a) * 0.21, Math.sin(a) * 0.21, 0);
      pulley.add(bolt);
    }
    this.crankGroup.add(pulley);
    this.pulleyMeshes.push(pulley);

    // Crank counterweights & rod pins for each cylinder
    const cwShape = new THREE.Shape();
    cwShape.absarc(0, 0, strokeHalf + 0.14, 0, Math.PI, false);
    cwShape.lineTo(-0.11, -strokeHalf * 0.9);
    cwShape.lineTo(0.11, -strokeHalf * 0.9);
    cwShape.closePath();
    const cwGeo = new THREE.ExtrudeGeometry(cwShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelSize: 0.012,
      bevelThickness: 0.012,
      bevelSegments: 2,
    });
    cwGeo.center();

    for (const spec of specs) {
      const zPos = spec.zOffsetIndex * cylSpacing;
      const throwX = Math.sin(spec.crankThrowRad) * strokeHalf;
      const throwY = Math.cos(spec.crankThrowRad) * strokeHalf;

      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.18, 14), machinedSteelMat);
      pin.rotation.x = Math.PI / 2;
      pin.position.set(throwX, throwY, zPos);
      this.crankGroup.add(pin);

      // Pair of counterweights flanking each rod pin (skip duplicate CW per radial spoke)
      if (!isRadial || spec.index === 0 || (config.cylinders > 9 && spec.index === Math.ceil(config.cylinders / 2))) {
        for (const dz of [-0.115, 0.115]) {
          const cw = new THREE.Mesh(cwGeo, forgedCrankMat);
          cw.position.set(0, 0, zPos + dz);
          cw.rotation.z = -spec.crankThrowRad + Math.PI;
          this.crankGroup.add(cw);
        }
      }

      // ---- STAGE 2: Piston & Articulating Connecting Rod ----
      const bankGroup = new THREE.Group();
      bankGroup.position.set(0, this.crankCenterY, zPos);
      bankGroup.rotation.z = -spec.bankAngleRad; // pivot cylinder bank cleanly
      s2Pistons.group.add(bankGroup);

      const rodGroup = new THREE.Group();
      const rodShank = new THREE.Mesh(new THREE.BoxGeometry(0.068, rodLength, 0.082), machinedSteelMat);
      rodShank.position.set(0, rodLength * 0.5, 0);
      const rodBigEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.11, 16), bronzeBearingMat);
      rodBigEnd.rotation.x = Math.PI / 2;
      const rodSmallEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.12, 14), machinedSteelMat);
      rodSmallEnd.rotation.x = Math.PI / 2;
      rodSmallEnd.position.set(0, rodLength, 0);
      rodGroup.add(rodShank, rodBigEnd, rodSmallEnd);
      bankGroup.add(rodGroup);

      // Detailed multi-part Piston
      const pistonGroup = new THREE.Group();
      const skirt = new THREE.Mesh(
        new THREE.CylinderGeometry(boreScale * 0.94, boreScale * 0.92, pistonHeight, 24),
        pistonMat
      );
      pistonGroup.add(skirt);

      // Compression rings
      for (const rY of [pistonHeight * 0.34, pistonHeight * 0.21]) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(boreScale * 0.945, 0.014, 8, 28),
          bronzeBearingMat
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = rY;
        pistonGroup.add(ring);
      }

      // Wrist pin visible through side skirt
      const wristPin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.048, 0.048, boreScale * 1.92, 12),
        forgedCrankMat
      );
      wristPin.rotation.z = Math.PI / 2;
      wristPin.position.y = -pistonHeight * 0.12;
      pistonGroup.add(wristPin);

      // Visual piston crown design variation!
      if (config.pistonDesign === 'dome_billet') {
        const dome = new THREE.Mesh(
          new THREE.SphereGeometry(boreScale * 0.86, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.34),
          pistonMat
        );
        dome.scale.set(1, 0.38, 1);
        dome.position.y = pistonHeight * 0.42;
        pistonGroup.add(dome);
      } else if (config.pistonDesign === 'dish_forged') {
        const rim = new THREE.Mesh(
          new THREE.TorusGeometry(boreScale * 0.81, boreScale * 0.13, 10, 24),
          pistonMat
        );
        rim.rotation.x = Math.PI / 2;
        rim.position.y = pistonHeight * 0.5;
        pistonGroup.add(rim);
      } else if (config.pistonDesign === 'ceramic_race') {
        const plate = new THREE.Mesh(
          new THREE.CylinderGeometry(boreScale * 0.88, boreScale * 0.9, 0.036, 20),
          new THREE.MeshStandardMaterial({ color: '#d4a359', roughness: 0.38, metalness: 0.52 })
        );
        plate.position.y = pistonHeight * 0.51;
        pistonGroup.add(plate);
      }

      bankGroup.add(pistonGroup);

      // ---- STAGE 3: Cutaway Honed Cylinder Sleeve, Head Gasket Ring & Dynamic Combustion Chamber ----
      const sleeveBankGroup = new THREE.Group();
      sleeveBankGroup.position.set(0, this.crankCenterY, zPos);
      sleeveBankGroup.rotation.z = -spec.bankAngleRad;
      s3Block.group.add(sleeveBankGroup);

      const sleeveBottom = rodLength - strokeHalf * 0.55;
      const sleeveTop = headBaseDist;
      const sleeveH = sleeveTop - sleeveBottom;
      const sleeveMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(boreScale * 1.03, boreScale * 1.03, sleeveH, 28, 1, true),
        sleeveGlassMat
      );
      sleeveMesh.position.y = sleeveBottom + sleeveH * 0.5;
      sleeveMesh.renderOrder = 3;
      sleeveBankGroup.add(sleeveMesh);

      // Machined lower cylinder deck lip & copper head gasket ring for cutaway authenticity
      const deckLip = new THREE.Mesh(
        new THREE.TorusGeometry(boreScale * 1.04, 0.02, 8, 28),
        forgedCrankMat
      );
      deckLip.rotation.x = Math.PI / 2;
      deckLip.position.y = sleeveBottom;
      sleeveBankGroup.add(deckLip);

      const copperRing = new THREE.Mesh(
        new THREE.TorusGeometry(boreScale * 1.03, 0.016, 8, 28),
        copperGasketMat
      );
      copperRing.rotation.x = Math.PI / 2;
      copperRing.position.y = headBaseDist - 0.01;
      sleeveBankGroup.add(copperRing);

      // Dynamic 4-stroke cylinder gas volume (scales between piston crown and head ceiling!)
      const chamberGasMat = new THREE.MeshBasicMaterial({
        color: '#22c55e',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const chamberGasMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(boreScale * 0.89, boreScale * 0.89, 1.0, 22),
        chamberGasMat
      );
      chamberGasMesh.position.y = headBaseDist - 0.25;
      chamberGasMesh.renderOrder = 2;
      sleeveBankGroup.add(chamberGasMesh);

      // Bright turbulent combustion flame core + fireball plume sprite right below spark plug / injector tip
      const flashMat = new THREE.MeshBasicMaterial({
        map: this.textures.flameJetMap,
        color: '#fff6d6',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const flashMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(boreScale * 0.72, boreScale * 0.36, 0.28, 18, 1, true),
        flashMat
      );
      flashMesh.position.y = headBaseDist - 0.16;
      flashMesh.renderOrder = 5;
      sleeveBankGroup.add(flashMesh);

      const flameSpriteMat = new THREE.SpriteMaterial({
        map: this.textures.flameWispMap,
        color: '#ffefad',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const flameSprite = new THREE.Sprite(flameSpriteMat);
      flameSprite.position.set(0, headBaseDist - 0.24, 0.03);
      flameSprite.scale.set(boreScale * 1.48, boreScale * 1.15, 1);
      flameSprite.renderOrder = 6;
      sleeveBankGroup.add(flameSprite);

      // Intake spray cone (GREEN air-fuel mist for Petrol, COOL BLUE air stream for Diesel)
      const intakeSprayMat = new THREE.MeshBasicMaterial({
        color: isDiesel ? '#38bdf8' : '#4ade80',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const intakeSprayMesh = new THREE.Mesh(
        new THREE.ConeGeometry(boreScale * 0.42, 0.34, 14, 1, true),
        intakeSprayMat
      );
      intakeSprayMesh.position.set(-boreScale * 0.36, headBaseDist - 0.18, 0);
      intakeSprayMesh.rotation.z = -0.32;
      intakeSprayMesh.renderOrder = 4;
      sleeveBankGroup.add(intakeSprayMesh);

      // Under-piston RED oil cooling squirter nozzle & continuous pressurized liquid cooling jet stream
      const jetNozzle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.014, 0.022, 0.095, 8),
        copperGasketMat
      );
      jetNozzle.position.set(boreScale * 0.56, sleeveBottom - 0.12, 0.08);
      jetNozzle.rotation.z = 0.44;
      sleeveBankGroup.add(jetNozzle);

      const jetStreamMat = new THREE.MeshPhysicalMaterial({
        color: '#b91c1c',
        emissive: '#7f1d1d',
        emissiveIntensity: 0.28,
        roughness: 0.12,
        metalness: 0.08,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const jetStream = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.026, 0.28, 10, 1, true),
        jetStreamMat
      );
      jetStream.position.set(boreScale * 0.34, sleeveBottom + 0.01, 0.08);
      jetStream.rotation.z = 0.52;
      jetStream.renderOrder = 2;
      sleeveBankGroup.add(jetStream);
      this.oilJetStreams.push({
        mesh: jetStream,
        mat: jetStreamMat,
        phase: (spec.index * 0.37) % 1,
      });

      // ---- Ignition / Fuel Injection Hardware inside the Combustion Chamber ----
      let sparkArcGroup: THREE.Group | undefined;
      let sparkGlowSprite: THREE.Sprite | undefined;
      let dieselSprayGroup: THREE.Group | undefined;
      let dieselSprayMats: THREE.MeshBasicMaterial[] | undefined;

      if (!isDiesel) {
        // PETROL: Spark plug tip + electrode + crackling electric blue-white spark arc!
        const plugTipGroup = new THREE.Group();
        plugTipGroup.position.set(0, headBaseDist - 0.02, 0);
        const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.1, 10), machinedSteelMat);
        thread.position.y = 0.02;
        const centerElec = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.09, 8), bronzeBearingMat);
        centerElec.position.y = -0.055;
        const groundArm = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.075, 0.012), forgedCrankMat);
        groundArm.position.set(0.032, -0.068, 0);
        const groundFoot = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.012, 0.012), forgedCrankMat);
        groundFoot.position.set(0.014, -0.106, 0);
        plugTipGroup.add(thread, centerElec, groundArm, groundFoot);
        sleeveBankGroup.add(plugTipGroup);

        sparkArcGroup = new THREE.Group();
        sparkArcGroup.position.set(0, headBaseDist - 0.115, 0);
        const arcMat = new THREE.MeshBasicMaterial({
          color: '#e0f2fe',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const bolt1 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.055, 6), arcMat);
        bolt1.rotation.z = 0.55;
        bolt1.position.set(-0.008, 0.005, 0);
        const bolt2 = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.048, 6), arcMat);
        bolt2.rotation.z = -0.6;
        bolt2.position.set(0.01, -0.004, 0);
        sparkArcGroup.add(bolt1, bolt2);

        const glowMat = new THREE.SpriteMaterial({
          map: this.textures.softGlowSprite,
          color: '#7dd3fc',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        sparkGlowSprite = new THREE.Sprite(glowMat);
        sparkGlowSprite.scale.set(0.28, 0.28, 1);
        sparkGlowSprite.renderOrder = 6;
        sparkArcGroup.add(sparkGlowSprite);
        sleeveBankGroup.add(sparkArcGroup);
      } else {
        // DIESEL: High-pressure common-rail injector nozzle + multi-jet GREEN fuel spray cones!
        const nozzleGroup = new THREE.Group();
        nozzleGroup.position.set(0, headBaseDist - 0.01, 0);
        const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.036, 0.09, 10), copperGasketMat);
        seat.position.y = 0.025;
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.009, 0.1, 10), forgedCrankMat);
        tip.position.y = -0.045;
        nozzleGroup.add(seat, tip);
        sleeveBankGroup.add(nozzleGroup);

        dieselSprayGroup = new THREE.Group();
        dieselSprayGroup.position.set(0, headBaseDist - 0.095, 0);
        dieselSprayMats = [];
        const jetAngles = [-0.72, -0.26, 0.26, 0.72];
        for (const ang of jetAngles) {
          const sprayMat = new THREE.MeshBasicMaterial({
            color: '#4ade80',
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          dieselSprayMats.push(sprayMat);
          const jetCone = new THREE.Mesh(
            new THREE.ConeGeometry(boreScale * 0.17, boreScale * 0.92, 10, 1, true),
            sprayMat
          );
          jetCone.rotation.z = ang;
          jetCone.position.set(Math.sin(ang) * 0.08, -Math.cos(ang) * 0.09, 0);
          jetCone.renderOrder = 6;
          dieselSprayGroup.add(jetCone);
        }
        sleeveBankGroup.add(dieselSprayGroup);
      }

      this.cylinderRigs.push({
        index: spec.index,
        bankAngleRad: spec.bankAngleRad,
        crankThrowRad: spec.crankThrowRad,
        firingAngleDeg: spec.firingAngleDeg,
        crankPinLocal: new THREE.Vector3(throwX, throwY, zPos),
        zPos,
        pistonGroup,
        rodGroup,
        chamberGasMesh,
        chamberGasMat,
        flashMesh,
        flashMat,
        flameSprite,
        flameSpriteMat,
        intakeSprayMesh,
        intakeSprayMat,
        sparkArcGroup,
        sparkGlowSprite,
        dieselSprayGroup,
        dieselSprayMats,
      });
    }

    // ---- STAGE 3: Finned Cast Oil Pan Sump (or Radial Crankcase Drum), Framed Sight Window, Oil Filter & AN-Fitted Hydraulic Lines ----
    const blockWidth = isRadial
      ? boreScale * 2.4
      : isW
      ? boreScale * 3.75
      : config.layout === 'inline'
      ? boreScale * 2.55
      : boreScale * 3.15;
    if (isRadial) {
      // Machined circular radial master crankcase nose & rear drum
      const hubDrum = new THREE.Mesh(
        new THREE.CylinderGeometry(strokeHalf + 0.34, strokeHalf + 0.34, engineLength * 0.72, 28),
        blockMat
      );
      hubDrum.rotation.x = Math.PI / 2;
      hubDrum.position.set(0, this.crankCenterY, 0);
      hubDrum.castShadow = true;
      s3Block.group.add(hubDrum);
      for (const sz of [-1, 1]) {
        const ringFlange = new THREE.Mesh(
          new THREE.TorusGeometry(strokeHalf + 0.34, 0.04, 10, 28),
          machinedSteelMat
        );
        ringFlange.position.set(0, this.crankCenterY, sz * engineLength * 0.35);
        s3Block.group.add(ringFlange);
      }
    } else {
      const sumpPanShape = new THREE.BoxGeometry(blockWidth * 0.94, 0.26, engineLength * 0.96);
      const oilPan = new THREE.Mesh(sumpPanShape, intakeMat);
      oilPan.position.set(0, this.crankCenterY - 0.43, 0);
      oilPan.castShadow = true;
      s3Block.group.add(oilPan);
    }

    // Recessed framed ruby-RED Engine Oil sight-glass window & sump flange (skipped on Radial star engines)
    const oilFluidMat = new THREE.MeshStandardMaterial({
      color: '#a31515',
      emissive: '#6e0d0d',
      emissiveIntensity: 0.2,
      roughness: 0.12,
      metalness: 0.14,
      transparent: true,
      opacity: 0.94,
    });
    this.oilFluidMat = oilFluidMat;

    if (!isRadial) {
      // Machined sump flange collar with perimeter hex bolts
      const sumpFlange = new THREE.Mesh(
        new THREE.BoxGeometry(blockWidth * 1.02, 0.045, engineLength * 1.01),
        forgedCrankMat
      );
      sumpFlange.position.set(0, this.crankCenterY - 0.29, 0);
      s3Block.group.add(sumpFlange);

      const sumpBoltCount = Math.max(4, pairs + 1);
      for (let bi = 0; bi < sumpBoltCount; bi++) {
        const bz = -engineLength * 0.44 + (bi / (sumpBoltCount - 1)) * engineLength * 0.88;
        for (const sx of [-1, 1]) {
          const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.032, 6), machinedSteelMat);
          bolt.position.set(sx * blockWidth * 0.49, this.crankCenterY - 0.275, bz);
          s3Block.group.add(bolt);
        }
      }

      // Bottom cast-aluminum cooling fins under oil pan + brass drain plug
      for (let fi = -2; fi <= 2; fi++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.04, engineLength * 0.88), intakeMat);
        fin.position.set(fi * (blockWidth * 0.16), this.crankCenterY - 0.57, 0);
        s3Block.group.add(fin);
      }
      const drainPlug = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.04, 6), bronzeBearingMat);
      drainPlug.rotation.z = Math.PI / 2;
      drainPlug.position.set(blockWidth * 0.48, this.crankCenterY - 0.51, -engineLength * 0.34);
      s3Block.group.add(drainPlug);

      const oilWindowLen = engineLength * 0.68;
      for (const sx of [-1, 1]) {
        const bezel = new THREE.Mesh(
          new THREE.BoxGeometry(0.032, 0.19, oilWindowLen + 0.07),
          forgedCrankMat
        );
        bezel.position.set(sx * (blockWidth * 0.472), this.crankCenterY - 0.435, 0);
        s3Block.group.add(bezel);
      }
      const oilFluid = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.135, oilWindowLen), oilFluidMat);
      oilFluid.position.set(blockWidth * 0.476, this.crankCenterY - 0.435, 0);
      s3Block.group.add(oilFluid);
      this.oilFluidMesh = oilFluid;

      const oilFluidBack = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.135, oilWindowLen), oilFluidMat);
      oilFluidBack.position.set(-(blockWidth * 0.476), this.crankCenterY - 0.435, 0);
      s3Block.group.add(oilFluidBack);
    }

    // Helper for crisp anodized AN hex fittings at hydraulic line ports
    const addAnFitting = (parent: THREE.Group, pos: THREE.Vector3, rotZ = 0, rotX = 0, mat = bronzeBearingMat) => {
      const fit = new THREE.Group();
      fit.position.copy(pos);
      fit.rotation.set(rotX, 0, rotZ);
      const hex = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.055, 6), mat);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.04, 12), machinedSteelMat);
      collar.position.y = 0.04;
      fit.add(hex, collar);
      parent.add(fit);
    };

    // Continuous pressurized ruby-RED Engine Oil liquid material (zero floating beads!)
    const oilLineMat = new THREE.MeshStandardMaterial({
      color: '#dc2626',
      map: this.textures.oilFlowMap,
      emissive: '#7f1d1d',
      emissiveIntensity: 0.22,
      roughness: 0.16,
      metalness: 0.15,
    });
    this.oilLineMat = oilLineMat;

    // Spin-on oil filter canister with machined sandwich adapter plate & grip flutes
    if (!isRadial) {
      const oilFilter = new THREE.Group();
      oilFilter.position.set(blockWidth * 0.54, this.crankCenterY - 0.24, engineLength * 0.36);
      const sandwich = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.055, 18), machinedSteelMat);
      sandwich.rotation.z = Math.PI / 2;
      sandwich.position.x = -0.11;
      const filterBody = new THREE.Mesh(new THREE.CylinderGeometry(0.108, 0.108, 0.24, 18), intakeMat);
      filterBody.rotation.z = Math.PI / 2;
      filterBody.position.x = 0.03;
      const filterBand = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.05, 18), oilFluidMat);
      filterBand.rotation.z = Math.PI / 2;
      filterBand.position.x = 0.05;
      const filterEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.108, 0.03, 12), intakeMat);
      filterEnd.rotation.z = Math.PI / 2;
      filterEnd.position.x = 0.16;
      oilFilter.add(sandwich, filterBody, filterBand, filterEnd);
      s3Block.group.add(oilFilter);
    }

    const braidedCollarMat = new THREE.MeshStandardMaterial({
      color: '#9aa3b0',
      roughness: 0.38,
      metalness: 0.88,
      bumpMap: this.textures.braidedHoseBump,
      bumpScale: 0.012,
    });
    const glassSleeveMat = new THREE.MeshPhysicalMaterial({
      color: '#e2e8f0',
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });

    const cosBank = Math.max(0.28, Math.abs(Math.cos(specs[0]?.bankAngleRad ?? 0)));
    const headTopWorldY = this.crankCenterY + headBaseDist * cosBank;
    const oilRailY = headTopWorldY + (config.layout === 'inline' ? 0.26 : 0.14);
    const oilCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(blockWidth * 0.48, this.crankCenterY - 0.36, engineLength * 0.36),
      new THREE.Vector3(blockWidth * 0.63, this.crankCenterY - 0.14, engineLength * 0.42),
      new THREE.Vector3(blockWidth * 0.63, this.crankCenterY + 0.45, engineLength * 0.44),
      new THREE.Vector3(blockWidth * 0.46, oilRailY, engineLength * 0.32),
      new THREE.Vector3(blockWidth * 0.46, oilRailY, -engineLength * 0.32),
    ]);
    // Full-volume continuous ruby-RED oil stream core inside outer smoked glass sight-hose
    const oilCore = new THREE.Mesh(new THREE.TubeGeometry(oilCurve, 34, 0.022, 10, false), oilLineMat);
    const oilOuter = new THREE.Mesh(new THREE.TubeGeometry(oilCurve, 34, 0.032, 10, false), glassSleeveMat);
    s3Block.group.add(oilCore, oilOuter);
    this.oilStreamMeshes.push(oilCore);
    addAnFitting(s3Block.group, new THREE.Vector3(blockWidth * 0.48, this.crankCenterY - 0.36, engineLength * 0.36), Math.PI / 2, 0, oilFluidMat);
    addAnFitting(s3Block.group, new THREE.Vector3(blockWidth * 0.46, oilRailY, engineLength * 0.32), 0, Math.PI / 2, oilFluidMat);
    addAnFitting(s3Block.group, new THREE.Vector3(blockWidth * 0.46, oilRailY, -engineLength * 0.32), 0, -Math.PI / 2, oilFluidMat);

    // Oil return drain line running continuously back down from cylinder head to sump
    const oilReturnCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(blockWidth * 0.46, oilRailY, -engineLength * 0.32),
      new THREE.Vector3(blockWidth * 0.58, this.crankCenterY + 0.34, -engineLength * 0.42),
      new THREE.Vector3(blockWidth * 0.48, this.crankCenterY - 0.38, -engineLength * 0.38),
    ]);
    const oilRetCore = new THREE.Mesh(new THREE.TubeGeometry(oilReturnCurve, 26, 0.019, 10, false), oilLineMat);
    const oilRetOuter = new THREE.Mesh(new THREE.TubeGeometry(oilReturnCurve, 26, 0.028, 10, false), glassSleeveMat);
    s3Block.group.add(oilRetCore, oilRetOuter);
    this.oilStreamMeshes.push(oilRetCore);
    addAnFitting(s3Block.group, new THREE.Vector3(blockWidth * 0.48, this.crankCenterY - 0.38, -engineLength * 0.38), Math.PI / 2, 0, oilFluidMat);

    // Realistic Anodized Billet Fuel Surge Tank / Cell with Narrow Sight-Glass Strip (NOT a glowing neon soda can!)
    const fuelFrameMat = new THREE.MeshStandardMaterial({
      color: '#1b212a',
      roughness: 0.36,
      metalness: 0.86,
      bumpMap: this.textures.brushedMetalBump,
      bumpScale: 0.006,
    });
    const fuelLineMat = new THREE.MeshStandardMaterial({
      color: '#16a34a',
      map: this.textures.fuelFlowMap,
      emissive: '#14532d',
      emissiveIntensity: 0.24,
      roughness: 0.14,
      metalness: 0.15,
    });
    this.fuelLineMat = fuelLineMat;
    const fuelTankFluidMat = new THREE.MeshStandardMaterial({
      color: '#15803d',
      emissive: '#14532d',
      emissiveIntensity: 0.22,
      roughness: 0.12,
      metalness: 0.14,
    });

    const tankX = isRadial
      ? headBaseDist + 1.35
      : config.layout === 'boxer'
      ? headBaseDist + 1.15
      : blockWidth * 0.5 + 1.05;
    const tankZ = -engineLength * 0.32;
    // Solid anodized aluminum cylindrical reservoir body
    const tankBody = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.72, 24), fuelFrameMat);
    tankBody.position.set(tankX, 0.55, tankZ);
    tankBody.castShadow = true;
    const tankBase = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.06, 24), forgedCrankMat);
    tankBase.position.set(tankX, 0.17, tankZ);
    const tankCap = new THREE.Mesh(new THREE.CylinderGeometry(0.238, 0.238, 0.06, 24), forgedCrankMat);
    tankCap.position.set(tankX, 0.93, tankZ);
    // Knurled billet fuel filler neck & cap
    const fillerNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.08, 14), machinedSteelMat);
    fillerNeck.position.set(tankX, 0.99, tankZ);
    const fillerCap = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.04, 16), fuelTankFluidMat);
    fillerCap.position.set(tankX, 1.045, tankZ);
    // Mounting bracket arm bolting tank securely to stand rail
    const bracketLen = Math.max(0.85, tankX - blockWidth * 0.42 + 0.12);
    const tankBracket = new THREE.Mesh(new THREE.BoxGeometry(bracketLen, 0.055, 0.12), forgedCrankMat);
    tankBracket.position.set(tankX - bracketLen * 0.5, 0.32, tankZ);
    // Stainless steel mounting clamp band
    const tankClamp = new THREE.Mesh(new THREE.CylinderGeometry(0.232, 0.232, 0.05, 24), machinedSteelMat);
    tankClamp.position.set(tankX, 0.32, tankZ);
    // Recessed vertical sight-glass bezel strip facing forward-right so green fuel level reads clearly
    const sightBezel = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.62, 0.045), forgedCrankMat);
    sightBezel.position.set(tankX + 0.135, 0.55, tankZ + 0.155);
    sightBezel.rotation.y = 0.72;
    const fuelFluid = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.56, 0.048), fuelTankFluidMat);
    fuelFluid.position.set(tankX + 0.145, 0.55, tankZ + 0.165);
    fuelFluid.rotation.y = 0.72;
    this.fuelFluidMesh = fuelFluid;
    s5Induction.group.add(tankBody, tankBase, tankCap, fillerNeck, fillerCap, tankBracket, tankClamp, sightBezel, fuelFluid);

    // Continuous pressurized EMERALD GREEN fuel sight-line routed cleanly OUTSIDE the rear-side to the fuel rail!
    const fuelRailWorldY =
      config.layout === 'inline'
        ? headTopWorldY + (isDiesel ? 0.72 : 0.44)
        : headTopWorldY + (isDiesel ? 0.46 : 0.22);
    const fuelEndX = config.layout === 'inline' ? boreScale * 0.34 : 0;
    const fuelFeedCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(tankX, 0.96, tankZ),
      new THREE.Vector3(tankX + 0.12, fuelRailWorldY * 0.82, -engineLength * 0.48),
      new THREE.Vector3(config.layout === 'inline' ? blockWidth * 0.48 : blockWidth * 0.28, fuelRailWorldY, -engineLength * 0.42),
      new THREE.Vector3(fuelEndX, fuelRailWorldY, engineLength * 0.22),
    ]);
    const fuelCore = new THREE.Mesh(new THREE.TubeGeometry(fuelFeedCurve, 34, 0.02, 10, false), fuelLineMat);
    const fuelOuter = new THREE.Mesh(new THREE.TubeGeometry(fuelFeedCurve, 34, 0.029, 10, false), glassSleeveMat);
    // Braided stainless ferrule sleeves near ends for authentic motorsport plumbing
    const fuelBraidStart = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.11, 10),
      braidedCollarMat
    );
    fuelBraidStart.position.set(tankX, 1.0, tankZ);
    s5Induction.group.add(fuelCore, fuelOuter, fuelBraidStart);
    this.fuelStreamMeshes.push(fuelCore);
    addAnFitting(s5Induction.group, new THREE.Vector3(tankX, 0.95, tankZ), 0, 0, fuelTankFluidMat);
    addAnFitting(s5Induction.group, new THREE.Vector3(fuelEndX, fuelRailWorldY, engineLength * 0.22), 0, Math.PI / 2, fuelTankFluidMat);

    // Lower block ribs framing crankshaft & side stand rails (skipped on Radial star engines)
    if (!isRadial) {
      for (const sz of [-1, 1]) {
        const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(blockWidth, 0.44, 0.12), blockMat);
        bulkhead.position.set(0, this.crankCenterY - 0.08, sz * (engineLength * 0.5));
        bulkhead.castShadow = true;
        s3Block.group.add(bulkhead);
      }

      for (const sx of [-1, 1]) {
        const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, engineLength), blockMat);
        sideRail.position.set(sx * (blockWidth * 0.5 + 0.02), this.crankCenterY - 0.16, 0);
        s3Block.group.add(sideRail);
      }
    }

    // ---- STAGE 4 & 5: Per-Bank Cylinder Heads, Cams, Valve Covers, Intake & Exhaust ----
    const uniqueBanks = Array.from(new Set(specs.map((s) => s.bank)));
    const bankLen = isRadial ? boreScale * 2.1 : pairs * cylSpacing + 0.18;

    for (const bank of uniqueBanks) {
      const bankSpecs = specs.filter((s) => s.bank === bank);
      const bankAngleRad = bankSpecs[0].bankAngleRad;
      const bankSign = bankAngleRad < 0 ? -1 : 1;
      const isSingleBank = uniqueBanks.length === 1;
      const isFirstBank = bank === uniqueBanks[0];
      const isLastBank = bank === uniqueBanks[uniqueBanks.length - 1];

      // Head Group
      const headRoot = new THREE.Group();
      headRoot.position.set(0, this.crankCenterY, 0);
      headRoot.rotation.z = -bankAngleRad;
      s4Head.group.add(headRoot);

      if (isRadial) {
        // Classic air-cooled finned single-cylinder radial aero head & rocker covers
        const cz = bankSpecs[0].zOffsetIndex * cylSpacing;
        for (let fi = 0; fi < 4; fi++) {
          const finRadius = boreScale * (1.1 + fi * 0.035);
          const fin = new THREE.Mesh(
            new THREE.CylinderGeometry(finRadius, finRadius, 0.028, 22),
            fi === 0 ? intakeMat : headMat
          );
          fin.position.set(0, headBaseDist - 0.18 + fi * 0.068, cz);
          headRoot.add(fin);
        }
        const capHead = new THREE.Mesh(
          new THREE.CylinderGeometry(boreScale * 1.1, boreScale * 1.16, 0.24, 18),
          headMat
        );
        capHead.position.set(0, headBaseDist + 0.15, cz);
        capHead.castShadow = true;
        headRoot.add(capHead);

        // Twin angled rocker boxes protruding clearly past the cooling fin silhouette
        for (const sx of [-1, 1]) {
          const rocker = new THREE.Mesh(
            new THREE.BoxGeometry(boreScale * 0.84, 0.2, boreScale * 1.24),
            valveCoverMat
          );
          rocker.position.set(sx * boreScale * 0.66, headBaseDist + 0.34, cz);
          rocker.rotation.z = sx * -0.22;
          headRoot.add(rocker);
        }

        // Spark plug / diesel injector protruding from center of radial head
        const plug = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.04, 0.16, 10),
          isDiesel ? machinedSteelMat : porcelainMat
        );
        plug.position.set(0, headBaseDist + 0.34, cz);
        headRoot.add(plug);

        // Swept rearward radial exhaust stack
        const exStackCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(boreScale * 0.92, headBaseDist + 0.04, cz),
          new THREE.Vector3(boreScale * 1.12, headBaseDist - 0.08, cz - 0.28),
          new THREE.Vector3(boreScale * 0.98, headBaseDist - 0.12, cz - 0.65),
        ]);
        const exStack = new THREE.Mesh(
          new THREE.TubeGeometry(exStackCurve, 12, 0.056, 10, false),
          exhaustMat
        );
        const exhRoot = new THREE.Group();
        exhRoot.position.set(0, this.crankCenterY, 0);
        exhRoot.rotation.z = -bankAngleRad;
        exhRoot.add(exStack);
        s5Induction.group.add(exhRoot);

        // Animated intake/exhaust valves per radial cylinder
        const rig = this.cylinderRigs.find((r) => r.index === bankSpecs[0].index);
        if (rig) {
          const vIn = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.06, 0.22, 10), machinedSteelMat);
          vIn.position.set(-boreScale * 0.42, headBaseDist + 0.06, cz);
          const vEx = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.06, 0.22, 10), exhaustMat);
          vEx.position.set(boreScale * 0.42, headBaseDist + 0.06, cz);
          headRoot.add(vIn, vEx);
          rig.intakeValve = vIn;
          rig.exhaustValve = vEx;
        }
        continue;
      }

      const headWidthFactor = isW ? 2.05 : isVr ? 2.15 : 2.7;
      const headPlate = new THREE.Mesh(
        new THREE.BoxGeometry(boreScale * headWidthFactor, 0.22, bankLen),
        headMat
      );
      headPlate.position.y = headBaseDist + 0.11;
      headPlate.castShadow = true;
      headRoot.add(headPlate);

      // Overhead camshafts (1 for SOHC / narrow W banks, 2 for DOHC)
      const camCount = config.valvetrain === 'sohc_2v' || isW ? 1 : 2;
      for (let c = 0; c < camCount; c++) {
        const cx = camCount === 1 ? 0 : c === 0 ? -boreScale * 0.52 : boreScale * 0.52;
        const camGroup = new THREE.Group();
        camGroup.position.set(cx, headBaseDist + 0.34, 0);
        const camRod = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.055, bankLen + 0.06, 14),
          machinedSteelMat
        );
        camRod.rotation.x = Math.PI / 2;
        camGroup.add(camRod);

        // Spoked Cam gear sprocket with hub bolt on front
        const gearGroup = new THREE.Group();
        gearGroup.position.z = bankLen * 0.5 + 0.04;
        const gearOuter = new THREE.Mesh(
          new THREE.CylinderGeometry(0.145, 0.145, 0.052, 20),
          bronzeBearingMat
        );
        gearOuter.rotation.x = Math.PI / 2;
        const gearRecess = new THREE.Mesh(
          new THREE.CylinderGeometry(0.105, 0.105, 0.056, 16),
          intakeMat
        );
        gearRecess.rotation.x = Math.PI / 2;
        const gearBolt = new THREE.Mesh(
          new THREE.CylinderGeometry(0.036, 0.036, 0.068, 6),
          machinedSteelMat
        );
        gearBolt.rotation.x = Math.PI / 2;
        gearGroup.add(gearOuter, gearRecess, gearBolt);
        camGroup.add(gearGroup);

        // Lobes aligned to each cylinder in this bank
        for (const s of bankSpecs) {
          const lobe = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.13, 0.075), machinedSteelMat);
          lobe.position.set(0, 0.03, s.zOffsetIndex * cylSpacing);
          lobe.rotation.z = s.firingAngleDeg * (Math.PI / 180);
          camGroup.add(lobe);
        }

        headRoot.add(camGroup);
        this.camMeshes.push(camGroup);
      }

      // Sculpted Beveled Motorsport Valve Cover (rounded cast cam ridges + oil filler cap + socket bolts!)
      const vcW = boreScale * (isW ? 1.85 : isVr ? 1.92 : 2.38);
      const vcHalf = vcW * 0.5;
      const vcProfile = new THREE.Shape();
      vcProfile.moveTo(-vcHalf, 0);
      vcProfile.lineTo(vcHalf, 0);
      vcProfile.lineTo(vcHalf, 0.09);
      vcProfile.quadraticCurveTo(vcHalf, 0.175, vcHalf - 0.08, 0.175);
      vcProfile.lineTo(vcHalf * 0.34, 0.175);
      vcProfile.lineTo(vcHalf * 0.25, 0.125);
      vcProfile.lineTo(-vcHalf * 0.25, 0.125);
      vcProfile.lineTo(-vcHalf * 0.34, 0.175);
      vcProfile.lineTo(-vcHalf + 0.08, 0.175);
      vcProfile.quadraticCurveTo(-vcHalf, 0.175, -vcHalf, 0.09);
      vcProfile.closePath();

      const vcGeo = new THREE.ExtrudeGeometry(vcProfile, {
        depth: bankLen - 0.1,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.02,
        bevelSegments: 2,
      });
      vcGeo.translate(0, 0, -(bankLen - 0.1) * 0.5);
      const valveCover = new THREE.Mesh(vcGeo, valveCoverMat);
      valveCover.position.y = headBaseDist + 0.39;
      valveCover.castShadow = true;
      headRoot.add(valveCover);

      // Machined perimeter socket-head bolts along both cam rails
      for (let vi = 0; vi < bankSpecs.length; vi++) {
        const vz = bankSpecs[vi].zOffsetIndex * cylSpacing;
        for (const sx of [-1, 1]) {
          const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.028, 6), machinedSteelMat);
          bolt.position.set(sx * (vcHalf * 0.88), headBaseDist + 0.575, vz);
          headRoot.add(bolt);
        }
      }

      // Billet oil filler cap on bank 0 front end
      if (isFirstBank) {
        const capGrp = new THREE.Group();
        capGrp.position.set(-vcHalf * 0.56, headBaseDist + 0.585, bankLen * 0.34);
        const capNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.062, 0.045, 14), forgedCrankMat);
        const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.032, 16), machinedSteelMat);
        capTop.position.y = 0.035;
        const capRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.008, 6, 16), oilFluidMat);
        capRing.rotation.x = Math.PI / 2;
        capRing.position.y = 0.053;
        capGrp.add(capNeck, capTop, capRing);
        headRoot.add(capGrp);
      }

      // Braided Ignition Loom (Petrol) OR High-Pressure Common-Rail Manifold + Stainless Hardlines (Diesel)
      if (isDiesel) {
        const commonRail = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04, 0.04, bankLen - 0.14, 14),
          forgedCrankMat
        );
        commonRail.rotation.x = Math.PI / 2;
        commonRail.position.set(boreScale * 0.42, headBaseDist + 0.69, 0);
        const railBand = new THREE.Mesh(
          new THREE.CylinderGeometry(0.044, 0.044, 0.09, 14),
          fuelTankFluidMat
        );
        railBand.rotation.x = Math.PI / 2;
        railBand.position.set(boreScale * 0.42, headBaseDist + 0.69, bankLen * 0.32);
        const railSensor = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, 0.08, 8),
          bronzeBearingMat
        );
        railSensor.rotation.x = Math.PI / 2;
        railSensor.position.set(boreScale * 0.42, headBaseDist + 0.69, bankLen * 0.5 - 0.04);
        headRoot.add(commonRail, railBand, railSensor);
      } else {
        const loom = new THREE.Mesh(
          new THREE.CylinderGeometry(0.02, 0.02, bankLen - 0.16, 10),
          intakeMat
        );
        loom.rotation.x = Math.PI / 2;
        loom.position.set(-0.085, headBaseDist + 0.59, 0);
        headRoot.add(loom);
      }

      for (const s of bankSpecs) {
        const cz = s.zOffsetIndex * cylSpacing;

        if (!isDiesel) {
          const plugGrp = new THREE.Group();
          plugGrp.position.set(0, headBaseDist + 0.525, cz);
          const wellSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.032, 12), forgedCrankMat);
          const ceramic = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.095, 12), porcelainMat);
          ceramic.position.y = 0.05;
          const copBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.075, 10), intakeMat);
          copBoot.position.y = 0.12;
          const copTop = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.042, 0.105), intakeMat);
          copTop.position.set(-0.012, 0.165, 0);
          const copAccent = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.012, 0.076), valveCoverMat);
          copAccent.position.set(-0.012, 0.19, 0);
          const copPlug = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.028, 0.04), machinedSteelMat);
          copPlug.position.set(-0.07, 0.165, 0);
          plugGrp.add(wellSeat, ceramic, copBoot, copTop, copAccent, copPlug);
          headRoot.add(plugGrp);
        } else {
          const injGrp = new THREE.Group();
          injGrp.position.set(0, headBaseDist + 0.525, cz);
          const seatCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.056, 0.035, 12), copperGasketMat);
          const body = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.046, 0.16, 12), machinedSteelMat);
          body.position.y = 0.08;
          const solenoid = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.044, 0.065, 10), intakeMat);
          solenoid.position.y = 0.19;
          const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 6), bronzeBearingMat);
          nut.position.set(0.035, 0.15, 0);
          nut.rotation.z = Math.PI / 2;
          const hardlineCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(boreScale * 0.42, 0.165, 0),
            new THREE.Vector3(boreScale * 0.31, 0.23, 0),
            new THREE.Vector3(0.04, 0.15, 0),
          ]);
          const hardline = new THREE.Mesh(
            new THREE.TubeGeometry(hardlineCurve, 12, 0.011, 8, false),
            machinedSteelMat
          );
          injGrp.add(seatCollar, body, solenoid, nut, hardline);
          headRoot.add(injGrp);
        }

        // Animated intake/exhaust valve pair per cylinder
        const rig = this.cylinderRigs.find((r) => r.index === s.index);
        if (rig) {
          const vIn = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.068, 0.24, 10), machinedSteelMat);
          vIn.position.set(-boreScale * 0.45, headBaseDist + 0.06, cz);
          const vEx = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.068, 0.24, 10), exhaustMat);
          vEx.position.set(boreScale * 0.45, headBaseDist + 0.06, cz);
          headRoot.add(vIn, vEx);
          rig.intakeValve = vIn;
          rig.exhaustValve = vEx;
        }

        // Head deck perimeter studs for mechanical realism
        for (const sx of [-1, 1]) {
          const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.045, 6), bronzeBearingMat);
          stud.position.set(sx * boreScale * (isW ? 0.92 : 1.12), headBaseDist + 0.24, cz);
          headRoot.add(stud);
        }
      }

      // Skip outer exhaust header tubes for inner W banks (route outer banks cleanly)
      const isInnerWBank = isW && !isFirstBank && !isLastBank;
      if (isInnerWBank) continue;

      // Exhaust Headers (curved stainless/heat-glowing runners!)
      const exhRoot = new THREE.Group();
      exhRoot.position.set(0, this.crankCenterY, 0);
      exhRoot.rotation.z = -bankAngleRad;
      s5Induction.group.add(exhRoot);

      const exSide = isSingleBank ? 1 : bankSign;
      const collectorZ = -bankLen * 0.28;
      const collectorX = exSide * (boreScale * 2.55);
      const collectorY = headBaseDist - 0.52;

      const exhFlange = new THREE.Mesh(
        new THREE.BoxGeometry(0.065, 0.155, bankLen - 0.12),
        forgedCrankMat
      );
      exhFlange.position.set(exSide * (boreScale * (isW || isVr ? 1.12 : 1.385)), headBaseDist + 0.11, 0);
      exhRoot.add(exhFlange);

      for (const s of bankSpecs) {
        const cz = s.zOffsetIndex * cylSpacing;
        for (const nz of [-0.088, 0.088]) {
          const fnut = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.044, 6), bronzeBearingMat);
          fnut.rotation.z = Math.PI / 2;
          fnut.position.set(exSide * (boreScale * (isW || isVr ? 1.17 : 1.435)), headBaseDist + 0.11, cz + nz);
          exhRoot.add(fnut);
        }
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(exSide * boreScale * (isW || isVr ? 1.12 : 1.39), headBaseDist + 0.11, cz),
          new THREE.Vector3(exSide * (boreScale * 2.25 + (config.exhaust === 'equal_length' ? 0.25 : 0)), headBaseDist + 0.02, cz),
          new THREE.Vector3(collectorX, collectorY + 0.16, cz * 0.72 + collectorZ * 0.28),
          new THREE.Vector3(collectorX, collectorY - 0.08, collectorZ - 0.28),
        ]);
        const tubeGeo = new THREE.TubeGeometry(curve, 18, config.exhaust === 'straight_pipe' ? 0.075 : 0.062, 12, false);
        const tube = new THREE.Mesh(tubeGeo, exhaustMat);
        tube.castShadow = true;
        exhRoot.add(tube);
      }

      const collectorCone = new THREE.Mesh(
        new THREE.CylinderGeometry(0.115, 0.088, 0.24, 14),
        exhaustMat
      );
      collectorCone.rotation.x = Math.PI / 2;
      collectorCone.position.set(collectorX, collectorY - 0.08, collectorZ - 0.26);
      exhRoot.add(collectorCone);

      const tailPipe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.086, 0.092, bankLen * 0.72, 14),
        exhaustMat
      );
      tailPipe.rotation.x = Math.PI / 2;
      tailPipe.position.set(collectorX, collectorY - 0.08, -bankLen * 0.52);
      exhRoot.add(tailPipe);

      if (isFirstBank) {
        this.exhaustTipPos.set(
          collectorX * Math.cos(bankAngleRad),
          this.crankCenterY + (collectorY - 0.08) * Math.cos(bankAngleRad) - collectorX * Math.sin(bankAngleRad),
          -bankLen * 0.88
        );
      }

      // Turbocharger snail positioned cleanly on outer rear exhaust collectors (max 1 for single, 2 for twin!)
      if (
        (config.aspiration === 'turbo' && isFirstBank) ||
        (config.aspiration === 'twin_turbo' && (isFirstBank || isLastBank))
      ) {
        const turbo = new THREE.Group();
        turbo.position.set(collectorX + exSide * 0.12, collectorY + 0.04, -bankLen * 0.36);
        const hotSide = new THREE.Mesh(
          new THREE.TorusGeometry(0.22, 0.095, 12, 22),
          exhaustMat
        );
        const coldSide = new THREE.Mesh(
          new THREE.TorusGeometry(0.23, 0.09, 12, 22),
          machinedSteelMat
        );
        coldSide.position.z = 0.22;
        const turbine = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 0.06, 10),
          bronzeBearingMat
        );
        turbine.rotation.x = Math.PI / 2;
        turbine.position.z = 0.27;
        turbo.add(hotSide, coldSide, turbine);
        exhRoot.add(turbo);
        this.turboSpinners.push(turbine);
      }

      // Intake plenum / velocity stacks for NA
      if (config.aspiration === 'na') {
        const inSide = isSingleBank ? -1 : -bankSign;
        for (const s of bankSpecs) {
          const stack = new THREE.Mesh(
            new THREE.CylinderGeometry(0.11, 0.075, 0.34, 14, 1, false),
            machinedSteelMat
          );
          stack.position.set(inSide * boreScale * (isW || isVr ? 0.85 : 1.15), headBaseDist + 0.38, s.zOffsetIndex * cylSpacing);
          stack.rotation.z = inSide * -0.35;
          exhRoot.add(stack);
        }
      }
    }

    // Seated center intake manifold / supercharger / turbo plenum with drive belt!
    const vHalfRad = config.layout === 'v' ? ((config.bankAngleDeg || 90) * Math.PI) / 360 : 0;
    const valleyY = isRadial
      ? this.crankCenterY
      : isW
      ? this.crankCenterY + headBaseDist * 0.945 + 0.44
      : isVr
      ? this.crankCenterY + headBaseDist + 0.42
      : config.layout === 'v'
      ? this.crankCenterY + Math.cos(vHalfRad) * (headBaseDist + 0.1) + 0.18
      : config.layout === 'boxer'
      ? this.crankCenterY + 0.72
      : this.crankCenterY + headBaseDist + 0.25;

    if (isRadial) {
      // Rear-mounted centrifugal supercharger / collector diffuser drum on radial engines
      const drum = new THREE.Mesh(
        new THREE.CylinderGeometry(headBaseDist * 0.42, headBaseDist * 0.48, 0.28, 24),
        config.aspiration === 'na' ? intakeMat : machinedSteelMat
      );
      drum.rotation.x = Math.PI / 2;
      drum.position.set(0, this.crankCenterY, -engineLength * 0.42);
      s5Induction.group.add(drum);
      if (config.aspiration !== 'na') {
        const imp = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12), bronzeBearingMat);
        imp.rotation.x = Math.PI / 2;
        imp.position.set(0, this.crankCenterY, engineLength * 0.42);
        s5Induction.group.add(imp);
        this.turboSpinners.push(imp);
      }
    } else if (config.aspiration === 'supercharger') {
      const blower = new THREE.Group();
      blower.position.set(0, valleyY, 0);

      // Intake manifold valley base anchoring blower solidly to cylinder heads
      const manifoldBase = new THREE.Mesh(
        new THREE.BoxGeometry(config.layout === 'v' || isW ? 0.92 : 0.62, 0.36, engineLength * 0.78),
        intakeMat
      );
      manifoldBase.position.y = -0.18;
      manifoldBase.castShadow = true;
      blower.add(manifoldBase);

      // Finned roots blower housing
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, engineLength * 0.7), machinedSteelMat);
      housing.position.y = 0.14;
      housing.castShadow = true;
      blower.add(housing);

      for (let f = -2; f <= 2; f++) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.028, engineLength * 0.66), headMat);
        fin.position.set(0, 0.04 + f * 0.058, 0);
        blower.add(fin);
      }

      // Twin-butterfly intake scoop
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.15, 0.44), intakeMat);
      scoop.position.set(0, 0.36, engineLength * 0.12);
      const throat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.04), valveCoverMat);
      throat.position.set(0, 0.36, engineLength * 0.12 + 0.22);
      blower.add(scoop, throat);

      // Front supercharger snout & pulley
      const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.28, 16), machinedSteelMat);
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, 0.14, engineLength * 0.35 + 0.12);
      const blowerPulley = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 22), bronzeBearingMat);
      blowerPulley.rotation.x = Math.PI / 2;
      blowerPulley.position.set(0, 0.14, crankShaftAxisLen * 0.5 + 0.08);
      blower.add(snout, blowerPulley);
      this.pulleyMeshes.push(blowerPulley);

      // Drive belt linking blower pulley directly down to crankshaft harmonic balancer!
      const beltZ = crankShaftAxisLen * 0.5 + 0.08;
      const topY = valleyY + 0.14;
      const beltLen = Math.max(0.2, topY - this.crankCenterY);
      const beltMat = new THREE.MeshStandardMaterial({ color: '#1b1f26', roughness: 0.9, metalness: 0.05 });
      for (const sx of [-1, 1]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.045, beltLen, 0.065), beltMat);
        strap.position.set(sx * 0.22, this.crankCenterY + beltLen * 0.5, beltZ);
        strap.rotation.z = sx * -Math.atan2(0.14, beltLen);
        s5Induction.group.add(strap);
      }

      s5Induction.group.add(blower);
    } else if (config.aspiration === 'turbo' || config.aspiration === 'twin_turbo') {
      const plenum = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, engineLength * 0.72, 18),
        intakeMat
      );
      plenum.rotation.x = Math.PI / 2;
      plenum.position.set(
        config.layout === 'inline' ? -boreScale * 1.85 : 0,
        valleyY + 0.06,
        0
      );
      const neck = new THREE.Mesh(
        new THREE.BoxGeometry(config.layout === 'v' || isW ? 0.85 : 0.42, isW ? 0.46 : 0.22, engineLength * 0.62),
        headMat
      );
      neck.position.set(
        config.layout === 'inline' ? -boreScale * 1.45 : 0,
        valleyY - (isW ? 0.18 : 0.1),
        0
      );
      s5Induction.group.add(plenum, neck);
    }

    // ---- STAGE 6: Flywheel, Bellhousing & Transmission Gearbox ----
    const rearZ = -engineLength * 0.5 - 0.14;
    const flywheel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.48, 0.09, 36),
      radialSteelMat
    );
    flywheel.rotation.x = Math.PI / 2;
    flywheel.position.set(0, this.crankCenterY, rearZ);
    s6Trans.group.add(flywheel);
    this.flywheelMesh = flywheel;

    const gearLen = 0.65 + trans.gearRatios.length * 0.08;
    const bell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.62, 0.45, 24),
      new THREE.MeshStandardMaterial({
        color: '#66707d',
        roughness: 0.48,
        metalness: 0.78,
        bumpMap: this.textures.castMetalBump,
        bumpScale: 0.009,
      })
    );
    bell.rotation.x = Math.PI / 2;
    bell.position.set(0, this.crankCenterY, rearZ - 0.28);
    bell.castShadow = true;
    s6Trans.group.add(bell);

    const gearboxCase = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.52, gearLen),
      new THREE.MeshStandardMaterial({
        color: '#545f6d',
        roughness: 0.52,
        metalness: 0.74,
        bumpMap: this.textures.castMetalBump,
        bumpScale: 0.01,
      })
    );
    gearboxCase.position.set(0, this.crankCenterY - 0.04, rearZ - 0.5 - gearLen * 0.5);
    gearboxCase.castShadow = true;
    s6Trans.group.add(gearboxCase);

    // Output driveshaft yoke spinning at wheel speed!
    const outShaft = new THREE.Group();
    outShaft.position.set(0, this.crankCenterY - 0.04, rearZ - 0.5 - gearLen - 0.14);
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 12), bronzeBearingMat);
    flange.rotation.x = Math.PI / 2;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.12), machinedSteelMat);
    outShaft.add(flange, bar);
    s6Trans.group.add(outShaft);
    this.outputShaftMesh = outShaft;

    // Immediately snap kinematics to current crank angle
    this.applyKinematics(0);
  }

  private applyKinematics(dt: number) {
    const state = this.liveState;
    const isDiesel = this.activeConfig.fuelType === 'diesel';
    const rpm = state.blown ? 0 : state.running ? state.rpm : state.titleShowcase ? 340 : 0;
    const timeScale = state.titleShowcase ? 1.0 : THREE.MathUtils.clamp(state.timeScale ?? 1.0, 0.1, 1.0);

    // Visually slowed angular speed at high RPM so pistons, sparks, spray & oil remain crisply readable!
    const visualRadPerSec = state.titleShowcase
      ? 1.45
      : rpm > 0
      ? Math.min(24, (rpm / 60) * 0.72 + 1.8) * timeScale
      : 0;
    this.crankAngleRad = (this.crankAngleRad + visualRadPerSec * dt) % (Math.PI * 4);

    this.crankGroup.rotation.z = -this.crankAngleRad;

    const r = this.strokeScaled;
    const L = this.rodLengthScaled;
    const headBaseDist = this.headBaseDistScaled;
    const crownOffset = this.pistonHeightScaled * 0.5;
    const activeCombustion = state.running && !state.blown;
    const isCutaway = Boolean(state.cutawayMode) && !state.titleShowcase;

    // Seamless switch between full multi-cylinder engine & photorealistic CAD cross-section cutaway
    if (isCutaway !== this.wasCutaway) {
      this.wasCutaway = isCutaway;
      this.engineRoot.visible = !isCutaway;
      this.standGroup.visible = !isCutaway;
      this.bayGroup.visible = !isCutaway;
      this.cutawayHero.group.visible = isCutaway;
      this.scene.background = isCutaway ? this.cutawayBgColor : this.bayBgColor;
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(isCutaway ? this.cutawayBgColor : this.bayBgColor);
        this.scene.fog.density = isCutaway ? 0.002 : 0.022;
      }
      if (isCutaway) {
        this.setCameraPreset('cutaway');
        this.controls.minDistance = 1.6;
      } else {
        this.setCameraPreset('hero');
        this.controls.minDistance = 0.85;
      }
    }

    if (isCutaway) {
      this.cutawayHero.ensureBuilt(this.activeConfig);
      this.cutawayHero.update(
        this.crankAngleRad,
        state.throttle,
        activeCombustion,
        dt,
        activeCombustion && state.oilLevelPct > 2
      );
      this.engineCombustionLight.intensity = 0;
      return;
    }

    // Track hottest active combustion cylinder to pulse real warm orange metal illumination
    let peakComb = 0;
    let peakZ = 0;

    // Exact crank-slider kinematics + physically synced 4-stroke combustion cycle per cylinder
    for (const rig of this.cylinderRigs) {
      const relTheta = this.crankAngleRad + rig.crankThrowRad - rig.bankAngleRad;
      const pinX = Math.sin(relTheta) * r;
      const pinY = Math.cos(relTheta) * r;
      const underSqrt = Math.max(0.001, L * L - pinX * pinX);
      const pistonY = pinY + Math.sqrt(underSqrt);

      rig.pistonGroup.position.set(0, pistonY, 0);
      rig.rodGroup.position.set(pinX, pinY, 0);
      rig.rodGroup.rotation.z = Math.atan2(pinX, Math.max(0.001, pistonY - pinY));

      // Exact 720-degree 4-stroke phase synced to THIS piston's TDC
      const cycleDeg = calcCylinderCycleDeg(
        this.crankAngleRad,
        rig.crankThrowRad,
        rig.bankAngleRad,
        rig.firingAngleDeg
      );
      const stroke = calcStrokeVisualState(cycleDeg, this.activeConfig.fuelType, state.throttle);

      // Dynamic chamber gas volume spanning strictly between moving piston crown and cylinder head ceiling
      const chamberH = Math.max(0.055, headBaseDist - (pistonY + crownOffset));
      rig.chamberGasMesh.scale.y = chamberH;
      rig.chamberGasMesh.position.y = pistonY + crownOffset + chamberH * 0.5;

      if (activeCombustion) {
        if (stroke.phase === 'intake') {
          // PETROL draws green air+fuel mist; DIESEL draws crisp cool blue pure air
          rig.chamberGasMat.color.setHex(isDiesel ? 0x38bdf8 : 0x22c55e);
          rig.chamberGasMat.opacity = stroke.intakeAmount * (isDiesel ? 0.28 : 0.34);
        } else if (stroke.phase === 'compression') {
          // Air/mixture heats up dramatically as piston compresses upward toward TDC!
          const t = stroke.compressionAmount;
          if (isDiesel) {
            // DIESEL: cool blue air compresses into superheated glowing orange-white!
            rig.chamberGasMat.color.setRGB(
              THREE.MathUtils.lerp(0.22, 1.0, t),
              THREE.MathUtils.lerp(0.68, 0.56, t),
              THREE.MathUtils.lerp(1.0, 0.14, t)
            );
            rig.chamberGasMat.opacity = 0.24 + t * 0.56;
          } else {
            // PETROL: green fuel-air mix condenses into bright teal-amber warm charge
            rig.chamberGasMat.color.setRGB(
              THREE.MathUtils.lerp(0.18, 0.96, t * t),
              THREE.MathUtils.lerp(0.86, 0.78, t),
              THREE.MathUtils.lerp(0.45, 0.28, t)
            );
            rig.chamberGasMat.opacity = 0.22 + t * 0.38;
          }
        } else if (stroke.phase === 'power') {
          rig.chamberGasMat.color.setHex(isDiesel ? 0xffa629 : 0xff7b1c);
          rig.chamberGasMat.opacity = Math.max(0.08, stroke.combustionIntensity * 0.62);
        } else {
          // Exhaust pushes out smoky gray-amber gas
          rig.chamberGasMat.color.setHex(isDiesel ? 0x737373 : 0x94a3b8);
          rig.chamberGasMat.opacity = stroke.exhaustIntensity * 0.28;
        }

        // Combustion flame core + blazing turbulent fireball sprite right under spark plug / injector nozzle
        const fire = stroke.combustionIntensity;
        if (fire > peakComb) {
          peakComb = fire;
          peakZ = rig.zPos;
        }
        rig.flashMat.opacity = fire * 0.92;
        rig.flashMat.color.setHex(fire > 0.55 ? 0xfff8d6 : 0xff6b1a);
        if (rig.flameSprite && rig.flameSpriteMat) {
          const flicker = 0.85 + Math.sin(performance.now() * 0.04 + rig.zPos * 4) * 0.15;
          rig.flameSpriteMat.opacity = fire * 0.98 * flicker;
          const sScale = (0.75 + fire * 0.65) * flicker;
          rig.flameSprite.scale.set(this.strokeScaled * 4.2 * sScale, Math.max(0.18, chamberH * 0.95), 1);
          rig.flameSprite.position.y = pistonY + crownOffset + Math.min(0.2, chamberH * 0.42);
        }

        // Intake port spray cone (GREEN mist for Petrol, COOL BLUE air swirl for Diesel)
        rig.intakeSprayMat.color.setHex(isDiesel ? 0x38bdf8 : 0x4ade80);
        rig.intakeSprayMat.opacity =
          stroke.phase === 'intake' ? stroke.intakeAmount * (isDiesel ? 0.32 : 0.68) : 0;

        // Petrol Spark Plug electric blue-white arc crackle
        if (rig.sparkArcGroup && rig.sparkGlowSprite) {
          const spark = stroke.sparkIntensity;
          rig.sparkArcGroup.visible = spark > 0.05;
          rig.sparkArcGroup.rotation.y += dt * 40;
          const arcMat = (rig.sparkArcGroup.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
          arcMat.opacity = spark;
          (rig.sparkGlowSprite.material as THREE.SpriteMaterial).opacity = spark * 0.95;
          const sScale = 0.22 + spark * 0.24;
          rig.sparkGlowSprite.scale.set(sScale, sScale, 1);
        }

        // Diesel High-Pressure Direct Fuel Spray Cone blasting into superheated air at TDC!
        if (rig.dieselSprayGroup && rig.dieselSprayMats) {
          const spray = stroke.fuelSprayIntensity;
          rig.dieselSprayGroup.visible = spray > 0.04;
          const sprayScale = 0.45 + spray * 0.72;
          rig.dieselSprayGroup.scale.set(sprayScale, sprayScale, sprayScale);
          for (const sm of rig.dieselSprayMats) {
            sm.opacity = spray * 0.85;
          }
        }
      } else {
        rig.chamberGasMat.opacity = 0;
        rig.flashMat.opacity = 0;
        if (rig.flameSpriteMat) rig.flameSpriteMat.opacity = 0;
        rig.intakeSprayMat.opacity = 0;
        if (rig.sparkArcGroup) rig.sparkArcGroup.visible = false;
        if (rig.dieselSprayGroup) rig.dieselSprayGroup.visible = false;
      }

      // Synced intake & exhaust valves opening precisely on their strokes
      if (rig.intakeValve && rig.exhaustValve) {
        const baseValveY = headBaseDist + 0.06;
        rig.intakeValve.position.y = baseValveY - stroke.intakeValveLift * 0.1;
        rig.exhaustValve.position.y = baseValveY - stroke.exhaustValveLift * 0.1;
      }
    }

    // Pulse warm orange combustion PointLight across active firing bank!
    this.engineCombustionLight.intensity = activeCombustion ? peakComb * (4.2 + state.throttle * 3.8) : 0;
    this.engineCombustionLight.position.set(0.35, this.crankCenterY + this.headBaseDistScaled * 0.72, peakZ);

    // Scroll continuous pressurized RED oil stream texture smoothly along feed & return sight-lines
    const oilMoving = activeCombustion && state.oilLevelPct > 2;
    const oilScrollSpeed = oilMoving ? (0.45 + (rpm / 8000) * 1.65) * timeScale : 0;
    if (oilMoving) {
      this.textures.oilFlowMap.offset.x -= oilScrollSpeed * dt;
    }
    for (const m of this.oilStreamMeshes) {
      m.visible = state.oilLevelPct > 2 && state.assembledStage >= 3;
    }

    // Pulse continuous under-piston RED oil cooling squirter streams onto piston undersides
    for (const j of this.oilJetStreams) {
      j.mesh.visible = oilMoving && state.assembledStage >= 2;
      if (oilMoving) {
        j.phase = (j.phase + (3.2 + (rpm / 7500) * 5.0) * timeScale * dt) % 1;
        const pulse = 0.52 + Math.sin(j.phase * Math.PI * 2) * 0.22;
        j.mat.opacity = pulse;
        const widthScale = 0.85 + Math.sin(j.phase * Math.PI * 2) * 0.18;
        j.mesh.scale.set(widthScale, 1, widthScale);
      }
    }

    // Scroll continuous pressurized GREEN fuel stream texture smoothly from fuel tank to common rail
    const fuelMoving = activeCombustion && state.fuelPct > 1;
    const fuelScrollSpeed = fuelMoving ? (0.4 + state.throttle * 1.9) * timeScale : 0;
    if (fuelMoving) {
      this.textures.fuelFlowMap.offset.x -= fuelScrollSpeed * dt;
    }
    for (const m of this.fuelStreamMeshes) {
      m.visible = state.fuelPct > 1 && state.assembledStage >= 5;
    }

    // Subtle realistic exhaust plume from tailpipe (darker puff on heavy-throttle diesel!)
    if (activeCombustion && state.assembledStage >= 5) {
      this.exhaustSpawnTimer -= dt;
      if (this.exhaustSpawnTimer <= 0) {
        this.exhaustSpawnTimer = isDiesel ? 0.11 : 0.22;
        const p = this.smokePool.find((s) => s.life <= 0);
        if (p) {
          p.life = 1.1;
          p.maxLife = 1.1;
          p.isExhaust = true;
          p.mesh.visible = true;
          p.mesh.position.copy(this.exhaustTipPos);
          p.mesh.scale.setScalar(0.35);
          p.vel.set((Math.random() - 0.5) * 0.22, 0.35 + Math.random() * 0.25, -1.1 - state.throttle * 0.7);
          const m = p.mesh.material as THREE.MeshStandardMaterial;
          m.color.setHex(isDiesel && state.throttle > 0.45 ? 0x333333 : 0x94a3b8);
        }
      }
    }

    // Spin pulleys, cams (half crank speed), turbos, flywheel & gearbox output
    for (const p of this.pulleyMeshes) {
      p.rotation.z = -this.crankAngleRad * 1.4;
    }
    for (const c of this.camMeshes) {
      c.rotation.z = -this.crankAngleRad * 0.5;
    }
    for (const t of this.turboSpinners) {
      t.rotation.z += visualRadPerSec * (state.boostPsi > 0 ? 4.2 : 1.0) * dt;
    }
    if (this.flywheelMesh) {
      this.flywheelMesh.rotation.z = -this.crankAngleRad;
    }
    if (this.outputShaftMesh) {
      const ratio = Math.max(0.5, state.gearRatio * state.finalDrive);
      this.outputShaftMesh.rotation.z -= (visualRadPerSec / ratio) * dt * (state.speedKmh > 0 ? 2.4 : 1.0);
    }

    // Heat-glowing exhaust headers!
    const heat = THREE.MathUtils.clamp(state.exhaustHeat, 0, 1);
    for (const mat of this.exhaustMaterials) {
      mat.emissiveIntensity = heat > 0.25 ? (heat - 0.25) * 1.6 : 0;
    }

    // Live RED Engine Oil level & pressurized glow inside framed sump sight window
    const oilRatio = THREE.MathUtils.clamp(state.oilLevelPct / 100, 0.05, 1);
    if (this.oilFluidMesh) {
      this.oilFluidMesh.scale.y = oilRatio;
      this.oilFluidMesh.position.y = this.crankCenterY - 0.502 + oilRatio * 0.067;
    }
    if (this.oilFluidMat && this.oilLineMat) {
      const pulse = state.running && !state.blown ? 0.22 + Math.sin(performance.now() * 0.01) * 0.08 : 0.14;
      this.oilFluidMat.emissiveIntensity = state.oilLevelPct < 25 ? 0.7 : pulse;
      this.oilLineMat.emissiveIntensity = state.running && !state.blown ? 0.24 + (state.rpm / 9000) * 0.22 : 0.14;
    }

    // Live GREEN Fuel level & flow pulse inside billet tank sight-glass strip
    const fuelRatio = THREE.MathUtils.clamp(state.fuelPct / 100, 0.04, 1);
    if (this.fuelFluidMesh) {
      this.fuelFluidMesh.scale.y = fuelRatio;
      this.fuelFluidMesh.position.y = 0.27 + fuelRatio * 0.28;
    }
    if (this.fuelLineMat) {
      this.fuelLineMat.emissiveIntensity =
        state.running && !state.blown ? 0.22 + state.throttle * 0.24 : 0.14;
    }

    // Realistic engine vibration under load / near redline
    if (state.running && !state.blown) {
      const vibAmp = (0.004 + (state.stressPct / 100) * 0.012 + state.throttle * 0.006);
      this.engineRoot.position.x = (Math.random() - 0.5) * vibAmp;
      this.engineRoot.position.y = (Math.random() - 0.5) * vibAmp;
    } else {
      this.engineRoot.position.x = THREE.MathUtils.damp(this.engineRoot.position.x, 0, 12, dt);
      this.engineRoot.position.y = THREE.MathUtils.damp(this.engineRoot.position.y, 0, 12, dt);
    }

    // Smooth assembly stage & explode view damping
    for (let i = 0; i < this.stages.length; i++) {
      const sc = this.stages[i];
      const installed = state.assembledStage >= i + 1;
      sc.group.visible = installed || sc.currentOffset.distanceTo(sc.hiddenOffset) > 0.08;

      if (!installed) {
        _tempVec.copy(sc.hiddenOffset);
      } else {
        _tempVec.copy(sc.assembledOffset).lerp(sc.explodedOffset, state.explodeAmount);
      }
      sc.currentOffset.x = THREE.MathUtils.damp(sc.currentOffset.x, _tempVec.x, 7.5, dt);
      sc.currentOffset.y = THREE.MathUtils.damp(sc.currentOffset.y, _tempVec.y, 7.5, dt);
      sc.currentOffset.z = THREE.MathUtils.damp(sc.currentOffset.z, _tempVec.z, 7.5, dt);
      sc.group.position.copy(sc.currentOffset);
      if (!installed && sc.currentOffset.distanceTo(sc.hiddenOffset) < 0.25) {
        sc.group.visible = false;
      }
    }

    // Smoke puffs if blown
    if (state.blown) {
      this.smokeSpawnTimer -= dt;
      if (this.smokeSpawnTimer <= 0) {
        this.smokeSpawnTimer = 0.08;
        const p = this.smokePool.find((s) => s.life <= 0);
        if (p) {
          p.life = 1.6;
          p.maxLife = 1.6;
          p.isExhaust = false;
          p.mesh.visible = true;
          p.mesh.position.set((Math.random() - 0.5) * 0.8, this.crankCenterY + 0.8, (Math.random() - 0.5) * 1.1);
          p.mesh.scale.setScalar(0.5);
          p.vel.set((Math.random() - 0.5) * 0.4, 0.9 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4);
          (p.mesh.material as THREE.MeshStandardMaterial).color.setHex(0x9ca3af);
        }
      }
    }

    for (const p of this.smokePool) {
      if (p.life > 0) {
        p.life -= dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        const ratio = Math.max(0, p.life / p.maxLife);
        if (p.isExhaust) {
          p.mesh.scale.setScalar(0.32 + (1 - ratio) * 1.15);
          (p.mesh.material as THREE.MeshStandardMaterial).opacity = ratio * 0.28;
        } else {
          p.mesh.scale.setScalar(0.5 + (1 - ratio) * 2.2);
          (p.mesh.material as THREE.MeshStandardMaterial).opacity = ratio * 0.55;
        }
        if (p.life <= 0) p.mesh.visible = false;
      }
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private scheduleNextTick() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimeMs) / 1000));
    this.lastTimeMs = now;

    // Gentle turntable hero shot on Title Screen framed on the right calm space
    if (this.liveState.titleShowcase && !this.cameraTransitionActive) {
      this.titleOrbitAngle += dt * 0.2;
      const radius = 7.8 * this.heroDistScale;
      this.camera.position.set(
        Math.sin(this.titleOrbitAngle + 0.68) * radius + 0.85,
        3.25 + Math.sin(this.titleOrbitAngle * 0.5) * 0.14,
        Math.cos(this.titleOrbitAngle + 0.68) * radius
      );
      this.controls.target.set(-1.15, 0.95, -0.15);
      this.controls.update();
    } else if (this.cameraTransitionActive) {
      _camGoalPos.copy(this.targetCameraPreset.pos);
      _camGoalTarget.copy(this.targetCameraPreset.target);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camGoalPos.x, 5.5, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camGoalPos.y, 5.5, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camGoalPos.z, 5.5, dt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _camGoalTarget.x, 5.5, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _camGoalTarget.y, 5.5, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _camGoalTarget.z, 5.5, dt);
      this.controls.update();
      if (this.camera.position.distanceTo(_camGoalPos) < 0.04) {
        this.cameraTransitionActive = false;
      }
    } else {
      this.controls.update();
    }

    this.applyKinematics(dt);
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.clearGroup(this.engineRoot);
    this.clearGroup(this.standGroup);
    this.clearGroup(this.cutawayHero.group);
    this.textures.dispose();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.dispose();
  }
}
