import * as THREE from 'three';
import type { Agent, RobotExpression } from '../types/luma';

export interface RobotRig {
  group: THREE.Group;
  headPivot: THREE.Group;
  leftEar: THREE.Group;
  rightEar: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  visorScreenMat: THREE.MeshBasicMaterial;
  visorCanvas: HTMLCanvasElement;
  visorCtx: CanvasRenderingContext2D;
  visorTexture: THREE.CanvasTexture;
  hitBox: THREE.Mesh;
  baseY: number;
  phaseOffset: number;
  lastExpression: RobotExpression;
  lastBlinkBucket: number;
  dispose: () => void;
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);
  return shape;
}

export function drawRobotFaceCanvas(
  ctx: CanvasRenderingContext2D,
  expression: RobotExpression,
  accentHex: string,
  blink: boolean,
  tickPhase: number
) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;

  // Deep obsidian visor screen
  ctx.fillStyle = '#07080B';
  ctx.fillRect(0, 0, w, h);

  // Subtle pixel grid matrix backdrop
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  const step = 12;
  for (let gx = 8; gx < w; gx += step) {
    for (let gy = 8; gy < h; gy += step) {
      ctx.fillRect(gx, gy, 8, 8);
    }
  }

  const eyeColor = expression === 'error' ? '#EF4444' : expression === 'alert' ? '#F59E0B' : '#FFFFFF';
  const glowColor = expression === 'error' ? '#EF4444' : accentHex;

  ctx.save();
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 12;
  ctx.fillStyle = eyeColor;

  // Helper to draw crisp LED pixel blocks (inspired by Image 4 & Image 5)
  const drawPixelMatrix = (cx: number, cy: number, pattern: number[][], cellSize = 10, gap = 2) => {
    const rows = pattern.length;
    const cols = pattern[0].length;
    const startX = cx - (cols * (cellSize + gap) - gap) / 2;
    const startY = cy - (rows * (cellSize + gap) - gap) / 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (pattern[r][c] === 1) {
          ctx.fillRect(
            startX + c * (cellSize + gap),
            startY + r * (cellSize + gap),
            cellSize,
            cellSize
          );
        }
      }
    }
  };

  if (blink) {
    // Crisp closed-lid blink line
    const blinkPattern = [[1, 1, 1, 1]];
    drawPixelMatrix(w * 0.32, h * 0.5, blinkPattern, 11, 2);
    drawPixelMatrix(w * 0.68, h * 0.5, blinkPattern, 11, 2);
  } else if (expression === 'happy') {
    const arc = [
      [0, 1, 1, 0],
      [1, 0, 0, 1],
      [0, 0, 0, 0],
    ];
    drawPixelMatrix(w * 0.32, h * 0.48, arc, 11, 2);
    drawPixelMatrix(w * 0.68, h * 0.48, arc, 11, 2);
    // Small smile
    drawPixelMatrix(w * 0.5, h * 0.69, [[1, 1, 1]], 8, 2);
  } else if (expression === 'alert' || expression === 'error') {
    const leftAlert = [
      [1, 0, 0, 0],
      [0, 1, 1, 0],
      [0, 1, 1, 1],
    ];
    const rightAlert = [
      [0, 0, 0, 1],
      [0, 1, 1, 0],
      [1, 1, 1, 0],
    ];
    drawPixelMatrix(w * 0.32, h * 0.48, leftAlert, 11, 2);
    drawPixelMatrix(w * 0.68, h * 0.48, rightAlert, 11, 2);
  } else if (expression === 'working') {
    const scanShift = Math.round(Math.sin(tickPhase * 4) * 1);
    const bar = [
      [1, 1, 1, 1],
      [1, 1, 1, 1],
    ];
    drawPixelMatrix(w * 0.32 + scanShift * 6, h * 0.48, bar, 11, 2);
    drawPixelMatrix(w * 0.68 + scanShift * 6, h * 0.48, bar, 11, 2);
    // Activity dot strip
    ctx.fillStyle = accentHex;
    for (let i = 0; i < 4; i++) {
      ctx.globalAlpha = ((Math.floor(tickPhase * 6) + i) % 4 === 0) ? 1 : 0.25;
      ctx.fillRect(w * 0.38 + i * 16, h * 0.72, 10, 6);
    }
    ctx.globalAlpha = 1;
  } else if (expression === 'exploring') {
    const offset = Math.sin(tickPhase * 2.2) * 8;
    const eye = [
      [0, 1, 1, 0],
      [1, 1, 1, 1],
      [1, 1, 1, 1],
      [0, 1, 1, 0],
    ];
    drawPixelMatrix(w * 0.32 + offset, h * 0.48, eye, 10, 2);
    drawPixelMatrix(w * 0.68 + offset, h * 0.48, eye, 10, 2);
  } else if (expression === 'idle') {
    const halfLid = [
      [1, 1, 1, 1],
    ];
    drawPixelMatrix(w * 0.32, h * 0.54, halfLid, 11, 2);
    drawPixelMatrix(w * 0.68, h * 0.54, halfLid, 11, 2);
  } else {
    // Normal bright friendly grid eyes (inspired by Image 5)
    const normalEye = [
      [1, 1, 1, 1],
      [1, 1, 1, 1],
      [1, 1, 1, 1],
      [1, 1, 1, 1],
    ];
    drawPixelMatrix(w * 0.32, h * 0.5, normalEye, 9, 2);
    drawPixelMatrix(w * 0.68, h * 0.5, normalEye, 9, 2);
  }

  ctx.restore();
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.75)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildAgentRobot(
  agent: Agent,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): RobotRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const group = new THREE.Group();
  group.name = `agent-${agent.id}`;

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.92, 0);
  group.add(headPivot);

  // 1. Primary Silhouette: Sculpted Beveled Ceramic Chassis
  const shellShape = createRoundedRectShape(1.18, 0.96, 0.34);
  const shellGeo = track(
    new THREE.ExtrudeGeometry(shellShape, {
      depth: 0.62,
      bevelEnabled: true,
      bevelSegments: 5,
      steps: 1,
      bevelSize: 0.14,
      bevelThickness: 0.14,
      curveSegments: 16,
    })
  );
  shellGeo.center();

  const shellMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(agent.color),
      roughness: 0.18,
      metalness: 0.12,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    })
  );
  const shellMesh = new THREE.Mesh(shellGeo, shellMat);
  shellMesh.castShadow = !isSoftwareGl;
  shellMesh.receiveShadow = !isSoftwareGl;
  headPivot.add(shellMesh);

  // 2. Secondary Detail: Recessed Metallic Visor Frame
  const bezelShape = createRoundedRectShape(0.96, 0.72, 0.24);
  const bezelGeo = track(
    new THREE.ExtrudeGeometry(bezelShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.03,
      bevelThickness: 0.03,
      curveSegments: 14,
    })
  );
  bezelGeo.center();
  const titaniumMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd4d8df,
      roughness: 0.22,
      metalness: 0.9,
    })
  );
  const bezelMesh = new THREE.Mesh(bezelGeo, titaniumMat);
  bezelMesh.position.set(0, 0, 0.42);
  headPivot.add(bezelMesh);

  // 3. Visor LED Matrix Screen (Dynamic CanvasTexture)
  const visorCanvas = document.createElement('canvas');
  visorCanvas.width = 256;
  visorCanvas.height = 192;
  const visorCtx = visorCanvas.getContext('2d')!;
  drawRobotFaceCanvas(visorCtx, agent.expression, agent.accentColor, false, 0);

  const visorTexture = track(new THREE.CanvasTexture(visorCanvas));
  visorTexture.colorSpace = THREE.SRGBColorSpace;
  visorTexture.anisotropy = maxAnisotropy;

  const visorScreenGeo = track(new THREE.PlaneGeometry(0.84, 0.6));
  const visorScreenMat = track(
    new THREE.MeshBasicMaterial({
      map: visorTexture,
    })
  );
  const visorScreen = new THREE.Mesh(visorScreenGeo, visorScreenMat);
  visorScreen.position.set(0, 0, 0.486);
  headPivot.add(visorScreen);

  // 4. Outer Glossy Optical Glass Cover
  const glassGeo = track(new THREE.PlaneGeometry(0.88, 0.64));
  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0a0d12,
      roughness: 0.05,
      metalness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: isSoftwareGl ? 0.22 : 0.28,
      depthWrite: false,
    })
  );
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  glassMesh.position.set(0, 0, 0.495);
  glassMesh.renderOrder = 2;
  headPivot.add(glassMesh);

  // 5. Brushed Titanium Side Earpieces / Headphones (LatheGeometry)
  const earPoints = [
    new THREE.Vector2(0.0, -0.14),
    new THREE.Vector2(0.24, -0.14),
    new THREE.Vector2(0.27, -0.06),
    new THREE.Vector2(0.27, 0.06),
    new THREE.Vector2(0.22, 0.14),
    new THREE.Vector2(0.14, 0.18),
    new THREE.Vector2(0.0, 0.18),
  ];
  const earGeo = track(new THREE.LatheGeometry(earPoints, 24));
  const earDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e222a,
      roughness: 0.45,
      metalness: 0.45,
    })
  );

  const buildEarAssembly = (side: -1 | 1) => {
    const earGroup = new THREE.Group();
    const outer = new THREE.Mesh(earGeo, titaniumMat);
    outer.rotation.z = side * (Math.PI / 2);
    outer.castShadow = !isSoftwareGl;
    earGroup.add(outer);

    const innerCapGeo = track(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 20));
    const innerCap = new THREE.Mesh(innerCapGeo, earDarkMat);
    innerCap.rotation.z = Math.PI / 2;
    innerCap.position.x = side * 0.17;
    earGroup.add(innerCap);

    earGroup.position.set(side * 0.74, 0.02, 0);
    return earGroup;
  };

  const leftEar = buildEarAssembly(-1);
  const rightEar = buildEarAssembly(1);
  headPivot.add(leftEar, rightEar);

  // 6. Top Tactical Crest / Antenna Variant per Agent Role
  const beaconMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(agent.accentColor),
      emissive: new THREE.Color(agent.color),
      emissiveIntensity: agent.status === 'paused' ? 0.25 : 1.15,
      roughness: 0.2,
      metalness: 0.2,
    })
  );

  if (agent.chassisStyle === 'orchestrator') {
    // LUMA crown crest arch
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.36, 0.56, 0),
      new THREE.Vector3(0, 0.74, 0),
      new THREE.Vector3(0.36, 0.56, 0),
    ]);
    const archGeo = track(new THREE.TubeGeometry(curve, 16, 0.045, 10, false));
    const arch = new THREE.Mesh(archGeo, titaniumMat);
    headPivot.add(arch);

    const gemGeo = track(new THREE.OctahedronGeometry(0.09, 0));
    const gem = new THREE.Mesh(gemGeo, beaconMat);
    gem.position.set(0, 0.78, 0);
    headPivot.add(gem);
  } else if (agent.chassisStyle === 'scout') {
    // Dual radar antenna stalks
    const stalkGeo = track(new THREE.CylinderGeometry(0.022, 0.032, 0.3, 12));
    const bulbGeo = track(new THREE.SphereGeometry(0.055, 14, 14));
    [-0.22, 0.22].forEach((x) => {
      const stalk = new THREE.Mesh(stalkGeo, titaniumMat);
      stalk.position.set(x, 0.68, -0.05);
      const bulb = new THREE.Mesh(bulbGeo, beaconMat);
      bulb.position.set(x, 0.85, -0.05);
      headPivot.add(stalk, bulb);
    });
  } else {
    // Sleek single core sensor beacon
    const baseGeo = track(new THREE.CylinderGeometry(0.14, 0.18, 0.08, 18));
    const base = new THREE.Mesh(baseGeo, earDarkMat);
    base.position.set(0, 0.6, 0);
    const ringGeo = track(new THREE.TorusGeometry(0.09, 0.025, 10, 24));
    const ring = new THREE.Mesh(ringGeo, beaconMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.66, 0);
    headPivot.add(base, ring);
  }

  // 7. Grounded Pedestal Collar & Soft Contact Shadow
  const collarGeo = track(new THREE.TorusGeometry(0.56, 0.04, 12, 36));
  const collar = new THREE.Mesh(collarGeo, earDarkMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.12, 0);
  group.add(collar);

  const ringGlowGeo = track(new THREE.RingGeometry(0.58, 0.64, 36));
  const ringGlowMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(agent.color),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: agent.status === 'paused' ? 0.2 : 0.65,
    })
  );
  const ringGlow = new THREE.Mesh(ringGlowGeo, ringGlowMat);
  ringGlow.rotation.x = -Math.PI / 2;
  ringGlow.position.set(0, 0.02, 0);
  group.add(ringGlow);

  const shadowTex = track(createContactShadowTexture());
  const shadowPlaneGeo = track(new THREE.PlaneGeometry(1.9, 1.9));
  const shadowPlaneMat = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    })
  );
  const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0, 0.008, 0);
  group.add(shadowPlane);

  // 8. Invisible simplified raycast hit proxy (Layer 1)
  const hitGeo = track(new THREE.BoxGeometry(1.75, 1.75, 1.25));
  const hitMat = track(new THREE.MeshBasicMaterial({ visible: false }));
  const hitBox = new THREE.Mesh(hitGeo, hitMat);
  hitBox.position.set(0, 0.88, 0);
  hitBox.layers.set(1);
  hitBox.userData.agentId = agent.id;
  group.add(hitBox);

  const phaseOffset = Math.random() * Math.PI * 2;

  return {
    group,
    headPivot,
    leftEar,
    rightEar,
    beaconMat,
    visorScreenMat,
    visorCanvas,
    visorCtx,
    visorTexture,
    hitBox,
    baseY: 0.92,
    phaseOffset,
    lastExpression: agent.expression,
    lastBlinkBucket: -1,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
