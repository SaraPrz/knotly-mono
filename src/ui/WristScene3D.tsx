import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { BraceletFit } from '../core/wrist-geometry';
import handData from '../assets/hand-mesh.json';
import { handView } from '../core/hand-view';

interface HandMeshData {
  referenceWristCm: number;
  positions: number[];
  indices: number[];
  bounds: { x: number[]; y: number[]; z: number[] };
}
const HAND = handData as HandMeshData;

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

const TAU = Math.PI * 2;
// Keep the full forearm end from the reference mesh so no open cut is visible.
const FOREARM_CROP_CM = -100;

/** Three.js reference-hand preview. The anatomical hand/forearm mesh is a
 * reduced CC0 MakeHuman base mesh scaled by the measured wrist circumference.
 * The mesh and camera depend only on wrist measurements and view settings;
 * bracelet width/length rebuild only the band group. */
export function WristScene3D({ fit, texture, yaw, pitch, zoom, skin, baseColor, onFail }: WristScene3DProps) {
  const mount = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const armRef = useRef<THREE.Mesh | null>(null);
  const bandRef = useRef<THREE.Group | null>(null);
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
    renderer.domElement.setAttribute('aria-label', 'Bracelet on a reference hand at physical scale');
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = 'auto';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.style.cursor = 'grab';
    mount.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(32, 900 / 720, 0.1, 200);
    cameraRef.current = camera;

    scene.add(new THREE.HemisphereLight(0xfff6ea, 0x674838, 0.85));
    const key = new THREE.DirectionalLight(0xfff0dc, 3.0);
    key.position.set(-5, 8, 9);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xbfd4ff, 0.4);
    fill.position.set(7, 3, 5);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffd6b0, 0.9);
    rim.position.set(4, 4, -8);
    scene.add(rim);
    scene.add(new THREE.AmbientLight(0xffffff, 0.1));
    const head = new THREE.DirectionalLight(0xfff3e6, 0.9);
    head.position.set(0.4, 0.5, 0);
    head.target.position.set(0, 0, -1);
    camera.add(head);
    camera.add(head.target);
    scene.add(camera);

    draw();
    return () => {
      renderer.dispose();
      renderer.domElement.remove();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
    };
  }, []);

  const wristScale = fit.wrist.circumferenceCm / HAND.referenceWristCm;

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
    const geometry = referenceHandGeometry(wristScale);
    const material = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(skin),
      roughness: 0.58,
      metalness: 0,
      clearcoat: 0.06,
      clearcoatRoughness: 0.8,
      sheen: 0.2,
      sheenColor: new THREE.Color('#ffd8c1'),
      sheenRoughness: 0.75,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    armRef.current = mesh;
    draw();
  }, [wristScale, skin]);

  // Bracelet band depends on width, length, coverage and texture only.
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || failed.current) return;
    if (bandRef.current) {
      scene.remove(bandRef.current);
      disposeGroup(bandRef.current);
      bandRef.current = null;
    }
    const group = buildBand(fit, texture, baseColor, wristScale);
    scene.add(group);
    bandRef.current = group;
    draw();
  }, [wristScale, fit.widthCm, fit.wovenCm, fit.coverage, fit.thicknessCm, fit.closure, fit.easeCm, texture, baseColor]);

  // Camera: wrist/hand bounds and explicit view settings only. Bracelet width
  // and length are intentionally not dependencies.
  useEffect(() => {
    const camera = cameraRef.current;
    if (!camera) return;
    // Pure framing depends only on wrist size and zoom; bracelet width/length
    // are intentionally absent from this calculation.
    const view = handView(fit.wrist.circumferenceCm, zoom);
    const fov = (camera.fov * Math.PI) / 180;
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
  }, [wristScale, yaw, pitch, zoom]);

  return <div ref={mount} className="wrist-three" />;
}

