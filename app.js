'use strict';

const $ = (id) => document.getElementById(id);
const url = 'https://uzbbwvihkfzdbnowhglc.supabase.co';
const publicKey = 'sb_publishable_a6YEwdDOpkZ6BI8pHXVPnQ_WlFMlHmf';
let client;
let workspace = null;
let selected = null;
let dirty = false;
let shared = false;
let view = '3d';
let rotation = 0;
let hits = [];
let scene3d;
let renderer3d;
let camera3d;
let controls3d;
let meshGroup;
let pointerStart;
let cameraRoomKey = '';

function message(text) { $('status').textContent = text; }
function report(error) { message(error.message || String(error)); }
function value(id) { return $(id).value; }
function show(id, visible) { $(id).hidden = !visible; }

function validBox(box, others, room) {
    room = room || workspace;
    const numbers = [box.x, box.y, box.z, box.w, box.h, box.d];
    if (!numbers.every(Number.isInteger) || box.w < 1 || box.h < 1 || box.d < 1 ||
        box.x < 0 || box.y < 0 || box.z < 0 || box.x + box.w > room.width ||
        box.y + box.h > room.height || box.z + box.d > room.depth) {
        return 'Positions and dimensions must be whole inches within the room.';
    }
    if (others.some((b) => b.id !== box.id &&
        box.x < b.x + b.w && box.x + box.w > b.x &&
        box.y < b.y + b.h && box.y + box.h > b.y &&
        box.z < b.z + b.d && box.z + box.d > b.z)) {
        return 'This box overlaps another box.';
    }
    if (box.y > 0) {
        const area = others.filter((b) => b.id !== box.id && b.y + b.h === box.y)
            .reduce((sum, b) => sum + Math.max(0, Math.min(box.x + box.w, b.x + b.w) - Math.max(box.x, b.x)) *
                Math.max(0, Math.min(box.z + box.d, b.z + b.d) - Math.max(box.z, b.z)), 0);
        if (area < box.w * box.d / 2) return 'At least 50% of the box base must be supported.';
    }
    return '';
}

function hasUnsupportedBoxes(boxes, room) {
    return boxes.some((box) => validBox(box, boxes, room));
}

function project(x, z, y) {
    let a = x - workspace.width / 2, b = z - workspace.depth / 2;
    for (let i = 0; i < rotation; i++) [a, b] = [-b, a];
    const scale = 520 / Math.max(workspace.width, workspace.depth);
    if (view === '2d') return [500 + a * scale, 350 + b * scale];
    return [500 + (a - b) * scale * .75, 425 + (a + b) * scale * .425 - y * scale * .75];
}

function polygon(ctx, points, fill, stroke) {
    ctx.beginPath();
    points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
}

function draw() {
    if (!workspace) return;
    show('scene', view === '2d');
    show('scene-3d', view === '3d');
    if (view === '3d') {
        try {
            draw3d();
            return;
        } catch (error) {
            view = '2d';
            show('scene', true);
            show('scene-3d', false);
            $('view-2d').setAttribute('aria-pressed', 'true');
            $('view-3d').setAttribute('aria-pressed', 'false');
            message('3D view could not start: ' + (error.message || String(error)) + '. Switched to 2D.');
        }
    }
    const ctx = $('scene').getContext('2d');
    ctx.clearRect(0, 0, 1000, 700);
    polygon(ctx, [project(0, 0, 0), project(workspace.width, 0, 0), project(workspace.width, workspace.depth, 0), project(0, workspace.depth, 0)], '#1e293b', '#64748b');
    hits = [];
    const ordered = workspace.boxes.slice().sort((a, b) => {
        function depth(box) {
            let x = box.x + box.w / 2 - workspace.width / 2, z = box.z + box.d / 2 - workspace.depth / 2;
            for (let i = 0; i < rotation; i++) [x, z] = [-z, x];
            return x + z + box.y * 0.35;
        }
        return depth(a) - depth(b);
    });
    ordered.forEach((b) => {
        const x0 = b.x, x1 = b.x + b.w, z0 = b.z, z1 = b.z + b.d, y0 = b.y, y1 = b.y + b.h;
        const top = [project(x0, z0, y1), project(x1, z0, y1), project(x1, z1, y1), project(x0, z1, y1)];
        const stroke = b.id === selected ? '#fbbf24' : '#0f172a';
        let points = top;
        if (view === '3d') {
            const nz = rotation === 0 || rotation === 3 ? z1 : z0;
            const nx = rotation === 0 || rotation === 1 ? x1 : x0;
            const zFace = [project(x0, nz, y0), project(x1, nz, y0), project(x1, nz, y1), project(x0, nz, y1)];
            const xFace = [project(nx, z0, y0), project(nx, z1, y0), project(nx, z1, y1), project(nx, z0, y1)];
            polygon(ctx, zFace, b.color, stroke);
            polygon(ctx, xFace, b.color, stroke);
            points = top.concat(zFace, xFace);
        }
        polygon(ctx, top, b.color, stroke);
        const center = top.reduce((p, q) => [p[0] + q[0] / 4, p[1] + q[1] / 4], [0, 0]);
        ctx.fillStyle = '#020617';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('#' + b.tagId, center[0], center[1]);
        hits.push({ id: b.id, minX: Math.min(...points.map((p) => p[0])), maxX: Math.max(...points.map((p) => p[0])), minY: Math.min(...points.map((p) => p[1])), maxY: Math.max(...points.map((p) => p[1])) });
    });
}

