// Hero scene: a lattice crystal (ML-DSA is lattice cryptography) and a gold elliptic-curve ring
// (the classical secp256k1 key). On load a quantum pulse sweeps out: the ring shatters, the lattice holds.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const COLORS = { lattice: 0x8fb3ff, latticeHot: 0xe8f0ff, gilt: 0xd4af5a, fault: 0xf0605d, void: 0x15121d, clear: 0x060509 };
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

export function startScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(COLORS.clear, 1); // output pass lifts this to ~#15121d
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(COLORS.clear, 0.035);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(0, 0.4, 13);

  // ---------- lattice: points of a skewed 3D basis inside a sphere ----------
  const b1 = new THREE.Vector3(1.0, 0.0, 0.18), b2 = new THREE.Vector3(0.32, 0.95, 0.0), b3 = new THREE.Vector3(-0.15, 0.22, 0.98);
  const R = 3.5, N = 6, pts = [], index = new Map();
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) for (let k = -N; k <= N; k++) {
    const p = b1.clone().multiplyScalar(i).add(b2.clone().multiplyScalar(j)).add(b3.clone().multiplyScalar(k));
    if (p.length() <= R) { index.set(`${i},${j},${k}`, pts.length); pts.push({ p, i, j, k }); }
  }
  const lattice = new THREE.Group();
  scene.add(lattice);

  const nodeGeo = new THREE.IcosahedronGeometry(0.055, 1);
  const nodeMat = new THREE.MeshBasicMaterial({ color: COLORS.lattice });
  const nodes = new THREE.InstancedMesh(nodeGeo, nodeMat, pts.length);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  pts.forEach((q, n) => { m.makeTranslation(q.p.x, q.p.y, q.p.z); nodes.setMatrixAt(n, m); nodes.setColorAt(n, col.set(COLORS.lattice)); });
  lattice.add(nodes);

  const seg = [];
  for (const q of pts) for (const [di, dj, dk] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    const o = index.get(`${q.i + di},${q.j + dj},${q.k + dk}`);
    if (o !== undefined) seg.push(q.p.x, q.p.y, q.p.z, pts[o].p.x, pts[o].p.y, pts[o].p.z);
  }
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3));
  const edgeMat = new THREE.LineBasicMaterial({ color: COLORS.lattice, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
  lattice.add(new THREE.LineSegments(edgeGeo, edgeMat));

  // ---------- the classical key: a gold ring split into arcs that can shatter ----------
  const ring = new THREE.Group();
  ring.rotation.set(0.62, -0.35, 0);
  scene.add(ring);
  const ARCS = 28, arcs = [];
  for (let a = 0; a < ARCS; a++) {
    const geo = new THREE.TorusGeometry(4.0, 0.05, 8, 16, (Math.PI * 2) / ARCS * 0.92);
    const mat = new THREE.MeshBasicMaterial({ color: COLORS.gilt, transparent: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.z = (a / ARCS) * Math.PI * 2;
    const mid = (a + 0.5) / ARCS * Math.PI * 2;
    mesh.userData = {
      dir: new THREE.Vector3(Math.cos(mid), Math.sin(mid), (Math.random() - 0.5) * 1.4).normalize().multiplyScalar(2 + Math.random() * 3),
      spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(4),
      rz: mesh.rotation.z,
    };
    ring.add(mesh); arcs.push(mesh);
  }

  // ---------- the quantum pulse: an expanding gold shell ----------
  const pulse = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1, 3),
    new THREE.MeshBasicMaterial({ color: COLORS.gilt, wireframe: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  scene.add(pulse);

  // dust
  const dustGeo = new THREE.BufferGeometry(), dust = [];
  for (let i = 0; i < 700; i++) dust.push((Math.random() - 0.5) * 40, (Math.random() - 0.5) * 24, (Math.random() - 0.5) * 30 - 6);
  dustGeo.setAttribute("position", new THREE.Float32BufferAttribute(dust, 3));
  scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0x6f6a8a, size: 0.03, transparent: true, opacity: 0.7 })));

  // ---------- post ----------
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.9, 0.55, 0.12);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false); composer.setSize(w, h); bloom.setSize(w, h);
    camera.aspect = w / h;
    // keep the crystal on the right on wide screens, centered on narrow ones
    camera.setViewOffset(w, h, w > 900 ? -w * 0.22 : 0, w > 900 ? 0 : -h * 0.12, w, h);
    camera.updateProjectionMatrix();
  }
  addEventListener("resize", resize); resize();

  // ---------- interaction ----------
  const mouse = new THREE.Vector2(), target = new THREE.Vector2();
  addEventListener("pointermove", (e) => { target.set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5); });
  let scrollK = 0;
  addEventListener("scroll", () => { scrollK = Math.min(1, scrollY / innerHeight); }, { passive: true });

  // ---------- the Q-Day sequence ----------
  let t0 = performance.now() / 1000 + 1.2; // starts shortly after load
  const SHATTER_AT = 1.6; // seconds after start, when the pulse reaches the ring
  const listeners = [];
  const onPhase = (fn) => listeners.push(fn);
  let lastPhase = "";
  const phase = (p) => { if (p !== lastPhase) { lastPhase = p; listeners.forEach((f) => f(p)); } };
  function replay() {
    t0 = performance.now() / 1000 + 0.2;
    arcs.forEach((a) => { a.position.set(0, 0, 0); a.rotation.set(0, 0, a.userData.rz); a.material.opacity = 1; a.material.color.set(COLORS.gilt); });
    phase("armed");
  }

  const clock = new THREE.Clock();
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05), now = performance.now() / 1000, t = now - t0;
    mouse.lerp(target, 0.05);
    lattice.rotation.y += dt * 0.09;
    lattice.rotation.x = 0.25 + mouse.y * 0.25;
    ring.rotation.z += dt * 0.12;
    camera.position.x = mouse.x * 1.4;
    camera.position.y = 0.4 - mouse.y * 0.8;
    camera.position.z = 13 + scrollK * 5;
    camera.lookAt(0, 0, 0);

    if (reduced) {
      // no animation: show the end state
      arcs.forEach((a) => { a.material.opacity = 0; });
      pulse.material.opacity = 0;
      phase("held");
    } else if (t < 0) {
      pulse.material.opacity = 0; phase("armed");
    } else {
      // pulse expands from the core
      const r = t * 4.2;
      pulse.scale.setScalar(Math.max(0.01, r));
      pulse.material.opacity = r < 9 ? 0.3 * (1 - r / 9) : 0;
      // lattice nodes flash as the shell passes them, then settle: the lattice holds
      for (let n = 0; n < pts.length; n++) {
        const d = Math.abs(pts[n].p.length() - r);
        col.set(COLORS.lattice).lerp(new THREE.Color(COLORS.latticeHot), Math.max(0, 1 - d * 1.6));
        nodes.setColorAt(n, col);
      }
      nodes.instanceColor.needsUpdate = true;
      edgeMat.opacity = 0.16 + Math.max(0, 0.35 - Math.abs(r - 2.5) * 0.15);
      phase(t < SHATTER_AT ? "pulse" : t < SHATTER_AT + 2.5 ? "shatter" : "held");
      // ring breaks when the shell arrives
      const s = t - SHATTER_AT;
      if (s > 0) for (const a of arcs) {
        const u = a.userData, e = 1 - Math.exp(-s * 1.1);
        a.position.copy(u.dir).multiplyScalar(e * 2.2);
        a.rotation.set(u.spin.x * e, u.spin.y * e, u.rz + u.spin.z * e);
        a.material.color.set(COLORS.fault);
        a.material.opacity = Math.max(0, 1 - s / 2.8);
      }
    }
    composer.render();
    requestAnimationFrame(frame);
  }
  frame();
  return { replay, onPhase };
}
