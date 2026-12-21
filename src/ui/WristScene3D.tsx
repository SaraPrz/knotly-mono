import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { BraceletFit } from '../core/wrist-geometry';
import { handView } from '../core/hand-view';
import {
  TAU, HAND_PROFILE_ROWS, HAND_BAND_SEGS, handMeshData, handBandProfiles, bandPoint, bandStartAngle,
} from '../core/hand-geometry';

export interface WristScene3DProps {
  fit: BraceletFit;
  texture: HTMLCanvasElement; // vertical: x = band width, y = woven length
  yaw: number;
  pitch: number;
  zoom: number;
  skin: string;
  baseColor: string;
  onFail?: () => void;
  onReady?: () => void;
}

/** Three.js reference-hand preview. The anatomical hand/forearm mesh is a
 * reduced CC0 MakeHuman base mesh scaled by the measured wrist circumference.
 * The mesh and camera depend only on wrist measurements and view settings;
 * bracelet width/length rebuild only the band group. Any WebGL failure or
 * context loss reports onFail so WristFit can switch to its Canvas2D fallback. */
export function WristScene3D({ fit, texture, yaw, pitch, zoom, skin, baseColor, onFail, onReady }: WristScene3DProps) {
  const mount = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const armRef = useRef<THREE.Mesh | null>(null);
  const bandRef = useRef<THREE.Group | null>(null);
  const failed = useRef(false);
  const ready = useRef(false);
  const onFailRef = useRef(onFail);
  const onReadyRef = useRef(onReady);
  onFailRef.current = onFail;
  onReadyRef.current = onReady;

  const fail = () => {
    if (failed.current) return;
    failed.current = true;
    onFailRef.current?.();
  };

  const draw = () => {
    const r = rendererRef.current, s = sceneRef.current, c = cameraRef.current;
    if (!r || !s || !c || failed.current) return;
    try {
      const gl = r.getContext();
      if (gl.isContextLost()) { fail(); return; }
      r.render(s, c);
      if (!ready.current && armRef.current && r.info.render.triangles > 0) {
        ready.current = true;
        onReadyRef.current?.();
      }
    } catch {
      fail();
    }
  };

  useEffect(() => {
    if (!mount.current || failed.current) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
        failIfMajorPerformanceCaveat: false,
      });
    } catch {
      fail();
      if (mount.current) mount.current.dataset.webgl = 'failed';
      return;
    }
    const canvas = renderer.domElement;
    const onLost = (event: Event) => {
      event.preventDefault();
      fail();
    };
    canvas.addEventListener('webglcontextlost', onLost, false);
    renderer.setPixelRatio(Math.min(1.75, window.devicePixelRatio || 1));
    renderer.setSize(900, 720, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = false;
    canvas.setAttribute('data-testid', 'wrist-canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Bracelet on a reference hand at physical scale');
    canvas.style.width = '100%';
    canvas.style.height = 'auto';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.style.cursor = 'grab';
    mount.current.appendChild(canvas);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(32, 900 / 720, 0.1, 200);
    cameraRef.current = camera;

    scene.add(new THREE.HemisphereLight(0xfff6ea, 0x674838, 1.0));
    const key = new THREE.DirectionalLight(0xfff0dc, 2.9);
    key.position.set(-5, 8, 9);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.45);
    fill.position.set(7, 3, 5);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffd6b0, 0.9);
    rim.position.set(4, 4, -8);
    scene.add(rim);
    scene.add(new THREE.AmbientLight(0xffffff, 0.16));
    const head = new THREE.DirectionalLight(0xfff3e6, 0.9);
    head.position.set(0.4, 0.5, 0);
    head.target.position.set(0, 0, -1);
    camera.add(head);
    camera.add(head.target);
    scene.add(camera);

    draw();
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost);
      renderer.dispose();
      canvas.remove();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      armRef.current = null;
      bandRef.current = null;
    };
  }, []);

  const wristCm = fit.wrist.circumferenceCm;

  // Reference hand mesh depends only on wrist size and skin material.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || failed.current) return;
    if (armRef.current) {
      scene.remove(armRef.current);
      armRef.current.geometry.dispose();
      (armRef.current.material as THREE.Material).dispose();
      armRef.current = null;
    }
    const geometry = referenceHandGeometry(wristCm);
    const material = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(skin),
      roughness: 0.62,
      metalness: 0,
      clearcoat: 0.04,
      clearcoatRoughness: 0.85,
      sheen: 0.16,
      sheenColor: new THREE.Color('#ffd8c1'),
      sheenRoughness: 0.8,
    });
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);
    armRef.current = mesh;
    draw();
  }, [wristCm, skin]);

  // Bracelet band depends on wrist scale, width, length, coverage and texture only.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || failed.current) return;
    if (bandRef.current) {
      scene.remove(bandRef.current);
      disposeGroup(bandRef.current);
      bandRef.current = null;
    }
    const group = buildBand(fit, texture, baseColor, wristCm);
    scene.add(group);
    bandRef.current = group;
    draw();
  }, [wristCm, fit.widthCm, fit.wovenCm, fit.coverage, fit.thicknessCm, fit.closure, fit.easeCm, texture, baseColor]);

  // Camera framing depends only on wrist size, zoom and view angles. Bracelet
  // width/length are intentionally absent from this calculation.
  useEffect(() => {
    const camera = cameraRef.current;
    if (!camera) return;
    const view = handView(fit.wrist.circumferenceCm, zoom);
    camera.fov = view.fovDeg;
    const distance = view.distance;
    const elev = -pitch;
    const target = new THREE.Vector3(0, view.targetY, 0);
    camera.position.set(
      target.x + distance * Math.sin(yaw) * Math.cos(elev),
      target.y + distance * Math.sin(elev),
      target.z + distance * Math.cos(yaw) * Math.cos(elev),
    );
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    draw();
  }, [wristCm, yaw, pitch, zoom]);

  return <div ref={mount} className="wrist-three" />;
}

