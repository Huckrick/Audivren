import * as THREE from 'three';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function createCircleGeometry(radius, segments = 64, plane = 'xz') {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    if (plane === 'xy') pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
    else if (plane === 'yz') pts.push(new THREE.Vector3(0, Math.sin(a) * radius, Math.cos(a) * radius));
    else pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

function createSemiCircleGeometry(radius, upper, plane = 'xy', segments = 36) {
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
    // Forward is -Z in right-handed coordinates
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

export function createSpatialViewport(canvas, options = {}) {
  const { labelOverlay = null, onSelectEmitter } = options;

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
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 800);

  // Clean subtle studio lighting
  scene.add(new THREE.AmbientLight(0xb8cde4, 1.8));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
  keyLight.position.set(14, 24, 16);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
  rimLight.position.set(-16, 10, -14);
  scene.add(rimLight);

  // Orbit camera state
  const target = new THREE.Vector3(0, 0.4, 0);
  let theta = 0.62;
  let phi = 0.72; // elevation above XZ plane (radians)
  let distance = 22;
  let lastScale = 30;
  let userMovedCamera = false;

  // Groups for clean layer visibility toggling
  const gridGroup = new THREE.Group();
  const axesGroup = new THREE.Group();
  const listenerGroup = new THREE.Group();
  const emitterGroup = new THREE.Group();
  const attenuationGroup = new THREE.Group();
  const raysGroup = new THREE.Group();

  scene.add(gridGroup, axesGroup, attenuationGroup, raysGroup, listenerGroup, emitterGroup);

  // Shared geometries & materials for emitters
  const emitterGeo = new THREE.IcosahedronGeometry(1, 2);
  const haloGeo = createCircleGeometry(1.7, 48);
  const groundDotGeo = new THREE.CircleGeometry(0.45, 24);
  groundDotGeo.rotateX(-Math.PI / 2);

  const matEmitterIdle = new THREE.MeshStandardMaterial({ color: 0x60a5fa, metalness: 0.35, roughness: 0.28 });
  const matEmitterSelected = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.85,
    metalness: 0.3,
    roughness: 0.2,
  });
  const matEmitterActive = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x065f46,
    emissiveIntensity: 0.75,
    metalness: 0.25,
    roughness: 0.22,
  });
  const matHalo = new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.9 });
  const matStem = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.48 });
  const matStemMuted = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.35 });
  const matGroundDot = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45, depthWrite: false });

  // Listener rig (white core + ring + forward arrow + FOV wedge)
  const listenerRig = new THREE.Group();
  const listenerCoreGeo = new THREE.SphereGeometry(0.42, 20, 16);
  const listenerCoreMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0x1e293b,
    metalness: 0.2,
    roughness: 0.2,
  });
  const listenerCore = new THREE.Mesh(listenerCoreGeo, listenerCoreMat);
  listenerRig.add(listenerCore);

  const listenerRingGeo = createCircleGeometry(0.85, 48);
  const listenerRingMat = new THREE.LineBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.75 });
  listenerRig.add(new THREE.Line(listenerRingGeo, listenerRingMat));

  const listenerWedgeGeo = createWedgeGeometry(2.6, Math.PI / 5, 20);
  const listenerWedgeMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const listenerWedge = new THREE.Mesh(listenerWedgeGeo, listenerWedgeMat);
  listenerRig.add(listenerWedge);

  const listenerArrow = new THREE.ArrowHelper(
    new THREE.Vector3(0, 0, -1),
    new THREE.Vector3(0, 0, 0),
    2.2,
    0xf8fafc,
    0.55,
    0.34,
  );
  listenerRig.add(listenerArrow);

  const listenerStemGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.5, 0),
  ]);
  const listenerStemMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.45 });
  const listenerStem = new THREE.Line(listenerStemGeo, listenerStemMat);
  listenerGroup.add(listenerRig, listenerStem);
  listenerGroup.visible = false;

  // Reusable attenuation geometries (clean Wwise-style orthogonal rings + subtle translucent volume)
  const unitSphereGeo = new THREE.SphereGeometry(1, 28, 18);
  const unitUpperHemiGeo = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const unitLowerHemiGeo = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const unitEquatorGeo = createCircleGeometry(1, 72, 'xz');
  const unitMeridianXYGeo = createCircleGeometry(1, 72, 'xy');
  const unitMeridianYZGeo = createCircleGeometry(1, 72, 'yz');
  const unitUpperArcXYGeo = createSemiCircleGeometry(1, true, 'xy');
  const unitUpperArcYZGeo = createSemiCircleGeometry(1, true, 'yz');
  const unitLowerArcXYGeo = createSemiCircleGeometry(1, false, 'xy');
  const unitLowerArcYZGeo = createSemiCircleGeometry(1, false, 'yz');

  const matAttenFill = new THREE.MeshBasicMaterial({
    color: 0x2f9bff,
    transparent: true,
    opacity: 0.036,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const matAttenMeridian = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.24,
  });
  const matAttenRing = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.62 });
  const matAttenRingMuted = new THREE.LineBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.22 });
  const matRefRing = new THREE.LineBasicMaterial({ color: 0x18c8d8, transparent: true, opacity: 0.85 });

  const matRaySelected = new THREE.LineBasicMaterial({ color: 0x66b7ff, transparent: true, opacity: 0.85 });
  const matRayMuted = new THREE.LineBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.35 });

  let builtGridScale = -1;
  function rebuildGridAndAxes(scale) {
    if (builtGridScale === scale) return;
    builtGridScale = scale;

    while (gridGroup.children.length > 0) {
      const child = gridGroup.children.pop();
      disposeObject(child);
    }
    while (axesGroup.children.length > 0) {
      const child = axesGroup.children.pop();
      disposeObject(child);
    }

    const size = Math.max(10, scale * 2);
    const divisions = 20;
    const grid = new THREE.GridHelper(size, divisions, 0x33475c, 0x1b222b);
    gridGroup.add(grid);

    // Subtle distance rings on ground plane (1/3, 2/3, 1.0 of scale)
    for (const frac of [1 / 3, 2 / 3, 1]) {
      const rGeo = createCircleGeometry(scale * frac, 72);
      const rMat = new THREE.LineBasicMaterial({
        color: frac === 1 ? 0x334e68 : 0x243447,
        transparent: true,
        opacity: frac === 1 ? 0.55 : 0.4,
      });
      const ring = new THREE.Line(rGeo, rMat);
      ring.position.y = 0.01;
      gridGroup.add(ring);
    }

    // Origin XYZ axes
    const axisLen = Math.max(2, scale * 0.22);
    const makeAxis = (to, color) => {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.02, 0), to]);
      const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.72 });
      return new THREE.Line(g, m);
    };
    axesGroup.add(
      makeAxis(new THREE.Vector3(axisLen, 0.02, 0), 0xf87171), // +X
      makeAxis(new THREE.Vector3(0, axisLen * 0.75, 0), 0x4ade80), // +Y
      makeAxis(new THREE.Vector3(0, 0.02, -axisLen), 0x38bdf8), // -Z (Front)
    );
  }

  let currentSnapshot = null;
  const pickTargets = []; // { mesh, id }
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
    if (!currentSnapshot || !currentSnapshot.layers.labels) {
      labelOverlay.innerHTML = '';
      labelNodes.clear();
      return;
    }

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width < 4 || height < 4) return;

    const entries = [];
    const listener = currentSnapshot.listener;
    if (listener) {
      entries.push({
        key: 'listener',
        kind: 'listener',
        name: listener.name,
        detail: '',
        selected: false,
        pos: listener.position,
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
        detail = `${d.toFixed(1)}m`;
      }
      entries.push({
        key: `e:${em.id}`,
        kind: 'emitter',
        name: em.name,
        detail,
        selected: Boolean(em.selected),
        pos: em.position,
      });
    }

    const activeKeys = new Set(entries.map((e) => e.key));
    for (const [k, node] of labelNodes) {
      if (!activeKeys.has(k)) {
        node.remove();
        labelNodes.delete(k);
      }
    }

    const temp = new THREE.Vector3();
    const yLift = Math.max(0.55, currentSnapshot.scale * 0.032);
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

      temp.set(item.pos[0], item.pos[1] + yLift, item.pos[2]).project(camera);
      const visible = temp.z >= -1 && temp.z <= 1;
      const sx = (temp.x * 0.5 + 0.5) * width;
      let sy = (-temp.y * 0.5 + 0.5) * height;
      const inBounds = visible && sx > -40 && sx < width + 40 && sy > -24 && sy < height + 24;
      node.style.display = inBounds ? 'inline-flex' : 'none';
      if (inBounds) {
        for (const prev of placed) {
          if (Math.abs(sx - prev.x) < 104 && Math.abs(sy - prev.y) < 22) {
            sy = prev.y - 23;
          }
        }
        placed.push({ x: sx, y: sy });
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
    // Clear previous emitters, attenuations, rays (preserve shared unit geometries & materials!)
    pickTargets.length = 0;
    while (emitterGroup.children.length > 0) {
      const child = emitterGroup.children.pop();
      if (child.userData?.ownGeo && child.geometry) child.geometry.dispose();
    }
    while (attenuationGroup.children.length > 0) {
      attenuationGroup.children.pop();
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

    const markerRadius = clamp(scale * 0.022, 0.24, 2.2);

    // Update Listener Rig
    if (snap.listener) {
      listenerGroup.visible = true;
      const [lx, ly, lz] = snap.listener.position;
      listenerRig.position.set(lx, ly, lz);
      const rigScale = clamp(scale * 0.036, 0.45, 3.2);
      listenerRig.scale.setScalar(rigScale);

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

      if (snap.followListener) {
        target.set(lx, ly, lz);
      }
    } else {
      listenerGroup.visible = false;
    }

    // Build Emitters, Attenuation Volumes & Sightline Rays
    for (const em of snap.emitters) {
      if (em.hidden) continue;
      const [ex, ey, ez] = em.position;
      const isSelected = Boolean(em.selected);

      const mesh = new THREE.Mesh(
        emitterGeo,
        em.active ? matEmitterActive : isSelected ? matEmitterSelected : matEmitterIdle,
      );
      mesh.position.set(ex, ey, ez);
      mesh.scale.setScalar(isSelected ? markerRadius * 1.18 : markerRadius * 0.88);
      emitterGroup.add(mesh);
      pickTargets.push({ mesh, id: em.id });

      if (isSelected) {
        const halo = new THREE.Line(haloGeo, matHalo);
        halo.position.set(ex, ey, ez);
        halo.scale.setScalar(markerRadius * 1.15);
        emitterGroup.add(halo);
      }

      // Ground drop stem + contact dot
      const stemGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(ex, 0.02, ez),
        new THREE.Vector3(ex, ey, ez),
      ]);
      const stem = new THREE.Line(stemGeo, isSelected ? matStem : matStemMuted);
      stem.userData = { ownGeo: true };
      emitterGroup.add(stem);

      const dot = new THREE.Mesh(groundDotGeo, matGroundDot);
      dot.position.set(ex, 0.025, ez);
      dot.scale.setScalar(markerRadius * 0.9);
      emitterGroup.add(dot);

      // Attenuation volume (Wwise-style clean orthogonal meridian rings + subtle translucent dome + ref ring)
      const maxR = clamp(em.maxDistance || 1, 0.1, 400);
      if (isSelected) {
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
        const fill = new THREE.Mesh(volGeo, matAttenFill);
        fill.position.set(ex, ey, ez);
        fill.scale.setScalar(maxR);
        const eq = new THREE.Line(unitEquatorGeo, matAttenRing);
        eq.position.set(ex, ey, ez);
        eq.scale.setScalar(maxR);
        const arcXY = new THREE.Line(arcXYGeo, matAttenMeridian);
        arcXY.position.set(ex, ey, ez);
        arcXY.scale.setScalar(maxR);
        const arcYZ = new THREE.Line(arcYZGeo, matAttenMeridian);
        arcYZ.position.set(ex, ey, ez);
        arcYZ.scale.setScalar(maxR);
        attenuationGroup.add(fill, eq, arcXY, arcYZ);

        if (em.refDistance && em.refDistance > 0) {
          const ref = new THREE.Line(unitEquatorGeo, matRefRing);
          ref.position.set(ex, ey, ez);
          ref.scale.setScalar(clamp(em.refDistance, 0.1, maxR));
          attenuationGroup.add(ref);
        }
      } else {
        const eq = new THREE.Line(unitEquatorGeo, matAttenRingMuted);
        eq.position.set(ex, ey, ez);
        eq.scale.setScalar(maxR);
        attenuationGroup.add(eq);
      }

      // Sightline ray from Listener -> Emitter
      if (snap.listener) {
        const [lx, ly, lz] = snap.listener.position;
        const rayGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(lx, ly, lz),
          new THREE.Vector3(ex, ey, ez),
        ]);
        const ray = new THREE.Line(rayGeo, isSelected ? matRaySelected : matRayMuted);
        raysGroup.add(ray);
      }
    }
  }

  // Pointer Orbit / Pan / Pick + Wheel Zoom
  let pointerState = null;
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  const onPointerDown = (e) => {
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    canvas.setPointerCapture(e.pointerId);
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
    if (!pointerState || pointerState.id !== e.pointerId) return;
    const dx = e.clientX - pointerState.lastX;
    const dy = e.clientY - pointerState.lastY;
    pointerState.lastX = e.clientX;
    pointerState.lastY = e.clientY;
    if (Math.hypot(e.clientX - pointerState.startX, e.clientY - pointerState.startY) > 4) {
      pointerState.moved = true;
    }
    userMovedCamera = true;
    if (pointerState.mode === 'orbit') {
      theta -= dx * 0.0075;
      phi = clamp(phi + dy * 0.0075, -0.62, 1.48);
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
    pointerState = null;
    if (wasClick && onSelectEmitter && pickTargets.length > 0) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(pickTargets.map((t) => t.mesh), false);
        if (hits.length > 0) {
          const matched = pickTargets.find((t) => t.mesh === hits[0].object);
          if (matched) onSelectEmitter(matched.id);
        }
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

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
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
        distance = clamp(snapshot.scale * 1.18, 6, 180);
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
      theta = 0.62;
      phi = 0.72;
      distance = clamp(s * 1.18, 6, 180);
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
        theta = 0.62;
        phi = 0.72;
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
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      if (labelOverlay) labelOverlay.innerHTML = '';
      labelNodes.clear();

      while (gridGroup.children.length > 0) disposeObject(gridGroup.children.pop());
      while (axesGroup.children.length > 0) disposeObject(axesGroup.children.pop());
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
      groundDotGeo.dispose();
      matEmitterIdle.dispose();
      matEmitterSelected.dispose();
      matEmitterActive.dispose();
      matHalo.dispose();
      matStem.dispose();
      matStemMuted.dispose();
      matGroundDot.dispose();
      listenerCoreGeo.dispose();
      listenerCoreMat.dispose();
      listenerRingGeo.dispose();
      listenerRingMat.dispose();
      listenerWedgeGeo.dispose();
      listenerWedgeMat.dispose();
      listenerStemGeo.dispose();
      listenerStemMat.dispose();
      listenerArrow.line.geometry.dispose();
      listenerArrow.cone.geometry.dispose();
      listenerArrow.line.material.dispose();
      listenerArrow.cone.material.dispose();
      unitSphereGeo.dispose();
      unitUpperHemiGeo.dispose();
      unitLowerHemiGeo.dispose();
      unitEquatorGeo.dispose();
      unitMeridianXYGeo.dispose();
      unitMeridianYZGeo.dispose();
      unitUpperArcXYGeo.dispose();
      unitUpperArcYZGeo.dispose();
      unitLowerArcXYGeo.dispose();
      unitLowerArcYZGeo.dispose();
      matAttenFill.dispose();
      matAttenMeridian.dispose();
      matAttenRing.dispose();
      matAttenRingMuted.dispose();
      matRefRing.dispose();
      matRaySelected.dispose();
      matRayMuted.dispose();

      renderer.dispose();
      renderer.forceContextLoss();
      renderer = null;
    },
  };
}
