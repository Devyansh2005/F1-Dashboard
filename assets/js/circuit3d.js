/*
 * Circuit modal: a stylised 3D "broadcast" lap and a satellite map.
 *
 * three.js (~600 KB) is only downloaded the first time the modal opens, instead
 * of blocking every page load. The render loop stops when the modal closes or
 * the 3D view is switched off, so it no longer burns CPU in the background.
 * The satellite view uses the circuit coordinates from the API.
 */
(function () {
  'use strict';

  const THREE_URL = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';

  // Hand-drawn layouts for a few circuits; others get a generated loop.
  const LAYOUTS = {
    monaco: [[11, 3], [22, 1], [35, 5], [39, 12], [36, 25], [24, 30], [12, 28], [-5, 24], [-15, 10], [-12, -5], [-5, -12], [3, -8]],
    monza: [[0, 40], [30, 35], [40, 20], [40, -20], [20, -35], [-20, -30], [-40, 0], [-30, 30]],
    spa: [[0, 50], [20, 45], [45, 20], [50, -10], [30, -40], [0, -50], [-30, -40], [-50, 0], [-40, 40]],
    silverstone: [[0, 30], [20, 28], [35, 10], [30, -20], [10, -35], [-20, -25], [-35, 0], [-25, 25]],
    baku: [[0, 40], [10, 40], [10, -40], [-10, -40], [-10, 0], [-20, 0], [-20, 40]],
    zandvoort: [[0, 25], [15, 20], [20, 5], [15, -15], [0, -20], [-15, -15], [-20, 5], [-15, 20]],
    suzuka: [[0, 30], [15, 20], [20, 0], [15, -20], [0, -30], [-15, -20], [-20, 0], [-15, 20], [0, 0], [10, 10], [0, 20], [-10, 10]],
    albert_park: [[0, 30], [25, 20], [30, -10], [10, -30], [-20, -20], [-30, 5], [-15, 25]],
    interlagos: [[0, 20], [15, 15], [20, 0], [15, -15], [-5, -20], [-20, -5], [-15, 15]],
    vegas: [[0, 40], [40, 40], [40, -40], [-40, -40], [-40, 40]],
  };

  let threePromise = null;
  function loadThree() {
    if (window.THREE) return Promise.resolve(window.THREE);
    if (!threePromise) {
      threePromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = THREE_URL;
        s.async = true;
        s.onload = () => resolve(window.THREE);
        s.onerror = () => { threePromise = null; reject(new Error('Could not load three.js')); };
        document.head.appendChild(s);
      });
    }
    return threePromise;
  }

  const state = { race: null, view: '3d', scene: null, camera: null, renderer: null, curve: null, car: null, trail: null, raf: 0, onResize: null };

  function createCar(THREE) {
    const car = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({ color: 0xff0000, metalness: 0.8, roughness: 0.2 });
    car.add(new THREE.Mesh(new THREE.BoxGeometry(3, 0.8, 1.4), red));
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.4, 0.8), red);
    nose.position.set(2, -0.2, 0);
    car.add(nose);
    const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.4, 16);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
    [[1.2, 0.8], [1.2, -0.8], [-1.2, 0.8], [-1.2, -0.8]].forEach(([x, z]) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(x, -0.2, z);
      car.add(w);
    });
    return car;
  }

  function trackPoints(THREE, id) {
    const raw = LAYOUTS[id];
    if (raw) return raw.map((p) => new THREE.Vector3(p[0], 0, p[1]));
    let seed = 0;
    for (let i = 0; i < id.length; i++) seed += id.charCodeAt(i);
    const rng = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const pts = [];
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2;
      const r = 20 + rng() * 15;
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    return pts;
  }

  function disposeScene() {
    stopLoop();
    if (state.onResize) { window.removeEventListener('resize', state.onResize); state.onResize = null; }
    if (state.scene) {
      state.scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) [].concat(o.material).forEach((m) => m.dispose());
      });
    }
    if (state.renderer) {
      state.renderer.dispose();
      state.renderer.domElement.remove();
    }
    state.scene = state.renderer = state.camera = state.curve = state.car = state.trail = null;
  }

  function buildScene(THREE, circuitId) {
    disposeScene();
    const container = document.getElementById('modal3dCanvas');
    const w = container.clientWidth || 600;
    const h = container.clientHeight || 400;
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x000000, 10, 200);
    const camera = new THREE.PerspectiveCamera(35, w / h, 0.1, 5000);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));

    const curve = new THREE.CatmullRomCurve3(trackPoints(THREE, circuitId), true);
    const tube = new THREE.TubeGeometry(curve, 500, 0.8, 16, true);
    const count = tube.attributes.position.count;
    const colors = new Float32Array(count * 3);
    const sectorRGB = [[0.8, 0, 1], [1, 1, 0], [0, 1, 1]];
    for (let i = 0; i < count; i++) colors.set(sectorRGB[Math.min(2, Math.floor((i / count) * 3))], i * 3);
    tube.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    scene.add(new THREE.Mesh(tube, new THREE.MeshPhongMaterial({ vertexColors: true, emissive: 0x333333 })));
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 500, 1.2, 8, true),
      new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.15 })));

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshStandardMaterial({ color: 0x020202, metalness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -20;
    scene.add(floor);
    const grid = new THREE.GridHelper(2000, 40, 0x00ffff, 0x001111);
    grid.position.y = -19.9;
    scene.add(grid);

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(80 * 3), 3));
    const trail = new THREE.Points(trailGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.8, blending: THREE.AdditiveBlending }));
    scene.add(trail);

    const car = createCar(THREE);
    car.add(new THREE.PointLight(0xffffff, 20, 100));
    scene.add(car);

    state.onResize = () => {
      const cw = container.clientWidth; const ch = container.clientHeight;
      if (!cw || !ch) return;
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      renderer.setSize(cw, ch);
    };
    window.addEventListener('resize', state.onResize);
    Object.assign(state, { scene, camera, renderer, curve, car, trail });
  }

  function frame() {
    if (!state.renderer) return;
    state.raf = requestAnimationFrame(frame);
    const THREE = window.THREE;
    const t = (Date.now() * 0.0002) % 1;
    const pos = state.curve.getPointAt(t);
    const tangent = state.curve.getTangentAt(t);
    state.car.position.copy(pos);
    state.car.lookAt(pos.clone().add(tangent));
    const p = state.trail.geometry.attributes.position.array;
    p.copyWithin(3, 0, p.length - 3);
    p[0] = pos.x; p[1] = pos.y; p[2] = pos.z;
    state.trail.geometry.attributes.position.needsUpdate = true;
    const behind = state.curve.getPointAt((t - 0.12 + 1) % 1);
    state.camera.position.lerp(new THREE.Vector3(behind.x, behind.y + 60, behind.z), 0.05);
    state.camera.lookAt(pos);
    const sector = t < 0.33 ? 1 : t < 0.66 ? 2 : 3;
    const label = document.getElementById('h-sectorLabel');
    if (label) {
      label.textContent = `SECTOR ${sector} // DATA FEED`;
      label.style.color = ['#ff00ff', '#ffff00', '#00ffff'][sector - 1];
    }
    state.renderer.render(state.scene, state.camera);
  }
  function startLoop() { if (!state.raf) frame(); }
  function stopLoop() { if (state.raf) cancelAnimationFrame(state.raf); state.raf = 0; }

  async function setView(view) {
    state.view = view;
    const race = state.race;
    if (!race) return;
    document.getElementById('btn3d').classList.toggle('active', view === '3d');
    document.getElementById('btnSat').classList.toggle('active', view === 'sat');
    document.getElementById('btn3d').setAttribute('aria-pressed', view === '3d');
    document.getElementById('btnSat').setAttribute('aria-pressed', view === 'sat');
    const area = document.getElementById('analyticsArea');
    const iframe = document.getElementById('modalMapIframe');
    if (view === '3d') {
      area.style.display = 'block';
      iframe.style.display = 'none';
      try {
        const THREE = await loadThree();
        if (state.race !== race || state.view !== '3d') return; // user moved on while loading
        buildScene(THREE, race.Circuit.circuitId);
        startLoop();
      } catch (e) {
        console.warn(e);
        setView('sat');
      }
    } else {
      disposeScene();
      area.style.display = 'none';
      iframe.style.display = 'block';
      const { lat, long } = race.Circuit.Location;
      iframe.src = `https://maps.google.com/maps?q=${lat},${long}&t=k&z=15&output=embed`;
    }
  }

  let lastFocus = null;
  function open(race, view = '3d') {
    state.race = race;
    const c = race.Circuit;
    document.getElementById('modalRaceName').textContent = `Round ${race.round} · ${race.raceName}`;
    document.getElementById('modalCircuitName').textContent = c.circuitName;
    document.getElementById('modalLocation').textContent = `${c.Location.locality}, ${c.Location.country}`;
    document.getElementById('modalWikiLink').href = c.url;
    document.getElementById('h-trackLength').textContent = c.Location.locality.toUpperCase();
    document.getElementById('h-trackTurns').textContent = `${c.Location.country.toUpperCase()} · ${(+c.Location.lat).toFixed(2)}°, ${(+c.Location.long).toFixed(2)}°`;
    const results = document.getElementById('modalResultsLink');
    if (results) results.href = `results.html?season=${race.season}&round=${race.round}`;
    lastFocus = document.activeElement;
    const overlay = document.getElementById('circuitModal');
    overlay.classList.add('active');
    overlay.setAttribute('aria-hidden', 'false');
    document.getElementById('modalCloseBtn').focus();
    setView(view);
  }

  function close() {
    const overlay = document.getElementById('circuitModal');
    if (!overlay.classList.contains('active')) return;
    overlay.classList.remove('active');
    overlay.setAttribute('aria-hidden', 'true');
    disposeScene();
    document.getElementById('modalMapIframe').src = 'about:blank';
    state.race = null;
    if (lastFocus) lastFocus.focus();
  }

  document.addEventListener('DOMContentLoaded', () => {
    const overlay = document.getElementById('circuitModal');
    if (!overlay) return;
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    document.getElementById('modalCloseBtn').addEventListener('click', close);
    document.getElementById('btn3d').addEventListener('click', () => setView('3d'));
    document.getElementById('btnSat').addEventListener('click', () => setView('sat'));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    // Pause the animation while the tab is hidden.
    document.addEventListener('visibilitychange', () => {
      if (!state.renderer) return;
      if (document.hidden) stopLoop(); else startLoop();
    });
  });

  window.CircuitModal = { open, close };
})();