function draw3d() {
    if (!window.THREE || !window.THREE.OrbitControls) {
        throw new Error('3D libraries could not load; check your connection');
    }
    if (!renderer3d) {
        scene3d = new THREE.Scene();
        scene3d.background = new THREE.Color('#020617');
        camera3d = new THREE.PerspectiveCamera(45, 1, 1, 2000);
        camera3d.position.set(200, 190, 200);
        renderer3d = new THREE.WebGLRenderer({ canvas: $('scene-3d'), antialias: true });
        renderer3d.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        controls3d = new THREE.OrbitControls(camera3d, $('scene-3d'));
        controls3d.target.set(60, 25, 60);
        controls3d.addEventListener('change', () => renderer3d.render(scene3d, camera3d));
        scene3d.add(new THREE.HemisphereLight(0xffffff, 0x334155, 0.9));
        const light = new THREE.DirectionalLight(0xffffff, 0.7);
        light.position.set(80, 200, 100);
        scene3d.add(light);
        meshGroup = new THREE.Group();
        scene3d.add(meshGroup);
    }
    const roomKey = [workspace.id || 'shared', workspace.width, workspace.depth, workspace.height].join(':');
    if (roomKey !== cameraRoomKey) {
        controls3d.target.set(workspace.width / 2, workspace.height / 4, workspace.depth / 2);
        const extent = Math.max(workspace.width, workspace.height, workspace.depth);
        camera3d.position.set(workspace.width / 2 + extent, workspace.height / 4 + extent, workspace.depth / 2 + extent);
        camera3d.far = Math.max(2000, extent * 10);
        camera3d.updateProjectionMatrix();
        controls3d.update();
        cameraRoomKey = roomKey;
    }
    while (meshGroup.children.length) {
        const mesh = meshGroup.children[0];
        meshGroup.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
    }
    const previousFloor = scene3d.getObjectByName('workspace-floor');
    if (previousFloor) {
        scene3d.remove(previousFloor);
        previousFloor.geometry.dispose();
        previousFloor.material.dispose();
    }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(workspace.width, workspace.depth), new THREE.MeshLambertMaterial({ color: '#334155', side: THREE.DoubleSide }));
    floor.name = 'workspace-floor';
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(workspace.width / 2, 0, workspace.depth / 2);
    scene3d.add(floor);
    workspace.boxes.forEach((box) => {
        const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(box.w, box.h, box.d),
            new THREE.MeshLambertMaterial({ color: box.id === selected ? '#fbbf24' : box.color })
        );
        mesh.position.set(box.x + box.w / 2, box.y + box.h / 2, box.z + box.d / 2);
        mesh.userData.boxId = box.id;
        meshGroup.add(mesh);
    });
    const canvas = $('scene-3d');
    const width = canvas.clientWidth || 800;
    const height = canvas.clientHeight || 600;
    renderer3d.setSize(width, height, false);
    camera3d.aspect = width / height;
    camera3d.updateProjectionMatrix();
    renderer3d.render(scene3d, camera3d);
}

function render() {
    if (!workspace) return;
    $('workspace-name').textContent = workspace.name;
    $('room-width').value = workspace.width;
    $('room-depth').value = workspace.depth;
    $('room-height').value = workspace.height;
    const query = value('search').trim().toLowerCase();
    $('legend').replaceChildren();
    workspace.boxes.filter((box) => (box.tagId + ' ' + box.partName).toLowerCase().includes(query))
        .sort((a, b) => a.tagId.localeCompare(b.tagId, undefined, { numeric: true }))
        .forEach((box) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'legend-row';
            button.textContent = '#' + box.tagId + ' — ' + box.partName;
            button.addEventListener('click', () => selectBox(box.id));
            $('legend').append(button);
        });
    $('view-2d').setAttribute('aria-pressed', String(view === '2d'));
    $('view-3d').setAttribute('aria-pressed', String(view === '3d'));
    $('save').disabled = shared || !dirty;
    draw();
}