function referenceHandGeometry(scale: number) {
  const src = HAND.positions;
  const keep = new Uint8Array(src.length / 3);
  for (let i = 0; i < keep.length; i++) {
    if (src[i * 3 + 1] > FOREARM_CROP_CM) keep[i] = 1;
  }
  const remap = new Int32Array(keep.length).fill(-1);
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let i = 0; i < keep.length; i++) {
    if (!keep[i]) continue;
    remap[i] = positions.length / 3;
    const x = src[i * 3] * scale, y = src[i * 3 + 1] * scale, z = src[i * 3 + 2] * scale;
    positions.push(x, y, z);
    uvs.push(x / 9 + 0.5, y / 34 + 0.5);
  }
  const indices: number[] = [];
  for (let k = 0; k < HAND.indices.length; k += 3) {
    const a = remap[HAND.indices[k]], b = remap[HAND.indices[k + 1]], c = remap[HAND.indices[k + 2]];
    if (a >= 0 && b >= 0 && c >= 0) indices.push(a, b, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

interface ProfileRow {
  y: number;
  cx: number;
  cz: number;
  radius: number[]; // per angular bin at N samples
}

const PROFILE_BINS = 96;

/** Sample the reference hand surface along the band's axial span. Each row
 * follows the real mesh cross-section, so wide cuffs follow the forearm/palm
 * and never float or intersect. */
function wristProfiles(fit: BraceletFit, scale: number, rows: number): ProfileRow[] {
  const src = HAND.positions;
  const half = fit.widthCm / 2;
  // Wrist centre from the slice around local y=0.
  let sx = 0, sz = 0, sn = 0;
  for (let i = 0; i < src.length / 3; i++) {
    const y = src[i * 3 + 1] * scale;
    if (Math.abs(y) > 1.5) continue;
    sx += src[i * 3] * scale; sz += src[i * 3 + 2] * scale; sn++;
  }
  const cx0 = sn ? sx / sn : 0, cz0 = sn ? sz / sn : 0;
  const easeR = fit.easeCm / TAU;
  const out: ProfileRow[] = [];
  for (let j = 0; j <= rows; j++) {
    const y = -half + (j / rows) * fit.widthCm;
    const rad = new Array(PROFILE_BINS).fill(0);
    for (let i = 0; i < src.length / 3; i++) {
      const vy = src[i * 3 + 1] * scale;
      if (Math.abs(vy - y) > 1.3) continue;
      const x = src[i * 3] * scale, z = src[i * 3 + 2] * scale;
      const dx = x - cx0, dz = z - cz0;
      const r = Math.hypot(dx, dz);
      if (r > 9) continue;
      const bin = Math.floor(((Math.atan2(dz, dx) + Math.PI) / TAU) * PROFILE_BINS) % PROFILE_BINS;
      if (r > rad[bin]) rad[bin] = r;
    }
    // Keep one shared axis for all rows; per-row centroid shifts create visible
    // kinks in the band edge.
    const rowX = cx0, rowZ = cz0;
    // Fallback for empty bins, then smooth circularly.
    for (let i = 0; i < PROFILE_BINS; i++) {
      if (rad[i] > 0) continue;
      for (let d = 1; d < PROFILE_BINS; d++) {
        const a = rad[(i - d + PROFILE_BINS) % PROFILE_BINS], b = rad[(i + d) % PROFILE_BINS];
        if (a > 0 || b > 0) { rad[i] = a || b; break; }
      }
    }
    for (let pass = 0; pass < 4; pass++) {
      const copy = rad.slice();
      for (let i = 0; i < PROFILE_BINS; i++) {
        rad[i] = (copy[(i - 1 + PROFILE_BINS) % PROFILE_BINS] + copy[i] * 2 + copy[(i + 1) % PROFILE_BINS]) / 4;
      }
    }
    out.push({ y, cx: rowX, cz: rowZ, radius: rad.map((r) => (r > 0 ? r : rad[0]) + easeR) });
  }
  // Wide cuffs reach the palm base. Allow the profile to follow that widening
  // (so skin never pokes through) but cap isolated bins to a smooth envelope
  // and blend neighbouring rows so the edge cannot form a spike.
  const base = out[Math.round(rows / 2)];
  const halfSpan = Math.max(0.1, fit.widthCm / 2);
  for (const row of out) {
    const factor = 1 + 0.65 * Math.min(1.5, Math.abs(row.y) / halfSpan);
    for (let i = 0; i < PROFILE_BINS; i++) row.radius[i] = Math.min(row.radius[i], base.radius[i] * factor);
  }
  for (let pass = 0; pass < 2; pass++) {
    const copy = out.map((r) => r.radius.slice());
    for (let j = 1; j < rows; j++) for (let i = 0; i < PROFILE_BINS; i++) {
      out[j].radius[i] = (copy[j - 1][i] + copy[j][i] * 2 + copy[j + 1][i]) / 4;
    }
  }
  return out;
}

function profileRadius(row: ProfileRow, theta: number): number {
  const a = ((theta + Math.PI) % TAU + TAU) % TAU;
  const f = (a / TAU) * PROFILE_BINS;
  const i0 = Math.floor(f) % PROFILE_BINS, i1 = (i0 + 1) % PROFILE_BINS;
  const t = f - Math.floor(f);
  return row.radius[i0] * (1 - t) + row.radius[i1] * t;
}

function buildBand(fit: BraceletFit, textureCanvas: HTMLCanvasElement, baseColor: string, scale: number) {
  const group = new THREE.Group();
  const rows = 16, segs = 140;
  const profiles = wristProfiles(fit, scale, rows);
  const gap = 1 - fit.coverage;
  const gapCenter = -Math.PI / 2; // back of the wrist (-Z local)
  const start = gapCenter + (gap * TAU) / 2;
  const thetaAt = (u: number) => start + u * fit.coverage * TAU;

  const bandPoint = (i: number, j: number, outer: boolean): [number, number, number] => {
    const row = profiles[Math.max(0, Math.min(rows, j))];
    const theta = thetaAt(i / segs);
    const r = profileRadius(row, theta) + (outer ? fit.thicknessCm : 0);
    return [row.cx + r * Math.cos(theta), row.y, row.cz + r * Math.sin(theta)];
  };

  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= segs; i++) {
    positions.push(...bandPoint(i, j, true));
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
  tex.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  const outer = new THREE.Mesh(geo, material);
  group.add(outer);

  // Inner surface.
  const ip: number[] = [], ii: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= segs; i++) ip.push(...bandPoint(i, j, false));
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
    for (let i = 0; i <= segs; i++) p.push(...bandPoint(i, edge, true), ...bandPoint(i, edge, false));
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
    for (let j = 0; j <= rows; j++) p.push(...bandPoint(end, j, true), ...bandPoint(end, j, false));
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
  const yOrigin = 0;
  for (let e = 0; e < 2; e++) {
    const theta = thetaAt(e);
    const r = profileRadius(mid, theta);
    const px = mid.cx + r * Math.cos(theta), pz = mid.cz + r * Math.sin(theta);
    const strands = fit.closure === 'sliding' ? 2 : 3;
    const yOffsets = strands === 3 ? [-fit.widthCm * 0.3, 0, fit.widthCm * 0.3] : [-fit.widthCm * 0.18, fit.widthCm * 0.18];
    for (let k = 0; k < strands; k++) {
      const y0 = yOffsets[k];
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(px, yOrigin + y0, pz),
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
