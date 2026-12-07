import * as THREE from 'three';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const tenth = (v) => Math.round(v * 10) / 10;

function createCircleGeometry(radius, segments = 72, plane = 'xz') {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    if (plane === 'xy') pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
    else if (plane === 'yz') pts.push(new THREE.Vector3(0, Math.sin(a) * radius, Math.cos(a) * radius));
    else pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

function createSemiCircleGeometry(radius, upper, plane = 'xy', segments = 40) {
  const pts = [];
  const start = upper ? 0 : Math.PI;
  const end = upper ? Math.PI : Math.PI * 2;
  for (let i = 0; i <= segments; i++) {
    const a = start + (i / segments) * (end - start);
    if (plane === 'yz') pts.push(new THREE.Vector3(0, Math.sin(a) * radius, Math.cos(a) * radius));
    else pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

function createWedgeGeometry(radius, halfAngleRad, segments = 24) {
  const positions = [];
  for (let i = 0; i < segments; i++) {
    const a0 = -halfAngleRad + (i / segments) * halfAngleRad * 2;
    const a1 = -halfAngleRad + ((i + 1) / segments) * halfAngleRad * 2;
    positions.push(
      0, 0, 0,
      Math.sin(a0) * radius, 0, -Math.cos(a0) * radius,
      Math.sin(a1) * radius, 0, -Math.cos(a1) * radius,
    );
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

function disposeObject(obj) {
  if (!obj) return;
  obj.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material.dispose();
    }
  });
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function listenerInCoverage(listener, emitter) {
  if (!listener || !emitter.coverage || emitter.coverage === 'sphere') return true;
  if (emitter.coverage === 'upper') return listener.position[1] >= emitter.position[1] - 1e-4;
  return listener.position[1] <= emitter.position[1] + 1e-4;
}

export function createSpatialViewport(canvas, options = {}) {
  const { labelOverlay = null, onSelectEmitter, onDragObject, onGroundClick } = options;

  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'default' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
  } catch {
    return {
      webgl: false,
      update() {},
      focus() {},
      resetCamera() {},
      setCameraPreset() {},
      dispose() {},
    };
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 900);

  scene.add(new THREE.AmbientLight(0xc2d6ec, 1.9));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.5);
  keyLight.position.set(14, 26, 18);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.0);
  rimLight.position.set(-18, 12, -16);
  scene.add(rimLight);

  // Orbit camera state
  const target = new THREE.Vector3(0, 0.4, 0);
  let theta = 0.64;
  let phi = 0.56; // clear 3/4 elevation so BOTH ground plane AND upper/lower hemisphere read crisply!
  let distance = 22;
  let lastScale = 30;
  let userMovedCamera = false;

  // Scene layer groups
  const gridGroup = new THREE.Group();
  const axesGroup = new THREE.Group();
  const listenerGroup = new THREE.Group();
  const emitterGroup = new THREE.Group();
  const attenuationGroup = new THREE.Group();
  const raysGroup = new THREE.Group();

  scene.add(gridGroup, axesGroup, attenuationGroup, raysGroup, listenerGroup, emitterGroup);

  // Shared geometries & materials for emitters and footprints
  const emitterGeo = new THREE.IcosahedronGeometry(1, 2);
  const haloGeo = createCircleGeometry(1.75, 48, 'xz');
  const reticleOuterGeo = createCircleGeometry(1.25, 36, 'xz');
  const groundDotGeo = new THREE.CircleGeometry(0.42, 24);
  groundDotGeo.rotateX(-Math.PI / 2);

  const matEmitterIdle = new THREE.MeshStandardMaterial({ color: 0x60a5fa, metalness: 0.32, roughness: 0.28 });
  const matEmitterSelected = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.9,
    metalness: 0.28,
    roughness: 0.2,
  });
  const matEmitterActive = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x065f46,
    emissiveIntensity: 0.85,
    metalness: 0.24,
    roughness: 0.22,
  });
  const matHalo = new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.92 });
  const matStemAbove = new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.78 });
  const matStemBelow = new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.85 });
  const matStemNeutral = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.45 });
  const matReticleEmitter = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 });
  const matReticleListener = new THREE.LineBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.72 });
  const matGroundDot = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65, depthWrite: false });
  const matGroundDotListener = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.65, depthWrite: false });

  // Listener rig (white core + ring + forward arrow + FOV wedge + ground footprint)
  const listenerRig = new THREE.Group();
  const listenerCoreGeo = new THREE.SphereGeometry(0.48, 22, 16);
  const listenerCoreMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0x1e293b,
    metalness: 0.18,
    roughness: 0.18,
  });
  const listenerCore = new THREE.Mesh(listenerCoreGeo, listenerCoreMat);
  listenerRig.add(listenerCore);

  const listenerRingGeo = createCircleGeometry(0.92, 48, 'xz');
  const listenerRingMat = new THREE.LineBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.85 });
  listenerRig.add(new THREE.Line(listenerRingGeo, listenerRingMat));

  const listenerWedgeGeo = createWedgeGeometry(2.8, Math.PI / 5, 20);
  const listenerWedgeMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  listenerRig.add(new THREE.Mesh(listenerWedgeGeo, listenerWedgeMat));

  const listenerArrow = new THREE.ArrowHelper(
    new THREE.Vector3(0, 0, -1),
    new THREE.Vector3(0, 0, 0),
    2.4,
    0xf8fafc,
    0.58,
    0.36,
  );
  listenerRig.add(listenerArrow);

  const listenerStemGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.5, 0),
  ]);
  const listenerStem = new THREE.Line(listenerStemGeo, matStemAbove);
  const listenerReticle = new THREE.Line(reticleOuterGeo, matReticleListener);
  const listenerFootDot = new THREE.Mesh(groundDotGeo, matGroundDotListener);
  listenerGroup.add(listenerRig, listenerStem, listenerReticle, listenerFootDot);
  listenerGroup.visible = false;

  // Reusable attenuation geometries (vivid sphere / upper hemisphere / lower hemisphere + equatorial cut disc)
  const unitSphereGeo = new THREE.SphereGeometry(1, 32, 20);
  const unitUpperHemiGeo = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
  const unitLowerHemiGeo = new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const unitCutDiscGeo = new THREE.CircleGeometry(1, 72);
  unitCutDiscGeo.rotateX(-Math.PI / 2);
  const unitEquatorGeo = createCircleGeometry(1, 72, 'xz');
  const unitMeridianXYGeo = createCircleGeometry(1, 72, 'xy');
  const unitMeridianYZGeo = createCircleGeometry(1, 72, 'yz');
  const unitUpperArcXYGeo = createSemiCircleGeometry(1, true, 'xy');
  const unitUpperArcYZGeo = createSemiCircleGeometry(1, true, 'yz');
  const unitLowerArcXYGeo = createSemiCircleGeometry(1, false, 'xy');
  const unitLowerArcYZGeo = createSemiCircleGeometry(1, false, 'yz');

  const matAttenSphereFill = new THREE.MeshBasicMaterial({
    color: 0x2f9bff,
    transparent: true,
    opacity: 0.055,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const matAttenHemiFill = new THREE.MeshBasicMaterial({
    color: 0x2f9bff,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const matCutDisc = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.15,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const matAttenMeridian = new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.44 });
  const matAttenHemiArch = new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.78 });
  const matAttenLatRib = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.48 });
  const matAttenExcluded = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.16 });
  const matAttenRing = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.82 });
  const matAttenRingMuted = new THREE.LineBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.24 });
  const matRefRing = new THREE.LineBasicMaterial({ color: 0x18c8d8, transparent: true, opacity: 0.92 });

  const matRaySelected = new THREE.LineBasicMaterial({ color: 0x66b7ff, transparent: true, opacity: 0.9 });
  const matRayMutedZone = new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.88 });
  const matRayGround = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.4 });
  const matRayOther = new THREE.LineBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.35 });

  let builtGridScale = -1;
  function rebuildGridAndAxes(scale) {
    if (builtGridScale === scale) return;
    builtGridScale = scale;

    while (gridGroup.children.length > 0) disposeObject(gridGroup.children.pop());
    while (axesGroup.children.length > 0) disposeObject(axesGroup.children.pop());

    // Luminous matte ground plane slab so XZ floor is immediately legible
    const slabGeo = new THREE.CircleGeometry(scale * 1.1, 72);
    slabGeo.rotateX(-Math.PI / 2);
    const slabMat = new THREE.MeshBasicMaterial({
      color: 0x101c2a,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const slab = new THREE.Mesh(slabGeo, slabMat);
    slab.position.y = -0.01;
    gridGroup.add(slab);

    const size = Math.max(10, scale * 2);
    const divisions = 20;
    const grid = new THREE.GridHelper(size, divisions, 0x3f5b77, 0x1e2c3b);
    gridGroup.add(grid);

    // Clear distance scale rings (1/3, 2/3, 1.0 of scale)
    for (const frac of [1 / 3, 2 / 3, 1]) {
      const rGeo = createCircleGeometry(scale * frac, 72, 'xz');
      const rMat = new THREE.LineBasicMaterial({
        color: frac === 1 ? 0x476d91 : 0x2a4057,
        transparent: true,
        opacity: frac === 1 ? 0.78 : 0.55,
      });
      const ring = new THREE.Line(rGeo, rMat);
      ring.position.y = 0.012;
      gridGroup.add(ring);
    }

    // Full-span clear XZ ground axes + vertical +Y origin mast
    const makeAxis = (from, to, color, opacity = 0.8) => {
      const g = new THREE.BufferGeometry().setFromPoints([from, to]);
      const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
      return new THREE.Line(g, m);
    };
    const span = scale * 1.02;
    axesGroup.add(
      makeAxis(new THREE.Vector3(-span, 0.02, 0), new THREE.Vector3(span, 0.02, 0), 0xf87171, 0.55),
      makeAxis(new THREE.Vector3(0, 0.02, 0), new THREE.Vector3(span * 0.35, 0.02, 0), 0xf87171, 0.92),
      makeAxis(new THREE.Vector3(0, 0.02, -span), new THREE.Vector3(0, 0.02, span), 0x38bdf8, 0.55),
      makeAxis(new THREE.Vector3(0, 0.02, 0), new THREE.Vector3(0, 0.02, -span * 0.45), 0x38bdf8, 0.95),
      makeAxis(new THREE.Vector3(0, 0.02, 0), new THREE.Vector3(0, scale * 0.28, 0), 0x4ade80, 0.9),
    );
  }

  let currentSnapshot = null;
  const pickTargets = []; // { mesh, kind: 'emitter' | 'listener', id }
  const labelNodes = new Map();
  let disposed = false;
  let rafId = 0;

  function applyCamera() {
    const r = Math.max(2, distance);
    const cosPhi = Math.cos(phi);
    camera.position.set(
      target.x + r * cosPhi * Math.sin(theta),
      target.y + r * Math.sin(phi),
      target.z + r * cosPhi * Math.cos(theta),
    );
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
  }

  function updateLabelOverlay() {
    if (!labelOverlay) return;
    if (!currentSnapshot) {
      labelOverlay.innerHTML = '';
      labelNodes.clear();
      return;
    }

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width < 4 || height < 4) return;

    const entries = [];
    const scale = Math.max(1, currentSnapshot.scale || 30);

    // Subtle ground plane compass & scale markers when grid/axes visible
    if (currentSnapshot.layers.axes || currentSnapshot.layers.grid) {
      const edge = scale * 1.02;
      entries.push(
        { key: 'cmp:front', kind: 'compass', name: '−Z Front', detail: '', selected: false, pos: [0, 0.05, -edge] },
        { key: 'cmp:back', kind: 'compass', name: '+Z', detail: '', selected: false, pos: [0, 0.05, edge] },
        { key: 'cmp:right', kind: 'compass', name: `+X · ${scale}m`, detail: '', selected: false, pos: [edge, 0.05, 0] },
        { key: 'cmp:left', kind: 'compass', name: '−X', detail: '', selected: false, pos: [-edge, 0.05, 0] },
        { key: 'cmp:up', kind: 'compass', name: '+Y', detail: '', selected: false, pos: [0, scale * 0.3, 0] },
      );
    }

    if (currentSnapshot.layers.labels) {
      const listener = currentSnapshot.listener;
      if (listener) {
        const yTag = Math.abs(listener.position[1]) > 0.05 ? `Y ${listener.position[1] >= 0 ? '+' : ''}${listener.position[1].toFixed(1)}m` : '';
        entries.push({
          key: 'listener',
          kind: 'listener',
          name: listener.name,
          detail: yTag,
          selected: false,
          pos: [listener.position[0], listener.position[1] + Math.max(0.55, scale * 0.032), listener.position[2]],
        });
      }
      for (const em of currentSnapshot.emitters) {
        if (em.hidden) continue;
        let detail = '';
        if (listener) {
          const d = Math.hypot(
            em.position[0] - listener.position[0],
            em.position[1] - listener.position[1],
            em.position[2] - listener.position[2],
          );
          const muted = !listenerInCoverage(listener, em);
          detail = muted ? `${d.toFixed(1)}m · muted` : `${d.toFixed(1)}m`;
        }
        entries.push({
          key: `e:${em.id}`,
          kind: 'emitter',
          name: em.name,
          detail,
          selected: Boolean(em.selected),
          pos: [em.position[0], em.position[1] + Math.max(0.55, scale * 0.032), em.position[2]],
        });
      }
    }

    const activeKeys = new Set(entries.map((e) => e.key));
    for (const [k, node] of labelNodes) {
      if (!activeKeys.has(k)) {
        node.remove();
        labelNodes.delete(k);
      }
    }

    const temp = new THREE.Vector3();
    const placed = [];
    for (const item of entries) {
      let node = labelNodes.get(item.key);
      if (!node) {
        node = document.createElement('div');
        node.className = 'vp3d-label';
        labelOverlay.appendChild(node);
        labelNodes.set(item.key, node);
      }
      node.className = `vp3d-label ${item.kind}${item.selected ? ' selected' : ''}`;
      node.innerHTML = item.detail
        ? `<span>${escapeHtml(item.name)}</span><small>${escapeHtml(item.detail)}</small>`
        : `<span>${escapeHtml(item.name)}</span>`;

      temp.set(item.pos[0], item.pos[1], item.pos[2]).project(camera);
      const visible = temp.z >= -1 && temp.z <= 1;
      const sx = (temp.x * 0.5 + 0.5) * width;
      let sy = (-temp.y * 0.5 + 0.5) * height;
      const padX = item.kind === 'compass' ? 40 : 18;
      const padTop = item.kind === 'compass' ? 46 : 36;
      const padBottom = item.kind === 'compass' ? 30 : 22;
      const inBounds = visible && sx > padX && sx < width - padX && sy > padTop && sy < height - padBottom;
      node.style.display = inBounds ? 'inline-flex' : 'none';
      if (inBounds) {
        if (item.kind !== 'compass') {
          for (const prev of placed) {
            if (Math.abs(sx - prev.x) < 108 && Math.abs(sy - prev.y) < 22) {
              sy = prev.y - 23;
            }
          }
          placed.push({ x: sx, y: sy });
        }
        node.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
      }
    }
  }

  function renderNow() {
    rafId = 0;
    if (disposed || !renderer) return;
    applyCamera();
    renderer.render(scene, camera);
    updateLabelOverlay();
  }

  function scheduleRender() {
    if (disposed || rafId) return;
    rafId = requestAnimationFrame(renderNow);
  }

  function rebuildDynamicObjects(snap) {
    pickTargets.length = 0;
    while (emitterGroup.children.length > 0) {
      const child = emitterGroup.children.pop();
      if (child.userData?.ownGeo && child.geometry) child.geometry.dispose();
    }
    while (attenuationGroup.children.length > 0) {
      const child = attenuationGroup.children.pop();
      if (child.userData?.ownObj) disposeObject(child);
      else if (child.userData?.ownMatOnly) {
        child.line?.material?.dispose?.();
        child.cone?.material?.dispose?.();
      }
    }
    while (raysGroup.children.length > 0) {
      const child = raysGroup.children.pop();
      if (child.geometry) child.geometry.dispose();
    }

    const scale = Math.max(1, snap.scale || 30);
    rebuildGridAndAxes(scale);
    gridGroup.visible = snap.layers.grid;
    axesGroup.visible = snap.layers.axes;
    attenuationGroup.visible = snap.layers.attenuation;
    raysGroup.visible = snap.layers.rays;

    const markerRadius = clamp(scale * 0.024, 0.28, 2.2);

    // Update Listener Rig + Ground Footprint Reticle + Elevation Stem
    if (snap.listener) {
      listenerGroup.visible = true;
      const [lx, ly, lz] = snap.listener.position;
      listenerRig.position.set(lx, ly, lz);
      const rigScale = clamp(scale * 0.036, 0.45, 3.0);
      listenerRig.scale.setScalar(rigScale);
      pickTargets.push({ mesh: listenerCore, kind: 'listener', id: 'listener' });

      const fwd = new THREE.Vector3(
        snap.listener.forward[0],
        snap.listener.forward[1],
        snap.listener.forward[2],
      );
      if (fwd.lengthSq() > 1e-8) {
        fwd.normalize();
        const yaw = Math.atan2(fwd.x, -fwd.z);
        listenerRig.rotation.set(0, -yaw, 0);
      } else {
        listenerRig.rotation.set(0, 0, 0);
      }

      const stemPos = listenerStemGeo.attributes.position;
      stemPos.setXYZ(0, lx, 0.02, lz);
      stemPos.setXYZ(1, lx, ly, lz);
      stemPos.needsUpdate = true;
      listenerStem.material = ly < -0.05 ? matStemBelow : ly > 0.05 ? matStemAbove : matStemNeutral;

      listenerReticle.position.set(lx, 0.022, lz);
      listenerReticle.scale.setScalar(markerRadius * 1.1);
      listenerFootDot.position.set(lx, 0.024, lz);
      listenerFootDot.scale.setScalar(markerRadius * 0.85);

      if (snap.followListener) {
        target.set(lx, ly, lz);
      }
    } else {
      listenerGroup.visible = false;
    }

    // Build Emitters, Vivid Hemisphere / Sphere Volumes, Ground Footprints & Sightline Rays
    for (const em of snap.emitters) {
      if (em.hidden) continue;
      const [ex, ey, ez] = em.position;
      const isSelected = Boolean(em.selected);

      const mesh = new THREE.Mesh(
        emitterGeo,
        em.active ? matEmitterActive : isSelected ? matEmitterSelected : matEmitterIdle,
      );
      mesh.position.set(ex, ey, ez);
      mesh.scale.setScalar(isSelected ? markerRadius * 1.2 : markerRadius * 0.9);
      emitterGroup.add(mesh);
      pickTargets.push({ mesh, kind: 'emitter', id: em.id });

      if (isSelected) {
        const halo = new THREE.Line(haloGeo, matHalo);
        halo.position.set(ex, ey, ez);
        halo.scale.setScalar(markerRadius * 1.2);
        emitterGroup.add(halo);
      }

      // Ground elevation stem (colored green above ground, amber below ground!) + ground footprint reticle
      const stemGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(ex, 0.02, ez),
        new THREE.Vector3(ex, ey, ez),
      ]);
      const stemMat = ey < -0.05 ? matStemBelow : ey > 0.05 ? matStemAbove : matStemNeutral;
      const stem = new THREE.Line(stemGeo, stemMat);
      stem.userData = { ownGeo: true };
      emitterGroup.add(stem);

      const reticle = new THREE.Line(reticleOuterGeo, matReticleEmitter);
      reticle.position.set(ex, 0.022, ez);
      reticle.scale.setScalar(markerRadius * 1.15);
      emitterGroup.add(reticle);

      const dot = new THREE.Mesh(groundDotGeo, matGroundDot);
      dot.position.set(ex, 0.024, ez);
      dot.scale.setScalar(markerRadius * 0.85);
      emitterGroup.add(dot);

      // Attenuation Sphere or Upper/Lower Hemisphere Dome with Luminous Equatorial Cut Disc
      const maxR = clamp(em.maxDistance || 1, 0.1, 400);
      if (isSelected) {
        const isHemi = em.coverage === 'upper' || em.coverage === 'lower';
        const volGeo = em.coverage === 'upper'
          ? unitUpperHemiGeo
          : em.coverage === 'lower'
            ? unitLowerHemiGeo
            : unitSphereGeo;
        const arcXYGeo = em.coverage === 'upper'
          ? unitUpperArcXYGeo
          : em.coverage === 'lower'
            ? unitLowerArcXYGeo
            : unitMeridianXYGeo;
        const arcYZGeo = em.coverage === 'upper'
          ? unitUpperArcYZGeo
          : em.coverage === 'lower'
            ? unitLowerArcYZGeo
            : unitMeridianYZGeo;

        const fill = new THREE.Mesh(volGeo, isHemi ? matAttenHemiFill : matAttenSphereFill);
        fill.position.set(ex, ey, ez);
        fill.scale.setScalar(maxR);
        const eq = new THREE.Line(unitEquatorGeo, matAttenRing);
        eq.position.set(ex, ey, ez);
        eq.scale.setScalar(maxR);
        const arcXY = new THREE.Line(arcXYGeo, isHemi ? matAttenHemiArch : matAttenMeridian);
        arcXY.position.set(ex, ey, ez);
        arcXY.scale.setScalar(maxR);
        const arcYZ = new THREE.Line(arcYZGeo, isHemi ? matAttenHemiArch : matAttenMeridian);
        arcYZ.position.set(ex, ey, ez);
        arcYZ.scale.setScalar(maxR);
        attenuationGroup.add(fill, eq, arcXY, arcYZ);

        if (isHemi) {
          // Luminous equatorial cut disc makes upper vs lower hemisphere 100% unmistakable!
          const cutDisc = new THREE.Mesh(unitCutDiscGeo, matCutDisc);
          cutDisc.position.set(ex, ey, ez);
          cutDisc.scale.setScalar(maxR);
          attenuationGroup.add(cutDisc);

          // Diagonal meridian arches (+45° / -45°) & 30°/60° latitude ribs give clear 3D dome curvature
          const dirY = em.coverage === 'upper' ? 1 : -1;
          for (const rotY of [Math.PI / 4, -Math.PI / 4]) {
            const diag = new THREE.Line(arcXYGeo, matAttenLatRib);
            diag.position.set(ex, ey, ez);
            diag.rotation.y = rotY;
            diag.scale.setScalar(maxR);
            attenuationGroup.add(diag);
          }
          for (const elev of [Math.PI / 6, Math.PI / 3]) {
            const latRing = new THREE.Line(unitEquatorGeo, matAttenLatRib);
            latRing.position.set(ex, ey + dirY * Math.sin(elev) * maxR, ez);
            latRing.scale.setScalar(Math.cos(elev) * maxR);
            attenuationGroup.add(latRing);
          }

          // Subtle muted outline of the excluded opposite half for instant spatial contrast
          const exclXY = new THREE.Line(em.coverage === 'upper' ? unitLowerArcXYGeo : unitUpperArcXYGeo, matAttenExcluded);
          exclXY.position.set(ex, ey, ez);
          exclXY.scale.setScalar(maxR);
          const exclYZ = new THREE.Line(em.coverage === 'upper' ? unitLowerArcYZGeo : unitUpperArcYZGeo, matAttenExcluded);
          exclYZ.position.set(ex, ey, ez);
          exclYZ.scale.setScalar(maxR);
          attenuationGroup.add(exclXY, exclYZ);

          // Clear directional arrow along +Y (upper) or -Y (lower).
          // ArrowHelper shares module-level _lineGeometry/_coneGeometry in Three.js, so dispose only its materials!
          const covArrow = new THREE.ArrowHelper(
            new THREE.Vector3(0, dirY, 0),
            new THREE.Vector3(ex, ey, ez),
            clamp(maxR * 0.42, 1.2, 8),
            0x7dd3fc,
            clamp(maxR * 0.1, 0.35, 1.4),
            clamp(maxR * 0.06, 0.22, 0.9),
          );
          covArrow.userData = { ownMatOnly: true };
          attenuationGroup.add(covArrow);
        }

        if (em.refDistance && em.refDistance > 0) {
          const refR = clamp(em.refDistance, 0.1, maxR);
          const ref = new THREE.Line(unitEquatorGeo, matRefRing);
          ref.position.set(ex, ey, ez);
          ref.scale.setScalar(refR);
          attenuationGroup.add(ref);
          if (isHemi) {
            const refArc = new THREE.Line(arcXYGeo, matRefRing);
            refArc.position.set(ex, ey, ez);
            refArc.scale.setScalar(refR);
            attenuationGroup.add(refArc);
          }
        }
      } else {
        const eq = new THREE.Line(unitEquatorGeo, matAttenRingMuted);
        eq.position.set(ex, ey, ez);
        eq.scale.setScalar(maxR);
        attenuationGroup.add(eq);
      }

      // Sightline 3D ray + XZ ground projection track between Listener and Emitter
      if (snap.listener) {
        const [lx, ly, lz] = snap.listener.position;
        const inZone = listenerInCoverage(snap.listener, em);
        const rayGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(lx, ly, lz),
          new THREE.Vector3(ex, ey, ez),
        ]);
        const rayMat = isSelected ? (inZone ? matRaySelected : matRayMutedZone) : matRayOther;
        raysGroup.add(new THREE.Line(rayGeo, rayMat));

        if (isSelected) {
          const groundTrackGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(lx, 0.026, lz),
            new THREE.Vector3(ex, 0.026, ez),
          ]);
          raysGroup.add(new THREE.Line(groundTrackGeo, matRayGround));
        }
      }
    }
  }

  // Pointer Orbit / Pan / Direct 3D Drag / Ground Click + Wheel Zoom
  let pointerState = null;
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const dragPlane = new THREE.Plane();
  const hitPoint = new THREE.Vector3();

  function ndcFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    return true;
  }

  function pickAtEvent(e) {
    if (!pickTargets.length || !ndcFromEvent(e)) return null;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(pickTargets.map((t) => t.mesh), false);
    if (!hits.length) return null;
    return pickTargets.find((t) => t.mesh === hits[0].object) ?? null;
  }

  const onPointerDown = (e) => {
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    canvas.setPointerCapture(e.pointerId);

    // Direct 3D drag when left-clicking Emitter or Listener in interactive mode
    if (e.button === 0 && onDragObject && currentSnapshot) {
      const hit = pickAtEvent(e);
      if (hit) {
        const basePos = hit.kind === 'listener'
          ? currentSnapshot.listener?.position
          : currentSnapshot.emitters.find((em) => em.id === hit.id)?.position;
        if (basePos) {
          const vertical = e.shiftKey;
          if (vertical) {
            const camDir = new THREE.Vector3();
            camera.getWorldDirection(camDir);
            camDir.y = 0;
            if (camDir.lengthSq() < 1e-6) camDir.set(0, 0, -1);
            camDir.normalize();
            dragPlane.setFromNormalAndCoplanarPoint(camDir, new THREE.Vector3(basePos[0], basePos[1], basePos[2]));
          } else {
            dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, basePos[1], 0));
          }
          pointerState = {
            id: e.pointerId,
            mode: 'drag-object',
            dragKind: hit.kind,
            dragId: hit.id,
            vertical,
            originPos: [...basePos],
            startX: e.clientX,
            startY: e.clientY,
            lastX: e.clientX,
            lastY: e.clientY,
            moved: false,
          };
          return;
        }
      }
    }

    const mode = e.button === 2 || e.button === 1 || e.shiftKey ? 'pan' : 'orbit';
    pointerState = {
      id: e.pointerId,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
  };

  const onPointerMove = (e) => {
    if (!pointerState) {
      if (onDragObject) {
        const hit = pickAtEvent(e);
        canvas.style.cursor = hit ? 'move' : 'grab';
      }
      return;
    }
    if (pointerState.id !== e.pointerId) return;

    const dx = e.clientX - pointerState.lastX;
    const dy = e.clientY - pointerState.lastY;
    pointerState.lastX = e.clientX;
    pointerState.lastY = e.clientY;
    if (Math.hypot(e.clientX - pointerState.startX, e.clientY - pointerState.startY) > 4) {
      pointerState.moved = true;
    }

    if (pointerState.mode === 'drag-object' && onDragObject) {
      if (ndcFromEvent(e)) {
        raycaster.setFromCamera(pointerNdc, camera);
        if (raycaster.ray.intersectPlane(dragPlane, hitPoint)) {
          const next = pointerState.vertical
            ? [pointerState.originPos[0], tenth(clamp(hitPoint.y, -120, 120)), pointerState.originPos[2]]
            : [tenth(clamp(hitPoint.x, -120, 120)), pointerState.originPos[1], tenth(clamp(hitPoint.z, -120, 120))];
          onDragObject(pointerState.dragKind, next);
        }
      }
      return;
    }

    userMovedCamera = true;
    if (pointerState.mode === 'orbit') {
      theta -= dx * 0.0075;
      phi = clamp(phi + dy * 0.0075, -0.78, 1.48);
    } else {
      const panSpeed = distance * 0.0018;
      const right = new THREE.Vector3();
      const up = new THREE.Vector3();
      camera.matrix.extractBasis(right, up, new THREE.Vector3());
      target.addScaledVector(right, -dx * panSpeed);
      target.addScaledVector(up, dy * panSpeed);
    }
    scheduleRender();
  };

  const onPointerUp = (e) => {
    if (!pointerState || pointerState.id !== e.pointerId) return;
    const wasClick = !pointerState.moved && e.button === 0;
    const prevMode = pointerState.mode;
    pointerState = null;
    if (!wasClick) return;

    const hit = pickAtEvent(e);
    if (hit && hit.kind === 'emitter' && onSelectEmitter) {
      onSelectEmitter(hit.id);
      return;
    }
    if (prevMode !== 'drag-object' && onGroundClick && ndcFromEvent(e)) {
      raycaster.setFromCamera(pointerNdc, camera);
      const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      if (raycaster.ray.intersectPlane(ground, hitPoint)) {
        onGroundClick([tenth(clamp(hitPoint.x, -120, 120)), tenth(clamp(hitPoint.z, -120, 120))]);
      }
    }
  };

  const onWheel = (e) => {
    e.preventDefault();
    userMovedCamera = true;
    const factor = e.deltaY > 0 ? 1.12 : 0.89;
    distance = clamp(distance * factor, 2.5, Math.max(120, lastScale * 4.5));
    scheduleRender();
  };

  const onContextMenu = (e) => e.preventDefault();

  const onLostCapture = () => {
    pointerState = null;
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('lostpointercapture', onLostCapture);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);

  const resize = new ResizeObserver(() => {
    if (disposed || !renderer) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    scheduleRender();
  });
  resize.observe(canvas);

  return {
    webgl: true,
    update(snapshot) {
      currentSnapshot = snapshot;
      const scaleChanged = snapshot.scale !== lastScale;
      lastScale = snapshot.scale;
      if (scaleChanged && !userMovedCamera) {
        distance = clamp(snapshot.scale * 1.15, 6, 180);
      }
      rebuildDynamicObjects(snapshot);
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      renderNow();
    },
    focus(position) {
      target.set(position[0], position[1], position[2]);
      scheduleRender();
    },
    resetCamera(scale) {
      const s = scale ?? lastScale ?? 30;
      userMovedCamera = false;
      theta = 0.64;
      phi = 0.56;
      distance = clamp(s * 1.15, 6, 180);
      if (currentSnapshot?.followListener && currentSnapshot.listener) {
        const [lx, ly, lz] = currentSnapshot.listener.position;
        target.set(lx, ly, lz);
      } else {
        target.set(0, 0.4, 0);
      }
      scheduleRender();
    },
    setCameraPreset(preset) {
      userMovedCamera = true;
      if (preset === 'top') {
        theta = 0;
        phi = 1.48;
      } else if (preset === 'side') {
        theta = Math.PI / 2;
        phi = 0.08;
      } else {
        theta = 0.64;
        phi = 0.56;
      }
      scheduleRender();
    },
    dispose() {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      resize.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('lostpointercapture', onLostCapture);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      if (labelOverlay) labelOverlay.innerHTML = '';
      labelNodes.clear();

      while (gridGroup.children.length > 0) disposeObject(gridGroup.children.pop());
      while (axesGroup.children.length > 0) disposeObject(axesGroup.children.pop());
      while (attenuationGroup.children.length > 0) {
        const c = attenuationGroup.children.pop();
        if (c.userData?.ownObj) disposeObject(c);
        else if (c.userData?.ownMatOnly) {
          c.line?.material?.dispose?.();
          c.cone?.material?.dispose?.();
        }
      }
      while (raysGroup.children.length > 0) {
        const c = raysGroup.children.pop();
        if (c.geometry) c.geometry.dispose();
      }
      while (emitterGroup.children.length > 0) {
        const c = emitterGroup.children.pop();
        if (c.userData?.ownGeo && c.geometry) c.geometry.dispose();
      }
      emitterGeo.dispose();
      haloGeo.dispose();
      reticleOuterGeo.dispose();
      groundDotGeo.dispose();
      matEmitterIdle.dispose();
      matEmitterSelected.dispose();
      matEmitterActive.dispose();
      matHalo.dispose();
      matStemAbove.dispose();
      matStemBelow.dispose();
      matStemNeutral.dispose();
      matReticleEmitter.dispose();
      matReticleListener.dispose();
      matGroundDot.dispose();
      matGroundDotListener.dispose();
      listenerCoreGeo.dispose();
      listenerCoreMat.dispose();
      listenerRingGeo.dispose();
      listenerRingMat.dispose();
      listenerWedgeGeo.dispose();
      listenerWedgeMat.dispose();
      listenerStemGeo.dispose();
      listenerArrow.line.geometry.dispose();
      listenerArrow.cone.geometry.dispose();
      listenerArrow.line.material.dispose();
      listenerArrow.cone.material.dispose();
      unitSphereGeo.dispose();
      unitUpperHemiGeo.dispose();
      unitLowerHemiGeo.dispose();
      unitCutDiscGeo.dispose();
      unitEquatorGeo.dispose();
      unitMeridianXYGeo.dispose();
      unitMeridianYZGeo.dispose();
      unitUpperArcXYGeo.dispose();
      unitUpperArcYZGeo.dispose();
      unitLowerArcXYGeo.dispose();
      unitLowerArcYZGeo.dispose();
      matAttenSphereFill.dispose();
      matAttenHemiFill.dispose();
      matCutDisc.dispose();
      matAttenMeridian.dispose();
      matAttenHemiArch.dispose();
      matAttenLatRib.dispose();
      matAttenExcluded.dispose();
      matAttenRing.dispose();
      matAttenRingMuted.dispose();
      matRefRing.dispose();
      matRaySelected.dispose();
      matRayMutedZone.dispose();
      matRayGround.dispose();
      matRayOther.dispose();

      renderer.dispose();
      renderer.forceContextLoss();
      renderer = null;
    },
  };
}