function selectBox(id) {
    selected = id;
    const box = workspace.boxes.find((item) => item.id === id);
    if (box) {
        ['x', 'y', 'z', 'w', 'h', 'd', 'color'].forEach((key) => { $(key).value = box[key]; });
        $('tag').value = box.tagId;
        $('part').value = box.partName;
        $('form-title').textContent = 'Edit box';
    } else {
        $('box-form').reset();
        $('form-title').textContent = 'Add box';
    }
    render();
}

function confirmDiscard() {
    return !dirty || window.confirm('Discard unsaved workspace changes?');
}

async function loadWorkspaces() {
    const { data, error } = await client.from('seshat_3d_workspaces')
        .select('id,name,boxes,revision,width,depth,height').order('updated_at', { ascending: false });
    if (error) throw error;
    $('workspaces').replaceChildren();
    data.forEach((w) => {
        const option = document.createElement('option');
        option.value = w.id;
        option.textContent = w.name;
        $('workspaces').append(option);
    });
    workspace = data[0] || null;
    if (workspace) selectBox(null);
    else {
        $('workspace-name').textContent = 'Create a workspace to begin.';
        $('legend').replaceChildren();
        $('scene').getContext('2d').clearRect(0, 0, 1000, 700);
    }
    $('box-form').hidden = !workspace;
    $('room-form').hidden = !workspace;
    $('save').disabled = !workspace || !dirty;
    $('share').disabled = !workspace;
    $('revoke').disabled = !workspace;
}

async function openWorkspace(id) {
    const { data, error } = await client.from('seshat_3d_workspaces').select('id,name,boxes,revision,width,depth,height').eq('id', id).single();
    if (error) throw error;
    workspace = data;
    dirty = false;
    selectBox(null);
}

async function signedIn(session) {
    show('auth', !session);
    show('app', !!session);
    show('sign-out', !!session);
    $('account').textContent = session ? session.user.email : '';
    if (session) await loadWorkspaces();
}

async function init() {
    if (!window.supabase) throw new Error('Could not load Supabase. Check your connection and reload.');
    client = window.supabase.createClient(url, publicKey);
    const params = new URLSearchParams(location.hash.slice(1));
    const token = params.get('share');
    if (token) {
        const { data, error } = await client.rpc('seshat_3d_read_shared', { p_token: token });
        if (error) throw error;
        if (!data) throw new Error('This share link is invalid or has been revoked.');
        shared = true;
        workspace = data;
        show('app', true);
        ['workspace-label', 'new-workspace', 'save', 'share', 'revoke', 'share-help', 'box-form', 'room-form'].forEach((id) => show(id, false));
        message('View-only shared workspace.');
        render();
        return;
    }
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    await signedIn(data.session);
}

