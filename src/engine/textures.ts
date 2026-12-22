import * as THREE from 'three';

export interface ProceduralTextureSet {
  floorAlbedo: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  brushedMetalBump: THREE.CanvasTexture;
  castMetalBump: THREE.CanvasTexture;
  wrinkleBump: THREE.CanvasTexture;
  honedBoreMap: THREE.CanvasTexture;
  radialMachinedBump: THREE.CanvasTexture;
  softGlowSprite: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  oilFlowMap: THREE.CanvasTexture;
  fuelFlowMap: THREE.CanvasTexture;
  braidedHoseBump: THREE.CanvasTexture;
  heatTintMap: THREE.CanvasTexture;
  flameWispMap: THREE.CanvasTexture;
  flameJetMap: THREE.CanvasTexture;
  cutawayMachinedMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Dyno cell epoxy-concrete / steel expansion grid floor texture
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fCtx = floorCanvas.getContext('2d')!;
  fCtx.fillStyle = '#12161d';
  fCtx.fillRect(0, 0, 512, 512);

  // Subtle concrete/epoxy mottling
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 14 + Math.floor(Math.random() * 14);
    fCtx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    fCtx.fillRect(x, y, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }

  // Subtle oil/rubber sheen streaks for workshop authenticity
  for (let i = 0; i < 24; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 20 + Math.random() * 55;
    const g = fCtx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(10, 14, 20, 0.22)');
    g.addColorStop(1, 'rgba(10, 14, 20, 0)');
    fCtx.fillStyle = g;
    fCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Dyno bay technical expansion seams
  fCtx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  fCtx.lineWidth = 2;
  for (let p = 0; p <= 512; p += 128) {
    fCtx.beginPath();
    fCtx.moveTo(p, 0);
    fCtx.lineTo(p, 512);
    fCtx.stroke();
    fCtx.beginPath();
    fCtx.moveTo(0, p);
    fCtx.lineTo(512, p);
    fCtx.stroke();
  }

  // Thin secondary grid
  fCtx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
  fCtx.lineWidth = 1;
  for (let p = 64; p < 512; p += 128) {
    fCtx.beginPath();
    fCtx.moveTo(p, 0);
    fCtx.lineTo(p, 512);
    fCtx.stroke();
    fCtx.beginPath();
    fCtx.moveTo(0, p);
    fCtx.lineTo(512, p);
    fCtx.stroke();
  }

  const floorAlbedo = new THREE.CanvasTexture(floorCanvas);
  floorAlbedo.colorSpace = THREE.SRGBColorSpace;
  floorAlbedo.wrapS = THREE.RepeatWrapping;
  floorAlbedo.wrapT = THREE.RepeatWrapping;
  floorAlbedo.repeat.set(8, 8);
  floorAlbedo.anisotropy = maxAnisotropy;

  // 2. Floor roughness variation
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#8e8e8e';
  rCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const g = 95 + Math.floor(Math.random() * 95);
    rCtx.fillStyle = `rgb(${g},${g},${g})`;
    rCtx.fillRect(x, y, 4, 4);
  }
  const floorRoughness = new THREE.CanvasTexture(roughCanvas);
  floorRoughness.wrapS = THREE.RepeatWrapping;
  floorRoughness.wrapT = THREE.RepeatWrapping;
  floorRoughness.repeat.set(8, 8);

