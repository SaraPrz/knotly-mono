import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { BraceletFit } from '../core/wrist-geometry';
import { arcTable, armScale, pointAtArc, superellipsePoint } from '../core/wrist-geometry';

export interface WristScene3DProps {
  fit: BraceletFit;
  texture: HTMLCanvasElement; // vertical: x = band width, y = woven length
  yaw: number;
  pitch: number;
  zoom: number;
  skin: string;
  baseColor: string;
  onFail?: () => void;
}

/** Lightweight local Three.js renderer. The arm is a smooth parametric
 * forearm/wrist surface (no hand anatomy); the bracelet is a real band with
 * thickness and a UV-mapped woven texture. Width changes rebuild only the band;
 * the wrist mesh and camera stay fixed. */
export function WristScene3D({ fit, texture, yaw, pitch, zoom, skin, baseColor, onFail }: WristScene3DProps) {
  const mount = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const armRef = useRef<THREE.Mesh | null>(null);
  const bandRef = useRef<THREE.Group | null>(null);
  const shadowPlaneRef = useRef<THREE.Mesh | null>(null);
  const failed = useRef(false);

  const draw = () => {
    const r = rendererRef.current, s = sceneRef.current, c = cameraRef.current;
    if (r && s && c) r.render(s, c);
  };

  useEffect(() => {
    if (!mount.current || failed.current) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch {
      failed.current = true;
      if (mount.current) mount.current.dataset.webgl = 'failed';
      onFail?.();
      return;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(900, 720, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute('data-testid', 'wrist-canvas');
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.setAttribute('aria-label', 'Bracelet on a wrist model at physical scale');
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = 'auto';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.style.cursor = 'grab';
    mount.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(32, 900 / 720, 0.1, 120);
    cameraRef.current = camera;

    scene.add(new THREE.HemisphereLight(0xfff6ea, 0x674838, 0.8));
    const key = new THREE.DirectionalLight(0xfff0dc, 3.1);
    key.position.set(-5, 7, 8);
    key.castShadow = false;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.35);
    fill.position.set(6, 2, 4);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffd6b0, 0.9);
    rim.position.set(4, 3, -7);
    scene.add(rim);
    scene.add(new THREE.AmbientLight(0xffffff, 0.08));
    // A soft camera-relative fill keeps side/underside views readable.
    const head = new THREE.DirectionalLight(0xfff3e6, 1.05);
    head.position.set(0.5, 0.4, 0);
    head.target.position.set(0, 0, -1);
    camera.add(head);
    camera.add(head.target);
    scene.add(camera);

    // Shadows are kept on the arm/band for depth, but no backdrop plane is
    // drawn: the CSS linen stage remains visible around the model.

    draw();
    return () => {
      renderer.dispose();
      renderer.domElement.remove();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
    };
  }, []);

  // Wrist mesh: depends on wrist measurements only.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || failed.current) return;
    if (armRef.current) {
      scene.remove(armRef.current);
      armRef.current.geometry.dispose();
      (armRef.current.material as THREE.Material).dispose();
      armRef.current = null;
    }
    const geometry = forearmGeometry(fit);
    const map = skinTexture(skin);
    const bump = skinBump();
    const material = new THREE.MeshPhysicalMaterial({
      map,
      bumpMap: bump,
      bumpScale: 0.018,
      color: 0xffffff,
      roughness: 0.6,
      metalness: 0,
      clearcoat: 0.06,
      clearcoatRoughness: 0.8,
      sheen: 0.18,
      sheenColor: new THREE.Color('#ffd8c1'),
      sheenRoughness: 0.75,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    armRef.current = mesh;
    draw();
  }, [fit.wrist.a, fit.wrist.b, fit.wrist.n, skin]);

  // Bracelet band: width, length, coverage and pattern only.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || failed.current) return;
    if (bandRef.current) {
      scene.remove(bandRef.current);
      disposeGroup(bandRef.current);
      bandRef.current = null;
    }
    const group = buildBand(fit, texture, baseColor);
    scene.add(group);
    bandRef.current = group;
    draw();
  }, [fit.inner.a, fit.inner.b, fit.inner.n, fit.outer.a, fit.outer.b, fit.outer.n, fit.widthCm, fit.wovenCm, fit.coverage, fit.thicknessCm, fit.closure, texture, baseColor]);

  // Camera depends on the wrist and explicit view/zoom, never bracelet width.
  useEffect(() => {
    const camera = cameraRef.current;
    if (!camera) return;
    const viewHeight = Math.max(12.5, fit.wrist.b * 8.4);
    const fov = (camera.fov * Math.PI) / 180;
    const distance = (viewHeight / 2) / Math.tan(fov / 2) / Math.max(0.55, zoom);
    const elev = -pitch;
    camera.position.set(
      distance * Math.sin(yaw) * Math.cos(elev),
      distance * Math.sin(elev),
      distance * Math.cos(yaw) * Math.cos(elev),
    );
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    draw();
  }, [fit.wrist.a, fit.wrist.b, fit.wrist.n, yaw, pitch, zoom]);

  return <div ref={mount} className="wrist-three" />;
}