$('auth-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
        const { data, error } = await client.auth.signInWithPassword({ email: value('email').trim(), password: value('password') });
        if (error) throw error;
        message('');
        await signedIn(data.session);
    } catch (error) { report(error); }
});
$('sign-up').addEventListener('click', async () => {
    try {
        const { data, error } = await client.auth.signUp({ email: value('email').trim(), password: value('password') });
        if (error) throw error;
        if (data.session) await signedIn(data.session);
        else message('Check your email to confirm your new account.');
    } catch (error) { report(error); }
});
$('sign-out').addEventListener('click', async () => {
    if (!confirmDiscard()) return;
    try {
        const { error } = await client.auth.signOut();
        if (error) throw error;
        workspace = null;
        dirty = false;
        await signedIn(null);
    } catch (error) { report(error); }
});
$('new-workspace').addEventListener('click', async () => {
    if (!confirmDiscard()) return;
    const name = window.prompt('Workspace name:');
    if (name === null) return;
    if (!name.trim() || name.trim().length > 120) { message('Enter a name of 1–120 characters.'); return; }
    try {
        const { data, error } = await client.from('seshat_3d_workspaces').insert({ name: name.trim() }).select('id').single();
        if (error) throw error;
        dirty = false;
        await loadWorkspaces();
        $('workspaces').value = data.id;
        await openWorkspace(data.id);
        message('Workspace created.');
    } catch (error) { report(error); }
});
$('workspaces').addEventListener('change', async () => {
    if (!confirmDiscard()) { $('workspaces').value = workspace.id; return; }
    try { await openWorkspace(value('workspaces')); message(''); } catch (error) { report(error); }
});
$('room-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!workspace || shared) return;
    const room = { width: Number(value('room-width')), depth: Number(value('room-depth')), height: Number(value('room-height')) };
    if (!Object.values(room).every((n) => Number.isInteger(n) && n >= 12 && n <= 1200)) {
        message('Room dimensions must be whole inches between 12 and 1200.');
        return;
    }
    if (hasUnsupportedBoxes(workspace.boxes, room)) {
        message('The room cannot be resized: at least one box would be outside it.');
        return;
    }
    Object.assign(workspace, room);
    dirty = true;
    render();
    message('Room size updated locally. Select Save changes to sync.');
});
$('box-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!workspace || shared) return;
    const box = { id: selected || crypto.randomUUID(), tagId: value('tag').trim(), partName: value('part').trim(), color: value('color') };
    ['x', 'y', 'z', 'w', 'h', 'd'].forEach((key) => { box[key] = Number(value(key)); });
    if (!box.tagId || !box.partName) { message('Enter an identifier and part name.'); return; }
    const next = workspace.boxes.filter((item) => item.id !== box.id).concat(box);
    const error = validBox(box, next);
    if (error) { message(error); return; }
    if (hasUnsupportedBoxes(next)) { message('This change would leave another box without support.'); return; }
    workspace.boxes = next;
    dirty = true;
    selectBox(box.id);
    message('Box updated locally. Select Save changes to sync.');
});
$('new-box').addEventListener('click', () => selectBox(null));
$('delete-box').addEventListener('click', () => {
    if (!workspace || !selected || shared) return;
    const next = workspace.boxes.filter((box) => box.id !== selected);
    if (hasUnsupportedBoxes(next)) { message('Move boxes supported by this box before removing it.'); return; }
    if (!window.confirm('Remove this box?')) return;
    workspace.boxes = next;
    dirty = true;
    selectBox(null);
    message('Box removed locally. Select Save changes to sync.');
});
$('save').addEventListener('click', async () => {
    if (!workspace || shared || !dirty) return;
    try {
        const { data, error } = await client.from('seshat_3d_workspaces')
            .update({ boxes: workspace.boxes, width: workspace.width, depth: workspace.depth, height: workspace.height, revision: workspace.revision + 1, updated_at: new Date().toISOString() })
            .eq('id', workspace.id).eq('revision', workspace.revision).select('revision').maybeSingle();
        if (error) throw error;
        if (!data) throw new Error('This workspace changed elsewhere. Copy your unsaved changes before reloading.');
        workspace.revision = data.revision;
        dirty = false;
        render();
        message('Changes saved.');
    } catch (error) { report(error); }
});
$('share').addEventListener('click', async () => {
    if (!workspace || shared) return;
    if (dirty) { message('Save changes before creating a share link.'); return; }
    try {
        const { data, error } = await client.rpc('seshat_3d_create_share', { p_workspace_id: workspace.id });
        if (error) throw error;
        const link = location.origin + location.pathname + '#share=' + encodeURIComponent(data);
        window.prompt('Copy this view-only link. Creating another link revokes this one.', link);
    } catch (error) { report(error); }
});
$('revoke').addEventListener('click', async () => {
    if (!workspace || shared || !window.confirm('Revoke the current share link?')) return;
    try {
        const { error } = await client.rpc('seshat_3d_revoke_share', { p_workspace_id: workspace.id });
        if (error) throw error;
        message('Share link revoked.');
    } catch (error) { report(error); }
});
$('view-2d').addEventListener('click', () => { view = '2d'; render(); });
$('view-3d').addEventListener('click', () => { view = '3d'; render(); });
$('rotate').addEventListener('click', () => {
    if (view === '3d' && camera3d) {
        const dx = camera3d.position.x - controls3d.target.x;
        const dz = camera3d.position.z - controls3d.target.z;
        camera3d.position.x = controls3d.target.x - dz;
        camera3d.position.z = controls3d.target.z + dx;
        controls3d.update();
    } else {
        rotation = (rotation + 1) % 4;
    }
    render();
});
$('search').addEventListener('input', render);
$('scene').addEventListener('click', (event) => {
    const rect = $('scene').getBoundingClientRect();
    const x = (event.clientX - rect.left) * 1000 / rect.width;
    const y = (event.clientY - rect.top) * 700 / rect.height;
    const hit = hits.slice().reverse().find((item) => x >= item.minX && x <= item.maxX && y >= item.minY && y <= item.maxY);
    if (hit) selectBox(hit.id);
});
$('scene-3d').addEventListener('pointerdown', (event) => {
    pointerStart = { x: event.clientX, y: event.clientY };
});
$('scene-3d').addEventListener('pointerup', (event) => {
    if (!renderer3d || !pointerStart || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) return;
    const rect = $('scene-3d').getBoundingClientRect();
    const mouse = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, camera3d);
    const matches = raycaster.intersectObjects(meshGroup.children);
    if (matches.length) selectBox(matches[0].object.userData.boxId);
});
window.addEventListener('resize', () => { if (workspace) render(); });
window.addEventListener('beforeunload', (event) => {
    if (dirty) { event.preventDefault(); event.returnValue = ''; }
});
init().catch(report);
