import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = (id) => document.getElementById(id);
let ws = null, selected = null, scene, camera, renderer, controls, group;

async function api(method, url, body) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

async function authenticate(kind) {
  try { await api('POST', '/api/' + kind, { username: $('u').value, password: $('p').value }); await start(); }
  catch (e) { $('msg').textContent = e.message; }
}
$('login').onclick = () => authenticate('login');
$('register').onclick = () => authenticate('register');
$('logout').onclick = async () => { await api('POST', '/api/logout', {}); location.reload(); };

async function start() {
  const me = await api('GET', '/api/me');
  ws = await api('GET', '/api/workspace');
  $('auth').classList.add('hidden');
  $('side').classList.remove('hidden');
  $('view').classList.remove('hidden');
  $('who').textContent = me.username;
  initScene();
  syncForm();
  rebuild();
}

function syncForm() {
  $('wname').value = ws.name; $('units').value = ws.units;
  $('dw').value = ws.dimensions.width; $('dd').value = ws.dimensions.depth; $('dh').value = ws.dimensions.height;
}
function readDims() {
  ws.name = $('wname').value; ws.units = $('units').value;
  ws.dimensions = { width: +$('dw').value, depth: +$('dd').value, height: +$('dh').value };
  rebuild();
}
['wname', 'units', 'dw', 'dd', 'dh'].forEach((id) => $(id).addEventListener('change', readDims));

$('add').onclick = () => {
  const it = { id: selected || 'i' + Date.now().toString(36), name: $('iname').value || 'Item', notes: $('inotes').value, color: $('icolor').value,
    w: +$('iw').value, d: +$('id').value, h: +$('ih').value, x: +$('ix').value, y: +$('iy').value, z: +$('iz').value };
  const i = ws.items.findIndex((o) => o.id === it.id);
  if (i >= 0) ws.items[i] = it; else ws.items.push(it);
  selected = null; rebuild();
};
$('del').onclick = () => { ws.items = ws.items.filter((o) => o.id !== selected); selected = null; rebuild(); };
$('save').onclick = async () => {
  try { ws = await api('PUT', '/api/workspace', ws); $('smsg').textContent = 'Saved.'; rebuild(); }
  catch (e) { $('smsg').textContent = e.message; }
};

function select(it) {
  selected = it.id;
  $('iname').value = it.name; $('inotes').value = it.notes; $('icolor').value = it.color;
  ['w', 'd', 'h', 'x', 'y', 'z'].forEach((k) => { $('i' + k).value = it[k]; });
  rebuild();
}

function initScene() {
  if (renderer) return;
  const view = $('view');
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b1e24);
  camera = new THREE.PerspectiveCamera(50, view.clientWidth / view.clientHeight, 0.1, 1e6);
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(view.clientWidth, view.clientHeight);
  view.appendChild(renderer.domElement);
  controls = new OrbitControls(camera, renderer.domElement);
  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const dl = new THREE.DirectionalLight(0xffffff, 0.8); dl.position.set(1, 2, 1.5); scene.add(dl);
  group = new THREE.Group(); scene.add(group);
  window.addEventListener('resize', () => {
    camera.aspect = view.clientWidth / view.clientHeight; camera.updateProjectionMatrix();
    renderer.setSize(view.clientWidth, view.clientHeight);
  });
  const ray = new THREE.Raycaster();
  renderer.domElement.addEventListener('dblclick', (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(group.children.filter((m) => m.userData.item))[0];
    if (hit) select(hit.object.userData.item);
  });
  (function loop() { requestAnimationFrame(loop); controls.update(); renderer.render(scene, camera); })();
  const { width, depth, height } = ws.dimensions;
  camera.position.set(width * 1.2, height * 1.5, depth * 2); controls.target.set(width / 2, height / 2, depth / 2);
}

function rebuild() {
  group.clear();
  const { width: W, depth: D, height: H } = ws.dimensions;
  // The scene uses x = width, y = up, z = depth; the origin is a corner of the workspace.
  const room = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, H, D)), new THREE.LineBasicMaterial({ color: 0x8899aa }));
  room.position.set(W / 2, H / 2, D / 2); group.add(room);
  const grid = new THREE.GridHelper(Math.max(W, D), 10); grid.position.set(W / 2, 0, D / 2); group.add(grid);
  for (const it of ws.items) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(it.w, it.h, it.d), new THREE.MeshStandardMaterial({ color: it.color, transparent: true, opacity: 0.85 }));
    m.position.set(it.x + it.w / 2, it.y + it.h / 2, it.z + it.d / 2);
    m.userData.item = it; group.add(m);
    if (it.id === selected) group.add(Object.assign(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0xffffff })), { position: m.position }));
  }
  const list = $('list'); list.textContent = '';
  for (const it of ws.items) {
    const div = document.createElement('div');
    div.className = 'item' + (it.id === selected ? ' sel' : '');
    div.style.borderColor = it.color;
    div.textContent = `${it.name} (${it.w}×${it.d}×${it.h} ${ws.units})`;
    div.onclick = () => select(it);
    list.appendChild(div);
  }
}

api('GET', '/api/me').then(start).catch(() => {});