const TAU = Math.PI * 2;

function forearmGeometry(fit: BraceletFit) {
  const rings = 96, segs = 72;
  const len = 30, cap = 1.6;
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let j = 0; j <= rings; j++) {
    const y = -len / 2 - cap + (j / rings) * (len + cap * 2);
    const over = y < -len / 2 ? -len / 2 - y : y > len / 2 ? y - len / 2 : 0;
    const k = armScale(y, fit.wrist.a) * (over > 0 ? Math.sqrt(Math.max(0, 1 - (over / cap) ** 2)) : 1);
    // Subtle distal forearm fullness and wrist crease; no fingers are invented.
    const softTissue = 1 + 0.055 * Math.exp(-(((y + 3.0) / 1.9) ** 2)) + 0.025 * Math.exp(-(((y - 4.0) / 3.2) ** 2));
    const crease = 1 - 0.028 * Math.exp(-(((y + 2.95) / 0.4) ** 2));
    const distal = 0.045 * Math.exp(-(((y + 2.6) / 1.5) ** 2));
    for (let i = 0; i <= segs; i++) {
      const theta = (i / segs) * TAU;
      const p = superellipsePoint(theta, fit.wrist);
      const kk = k * softTissue * crease * (1 + distal * Math.max(0, Math.cos(theta)));
      positions.push(p.x * kk, y, p.z * kk);
      uvs.push(i / segs, j / rings);
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * (segs + 1) + i, b = a + segs + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function skinTexture(skin: string) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, 256, 256);
  let seed = 0x9e3779b9;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 1400; i++) {
    const x = rnd() * 256, y = rnd() * 256;
    const light = rnd() > 0.5;
    ctx.fillStyle = light ? 'rgba(255,238,220,.12)' : 'rgba(95,52,38,.10)';
    ctx.fillRect(x, y, 1.2, rnd() > 0.8 ? 2.4 : 1.2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 8);
  return t;
}

function skinBump() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  let seed = 0x85ebca6b;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 900; i++) {
    const v = Math.round(110 + rnd() * 36);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rnd() * 128, rnd() * 128, 1.4, 1.4);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 8);
  return t;
}

function bandPoint(fit: BraceletFit, theta: number, y: number, outer: boolean): [number, number, number] {
  const sec = outer ? fit.outer : fit.inner;
  const p = superellipsePoint(theta, sec);
  const k = armScale(y, fit.wrist.a);
  return [p.x * k, y, p.z * k];
}

