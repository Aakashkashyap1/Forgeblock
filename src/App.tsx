import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Droplet,
  Flame,
  FolderOpen,
  Fuel,
  Gauge,
  Maximize2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { EngineAudio } from './engine/audio';
import { EngineScene3D, type LiveEngineState } from './engine/EngineScene3D';
import {
  calcBoostAtRpm,
  calcFuelFlowLph,
  calcHorsepower,
  calcIdleRpm,
  calcMechanicalStress,
  calcOilPressurePsi,
  calcRpmFromSpeedKmh,
  calcTorqueAtRpm,
  createInitialSpeedTestState,
  runDynoSweep,
  sanitizeEngineConfig,
  stepSpeedTest,
} from './engine/physics';
import { ENGINE_PRESETS, TRANSMISSION_PRESETS } from './engine/presets';
import type {
  AiCritiqueResponse,
  AiDesignResponse,
  AppPhase,
  CameraView,
  EngineConfig,
  SavedBuildRecord,
  SpeedTestState,
  TransmissionConfig,
  WorkspaceTab,
} from './engine/types';
import { AiLabDock } from './components/AiLabDock';
import { AssembleDock } from './components/AssembleDock';
import { DesignDock } from './components/DesignDock';
import { DynoDock } from './components/DynoDock';
import { EngineBlownModal } from './components/EngineBlownModal';
import { GarageModal } from './components/GarageModal';
import { LegalInfoModal, type LegalTab } from './components/LegalInfoModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SpeedTestDock } from './components/SpeedTestDock';
import { TitleOverlay } from './components/TitleOverlay';

const STORAGE_KEY = 'forgeblock_saved_builds_v1';

const TAB_ITEMS: { id: WorkspaceTab; label: string; icon: typeof SlidersHorizontal }[] = [
  { id: 'design', label: 'Design', icon: SlidersHorizontal },
  { id: 'assemble', label: 'Assemble', icon: Wrench },
  { id: 'dyno', label: 'Dyno', icon: Activity },
  { id: 'speed', label: 'Speed Test', icon: Gauge },
  { id: 'ai', label: 'AI Lab', icon: Sparkles },
];

