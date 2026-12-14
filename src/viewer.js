// 3D preview with three.js. Z is up, like the turret axis and the printer bed.
// Two views: the whole chain turning in its channel (with the hub and the wall
// drawn as see-through references) and a single link on its own.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const COLORS = {
  guide: 0x9fb4c8,
  link: 0xf0a63a,
  terminal: 0x3fb6bf,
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

/** Grid spacing for a scene of this size: 1, 2, 5, 10, 20, 50… mm, some 30 cells across. */
function niceStep(size) {
  const raw = size / 30;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? 10 * p;
}

export class Viewer {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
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
    this.key = new THREE.DirectionalLight(0xffffff, 2.1);
    this.scene.add(this.key);
    this.rim = new THREE.DirectionalLight(0xc9d8ff, 0.9);
    this.scene.add(this.rim);

    // assembly view
    this.wall = new THREE.Group();
    this.hub = new THREE.Group(); // turns with the turret
    this.chain = new THREE.Group();
    this.hubEnd = new THREE.Group(); // the hub end turns with the hub but shows with the chain
    this.assembly = new THREE.Group();
    this.assembly.add(this.wall, this.hub, this.chain, this.hubEnd);
    // single link view
    this.single = new THREE.Group();
    this.single.visible = false;
    this.scene.add(this.assembly, this.single);

    this.mode = 'assembly';
    this.shared = [];
    this.links = [];
    this.spheres = {};
    this.grids = {};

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
  /** Text read out for the canvas (the page sets it in its language). */
  setLabel(text) {
    this.renderer.domElement.setAttribute('aria-label', text);
  }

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
    for (const group of [this.wall, this.hub, this.chain, this.hubEnd, this.single]) group.clear();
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

  /**
   * A grid under the scene of the given size; one per view (shown with it), kept
   * outside the groups that are cleared on every new scene, rebuilt when the size
   * changes.
   */
  grid(view, size, z) {
    const old = this.grids[view];
    if (old && old.userData.size === size) {
      old.position.z = z;
      return old;
    }
    if (old) {
      old.removeFromParent();
      old.geometry.dispose();
      old.material.dispose();
    }
    const step = niceStep(size);
    const cells = Math.ceil(size / step);
    const grid = new THREE.GridHelper(cells * step, cells, 0x48505c, 0x262b33);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = z;
    grid.userData.size = size;
    grid.visible = this.mode === view;
    this.scene.add(grid);
    this.grids[view] = grid;
    return grid;
  }

  /**
   * The hub (a cylinder that turns with the turret) and the wall (a ring), drawn
   * see-through: they are not parts of the kit, they show where the chain runs.
   */
  guides(design) {
    const mat = this.keep(
      new THREE.MeshStandardMaterial({ color: COLORS.guide, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, roughness: 0.4 }),
    );
    const lineMat = this.keep(new THREE.LineBasicMaterial({ color: COLORS.guide, transparent: true, opacity: 0.55 }));
    const H = design.H;
    const ringLines = (r) => {
      const pts = [];
      for (let i = 0; i <= 128; i++) {
        const a = (2 * Math.PI * i) / 128;
        pts.push(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), 0));
      }
      const g = this.keep(new THREE.BufferGeometry().setFromPoints(pts));
      const bottom = new THREE.Line(g, lineMat);
      const top = new THREE.Line(g, lineMat);
      top.position.z = H;
      return [bottom, top];
    };
    const cylinder = (r, open) => {
      const g = this.keep(new THREE.CylinderGeometry(r, r, H, 128, 1, open));
      g.rotateX(Math.PI / 2);
      g.translate(0, 0, H / 2);
      return new THREE.Mesh(g, mat);
    };
    this.hub.add(cylinder(design.rHub, false), ...ringLines(design.rHub));
    this.wall.add(cylinder(design.RWall, true), ...ringLines(design.RWall));
  }

  /** parts: meshes in assembly coordinates (hub at turret angle 0); design: from core/design.js */
  setScene(parts, design, { refit = false } = {}) {
    this.clearAll();
    const mat = (color, extra = {}) =>
      this.keep(new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.04, ...extra }));
    this.edgeMaterial = this.keep(new THREE.LineBasicMaterial({ color: COLORS.edges, transparent: true, opacity: 0.5 }));

    this.guides(design);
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
    // the single link: pins on the x axis, standing as in the chain, centred
    const one = this.solid(linkGeo, linkMat);
    const lx = 0.5 * design.p;
    one.position.set(-lx, 0, 0);
    this.single.add(one);

    const reach = design.RWall;
    this.grid('assembly', 3.2 * reach, -0.01);
    const linkSize = Math.max(design.p + 2 * design.Rf, design.H);
    this.grid('link', 4 * linkSize, -0.01);

    const before = this.spheres.assembly?.radius;
    this.spheres.assembly = new THREE.Sphere(new THREE.Vector3(0, 0, design.H / 2), Math.hypot(reach, design.H));
    this.spheres.link = new THREE.Sphere(new THREE.Vector3(0, 0, design.H / 2), 0.5 * Math.hypot(design.p + 2 * design.Rf, 2 * design.hw, design.H));
    const resized = before && Math.abs(Math.log(this.spheres.assembly.radius / before)) > Math.log(1.25);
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

  setVisible({ chain = true, guides = true }) {
    this.chainWanted = chain;
    this.chain.visible = chain && this.links.length > 0;
    this.hubEnd.visible = this.chain.visible;
    this.hub.visible = guides;
    this.wall.visible = guides;
  }

  /** 'assembly': the chain in its channel; 'link': one link on its own. */
  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    this.assembly.visible = mode === 'assembly';
    this.single.visible = mode === 'link';
    for (const [view, grid] of Object.entries(this.grids)) grid.visible = view === mode;
    this.fit();
  }

  fit() {
    const sphere = this.spheres[this.mode];
    if (!sphere) return;
    const { center, radius } = sphere;
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const { left = 0, bottom = 0 } = this.insets ?? {};
    const tanHalf = Math.tan((this.camera.fov * Math.PI) / 360);
    const free = Math.max(0.2, Math.min((h - bottom) / h, (w - left) / h));
    const dist = (radius / Math.sin(Math.atan(tanHalf * free))) * 1.05;
    const dir = this.mode === 'link' ? new THREE.Vector3(0.9, -1.2, 0.95).normalize() : new THREE.Vector3(0.75, -1.1, 1.25).normalize();
    this.controls.target.copy(center);
    this.camera.position.copy(center).addScaledVector(dir, dist);
    this.camera.near = Math.max(0.05, dist / 200);
    this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();
    // lights follow the scale of what is shown
    this.key.position.set(0.55 * dist, -0.7 * dist, 1.1 * dist);
    this.rim.position.set(-0.9 * dist, 0.8 * dist, 0.5 * dist);
    this.controls.update();
  }
}
