// 3D preview with three.js. Z is up, like the turret axis and the printer bed.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const COLORS = {
  base: 0x2f3237,
  hub: 0x4a505b,
  link: 0xf0a63a,
  terminal: 0x3fb6bf,
  lid: 0x9fb4c8,
  edges: 0x0b0c0e,
};

const Z_UP = new THREE.Vector3(0, 0, 1);

/** Mesh and B-rep edge lines from the worker (exact solids, triangulated). */
function geometryFrom(part) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(part.normals, 3));
  g.setIndex(new THREE.BufferAttribute(part.indices, 1));
  g.computeBoundingSphere();
  const e = new THREE.BufferGeometry();
  e.setAttribute('position', new THREE.BufferAttribute(part.edges, 3));
  g.userData.edges = e;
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
    // the hub terminal turns with the hub but shows and hides with the chain
    this.hubEnd = new THREE.Group();
    this.lid = new THREE.Group();
    this.scene.add(this.base, this.hub, this.chain, this.hubEnd, this.lid);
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
    for (const group of [this.base, this.hub, this.chain, this.hubEnd, this.lid]) group.clear();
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
    if (withEdges) group.add(new THREE.LineSegments(geometry.userData.edges, this.edgeMaterial));
    return group;
  }

  geometry(part) {
    const g = this.keep(geometryFrom(part));
    this.keep(g.userData.edges);
    return g;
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
      this.keep(new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.04, ...extra }));
    this.edgeMaterial = this.keep(new THREE.LineBasicMaterial({ color: COLORS.edges, transparent: true, opacity: 0.5 }));

    // base, hub and lid are left out when only the chain and its ends are made
    if (parts.base) this.base.add(this.solid(this.geometry(parts.base), mat(COLORS.base)));
    if (parts.hub) this.hub.add(this.solid(this.geometry(parts.hub), mat(COLORS.hub)));
    if (parts.lid) {
      const lidMat = mat(COLORS.lid, { transparent: true, opacity: 0.22, depthWrite: false, roughness: 0.2 });
      this.lid.add(new THREE.Mesh(this.geometry(parts.lid), lidMat));
    }

    const endMat = mat(COLORS.terminal);
    this.chain.add(this.solid(this.geometry(parts.fixedTerminal), endMat));
    this.hubEnd.add(this.solid(this.geometry(parts.hubTerminal), endMat));
    const linkGeo = this.geometry(parts.link);
    const linkMat = mat(COLORS.link);
    for (let i = 0; i < design.N; i++) {
      const link = this.solid(linkGeo, linkMat);
      this.chain.add(link);
      this.links.push(link);
    }

    // frame and grid from the base, or from the channel when there is no base
    const reach = design.RWall + design.params.outerWallThickness;
    const size = parts.base ? Math.max(parts.base.max[0] - parts.base.min[0], parts.base.max[1] - parts.base.min[1]) : 2 * reach;
    const floor = parts.base ? parts.base.min[2] : 0;
    this.setGrid(Math.max(100, Math.ceil((size * 1.6) / 20) * 20), floor - 0.01);
    const before = this.sphere?.radius;
    this.sphere = new THREE.Sphere(new THREE.Vector3(0, 0, design.H / 2), Math.hypot(size / 2, design.H));
    const resized = before && Math.abs(Math.log(this.sphere.radius / before)) > Math.log(1.25);
    if (refit || resized || !before) this.fit();
  }

  /** Places the links of a solved pose and turns the hub to theta (rad). */
  setPose(pose, theta) {
    this.hub.rotation.z = theta;
    this.hubEnd.rotation.z = theta;
    this.chain.visible = pose.ok && this.chainWanted !== false;
    this.hubEnd.visible = this.chain.visible;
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
    this.hubEnd.visible = this.chain.visible;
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