function loadSavedBuilds(): SavedBuildRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const autoStart = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  }, []);

  const [phase, setPhase] = useState<AppPhase>(autoStart ? 'playing' : 'title');
  const [tab, setTab] = useState<WorkspaceTab>('design');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null);
  const [webglLost, setWebglLost] = useState(false);
  const [muted, setMuted] = useState(false);

  const [engine, setEngine] = useState<EngineConfig>(ENGINE_PRESETS[1]); // V8 Crossplane hero!
  const [trans, setTrans] = useState<TransmissionConfig>(TRANSMISSION_PRESETS['6mt_close']);
  const [assembledStage, setAssembledStage] = useState<number>(6);
  const [explodeAmount, setExplodeAmount] = useState<number>(0);

  const [engineRunning, setEngineRunning] = useState(false);
  const [throttle, setThrottle] = useState(0.08);
  const [timeScale, setTimeScale] = useState(1.0);
  const [cutawayMode, setCutawayMode] = useState(false);
  const [dynoPullActive, setDynoPullActive] = useState(false);
  const [savedBuilds, setSavedBuilds] = useState<SavedBuildRecord[]>(() => loadSavedBuilds());

  // Live simulation HUD snapshot updated at ~12Hz (never 60Hz setState!)
  const [hud, setHud] = useState({
    rpm: 0,
    liveHp: 0,
    liveTorque: 0,
    liveBoost: 0,
    oilPsi: 0,
    oilLevelPct: 100,
    fuelPct: 100,
    fuelFlowLph: 0,
    coolantC: 28,
    stressPct: 0,
    integrityPct: 100,
    exhaustHeat: 0,
  });
  const [blownStats, setBlownStats] = useState<{ peakRpm: number; stressPct: number } | null>(null);
  const [speedState, setSpeedState] = useState<SpeedTestState>(() =>
    createInitialSpeedTestState(ENGINE_PRESETS[1], TRANSMISSION_PRESETS['6mt_close'], true)
  );
  const [toast, setToast] = useState<string | null>(null);

  const dyno = useMemo(() => runDynoSweep(engine), [engine]);

  // Isolated refs for WebGL scene, audio, and 60Hz simulation loop
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<EngineScene3D | null>(null);
  const audioRef = useRef<EngineAudio | null>(null);
  const simTimerRef = useRef<number>(0);
  const keysRef = useRef<Set<string>>(new Set());

  const stateRef = useRef({
    phase,
    engine,
    trans,
    assembledStage,
    explodeAmount,
    engineRunning,
    throttle,
    timeScale,
    cutawayMode,
    dynoPullActive,
    rpm: 0,
    coolantC: 28,
    exhaustHeat: 0,
    integrityPct: 100,
    fuelPct: 100,
    oilLevelPct: 100,
    blown: false,
    peakObservedRpm: 0,
    peakObservedStress: 0,
    speedState,
  });

  // Sync discrete React state into mutable sim ref
  useEffect(() => {
    stateRef.current.phase = phase;
    document.body.dataset.state = phase;
  }, [phase]);

  useEffect(() => {
    stateRef.current.engine = engine;
    stateRef.current.trans = trans;
    sceneRef.current?.updateConfig(engine, trans);
  }, [engine, trans]);

  useEffect(() => {
    stateRef.current.assembledStage = assembledStage;
    stateRef.current.explodeAmount = explodeAmount;
  }, [assembledStage, explodeAmount]);

  useEffect(() => {
    stateRef.current.engineRunning = engineRunning;
  }, [engineRunning]);

  useEffect(() => {
    stateRef.current.throttle = throttle;
  }, [throttle]);

  useEffect(() => {
    stateRef.current.timeScale = timeScale;
  }, [timeScale]);

  useEffect(() => {
    stateRef.current.cutawayMode = cutawayMode;
  }, [cutawayMode]);

  useEffect(() => {
    stateRef.current.dynoPullActive = dynoPullActive;
  }, [dynoPullActive]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  // Mount Three.js scene & procedural Web Audio ONCE
  useEffect(() => {
    if (!mountRef.current) return;
    audioRef.current = new EngineAudio();

    const initialLive: LiveEngineState = {
      running: false,
      rpm: 0,
      throttle: 0,
      exhaustHeat: 0,
      boostPsi: 0,
      gear: 1,
      gearRatio: trans.gearRatios[0],
      finalDrive: trans.finalDrive,
      speedKmh: 0,
      stressPct: 0,
      blown: false,
      assembledStage: 6,
      explodeAmount: 0,
      titleShowcase: phase === 'title',
      fuelPct: 100,
      oilLevelPct: 100,
      timeScale: 1.0,
      cutawayMode: false,
    };

    const scene = new EngineScene3D(
      mountRef.current,
      stateRef.current.engine,
      stateRef.current.trans,
      initialLive,
      () => setWebglLost(true)
    );
    sceneRef.current = scene;

    // 15 Hz simulation tick decoupled from React & WebGL rAF
    let lastMs = performance.now();
    const stepSim = () => {
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.008, (now - lastMs) / 1000));
      lastMs = now;

      const s = stateRef.current;
      const eng = s.engine;
      const idle = calcIdleRpm(eng);
      const holdingThrottle = keysRef.current.has('w') || keysRef.current.has('arrowup');

      let activeThrottle = holdingThrottle ? 1.0 : s.throttle;
      let speedSt = s.speedState;

      // Speed Test physics override RPM/throttle smoothly
      if (speedSt.running && !s.blown) {
        activeThrottle = 1.0;
        speedSt = stepSpeedTest(speedSt, dt, eng, s.trans);
        s.speedState = speedSt;
        s.rpm = speedSt.rpm;
        setSpeedState(speedSt);
        if (speedSt.finished) {
          audioRef.current?.playShift();
        }
      } else if (s.dynoPullActive && s.engineRunning && !s.blown) {
        activeThrottle = 1.0;
        const sweepRate = eng.redlineRpm * 0.24;
        s.rpm = Math.min(eng.redlineRpm, Math.max(idle, s.rpm + sweepRate * dt));
        if (s.rpm >= eng.redlineRpm - 35) {
          s.dynoPullActive = false;
          setDynoPullActive(false);
          setThrottle(0.08);
          showToast('Dyno pull complete — check peak Power & Torque.');
        }
      } else if (s.engineRunning && !s.blown) {
        const targetRpm = idle + activeThrottle * (eng.redlineRpm * 1.03 - idle);
        const accelRate = activeThrottle > 0.2 ? 9.5 : 4.2;
        s.rpm += (targetRpm - s.rpm) * Math.min(1, accelRate * dt);
        // Gentle rev-limiter bounce at redline
        if (s.rpm > eng.redlineRpm + 20) {
          s.rpm = eng.redlineRpm - 90 - Math.random() * 80;
        }
      } else {
        s.rpm = Math.max(0, s.rpm - 2600 * dt);
      }

      const torqueNm = s.engineRunning || speedSt.running ? calcTorqueAtRpm(eng, s.rpm, activeThrottle) : 0;
      const hp = calcHorsepower(torqueNm, s.rpm);
      const boost = s.engineRunning || speedSt.running ? calcBoostAtRpm(eng, s.rpm, activeThrottle) : 0;
      const stressPct = s.engineRunning || speedSt.running ? calcMechanicalStress(eng, s.rpm) : 0;
      const fuelFlowLph = s.engineRunning || speedSt.running ? calcFuelFlowLph(eng, s.rpm, activeThrottle, boost) : 0;
      const oilPsi = s.engineRunning || speedSt.running ? calcOilPressurePsi(s.rpm, eng.redlineRpm, s.coolantC, s.oilLevelPct) : 0;

      // Live fuel consumption (game-paced so player sees GREEN bar drain under hard throttle)
      if ((s.engineRunning || speedSt.running) && !s.blown) {
        const fuelDrainPctPerSec = (fuelFlowLph / 180) * 1.15;
        s.fuelPct = Math.max(0, s.fuelPct - fuelDrainPctPerSec * dt);
        const oilDrainPctPerSec = (stressPct > 85 ? 0.16 : 0.03) * (0.4 + activeThrottle * 0.8);
        s.oilLevelPct = Math.max(0, s.oilLevelPct - oilDrainPctPerSec * dt);

        if (s.fuelPct <= 0) {
          s.engineRunning = false;
          s.dynoPullActive = false;
          speedSt = { ...speedSt, running: false };
          s.speedState = speedSt;
          audioRef.current?.stopEngineLoop();
          setEngineRunning(false);
          setDynoPullActive(false);
          setSpeedState(speedSt);
          showToast('Out of fuel! Tap Fill in Dyno to refuel.');
        }
      }

      // Thermal simulation (low RED oil increases heat!)
      const lowOilHeatPenalty = s.oilLevelPct < 25 ? (25 - s.oilLevelPct) * 0.9 : 0;
      const targetTemp = s.engineRunning || speedSt.running ? 84 + activeThrottle * 24 + (stressPct > 95 ? 18 : 0) + lowOilHeatPenalty : 28;
      s.coolantC += (targetTemp - s.coolantC) * Math.min(1, dt * (s.engineRunning ? 0.35 : 0.12));

      const targetHeat = s.engineRunning || speedSt.running ? activeThrottle * (s.rpm / eng.redlineRpm) : 0;
      s.exhaustHeat += (targetHeat - s.exhaustHeat) * Math.min(1, dt * (targetHeat > s.exhaustHeat ? 1.4 : 0.65));

      // Integrity wear when pushing past safe mechanical limit OR starving engine oil!
      if ((s.engineRunning || speedSt.running) && !s.blown) {
        if (s.rpm > s.peakObservedRpm) s.peakObservedRpm = s.rpm;
        if (stressPct > s.peakObservedStress) s.peakObservedStress = stressPct;

        if (s.oilLevelPct < 10) {
          s.integrityPct = Math.max(0, s.integrityPct - 4.5 * dt);
        } else if (stressPct > 105) {
          s.integrityPct = Math.max(0, s.integrityPct - ((stressPct - 100) * 0.48) * dt);
        } else if (stressPct > 92) {
          s.integrityPct = Math.max(0, s.integrityPct - ((stressPct - 90) * 0.08) * dt);
        }

        if (s.integrityPct <= 0) {
          s.blown = true;
          s.engineRunning = false;
          s.dynoPullActive = false;
          speedSt = { ...speedSt, running: false };
          s.speedState = speedSt;
          audioRef.current?.stopEngineLoop();
          audioRef.current?.playBlowout();
          setEngineRunning(false);
          setDynoPullActive(false);
          setSpeedState(speedSt);
          setBlownStats({ peakRpm: s.peakObservedRpm, stressPct: s.peakObservedStress });
          setPhase('gameover');
        }
      }

      // Push live state to 3D scene
      scene.updateLiveState({
        running: s.engineRunning || speedSt.running,
        rpm: s.rpm,
        throttle: activeThrottle,
        exhaustHeat: s.exhaustHeat,
        boostPsi: boost,
        gear: speedSt.gear,
        gearRatio: s.trans.gearRatios[speedSt.gear - 1] ?? 1.0,
        finalDrive: s.trans.finalDrive,
        speedKmh: speedSt.speedKmh,
        stressPct,
        blown: s.blown,
        assembledStage: s.assembledStage,
        explodeAmount: s.explodeAmount,
        titleShowcase: s.phase === 'title',
        fuelPct: s.fuelPct,
        oilLevelPct: s.oilLevelPct,
        timeScale: s.timeScale,
        cutawayMode: s.cutawayMode,
      });

      // Update synthesized audio
      if ((s.engineRunning || speedSt.running) && !s.blown) {
        audioRef.current?.updateEngineSound(eng, s.rpm, activeThrottle, boost);
      }

      setHud({
        rpm: s.rpm,
        liveHp: hp,
        liveTorque: torqueNm,
        liveBoost: boost,
        oilPsi,
        oilLevelPct: s.oilLevelPct,
        fuelPct: s.fuelPct,
        fuelFlowLph,
        coolantC: s.coolantC,
        stressPct,
        integrityPct: s.integrityPct,
        exhaustHeat: s.exhaustHeat,
      });

      simTimerRef.current = window.setTimeout(stepSim, 66);
    };

    simTimerRef.current = window.setTimeout(stepSim, 66);

    return () => {
      window.clearTimeout(simTimerRef.current);
      audioRef.current?.dispose();
      scene.dispose();
      sceneRef.current = null;
    };
  }, [showToast]);

  const handleStartFromTitle = useCallback((startBlank: boolean) => {
    setPhase('playing');
    sceneRef.current?.setCameraPreset('hero');
    if (startBlank) {
      setAssembledStage(0);
      setExplodeAmount(0);
      setTab('assemble');
      showToast('Bare test stand ready — install Stage 01 to begin.');
    } else {
      setAssembledStage(6);
      setTab('design');
    }
  }, [showToast]);

  const handleToggleEngine = useCallback(() => {
    if (stateRef.current.blown) return;
    if (engineRunning) {
      setEngineRunning(false);
      setDynoPullActive(false);
      audioRef.current?.stopEngineLoop();
    } else {
      if (assembledStage < 5) {
        showToast('Install through Stage 05 before starting the engine.');
        return;
      }
      if (stateRef.current.fuelPct <= 1) {
        showToast('Tank empty! Tap Fill to refuel.');
        return;
      }
      audioRef.current?.playStarter();
      audioRef.current?.startEngineLoop();
      stateRef.current.rpm = calcIdleRpm(engine);
      setExplodeAmount(0);
      setEngineRunning(true);
    }
  }, [assembledStage, engine, engineRunning, showToast]);

  const handleRefuel = useCallback(() => {
    stateRef.current.fuelPct = 100;
    audioRef.current?.playAssemblySnap();
    showToast('Fuel tank filled to 100%.');
  }, [showToast]);

  const handleRefillOil = useCallback(() => {
    stateRef.current.oilLevelPct = 100;
    audioRef.current?.playAssemblySnap();
    showToast('Engine oil topped up to 100%.');
  }, [showToast]);

  const handleDeleteAllData = useCallback(() => {
    setSavedBuilds([]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    showToast('All locally saved builds deleted.');
  }, [showToast]);

  const handleRunDynoPull = useCallback(() => {
    if (assembledStage < 5) {
      showToast('Finish assembly first to run a dyno pull.');
      return;
    }
    setExplodeAmount(0);
    if (!engineRunning) {
      audioRef.current?.playStarter();
      audioRef.current?.startEngineLoop();
      stateRef.current.rpm = calcIdleRpm(engine);
      setEngineRunning(true);
    }
    stateRef.current.rpm = calcIdleRpm(engine);
    setDynoPullActive(true);
    setThrottle(1.0);
  }, [assembledStage, engine, engineRunning, showToast]);

  const handleSetStage = useCallback((nextStage: number) => {
    const clamped = Math.max(0, Math.min(6, nextStage));
    if (clamped > assembledStage) {
      audioRef.current?.playAssemblySnap();
    }
    if (clamped < 5 && engineRunning) {
      setEngineRunning(false);
      setDynoPullActive(false);
      audioRef.current?.stopEngineLoop();
    }
    setAssembledStage(clamped);
  }, [assembledStage, engineRunning]);

  const handleLaunchSpeedTest = useCallback(() => {
    if (assembledStage < 6) {
      showToast('Install the transmission (Stage 06) before speed testing.');
      return;
    }
    setExplodeAmount(0);
    const fresh = createInitialSpeedTestState(engine, trans, speedState.autoShift);
    fresh.running = true;
    stateRef.current.speedState = fresh;
    stateRef.current.engineRunning = true;
    setEngineRunning(true);
    setSpeedState(fresh);
    audioRef.current?.startEngineLoop();
    sceneRef.current?.setCameraPreset('transmission');
  }, [assembledStage, engine, speedState.autoShift, showToast, trans]);

  const handleResetSpeedTest = useCallback(() => {
    const fresh = createInitialSpeedTestState(engine, trans, speedState.autoShift);
    stateRef.current.speedState = fresh;
    setSpeedState(fresh);
    setThrottle(0.08);
  }, [engine, speedState.autoShift, trans]);

  const handleShift = useCallback((dir: 1 | -1) => {
    const cur = stateRef.current.speedState;
    if (!cur.running || cur.autoShift) return;
    const nextGear = Math.max(1, Math.min(trans.gearRatios.length, cur.gear + dir));
    if (nextGear !== cur.gear) {
      audioRef.current?.playShift();
      const updated: SpeedTestState = {
        ...cur,
        gear: nextGear,
        shiftingTimerSec: trans.shiftTimeMs / 1000,
        shiftCount: cur.shiftCount + 1,
        rpm: Math.max(
          calcIdleRpm(engine),
          calcRpmFromSpeedKmh(cur.speedKmh, trans.gearRatios[nextGear - 1], trans.finalDrive, trans.wheelDiameterIn)
        ),
      };
      stateRef.current.speedState = updated;
      setSpeedState(updated);
    }
  }, [engine, trans]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleCameraPreset = useCallback((view: CameraView) => {
    if (view === 'cutaway') {
      setCutawayMode(true);
    } else {
      setCutawayMode(false);
    }
    sceneRef.current?.setCameraPreset(view);
  }, []);

  const handleSelectPreset = useCallback((preset: EngineConfig) => {
    setEngine({ ...preset });
    stateRef.current.integrityPct = 100;
    stateRef.current.blown = false;
    stateRef.current.peakObservedRpm = 0;
    stateRef.current.peakObservedStress = 0;
    const freshSpeed = createInitialSpeedTestState(preset, trans, speedState.autoShift);
    stateRef.current.speedState = freshSpeed;
    setSpeedState(freshSpeed);
    audioRef.current?.playAssemblySnap();
    showToast(`Loaded reference: ${preset.name}`);
  }, [showToast, speedState.autoShift, trans]);

  const handleApplyAiDesign = useCallback((res: AiDesignResponse) => {
    const nextEngine = sanitizeEngineConfig(res.engine, engine);
    setEngine(nextEngine);
    if (res.transmission?.type && TRANSMISSION_PRESETS[res.transmission.type]) {
      const tPreset = TRANSMISSION_PRESETS[res.transmission.type];
      setTrans({
        ...tPreset,
        finalDrive: res.transmission.finalDrive ?? tPreset.finalDrive,
      });
    }
    setAssembledStage(6);
    setExplodeAmount(0);
    stateRef.current.integrityPct = 100;
    stateRef.current.blown = false;
    audioRef.current?.playAssemblySnap();
    showToast(`AI designed ${nextEngine.name}`);
  }, [engine, showToast]);

  const handleApplyAiTweaks = useCallback((tweaks: NonNullable<AiCritiqueResponse['recommendedTweaks']>) => {
    const { finalDrive, ...engineTweaks } = tweaks;
    const nextEngine = sanitizeEngineConfig({ ...engine, ...engineTweaks }, engine);
    setEngine(nextEngine);
    if (typeof finalDrive === 'number') {
      setTrans((prev) => ({
        ...prev,
        finalDrive: Math.min(5.1, Math.max(2.8, Math.round(finalDrive * 100) / 100)),
      }));
    }
    stateRef.current.integrityPct = 100;
    showToast('Applied AI chief engineer tune.');
  }, [engine, showToast]);

  const handleSaveBuild = useCallback(() => {
    const rec: SavedBuildRecord = {
      id: `save-${Date.now()}`,
      savedAt: new Date().toISOString(),
      engine,
      transmission: trans,
      peakHp: dyno.peakHp,
      peakTorqueNm: dyno.peakTorqueNm,
      time0to100: speedState.time0to100,
      quarterMileSec: speedState.quarterMileSec,
      topSpeedKmh: Math.round(speedState.peakSpeedKmh),
    };
    const next = [rec, ...savedBuilds].slice(0, 20);
    setSavedBuilds(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
    showToast(`Saved ${engine.name} to garage.`);
  }, [dyno.peakHp, dyno.peakTorqueNm, engine, savedBuilds, showToast, speedState, trans]);

  const handleLoadBuild = useCallback((rec: SavedBuildRecord) => {
    setEngine(rec.engine);
    setTrans(rec.transmission);
    setAssembledStage(6);
    setGarageOpen(false);
    showToast(`Loaded ${rec.engine.name}`);
  }, [showToast]);

  const handleDeleteBuild = useCallback((id: string) => {
    const next = savedBuilds.filter((r) => r.id !== id);
    setSavedBuilds(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }, [savedBuilds]);

  const handleRebuild = useCallback((reinforce: boolean) => {
    if (reinforce) {
      setEngine((prev) => ({
        ...prev,
        pistonDesign: prev.aspiration === 'na' ? 'ceramic_race' : 'dish_forged',
        blockMaterial: 'titanium_alloy',
        compressionRatio: prev.aspiration === 'na' ? prev.compressionRatio : Math.min(9.5, prev.compressionRatio),
        redlineRpm: Math.min(prev.redlineRpm, dyno.safeRedlineRpm + 200),
      }));
    }
    stateRef.current.blown = false;
    stateRef.current.integrityPct = 100;
    stateRef.current.fuelPct = 100;
    stateRef.current.oilLevelPct = 100;
    stateRef.current.peakObservedRpm = 0;
    stateRef.current.peakObservedStress = 0;
    setBlownStats(null);
    setPhase('playing');
    audioRef.current?.playAssemblySnap();
  }, [dyno.safeRedlineRpm]);

  // Global keyboard shortcuts & focus hygiene
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if (phase === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        handleStartFromTitle(false);
        return;
      }
      if (inInput) return;

      const k = e.key.toLowerCase();
      keysRef.current.add(k);

      if (k === 'm') handleToggleMute();
      else if (k === 'h' && phase === 'playing') setDockCollapsed((c) => !c);
      else if (k === 'e') handleShift(1);
      else if (k === 'q') handleShift(-1);
      else if (k === 'escape' && garageOpen) setGarageOpen(false);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    const onBlur = () => {
      keysRef.current.clear();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [garageOpen, handleShift, handleStartFromTitle, handleToggleMute, phase]);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#10141a]">
      {/* Isolated Full-Viewport 3D WebGL Canvas */}
      <div ref={mountRef} className="fixed inset-0 z-0" />

      {webglLost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#0e1217] text-slate-200 p-6 text-center">
          <div>
            <h2 className="font-display text-xl font-bold mb-2">3D Context Interrupted</h2>
            <p className="text-sm text-slate-400">Reload the page to restore the dyno cell viewport.</p>
          </div>
        </div>
      )}

      {/* Title Screen Overlay */}
      {phase === 'title' && (
        <TitleOverlay
          onStart={handleStartFromTitle}
          onOpenLegal={(t) => setLegalModalTab(t)}
        />
      )}

      {/* Active Game HUD (pointer-events: none wrapper so 3D orbit works everywhere!) */}
      {phase !== 'title' && (
        <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 md:p-4">
          {/* Top Perimeter Clusters */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-3">
            {/* Top-Left: Engine Identity & Hero Numeric Readouts */}
            <div className="pointer-events-auto bg-[#0e1217]/90 border border-slate-700/70 rounded-md px-3 py-1.5 sm:px-3.5 sm:py-2 shadow-lg flex sm:block items-center justify-between gap-3">
              <div className="flex items-baseline gap-2.5 min-w-0">
                <h1 className="font-display font-bold text-sm sm:text-lg text-slate-50 tracking-wide truncate">
                  {engine.name}
                </h1>
                <span className="hidden md:inline text-[11px] font-mono-num text-slate-400 whitespace-nowrap">
                  {engine.fuelType.toUpperCase()} · {engine.cylinders} cyl · {engine.layout === 'inline' ? 'STRAIGHT' : engine.layout === 'boxer' ? 'FLAT' : engine.layout === 'w' ? 'W-BLOCK' : engine.layout === 'v' ? `V ${engine.bankAngleDeg}°` : engine.layout.toUpperCase()} · {dyno.displacementL.toFixed(2)}L
                </span>
              </div>
              <div className="flex items-center gap-3 sm:gap-4 sm:mt-1 font-mono-num shrink-0">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-slate-500 mr-1">RPM</span>
                  <span className="text-sm sm:text-base font-bold text-slate-100">
                    {Math.round(hud.rpm).toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-slate-500 mr-1">Peak</span>
                  <span className="text-sm sm:text-base font-bold text-amber-400">{dyno.peakHp}</span>
                  <span className="text-[10px] sm:text-[11px] text-amber-400/80 ml-0.5">HP</span>
                </div>
                <div className="hidden sm:block">
                  <span className="text-[10px] uppercase tracking-wider text-slate-500 mr-1.5">Torque</span>
                  <span className="text-base font-bold text-sky-400">{dyno.peakTorqueNm}</span>
                  <span className="text-[11px] text-sky-400/80 ml-0.5">Nm</span>
                </div>
              </div>

              {/* Compact Always-Visible GREEN Fuel & RED Engine Oil Indicators */}
              <div className="hidden sm:flex items-center gap-3 mt-1.5 pt-1.5 border-t border-slate-800/80 text-[10px] font-mono-num">
                <div className="flex items-center gap-1.5">
                  <Fuel className="w-3 h-3 text-green-400 shrink-0" />
                  <span className="text-green-400 font-semibold">Fuel</span>
                  <div className="w-16 h-1.5 bg-slate-800 rounded overflow-hidden">
                    <div
                      className="h-full bg-green-500 transition-all duration-150"
                      style={{ width: `${Math.max(0, Math.min(100, hud.fuelPct))}%` }}
                    />
                  </div>
                  <span className="text-green-300 w-7 text-right">{Math.round(hud.fuelPct)}%</span>
                </div>

                <div className="flex items-center gap-1.5">
                  <Droplet className="w-3 h-3 text-red-400 shrink-0" />
                  <span className="text-red-400 font-semibold">Oil</span>
                  <div className="w-16 h-1.5 bg-slate-800 rounded overflow-hidden">
                    <div
                      className="h-full bg-red-500 transition-all duration-150"
                      style={{ width: `${Math.max(0, Math.min(100, hud.oilLevelPct))}%` }}
                    />
                  </div>
                  <span className="text-red-300 w-7 text-right">{Math.round(hud.oilLevelPct)}%</span>
                </div>
              </div>
            </div>

            {/* Top-Right: Mode Tabs + Compact Utility Buttons */}
            <div className="pointer-events-auto flex items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto">
              <nav
                aria-label="Workspace modes"
                className="flex items-center gap-0.5 bg-[#0e1217]/90 border border-slate-700/70 rounded-md p-1 shadow-lg overflow-x-auto"
              >
                {TAB_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={item.label}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        setTab(item.id);
                        setDockCollapsed(false);
                        if (item.id === 'speed') sceneRef.current?.setCameraPreset('transmission');
                        else if (item.id === 'assemble') sceneRef.current?.setCameraPreset('hero');
                      }}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="flex items-center gap-1.5 shrink-0">
                <PWAInstallButton />

                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Open saved garage"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setGarageOpen(true);
                  }}
                  className="p-2 bg-[#0e1217]/90 hover:bg-[#1c232f] border border-slate-700/70 rounded-md text-slate-200 cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleToggleMute();
                  }}
                  className="p-2 bg-[#0e1217]/90 hover:bg-[#1c232f] border border-slate-700/70 rounded-md text-slate-200 cursor-pointer"
                >
                  {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Privacy policy and app info"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setLegalModalTab('privacy');
                  }}
                  className="p-2 bg-[#0e1217]/90 hover:bg-[#1c232f] border border-slate-700/70 rounded-md text-slate-200 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Compact Floating Zoom Controls */}
          <div className="pointer-events-auto fixed right-3 sm:right-4 top-[116px] sm:top-[68px] z-20 flex flex-col gap-1">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Zoom in"
              title="Zoom in"
              onClick={(e) => {
                e.currentTarget.blur();
                sceneRef.current?.zoomBy(0.78);
              }}
              className="p-2 bg-[#0e1217]/90 hover:bg-[#1c232f] border border-slate-700/70 rounded-md text-slate-200 shadow-lg cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Zoom out"
              title="Zoom out"
              onClick={(e) => {
                e.currentTarget.blur();
                sceneRef.current?.zoomBy(1.28);
              }}
              className="p-2 bg-[#0e1217]/90 hover:bg-[#1c232f] border border-slate-700/70 rounded-md text-slate-200 shadow-lg cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Fit full engine"
              title="Fit full engine"
              onClick={(e) => {
                e.currentTarget.blur();
                setCutawayMode(false);
                sceneRef.current?.setCameraPreset('hero');
              }}
              className="p-2 bg-[#0e1217]/90 hover:bg-[#1c232f] border border-slate-700/70 rounded-md text-slate-200 shadow-lg cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Toggle cutaway view"
              title="Cutaway cross-section view"
              onClick={(e) => {
                e.currentTarget.blur();
                setCutawayMode((prev) => !prev);
              }}
              className={`p-2 border rounded-md shadow-lg cursor-pointer transition-colors ${
                cutawayMode
                  ? 'bg-amber-500 border-amber-400 text-slate-950'
                  : 'bg-[#0e1217]/90 hover:bg-[#1c232f] border-slate-700/70 text-amber-300'
              }`}
            >
              <Flame className="w-4 h-4" />
            </button>
          </div>

          {/* Subtle center-top toast */}
          {toast && (
            <div className="fixed top-20 left-1/2 -translate-x-1/2 z-40 pointer-events-none bg-[#11161f]/95 border border-amber-500/50 text-amber-100 px-4 py-1.5 rounded text-xs shadow-lg whitespace-nowrap">
              {toast}
            </div>
          )}

          {/* Unified Collapsible Bottom Control Dock */}
          <div className="flex flex-col items-center w-full">
            <button
              type="button"
              onClick={() => setDockCollapsed((c) => !c)}
              className="pointer-events-auto flex items-center gap-1.5 px-3 py-1 bg-[#0e1217]/92 hover:bg-[#18202c] border border-b-0 border-slate-700/80 rounded-t-md text-[11px] text-slate-300 font-display uppercase tracking-wider cursor-pointer"
            >
              {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              {dockCollapsed ? 'Show Controls' : 'Hide Controls'}
            </button>

            {!dockCollapsed && (
              <div className="pointer-events-auto w-full max-w-[1200px] bg-[#0e1217]/92 border border-slate-700/80 rounded-lg p-3 shadow-2xl max-h-[42vh] overflow-y-auto thin-scroll">
                {tab === 'design' && (
                  <DesignDock
                    config={engine}
                    dyno={dyno}
                    onChange={setEngine}
                    onSelectPreset={handleSelectPreset}
                  />
                )}
                {tab === 'assemble' && (
                  <AssembleDock
                    assembledStage={assembledStage}
                    explodeAmount={explodeAmount}
                    cutawayMode={cutawayMode}
                    onSetStage={handleSetStage}
                    onSetExplode={setExplodeAmount}
                    onCameraPreset={handleCameraPreset}
                  />
                )}
                {tab === 'dyno' && (
                  <DynoDock
                    config={engine}
                    dyno={dyno}
                    running={engineRunning}
                    rpm={hud.rpm}
                    liveHp={hud.liveHp}
                    liveTorque={hud.liveTorque}
                    liveBoost={hud.liveBoost}
                    throttle={throttle}
                    oilPsi={hud.oilPsi}
                    oilLevelPct={hud.oilLevelPct}
                    fuelPct={hud.fuelPct}
                    fuelFlowLph={hud.fuelFlowLph}
                    coolantC={hud.coolantC}
                    stressPct={hud.stressPct}
                    integrityPct={hud.integrityPct}
                    dynoPullActive={dynoPullActive}
                    assembledStage={assembledStage}
                    onToggleEngine={handleToggleEngine}
                    onThrottleChange={setThrottle}
                    onRunDynoPull={handleRunDynoPull}
                    onGoAssemble={() => setTab('assemble')}
                    onRefuel={handleRefuel}
                    onRefillOil={handleRefillOil}
                    timeScale={timeScale}
                    onTimeScaleChange={setTimeScale}
                    onCameraPreset={handleCameraPreset}
                    cutawayMode={cutawayMode}
                    onToggleCutaway={() => setCutawayMode((prev) => !prev)}
                  />
                )}
                {tab === 'speed' && (
                  <SpeedTestDock
                    engine={engine}
                    trans={trans}
                    speedState={speedState}
                    assembledStage={assembledStage}
                    onChangeTrans={(next) => {
                      setTrans(next);
                      const reset = createInitialSpeedTestState(engine, next, speedState.autoShift);
                      stateRef.current.speedState = reset;
                      setSpeedState(reset);
                    }}
                    onLaunch={handleLaunchSpeedTest}
                    onReset={handleResetSpeedTest}
                    onShift={handleShift}
                    onToggleAutoShift={() => {
                      const nextAuto = !speedState.autoShift;
                      const updated = { ...stateRef.current.speedState, autoShift: nextAuto };
                      stateRef.current.speedState = updated;
                      setSpeedState(updated);
                    }}
                  />
                )}
                {tab === 'ai' && (
                  <AiLabDock
                    engine={engine}
                    dyno={dyno}
                    trans={trans}
                    speedState={speedState}
                    onApplyDesign={handleApplyAiDesign}
                    onApplyTweaks={handleApplyAiTweaks}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Garage Save/Load Modal */}
      {garageOpen && (
        <GarageModal
          records={savedBuilds}
          currentName={engine.name}
          onSaveCurrent={handleSaveBuild}
          onLoad={handleLoadBuild}
          onDelete={handleDeleteBuild}
          onClose={() => setGarageOpen(false)}
        />
      )}

      {/* Engine Blown Modal */}
      {phase === 'gameover' && blownStats && (
        <EngineBlownModal
          engine={engine}
          peakRpm={blownStats.peakRpm}
          stressPct={blownStats.stressPct}
          onRebuild={() => handleRebuild(false)}
          onReinforceAndRebuild={() => handleRebuild(true)}
        />
      )}

      {/* Play Store Compliance Legal & App Info Modal */}
      {legalModalTab && (
        <LegalInfoModal
          initialTab={legalModalTab}
          savedCount={savedBuilds.length}
          onDeleteAllData={handleDeleteAllData}
          onClose={() => setLegalModalTab(null)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