function referenceHandGeometry(wristCm: number) {
  const mesh = handMeshData(wristCm);
  const src = mesh.positions;
  const uvs: number[] = [];
  for (let i = 0; i < src.length; i += 3) {
    uvs.push(src[i] / 12 + 0.5, src[i + 1] / 42 + 0.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(src, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(mesh.indices);
  g.computeVertexNormals();
  return g;
}

function buildBand(fit: BraceletFit, textureCanvas: HTMLCanvasElement, baseColor: string, wristCm: number) {
  const group = new THREE.Group();
  const rows = HAND_PROFILE_ROWS, segs = HAND_BAND_SEGS;
  const profiles = handBandProfiles(fit, wristCm, rows);
  const start = bandStartAngle(fit);
  const thetaAt = (u: number) => start + u * fit.coverage * TAU;

  const point = (i: number, j: number, outer: boolean): [number, number, number] => {
    const row = profiles[Math.max(0, Math.min(rows, j))];
    return bandPoint(row, thetaAt(i / segs), outer ? fit.thicknessCm : 0);
  };

  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= segs; i++) {
    positions.push(...point(i, j, true));
    uvs.push(j / rows, i / segs);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < segs; i++) {
    const a = j * (segs + 1) + i, b = a + segs + 1;
    indices.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const tex = new THREE.CanvasTexture(textureCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  group.add(new THREE.Mesh(geo, material));

  // Inner surface.
  const ip: number[] = [], ii: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= segs; i++) ip.push(...point(i, j, false));
  for (let j = 0; j < rows; j++) for (let i = 0; i < segs; i++) {
    const a = j * (segs + 1) + i, b = a + segs + 1;
    ii.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const ig = new THREE.BufferGeometry();
  ig.setAttribute('position', new THREE.Float32BufferAttribute(ip, 3));
  ig.setIndex(ii);
  ig.computeVertexNormals();
  const innerColor = new THREE.Color(baseColor).multiplyScalar(0.55);
  group.add(new THREE.Mesh(ig, new THREE.MeshStandardMaterial({ color: innerColor, roughness: 0.95, side: THREE.BackSide })));

  // Fabric edges at the long sides and cut ends.
  const edgeColor = new THREE.Color(baseColor).lerp(new THREE.Color('#dccbb0'), 0.32);
  const edgeMat = new THREE.MeshStandardMaterial({ color: edgeColor, roughness: 0.82 });
  for (const edge of [0, rows]) {
    const p: number[] = [], ind: number[] = [];
    for (let i = 0; i <= segs; i++) p.push(...point(i, edge, true), ...point(i, edge, false));
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      ind.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(ind);
    g.computeVertexNormals();
    group.add(new THREE.Mesh(g, edgeMat));
  }
  for (const end of [0, segs]) {
    const p: number[] = [], ind: number[] = [];
    for (let j = 0; j <= rows; j++) p.push(...point(end, j, true), ...point(end, j, false));
    for (let j = 0; j < rows; j++) {
      const a = j * 2;
      ind.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(ind);
    g.computeVertexNormals();
    group.add(new THREE.Mesh(g, edgeMat));
  }

  // Closure ties from the band ends, following the wrist surface origin.
  const tieMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(baseColor).lerp(new THREE.Color('#e2d2b8'), 0.4), roughness: 0.92 });
  const mid = profiles[Math.round(rows / 2)];
  for (let e = 0; e < 2; e++) {
    const theta = thetaAt(e);
    const [px,, pz] = bandPoint(mid, theta, fit.thicknessCm * 0.5);
    const strands = fit.closure === 'sliding' ? 2 : 3;
    const yOffsets = strands === 3 ? [-fit.widthCm * 0.3, 0, fit.widthCm * 0.3] : [-fit.widthCm * 0.18, fit.widthCm * 0.18];
    for (let k = 0; k < strands; k++) {
      const y0 = yOffsets[k];
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(px, y0, pz),
        new THREE.Vector3(px * 1.01, y0 - 1.3, pz * 1.01),
        new THREE.Vector3(px * 1.02, y0 - 2.9, pz * 1.02),
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.055, 6, false), tieMat));
    }
  }
  return group;
}

function disposeGroup(group: THREE.Group) {
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else mat?.dispose();
  });
}
