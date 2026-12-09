// 3D preview with three.js. Z is up, like the turret axis and the printer bed.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const COLORS = {
  base: 0x2f3237,
  hub: 0x4a505b,
  linkA: 0xf0a63a,
  linkB: 0xd5dae0,
  lid: 0x9fb4c8,
  edges: 0x0b0c0e,
};

const Z_UP = new THREE.Vector3(0, 0, 1);

function geometryFrom(part) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
  g.setIndex(new THREE.BufferAttribute(part.indices, 1));
  g.computeBoundingSphere();
  return g;
}

export class Viewer {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute('aria-label', 'Prévia 3D do conjunto. Arraste para girar, role para aproximar.');
    this.renderer.domElement.setAttribute('role', 'img');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.5, 8000);
    this.camera.up.copy(Z_UP);
    this.camera.position.set(160, -220, 150);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;

    const hemi = new THREE.HemisphereLight(0xffffff, 0x1d222a, 1.25);
    hemi.position.set(0, 0, 1);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(140, -180, 260);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xc9d8ff, 0.9);
    rim.position.set(-220, 200, 120);
    this.scene.add(rim);

    this.base = new THREE.Group();
    this.hub = new THREE.Group();
    this.chain = new THREE.Group();
    this.lid = new THREE.Group();
    this.scene.add(this.base, this.hub, this.chain, this.lid);
    this.shared = [];
    this.links = [];
    this.gridSize = 0;

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();

    const loop = () => {
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    loop();
  }

  /** Screen space covered by overlays; the model is framed in the remaining area. */
  setInsets({ left = 0, bottom = 0 }) {
    this.insets = { left, bottom };
    this.resize();
  }

  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const { left = 0, bottom = 0 } = this.insets ?? {};
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Shift the image centre into the free area.
    this.camera.setViewOffset(w, h, -left / 2, bottom / 2, w, h);
    this.camera.updateProjectionMatrix();
  }

  clearAll() {
    for (const group of [this.base, this.hub, this.chain, this.lid]) group.clear();
    for (const r of this.shared) r.dispose();
    this.shared = [];
    this.links = [];
  }

  keep(resource) {
    this.shared.push(resource);
    return resource;
  }

  solid(geometry, material, withEdges = true) {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(geometry, material));
    if (withEdges) {
      if (!geometry.userData.edges) geometry.userData.edges = this.keep(new THREE.EdgesGeometry(geometry, 12));
      group.add(new THREE.LineSegments(geometry.userData.edges, this.edgeMaterial));
    }
    return group;
  }

  setGrid(size, z) {
    if (this.grid && size === this.gridSize) {
      this.grid.position.z = z;
      return;
    }
    if (this.grid) {
      this.scene.remove(this.grid);
      this.grid.geometry.dispose();
      this.grid.material.dispose();
    }
    this.grid = new THREE.GridHelper(size, size / 10, 0x48505c, 0x262b33);
    this.grid.rotation.x = Math.PI / 2;
    this.grid.position.z = z;
    this.scene.add(this.grid);
    this.gridSize = size;
  }

  /** parts: meshes in assembly coordinates (hub at turret angle 0); design: from core/design.js */
  setScene(parts, design, { refit = false } = {}) {
    this.clearAll();
    const mat = (color, extra = {}) =>
      this.keep(new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.04, flatShading: true, ...extra }));
    this.edgeMaterial = this.keep(new THREE.LineBasicMaterial({ color: COLORS.edges, transparent: true, opacity: 0.55 }));

    const baseGeo = this.keep(geometryFrom(parts.base));
    this.base.add(this.solid(baseGeo, mat(COLORS.base)));
    this.hub.add(this.solid(this.keep(geometryFrom(parts.hub)), mat(COLORS.hub)));
    const lidMat = mat(COLORS.lid, { transparent: true, opacity: 0.22, depthWrite: false, roughness: 0.2 });
    this.lid.add(new THREE.Mesh(this.keep(geometryFrom(parts.lid)), lidMat));

    const geoA = this.keep(geometryFrom(parts.linkA));
    const geoB = this.keep(geometryFrom(parts.linkB));
    const matA = mat(COLORS.linkA);
    const matB = mat(COLORS.linkB);
    for (let i = 0; i < design.N; i++) {
      const link = i % 2 === 0 ? this.solid(geoA, matA) : this.solid(geoB, matB);
      this.chain.add(link);
      this.links.push(link);
    }

    const size = Math.max(parts.base.max[0] - parts.base.min[0], parts.base.max[1] - parts.base.min[1]);
    this.setGrid(Math.max(100, Math.ceil((size * 1.6) / 20) * 20), parts.base.min[2] - 0.01);
    const before = this.sphere?.radius;
    this.sphere = baseGeo.boundingSphere.clone();
    const resized = before && Math.abs(Math.log(this.sphere.radius / before)) > Math.log(1.25);
    if (refit || resized || !before) this.fit();
  }

  /** Places the links of a solved pose and turns the hub to theta (rad). */
  setPose(pose, theta) {
    this.hub.rotation.z = theta;
    this.chain.visible = pose.ok && this.chainWanted !== false;
    if (!pose.ok) return;
    const P = pose.pivots;
    this.links.forEach((link, i) => {
      link.position.set(P[2 * i], P[2 * i + 1], 0);
      link.rotation.z = pose.dirs[i];
    });
  }

  setVisible({ base = true, hub = true, chain = true, lid = false }) {
    this.base.visible = base;
    this.hub.visible = hub;
    this.chainWanted = chain;
    this.chain.visible = chain && this.links.length > 0;
    this.lid.visible = lid;
    if (this.grid) this.grid.visible = base;
  }

  fit() {
    if (!this.sphere) return;
    const { center, radius } = this.sphere;
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const { left = 0, bottom = 0 } = this.insets ?? {};
    const tanHalf = Math.tan((this.camera.fov * Math.PI) / 360);
    const free = Math.max(0.2, Math.min((h - bottom) / h, (w - left) / h));
    const dist = (radius / Math.sin(Math.atan(tanHalf * free))) * 1.05;
    const dir = new THREE.Vector3(0.75, -1.1, 1.25).normalize();
    this.controls.target.copy(center);
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.camera.near = Math.max(0.1, dist / 200);
    this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }
}