function buildBand(fit: BraceletFit, textureCanvas: HTMLCanvasElement, baseColor: string) {
  const group = new THREE.Group();
  const table = arcTable(fit.inner);
  const rows = 12, segs = 120;
  const half = fit.widthCm / 2;
  const gap = 1 - fit.coverage;
  const start = 0.75 + gap / 2;
  const thetaAt = (u: number) => pointAtArc(fit.inner, table, (start + u * fit.coverage) % 1).theta;
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const y = -half + (j / rows) * fit.widthCm;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const p = bandPoint(fit, thetaAt(u), y, true);
      positions.push(...p);
      uvs.push(j / rows, u);
    }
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
  tex.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  // Soft contact shadow on the arm just outside the band.
  const shadowRows = 10, shadowSegs = 96;
  const sp: number[] = [], si: number[] = [];
  for (let j = 0; j <= shadowRows; j++) {
    const y = -half - 0.5 + (j / shadowRows) * (fit.widthCm + 1.0);
    const k = armScale(y, fit.wrist.a) * 1.004;
    for (let i = 0; i <= shadowSegs; i++) {
      const p = superellipsePoint((i / shadowSegs) * TAU, fit.wrist);
      sp.push(p.x * k, y, p.z * k);
    }
  }
  for (let j = 0; j < shadowRows; j++) for (let i = 0; i < shadowSegs; i++) {
    const a = j * (shadowSegs + 1) + i, b = a + shadowSegs + 1;
    si.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  sg.setIndex(si);
  const shadow = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x4a2a1c, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }));
  group.add(shadow);

  const outer = new THREE.Mesh(geo, material);
  outer.castShadow = true;
  outer.receiveShadow = true;
  group.add(outer);

  // Inner surface, slightly darker.
  const innerPositions: number[] = [], innerIndices: number[] = [];
  for (let j = 0; j <= rows; j++) {
    const y = -half + (j / rows) * fit.widthCm;
    for (let i = 0; i <= segs; i++) {
      innerPositions.push(...bandPoint(fit, thetaAt(i / segs), y, false));
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < segs; i++) {
    const a = j * (segs + 1) + i, b = a + segs + 1;
    innerIndices.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const innerGeo = new THREE.BufferGeometry();
  innerGeo.setAttribute('position', new THREE.Float32BufferAttribute(innerPositions, 3));
  innerGeo.setIndex(innerIndices);
  innerGeo.computeVertexNormals();
  group.add(new THREE.Mesh(innerGeo, new THREE.MeshStandardMaterial({ color: new THREE.Color(baseColor).multiplyScalar(0.55), roughness: 0.95, side: THREE.BackSide })));

  // Long edges and cut ends.
  const edgeColor = new THREE.Color(baseColor).lerp(new THREE.Color('#dccbb0'), 0.3);
  const edgeMat = new THREE.MeshStandardMaterial({ color: edgeColor, roughness: 0.82 });
  for (const edge of [-1, 1]) {
    const p: number[] = [], ind: number[] = [];
    const y = edge * half;
    for (let i = 0; i <= segs; i++) {
      const t = thetaAt(i / segs);
      p.push(...bandPoint(fit, t, y, true), ...bandPoint(fit, t, y, false));
    }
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
  for (const u of [0, 1]) {
    const t = thetaAt(u);
    const p: number[] = [], ind: number[] = [];
    for (let j = 0; j <= rows; j++) {
      const y = -half + (j / rows) * fit.widthCm;
      p.push(...bandPoint(fit, t, y, true), ...bandPoint(fit, t, y, false));
    }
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

  // Closure ties from the two band ends.
  const ties = new THREE.Group();
  const tieMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(baseColor).lerp(new THREE.Color('#e2d2b8'), 0.4), roughness: 0.92 });
  const ends = [start, start + fit.coverage];
  for (let e = 0; e < 2; e++) {
    const t = pointAtArc(fit.inner, table, ends[e] % 1).theta;
    const p = superellipsePoint(t, fit.inner);
    const strands = fit.closure === 'sliding' ? 2 : 3;
    const ys = strands === 3 ? [-half * 0.55, 0, half * 0.55] : [-half * 0.3, half * 0.3];
    for (let k = 0; k < strands; k++) {
      const y0 = ys[k];
      const pts = [
        new THREE.Vector3(p.x, y0, p.z),
        new THREE.Vector3(p.x * 1.01, y0 - 1.2, p.z * 1.01),
        new THREE.Vector3(p.x * 1.03, y0 - 2.7, p.z * 1.03),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.055, 6, false), tieMat);
      tube.castShadow = true;
      ties.add(tube);
    }
  }
  group.add(ties);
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