  // 3. Brushed metal micro-relief bump map
  const brushCanvas = document.createElement('canvas');
  brushCanvas.width = 256;
  brushCanvas.height = 256;
  const bCtx = brushCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const shade = 102 + Math.floor(Math.random() * 54);
    bCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.fillRect(0, y, 256, 1);
  }
  const brushedMetalBump = new THREE.CanvasTexture(brushCanvas);
  brushedMetalBump.wrapS = THREE.RepeatWrapping;
  brushedMetalBump.wrapT = THREE.RepeatWrapping;
  brushedMetalBump.anisotropy = maxAnisotropy;

  // 4. Sand-cast iron / aluminum pebble grain bump map (block, oil pan, bellhousing)
  const castCanvas = document.createElement('canvas');
  castCanvas.width = 256;
  castCanvas.height = 256;
  const cCtx = castCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(256, 256);
  for (let i = 0; i < cImg.data.length; i += 4) {
    const n = 90 + Math.floor(Math.random() * 80);
    cImg.data[i] = n;
    cImg.data[i + 1] = n;
    cImg.data[i + 2] = n;
    cImg.data[i + 3] = 255;
  }
  cCtx.putImageData(cImg, 0, 0);
  const castMetalBump = new THREE.CanvasTexture(castCanvas);
  castMetalBump.wrapS = THREE.RepeatWrapping;
  castMetalBump.wrapT = THREE.RepeatWrapping;
  castMetalBump.repeat.set(3, 3);
  castMetalBump.anisotropy = maxAnisotropy;

  // 5. Wrinkle-paint finish bump map for realistic motorsport valve covers
  const wrinkleCanvas = document.createElement('canvas');
  wrinkleCanvas.width = 256;
  wrinkleCanvas.height = 256;
  const wCtx = wrinkleCanvas.getContext('2d')!;
  wCtx.fillStyle = '#787878';
  wCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const s = 60 + Math.floor(Math.random() * 135);
    wCtx.fillStyle = `rgb(${s},${s},${s})`;
    wCtx.fillRect(x, y, 2, 2);
  }
  const wrinkleBump = new THREE.CanvasTexture(wrinkleCanvas);
  wrinkleBump.wrapS = THREE.RepeatWrapping;
  wrinkleBump.wrapT = THREE.RepeatWrapping;
  wrinkleBump.repeat.set(2, 2);
  wrinkleBump.anisotropy = maxAnisotropy;

  // 6. Cross-hatch honed cylinder liner texture (ultra-authentic cutaway bore!)
  const honeCanvas = document.createElement('canvas');
  honeCanvas.width = 256;
  honeCanvas.height = 256;
  const hCtx = honeCanvas.getContext('2d')!;
  hCtx.fillStyle = '#cbd5e1';
  hCtx.fillRect(0, 0, 256, 256);
  hCtx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  hCtx.lineWidth = 1;
  for (let offset = -256; offset < 512; offset += 10) {
    hCtx.beginPath();
    hCtx.moveTo(offset, 0);
    hCtx.lineTo(offset + 256, 256);
    hCtx.stroke();
    hCtx.beginPath();
    hCtx.moveTo(offset + 256, 0);
    hCtx.lineTo(offset, 256);
    hCtx.stroke();
  }
  const honedBoreMap = new THREE.CanvasTexture(honeCanvas);
  honedBoreMap.colorSpace = THREE.SRGBColorSpace;
  honedBoreMap.wrapS = THREE.RepeatWrapping;
  honedBoreMap.wrapT = THREE.RepeatWrapping;
  honedBoreMap.repeat.set(3, 2);
  honedBoreMap.anisotropy = maxAnisotropy;

  // 7. Concentric radial machined bump for pulleys & flywheel
  const radCanvas = document.createElement('canvas');
  radCanvas.width = 256;
  radCanvas.height = 256;
  const rdCtx = radCanvas.getContext('2d')!;
  rdCtx.fillStyle = '#808080';
  rdCtx.fillRect(0, 0, 256, 256);
  for (let r = 2; r < 128; r += 2) {
    const shade = 95 + Math.floor(Math.random() * 68);
    rdCtx.strokeStyle = `rgb(${shade},${shade},${shade})`;
    rdCtx.lineWidth = 1.4;
    rdCtx.beginPath();
    rdCtx.arc(128, 128, r, 0, Math.PI * 2);
    rdCtx.stroke();
  }
  const radialMachinedBump = new THREE.CanvasTexture(radCanvas);
  radialMachinedBump.anisotropy = maxAnisotropy;

  // 8. Soft radial sprite texture for fuel spray mist, oil droplets, sparks & exhaust puffs
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 128;
  glowCanvas.height = 128;
  const gCtx = glowCanvas.getContext('2d')!;
  const gg = gCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  gg.addColorStop(0, 'rgba(255,255,255,1)');
  gg.addColorStop(0.32, 'rgba(255,255,255,0.75)');
  gg.addColorStop(0.7, 'rgba(255,255,255,0.18)');
  gg.addColorStop(1, 'rgba(255,255,255,0)');
  gCtx.fillStyle = gg;
  gCtx.fillRect(0, 0, 128, 128);
  const softGlowSprite = new THREE.CanvasTexture(glowCanvas);

  // 9. Soft radial contact shadow disc beneath engine stand
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(128, 128, 10, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.38)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 256, 256);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  // 10. Continuous viscous RED engine oil stream texture (scrolls smoothly along TubeGeometry UVs)
  const oilCanvas = document.createElement('canvas');
  oilCanvas.width = 512;
  oilCanvas.height = 128;
  const oCtx = oilCanvas.getContext('2d')!;
  const oGrad = oCtx.createLinearGradient(0, 0, 0, 128);
  oGrad.addColorStop(0, '#4c070b');
  oGrad.addColorStop(0.28, '#991b1b');
  oGrad.addColorStop(0.5, '#dc2626');
  oGrad.addColorStop(0.72, '#991b1b');
  oGrad.addColorStop(1, '#4c070b');
  oCtx.fillStyle = oGrad;
  oCtx.fillRect(0, 0, 512, 128);
  // Seamless longitudinal laminar viscosity streaks (tile cleanly horizontally across 512px)
  for (let i = 0; i < 46; i++) {
    const y = Math.random() * 128;
    const h = 3 + Math.random() * 8;
    const x0 = Math.random() * 512;
    const len = 70 + Math.random() * 160;
    const bright = i % 3 === 0 ? 'rgba(254, 150, 150, 0.36)' : 'rgba(65, 5, 8, 0.32)';
    const drawStreak = (ox: number) => {
      const sg = oCtx.createLinearGradient(ox, y, ox + len, y);
      sg.addColorStop(0, 'rgba(0,0,0,0)');
      sg.addColorStop(0.35, bright);
      sg.addColorStop(0.7, bright);
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      oCtx.fillStyle = sg;
      oCtx.fillRect(ox, y, len, h);
    };
    drawStreak(x0);
    if (x0 + len > 512) drawStreak(x0 - 512);
  }
  const oilFlowMap = new THREE.CanvasTexture(oilCanvas);
  oilFlowMap.colorSpace = THREE.SRGBColorSpace;
  oilFlowMap.wrapS = THREE.RepeatWrapping;
  oilFlowMap.wrapT = THREE.RepeatWrapping;
  oilFlowMap.repeat.set(3, 1);
  oilFlowMap.anisotropy = maxAnisotropy;

  // 11. Continuous pressurized EMERALD GREEN fuel stream texture (scrolls smoothly along TubeGeometry UVs)
  const fuelCanvas = document.createElement('canvas');
  fuelCanvas.width = 512;
  fuelCanvas.height = 128;
  const flCtx = fuelCanvas.getContext('2d')!;
  const flGrad = flCtx.createLinearGradient(0, 0, 0, 128);
  flGrad.addColorStop(0, '#063d1e');
  flGrad.addColorStop(0.28, '#15803d');
  flGrad.addColorStop(0.5, '#22c55e');
  flGrad.addColorStop(0.72, '#15803d');
  flGrad.addColorStop(1, '#063d1e');
  flCtx.fillStyle = flGrad;
  flCtx.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 54; i++) {
    const y = Math.random() * 128;
    const h = 2 + Math.random() * 6;
    const x0 = Math.random() * 512;
    const len = 55 + Math.random() * 150;
    const bright = i % 3 === 0 ? 'rgba(187, 247, 208, 0.42)' : 'rgba(5, 46, 22, 0.34)';
    const drawStreak = (ox: number) => {
      const sg = flCtx.createLinearGradient(ox, y, ox + len, y);
      sg.addColorStop(0, 'rgba(0,0,0,0)');
      sg.addColorStop(0.35, bright);
      sg.addColorStop(0.7, bright);
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      flCtx.fillStyle = sg;
      flCtx.fillRect(ox, y, len, h);
    };
    drawStreak(x0);
    if (x0 + len > 512) drawStreak(x0 - 512);
  }
  const fuelFlowMap = new THREE.CanvasTexture(fuelCanvas);
  fuelFlowMap.colorSpace = THREE.SRGBColorSpace;
  fuelFlowMap.wrapS = THREE.RepeatWrapping;
  fuelFlowMap.wrapT = THREE.RepeatWrapping;
  fuelFlowMap.repeat.set(3.5, 1);
  fuelFlowMap.anisotropy = maxAnisotropy;

  // 12. Braided stainless steel hose weave bump map
  const braidCanvas = document.createElement('canvas');
  braidCanvas.width = 128;
  braidCanvas.height = 128;
  const brCtx = braidCanvas.getContext('2d')!;
  brCtx.fillStyle = '#555555';
  brCtx.fillRect(0, 0, 128, 128);
  brCtx.strokeStyle = '#d4d4d4';
  brCtx.lineWidth = 3;
  for (let p = -128; p < 256; p += 16) {
    brCtx.beginPath();
    brCtx.moveTo(p, 0);
    brCtx.lineTo(p + 128, 128);
    brCtx.stroke();
    brCtx.beginPath();
    brCtx.moveTo(p + 128, 0);
    brCtx.lineTo(p, 128);
    brCtx.stroke();
  }
  const braidedHoseBump = new THREE.CanvasTexture(braidCanvas);
  braidedHoseBump.wrapS = THREE.RepeatWrapping;
  braidedHoseBump.wrapT = THREE.RepeatWrapping;
  braidedHoseBump.repeat.set(8, 2);
  braidedHoseBump.anisotropy = maxAnisotropy;

  // 13. Exhaust header heat-cycled stainless/titanium gradient
  const heatCanvas = document.createElement('canvas');
  heatCanvas.width = 256;
  heatCanvas.height = 64;
  const htCtx = heatCanvas.getContext('2d')!;
  const htGrad = htCtx.createLinearGradient(0, 0, 256, 0);
  htGrad.addColorStop(0, '#7e6a59');
  htGrad.addColorStop(0.2, '#a6825b');
  htGrad.addColorStop(0.45, '#8c7d88');
  htGrad.addColorStop(0.7, '#b59268');
  htGrad.addColorStop(1, '#78716c');
  htCtx.fillStyle = htGrad;
  htCtx.fillRect(0, 0, 256, 64);
  // Subtle TIG weld seam bands
  htCtx.fillStyle = 'rgba(40, 32, 48, 0.35)';
  for (const wx of [34, 96, 162, 214]) {
    htCtx.fillRect(wx, 0, 4, 64);
  }
  const heatTintMap = new THREE.CanvasTexture(heatCanvas);
  heatTintMap.colorSpace = THREE.SRGBColorSpace;
  heatTintMap.wrapS = THREE.RepeatWrapping;
  heatTintMap.wrapT = THREE.RepeatWrapping;
  heatTintMap.anisotropy = maxAnisotropy;

  // 14. Turbulent swirling combustion fireball wisp texture (white-hot -> lemon-yellow -> fiery orange)
  const flameCanvas = document.createElement('canvas');
  flameCanvas.width = 256;
  flameCanvas.height = 256;
  const fmCtx = flameCanvas.getContext('2d')!;
  fmCtx.clearRect(0, 0, 256, 256);
  const fGrad = fmCtx.createRadialGradient(128, 128, 6, 128, 128, 118);
  fGrad.addColorStop(0, 'rgba(255, 255, 240, 1)');
  fGrad.addColorStop(0.24, 'rgba(255, 232, 108, 0.94)');
  fGrad.addColorStop(0.55, 'rgba(255, 134, 24, 0.72)');
  fGrad.addColorStop(0.8, 'rgba(186, 54, 10, 0.28)');
  fGrad.addColorStop(1, 'rgba(120, 20, 0, 0)');
  fmCtx.fillStyle = fGrad;
  fmCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 36; i++) {
    const ang = (i / 36) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
    const dist = 16 + Math.random() * 68;
    const cx = 128 + Math.cos(ang) * dist;
    const cy = 128 + Math.sin(ang) * dist;
    const rr = 14 + Math.random() * 34;
    const wGrad = fmCtx.createRadialGradient(cx, cy, 2, cx, cy, rr);
    wGrad.addColorStop(0, i % 3 === 0 ? 'rgba(255, 252, 224, 0.48)' : 'rgba(255, 168, 42, 0.36)');
    wGrad.addColorStop(1, 'rgba(255, 80, 0, 0)');
    fmCtx.fillStyle = wGrad;
    fmCtx.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
  }
  const flameWispMap = new THREE.CanvasTexture(flameCanvas);
  flameWispMap.colorSpace = THREE.SRGBColorSpace;

  // 15. Vertical downward ignition torch plume texture
  const jetCanvas = document.createElement('canvas');
  jetCanvas.width = 128;
  jetCanvas.height = 256;
  const jCtx = jetCanvas.getContext('2d')!;
  jCtx.clearRect(0, 0, 128, 256);
  const jGrad = jCtx.createRadialGradient(64, 126, 6, 64, 128, 126);
  jGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  jGrad.addColorStop(0.26, 'rgba(255, 240, 130, 0.92)');
  jGrad.addColorStop(0.6, 'rgba(255, 132, 20, 0.54)');
  jGrad.addColorStop(1, 'rgba(200, 50, 0, 0)');
  jCtx.save();
  jCtx.translate(64, 128);
  jCtx.scale(0.55, 1.0);
  jCtx.translate(-64, -128);
  jCtx.fillStyle = jGrad;
  jCtx.fillRect(-32, 0, 192, 256);
  jCtx.restore();
  const flameJetMap = new THREE.CanvasTexture(jetCanvas);
  flameJetMap.colorSpace = THREE.SRGBColorSpace;

  // 16. CNC fly-cut machined silver aluminum cutaway surface texture
  const cutCanvas = document.createElement('canvas');
  cutCanvas.width = 256;
  cutCanvas.height = 256;
  const ctCtx = cutCanvas.getContext('2d')!;
  ctCtx.fillStyle = '#c4cbd4';
  ctCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const shade = 186 + Math.floor(Math.sin(y * 0.14) * 10 + (Math.random() - 0.5) * 12);
    ctCtx.fillStyle = `rgb(${shade},${shade + 3},${shade + 7})`;
    ctCtx.fillRect(0, y, 256, 2);
  }
  const cutawayMachinedMap = new THREE.CanvasTexture(cutCanvas);
  cutawayMachinedMap.colorSpace = THREE.SRGBColorSpace;
  cutawayMachinedMap.wrapS = THREE.RepeatWrapping;
  cutawayMachinedMap.wrapT = THREE.RepeatWrapping;
  cutawayMachinedMap.anisotropy = maxAnisotropy;

  return {
    floorAlbedo,
    floorRoughness,
    brushedMetalBump,
    castMetalBump,
    wrinkleBump,
    honedBoreMap,
    radialMachinedBump,
    softGlowSprite,
    contactShadow,
    oilFlowMap,
    fuelFlowMap,
    braidedHoseBump,
    heatTintMap,
    flameWispMap,
    flameJetMap,
    cutawayMachinedMap,
    dispose: () => {
      floorAlbedo.dispose();
      floorRoughness.dispose();
      brushedMetalBump.dispose();
      castMetalBump.dispose();
      wrinkleBump.dispose();
      honedBoreMap.dispose();
      radialMachinedBump.dispose();
      softGlowSprite.dispose();
      contactShadow.dispose();
      oilFlowMap.dispose();
      fuelFlowMap.dispose();
      braidedHoseBump.dispose();
      heatTintMap.dispose();
      flameWispMap.dispose();
      flameJetMap.dispose();
      cutawayMachinedMap.dispose();
    },
  };
}
