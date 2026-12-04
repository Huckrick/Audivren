import * as THREE from 'three';

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(8, 9, 12);
  camera.lookAt(0, 0, 0);

  const grid = new THREE.GridHelper(24, 24, 0x3e526a, 0x232b34);
  scene.add(grid);
  scene.add(new THREE.AmbientLight(0xb0c5df, 2));
  const light = new THREE.DirectionalLight(0xffffff, 3);
  light.position.set(3, 7, 2);
  scene.add(light);

  const material = new THREE.MeshStandardMaterial({ color: 0x69b5ff, metalness: 0.55, roughness: 0.2 });
  const geometry = new THREE.IcosahedronGeometry(0.45, 1);
  const emitter = new THREE.Mesh(geometry, material);
  emitter.position.set(3, 0.5, 0);
  scene.add(emitter);

  // Ground shadow ring + vertical stem so elevation Y is clearly visible
  const dropGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(3, 0, 0),
    new THREE.Vector3(3, 0.5, 0),
  ]);
  const dropMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 });
  const dropLine = new THREE.Line(dropGeo, dropMat);
  scene.add(dropLine);

  const ringGeometry = new THREE.TorusGeometry(1, 0.025, 8, 80);
  const ringMaterial = new THREE.MeshBasicMaterial({ color: 0x437caa });
  const ring = new THREE.Mesh(ringGeometry, ringMaterial);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.03;
  scene.add(ring);

  const listener = new THREE.Object3D();
  listener.position.set(0, 0.5, 0);
  scene.add(listener);
  const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -0.2, 0), 1.6, 0xdbeafe);
  listener.add(arrow);

  let disposed = false;
  const resize = new ResizeObserver(() => {
    const { width, height } = canvas.getBoundingClientRect();
    renderer.setSize(Math.max(1, width), Math.max(1, height), false);
    camera.aspect = Math.max(1, width) / Math.max(1, height);
    camera.updateProjectionMatrix();
    render();
  });
  resize.observe(canvas);

  function render() {
    if (!disposed) renderer.render(scene, camera);
  }
  render();

  return {
    listener,
    emitter,
    move(x, z, y = 0.5, yawDeg = 0) {
      emitter.position.set(x, y, z);
      const pos = dropGeo.attributes.position;
      pos.setXYZ(0, x, 0.02, z);
      pos.setXYZ(1, x, y, z);
      pos.needsUpdate = true;
      listener.rotation.y = -(yawDeg * Math.PI) / 180;
      listener.updateMatrixWorld(true);
      render();
    },
    dispose() {
      disposed = true;
      resize.disconnect();
      geometry.dispose();
      material.dispose();
      dropGeo.dispose();
      dropMat.dispose();
      ringGeometry.dispose();
      ringMaterial.dispose();
      grid.geometry.dispose();
      if (Array.isArray(grid.material)) grid.material.forEach((m) => m.dispose());
      else grid.material.dispose();
      arrow.line.geometry.dispose();
      arrow.cone.geometry.dispose();
      arrow.line.material.dispose();
      arrow.cone.material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
