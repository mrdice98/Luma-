import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Eye, EyeOff, Focus, Layers, RotateCcw } from 'lucide-react';
import type { Agent } from '../types/luma';
import { buildAgentRobot, drawRobotFaceCanvas, type RobotRig } from './robotFactory';

interface AgentStage3DProps {
  agents: Agent[];
  selectedAgentId: string;
  onSelectAgent: (agentId: string) => void;
  activeWorkflowOrder?: string[];
  compact?: boolean;
}

// Pre-allocated scratch math objects (zero GC in render loop)
const _vec3 = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _pointer = new THREE.Vector2();

type CameraMode = 'overview' | 'focus' | 'top';

export const AgentStage3D: React.FC<AgentStage3DProps> = ({
  agents,
  selectedAgentId,
  onSelectAgent,
  activeWorkflowOrder = ['scout', 'forge', 'pulse', 'guardian', 'luma', 'executor'],
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const agentsRef = useRef<Agent[]>(agents);
  const selectedIdRef = useRef<string>(selectedAgentId);
  const onSelectRef = useRef(onSelectAgent);

  agentsRef.current = agents;
  selectedIdRef.current = selectedAgentId;
  onSelectRef.current = onSelectAgent;

  const [cameraMode, setCameraMode] = useState<CameraMode>('overview');
  const cameraModeRef = useRef<CameraMode>('overview');
  const transitionActiveRef = useRef<boolean>(false);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [webglError, setWebglError] = useState(false);

  const switchCameraMode = (mode: CameraMode) => {
    cameraModeRef.current = mode;
    transitionActiveRef.current = true;
    setCameraMode(mode);
  };

  useEffect(() => {
    transitionActiveRef.current = true;
  }, [selectedAgentId]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Software WebGL probe
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 460;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0c10);
    scene.fog = new THREE.FogExp2(0x0b0c10, 0.042);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 4.4, 9.6);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minDistance = 2.6;
    controls.maxDistance = 16;
    controls.target.set(0, 0.8, 0);

    controls.addEventListener('start', () => {
      transitionActiveRef.current = false;
    });

    // Three-point studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0x8bb6ff, 0x1a1512, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1e0, 2.2);
    keyLight.position.set(5, 8, 6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -7;
    keyLight.shadow.camera.right = 7;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -7;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xff6b35, 1.4);
    rimLight.position.set(-6, 4, -5);
    scene.add(rimLight);

    // Stage floor + subtle radial grid
    const floorGeo = new THREE.CircleGeometry(14, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0f1117,
      roughness: 0.78,
      metalness: 0.18,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = !isSoftwareGl;
    scene.add(floor);

    const gridHelper = new THREE.GridHelper(20, 24, 0x2a2f3d, 0x181b24);
    gridHelper.position.y = 0.004;
    (gridHelper.material as THREE.Material).polygonOffset = true;
    (gridHelper.material as THREE.Material).polygonOffsetFactor = -1;
    (gridHelper.material as THREE.Material).polygonOffsetUnits = -1;
    scene.add(gridHelper);

    // Build agent rigs in a command arc around LUMA
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const rigs = new Map<string, RobotRig>();
    const agentPositions = new Map<string, THREE.Vector3>();
    const clickables: THREE.Object3D[] = [];

    const currentAgents = agentsRef.current;
    const specialists = currentAgents.filter((a) => a.id !== 'luma');

    currentAgents.forEach((agent) => {
      const rig = buildAgentRobot(agent, maxAniso, isSoftwareGl);
      const pos = new THREE.Vector3();

      if (agent.id === 'luma') {
        pos.set(0, 0, 0.2);
        rig.group.scale.setScalar(1.16);
      } else {
        const sIdx = specialists.findIndex((s) => s.id === agent.id);
        const total = Math.max(specialists.length, 1);
        const angle = -Math.PI * 0.85 + (sIdx / Math.max(total - 1, 1)) * Math.PI * 0.7;
        const radius = 3.55;
        pos.set(Math.sin(angle) * radius, 0, Math.cos(angle) * radius - 0.3);
        rig.group.lookAt(0, 0, 1.8);
      }

      rig.group.position.copy(pos);
      scene.add(rig.group);
      rigs.set(agent.id, rig);
      agentPositions.set(agent.id, pos);
      clickables.push(rig.hitBox);
    });

    // Selection halo ring
    const selectionRingGeo = new THREE.RingGeometry(0.76, 0.85, 48);
    const selectionRingMat = new THREE.MeshBasicMaterial({
      color: 0xff5a1f,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const selectionRing = new THREE.Mesh(selectionRingGeo, selectionRingMat);
    selectionRing.rotation.x = -Math.PI / 2;
    selectionRing.position.y = 0.025;
    scene.add(selectionRing);

    // Animated pipeline conduits between workflow agents
    const conduitMeshes: { dispose: () => void }[] = [];
    const pulsePackets: {
      mesh: THREE.Mesh;
      curve: THREE.QuadraticBezierCurve3;
      offset: number;
    }[] = [];

    const packetGeo = new THREE.SphereGeometry(0.065, 12, 12);
    const packetMat = new THREE.MeshBasicMaterial({ color: 0xff8a5b });

    for (let i = 0; i < activeWorkflowOrder.length - 1; i++) {
      const fromPos = agentPositions.get(activeWorkflowOrder[i]);
      const toPos = agentPositions.get(activeWorkflowOrder[i + 1]);
      if (!fromPos || !toPos) continue;

      const mid = fromPos.clone().add(toPos).multiplyScalar(0.5);
      mid.y += 0.55;
      const start = fromPos.clone().setY(0.42);
      const end = toPos.clone().setY(0.42);

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.018, 8, false);
      const isExecutorLink = activeWorkflowOrder[i + 1] === 'executor';
      const tubeMat = new THREE.MeshBasicMaterial({
        color: isExecutorLink ? 0x475569 : 0xff5a1f,
        transparent: true,
        opacity: isExecutorLink ? 0.35 : 0.6,
      });
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      scene.add(tube);
      conduitMeshes.push(tubeGeo, tubeMat);

      if (!isExecutorLink) {
        const packet = new THREE.Mesh(packetGeo, packetMat);
        scene.add(packet);
        pulsePackets.push({ mesh: packet, curve, offset: i * 0.22 });
      }
    }

    // Raycasting for clicking agents in 3D
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);

    let pointerDownPos = { x: 0, y: 0 };
    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return;
      const rect = canvas.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_pointer, camera);
      const hits = raycaster.intersectObjects(clickables, false);
      if (hits.length > 0) {
        const hitAgentId = hits[0].object.userData.agentId as string;
        if (hitAgentId) {
          onSelectRef.current(hitAgentId);
        }
      }
    };

    let lastHoverCheck = 0;
    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;
      const rect = canvas.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_pointer, camera);
      const hits = raycaster.intersectObjects(clickables, false);
      canvas.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointermove', onPointerMove);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 460;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();

      // Update each robot rig kinematics & LED expression
      agentsRef.current.forEach((agent) => {
        const rig = rigs.get(agent.id);
        if (!rig) return;

        const isPaused = agent.status === 'paused';
        const bobSpeed = agent.status === 'working' || agent.status === 'thinking' ? 2.6 : 1.5;
        const bobAmp = isPaused ? 0.015 : 0.06;
        rig.headPivot.position.y = rig.baseY + Math.sin(elapsed * bobSpeed + rig.phaseOffset) * bobAmp;
        rig.headPivot.rotation.z = Math.sin(elapsed * 0.9 + rig.phaseOffset) * (isPaused ? 0.01 : 0.035);

        if (agent.status === 'thinking' || agent.status === 'working') {
          rig.headPivot.rotation.y = Math.sin(elapsed * 1.4 + rig.phaseOffset) * 0.12;
        } else {
          rig.headPivot.rotation.y = THREE.MathUtils.damp(rig.headPivot.rotation.y, 0, 5, dt);
        }

        // Update visor texture when expression, blink, or animated state ticks
        const blinkCycle = (elapsed + rig.phaseOffset) % 4.2;
        const isBlink = !isPaused && blinkCycle > 4.02;
        const bucket = Math.floor(elapsed * 8);
        const needsAnimatedRedraw =
          agent.expression === 'working' || agent.expression === 'exploring';

        if (
          rig.lastExpression !== agent.expression ||
          isBlink ||
          (needsAnimatedRedraw && bucket !== rig.lastBlinkBucket) ||
          (!isBlink && rig.lastBlinkBucket === -99)
        ) {
          drawRobotFaceCanvas(rig.visorCtx, agent.expression, agent.accentColor, isBlink, elapsed);
          rig.visorTexture.needsUpdate = true;
          rig.lastExpression = agent.expression;
          rig.lastBlinkBucket = isBlink ? -99 : bucket;
        }
      });

      // Selection ring positioning
      const selectedPos = agentPositions.get(selectedIdRef.current);
      if (selectedPos) {
        selectionRing.position.x = THREE.MathUtils.damp(selectionRing.position.x, selectedPos.x, 10, dt);
        selectionRing.position.z = THREE.MathUtils.damp(selectionRing.position.z, selectedPos.z, 10, dt);
        const selectedAgent = agentsRef.current.find((a) => a.id === selectedIdRef.current);
        if (selectedAgent) {
          selectionRingMat.color.set(selectedAgent.color);
        }
      }

      // Energy packet animation along workflow tubes
      for (let i = 0; i < pulsePackets.length; i++) {
        const p = pulsePackets[i];
        const t = (elapsed * 0.45 + p.offset) % 1;
        p.curve.getPoint(t, _vec3);
        p.mesh.position.copy(_vec3);
      }

      // Smooth damped camera preset transitions
      if (transitionActiveRef.current) {
        const mode = cameraModeRef.current;
        if (mode === 'focus' && selectedPos) {
          _targetLookAt.set(selectedPos.x, 0.9, selectedPos.z);
          _targetCamPos.set(selectedPos.x * 0.85, 1.9, selectedPos.z + 3.2);
        } else if (mode === 'top') {
          _targetLookAt.set(0, 0.5, 0);
          _targetCamPos.set(0, 9.2, 3.6);
        } else {
          _targetLookAt.set(0, 0.75, 0);
          _targetCamPos.set(0, 3.8, 8.8);
        }

        const alpha = 1 - Math.exp(-5.5 * dt);
        camera.position.lerp(_targetCamPos, alpha);
        controls.target.lerp(_targetLookAt, alpha);

        if (camera.position.distanceTo(_targetCamPos) < 0.04) {
          transitionActiveRef.current = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointermove', onPointerMove);
      controls.dispose();
      rigs.forEach((rig) => rig.dispose());
      conduitMeshes.forEach((d) => d.dispose());
      packetGeo.dispose();
      packetMat.dispose();
      selectionRingGeo.dispose();
      selectionRingMat.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, [activeWorkflowOrder.join(',')]);

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) ?? agents[0];

  if (webglError) {
    return (
      <div className="flex h-full min-h-[340px] items-center justify-center rounded-xl border border-white/10 bg-[#0F1116] p-8 text-center">
        <div>
          <p className="font-display text-lg font-semibold text-white">3D Command Stage Ready</p>
          <p className="mt-1 text-sm text-gray-400">
            Hardware WebGL context unavailable in this browser session. Use the Agent Roster to coordinate LUMA agents.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full overflow-hidden rounded-xl border border-white/10 bg-[#0B0C10] ${
        compact ? 'h-[320px]' : 'h-[420px] xl:h-[460px]'
      }`}
    >
      {/* Isolated WebGL mount container */}
      <div ref={containerRef} className="h-full w-full" />

      {/* Minimal Top-Left Selected Agent Readout (no backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-4 left-4 flex items-center gap-3 rounded-lg border border-white/10 bg-[#12141A]/95 px-3.5 py-2">
        <span
          className="h-2.5 w-2.5 rounded-sm"
          style={{ backgroundColor: selectedAgent?.color ?? '#FF5A1F' }}
        />
        <div>
          <div className="text-xs font-semibold text-white">
            {selectedAgent?.name} · {selectedAgent?.role}
          </div>
          <div className="text-[11px] text-gray-400">
            {selectedAgent?.modelId} · Click any 3D agent or drag to orbit
          </div>
        </div>
      </div>

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div className="pointer-events-auto absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center">
        <button
          type="button"
          onClick={() => setHudCollapsed((v) => !v)}
          className="mb-1.5 flex items-center gap-1.5 rounded-md border border-white/10 bg-[#12141A]/95 px-2.5 py-1 text-[11px] font-medium text-gray-300 transition-colors hover:border-white/20 hover:text-white"
        >
          {hudCollapsed ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          <span>{hudCollapsed ? 'Show Stage Controls' : 'Hide Controls'}</span>
        </button>

        {!hudCollapsed && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#12141A]/95 px-2.5 py-1.5 shadow-xl">
            <button
              type="button"
              onClick={() => switchCameraMode('overview')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                cameraMode === 'overview'
                  ? 'bg-[#FF5A1F] text-white'
                  : 'text-gray-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Squad Arc</span>
            </button>
            <button
              type="button"
              onClick={() => switchCameraMode('focus')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                cameraMode === 'focus'
                  ? 'bg-[#FF5A1F] text-white'
                  : 'text-gray-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Focus className="h-3.5 w-3.5" />
              <span>Focus {selectedAgent?.name}</span>
            </button>
            <button
              type="button"
              onClick={() => switchCameraMode('top')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                cameraMode === 'top'
                  ? 'bg-[#FF5A1F] text-white'
                  : 'text-gray-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Pipeline Map</span>
            </button>

            <div className="mx-1 h-4 w-px bg-white/10" />

            <div className="flex items-center gap-1">
              {agents.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    onSelectAgent(a.id);
                    if (cameraMode === 'focus') {
                      transitionActiveRef.current = true;
                    }
                  }}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    a.id === selectedAgentId
                      ? 'bg-white/15 text-white'
                      : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
                  }`}
                >
                  {a.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
