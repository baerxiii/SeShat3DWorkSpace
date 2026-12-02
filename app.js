(() => {
  "use strict";
  const model = window.WorkspaceModel;
  const $ = id => document.getElementById(id);
  const roomForm = $("room-form");
  const objectForm = $("object-form");
  const authForm = $("auth-form");
  const saveButton = $("save");
  const accountDialog = $("account-dialog");
  let workspace = model.makeDefault();
  let selectedId = null;
  let user = null;
  let revision = 0;
  let dirty = false;
  let changeCount = 0;
  let loading = false;
  let saving = false;
  let authGeneration = 0;
  let client = null;

  function setStatus(message) { $("save-status").textContent = message; }
  function setError(message) { setStatus(message); }
  function updateSaveButton() { saveButton.disabled = !user || loading || saving || !dirty; }
  function updateEditing() {
    document.querySelectorAll("#room-form input, #room-form button, #object-form input, #object-form select, #object-form button, [data-add]")
      .forEach(element => { element.disabled = loading; });
  }
  function markDirty() {
    dirty = true;
    changeCount++;
    setStatus(user ? "Unsaved changes" : "Preview only · Sign in to save");
    updateSaveButton();
  }
  function showFormError(error) {
    console.error(error);
    setError(error.message);
  }
  function formValues(form, names) {
    return Object.fromEntries(names.map(name => [name, form.elements[name].value]));
  }
  function assignForm(form, values) {
    for (const [name, value] of Object.entries(values)) {
      if (form.elements[name]) form.elements[name].value = value;
    }
  }

  let scene, camera, renderer, controls, roomGroup, objectsGroup, raycaster, pointer, dragPlane;
  let drag = null;

  function initScene() {
    if (!window.THREE || !THREE.OrbitControls) throw new Error("3D renderer could not load. Check your connection and reload.");
    const container = $("canvas-container");
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101923);
    scene.fog = new THREE.FogExp2(0x101923, 0.0012);
    camera = new THREE.PerspectiveCamera(45, 1, 1, 10000);
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    scene.add(new THREE.AmbientLight(0xdbeafe, 0.7));
    const light = new THREE.DirectionalLight(0xffffff, 0.85);
    light.position.set(200, 320, 240);
    scene.add(light);
    const fill = new THREE.DirectionalLight(0x38bdf8, 0.25);
    fill.position.set(-120, 90, -120);
    scene.add(fill);
    roomGroup = new THREE.Group();
    objectsGroup = new THREE.Group();
    scene.add(roomGroup, objectsGroup);
    raycaster = new THREE.Raycaster();
    pointer = new THREE.Vector2();
    dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    renderer.domElement.addEventListener("pointerdown", pointerDown, true);
    renderer.domElement.addEventListener("pointermove", pointerMove, true);
    renderer.domElement.addEventListener("pointerup", pointerUp, true);
    renderer.domElement.addEventListener("pointercancel", pointerUp, true);
    window.addEventListener("resize", resize);
    resize();
    resetCamera();
    (function animate() {
      requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    })();
  }

  function resize() {
    if (!renderer) return;
    const container = $("canvas-container");
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  function resetCamera() {
    if (!camera) return;
    const size = Math.max(workspace.room.width, workspace.room.depth, workspace.room.height);
    camera.position.set(size * 1.15, size * 0.95, size * 1.3);
    camera.far = Math.max(10000, size * 10);
    camera.updateProjectionMatrix();
    controls.target.set(0, workspace.room.height * 0.25, 0);
    controls.minDistance = Math.max(20, size * 0.15);
    controls.maxDistance = size * 5;
    controls.update();
  }
  function clearGroup(group) {
    while (group.children.length) {
      const child = group.children[0];
      group.remove(child);
      child.traverse(node => {
        if (node.geometry) node.geometry.dispose();
        if (node.material) {
          (Array.isArray(node.material) ? node.material : [node.material]).forEach(material => material.dispose());
        }
      });
    }
  }
  function box(width, height, depth, color) {
    return new THREE.Mesh(
      new THREE.BoxGeometry(width, height, depth),
      new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.05 })
    );
  }
  function renderScene() {
    if (!scene) return;
    clearGroup(roomGroup);
    clearGroup(objectsGroup);
    const { width, depth, height, floorColor, wallColor } = workspace.room;
    const floor = box(width, 2, depth, floorColor);
    floor.position.y = -1;
    roomGroup.add(floor);
    const back = box(width, height, 1, wallColor);
    back.position.set(0, height / 2, -depth / 2);
    roomGroup.add(back);
    const left = box(1, height, depth, wallColor);
    left.position.set(-width / 2, height / 2, 0);
    roomGroup.add(left);
    const gridSize = Math.max(width, depth);
    const grid = new THREE.GridHelper(gridSize, Math.max(2, Math.round(gridSize / 12)), 0x73949b, 0x61777d);
    grid.position.y = 0.1;
    grid.material.transparent = true;
    grid.material.opacity = 0.16;
    roomGroup.add(grid);
    workspace.objects.forEach(object => {
      const group = new THREE.Group();
      group.userData.objectId = object.id;
      const body = box(object.width, object.height, object.depth, object.color);
      body.position.y = object.height / 2;
      group.add(body);
      const outline = new THREE.LineSegments(
        new THREE.EdgesGeometry(body.geometry),
        new THREE.LineBasicMaterial({ color: object.id === selectedId ? 0x8cf5d4 : 0x263e48 })
      );
      outline.position.copy(body.position);
      group.add(outline);
      if (object.type === "shelf") {
        for (let i = 1; i < 4; i++) {
          const line = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(object.width + 0.2, 1, object.depth + 0.2)),
            new THREE.LineBasicMaterial({ color: 0xc5e1dc })
          );
          line.position.y = object.height * i / 4;
          group.add(line);
        }
      }
      group.rotation.y = object.rotation * Math.PI / 180;
      group.position.set(object.x, 0, object.z);
      objectsGroup.add(group);
    });
  }
  function rayFromEvent(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
  }
  function pointerDown(event) {
    if (event.button !== 0 || !renderer || loading) return;
    rayFromEvent(event);
    const hit = raycaster.intersectObjects(objectsGroup.children, true)[0];
    if (!hit) return;
    let node = hit.object;
    while (node.parent && node.parent !== objectsGroup) node = node.parent;
    const object = workspace.objects.find(item => item.id === node.userData.objectId);
    if (!object) return;
    selectObject(object.id);
    const point = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(dragPlane, point)) return;
    drag = { id: object.id, offsetX: object.x - point.x, offsetZ: object.z - point.z, changed: false };
    controls.enabled = false;
    renderer.domElement.setPointerCapture(event.pointerId);
    event.stopImmediatePropagation();
  }
  function pointerMove(event) {
    if (!drag) return;
    rayFromEvent(event);
    const point = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(dragPlane, point)) return;
    const object = workspace.objects.find(item => item.id === drag.id);
    if (!object) return;
    const next = model.clampPosition(object, workspace.room, point.x + drag.offsetX, point.z + drag.offsetZ);
    next.x = Math.round(next.x * 10) / 10;
    next.z = Math.round(next.z * 10) / 10;
    const bounded = model.clampPosition(object, workspace.room, next.x, next.z);
    if (bounded.x !== object.x || bounded.z !== object.z) {
      Object.assign(object, bounded);
      drag.changed = true;
      renderScene();
      assignForm(objectForm, object);
    }
    event.stopImmediatePropagation();
  }
  function pointerUp(event) {
    if (!drag) return;
    if (drag.changed) markDirty();
    drag = null;
    controls.enabled = true;
    if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
    event.stopImmediatePropagation();
  }

  function render() {
    assignForm(roomForm, workspace.room);
    const list = $("object-list");
    list.replaceChildren();
    $("object-count").textContent = `${workspace.objects.length} ${workspace.objects.length === 1 ? "item" : "items"}`;
    workspace.objects.forEach(object => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `object-item${object.id === selectedId ? " active" : ""}`;
      const dot = document.createElement("span");
      dot.className = "object-dot";
      dot.style.backgroundColor = object.color;
      const name = document.createElement("span");
      name.textContent = object.name;
      button.append(dot, name);
      button.addEventListener("click", () => selectObject(object.id));
      list.appendChild(button);
    });
    const selected = workspace.objects.find(item => item.id === selectedId);
    $("object-panel").hidden = !selected;
    if (selected) assignForm(objectForm, selected);
    renderScene();
  }
  function selectObject(id) { selectedId = id; render(); }

  roomForm.addEventListener("submit", event => {
    event.preventDefault();
    try {
      const room = formValues(roomForm, ["width", "depth", "height", "floorColor", "wallColor"]);
      workspace = model.validate({ ...workspace, room });
      markDirty();
      render();
      resetCamera();
    } catch (error) { showFormError(error); }
  });
  objectForm.addEventListener("submit", event => {
    event.preventDefault();
    try {
      const values = formValues(objectForm, ["name", "width", "depth", "height", "x", "z", "rotation", "color"]);
      values.rotation = Number(values.rotation);
      workspace = model.validate({
        ...workspace,
        objects: workspace.objects.map(item => item.id === selectedId ? { ...item, ...values } : item)
      });
      markDirty();
      render();
    } catch (error) { showFormError(error); }
  });
  document.querySelectorAll("[data-add]").forEach(button => button.addEventListener("click", () => {
    const type = button.dataset.add;
    const presets = {
      box: { name: "Storage box", width: 24, depth: 18, height: 18, color: "#d7a96e" },
      shelf: { name: "Shelving unit", width: 48, depth: 18, height: 72, color: "#719891" },
      bench: { name: "Work bench", width: 60, depth: 30, height: 36, color: "#ba8763" }
    };
    const item = { ...presets[type], id: crypto.randomUUID(), type, x: 0, z: 0, rotation: 0 };
    try {
      workspace = model.validate({ ...workspace, objects: [...workspace.objects, item] });
      selectedId = item.id;
      markDirty();
      render();
    } catch (error) { showFormError(error); }
  }));
  $("delete-object").addEventListener("click", () => {
    workspace.objects = workspace.objects.filter(item => item.id !== selectedId);
    selectedId = null;
    markDirty();
    render();
  });
  $("reset-camera").addEventListener("click", resetCamera);

  async function loadAccount(nextUser) {
    const generation = ++authGeneration;
    user = nextUser;
    loading = Boolean(user);
    revision = 0;
    dirty = false;
    selectedId = null;
    workspace = model.makeDefault();
    render();
    resetCamera();
    updateSaveButton();
    updateEditing();
    authForm.hidden = Boolean(user);
    $("sign-out").hidden = !user;
    if (!user) {
      $("account-status").textContent = "Sign in to save a private workspace across devices.";
      setStatus("Preview only · Sign in to save");
      return;
    }
    $("account-status").textContent = `Signed in as ${user.email || "your account"}.`;
    setStatus("Loading workspace…");
    try {
      const { data, error } = await client.from("seshat3dworkspace").select("layout,revision").eq("user_id", user.id).maybeSingle();
      if (error) throw error;
      if (generation !== authGeneration) return;
      if (data) {
        workspace = model.validate(data.layout);
        revision = data.revision;
      }
      render();
      resetCamera();
      setStatus(data ? "Workspace loaded" : "New workspace · Make a change to save");
    } catch (error) {
      if (generation !== authGeneration) return;
      console.error("Could not load workspace", error);
      setError(`Could not load workspace: ${error.message}. Reload to retry.`);
      $("account-status").textContent = "Could not load your workspace. Check the database setup and reload.";
      return;
    } finally {
      if (generation === authGeneration && $("account-status").textContent.startsWith("Signed in")) {
        loading = false;
        updateSaveButton();
        updateEditing();
      }
    }
  }
  async function save() {
    if (!user || loading || saving || !dirty) return;
    saving = true;
    updateSaveButton();
    const generation = authGeneration;
    const savedChangeCount = changeCount;
    try {
      const layout = model.validate(workspace);
      setStatus("Saving workspace…");
      const { data, error } = await client.rpc("save_workspace", { p_layout: layout, p_revision: revision });
      if (error) throw error;
      if (generation !== authGeneration) return;
      revision = data;
      dirty = changeCount !== savedChangeCount;
      setStatus(dirty ? "Saved · New changes are unsaved" : "Workspace saved");
    } catch (error) {
      console.error("Could not save workspace", error);
      if (generation === authGeneration) setError(`Save failed: ${error.message}`);
    } finally {
      saving = false;
      updateSaveButton();
    }
  }
  saveButton.addEventListener("click", save);
  $("account-toggle").addEventListener("click", () => accountDialog.showModal());
  $("close-account").addEventListener("click", () => accountDialog.close());
  async function authenticate(signUp) {
    if (!authForm.reportValidity()) return;
    if (!client) { $("auth-message").textContent = "Account service is not configured. See the setup instructions."; return; }
    if (dirty && !confirm("Signing in will replace this unsaved preview. Continue?")) return;
    const credentials = formValues(authForm, ["email", "password"]);
    try {
      $("auth-message").textContent = signUp ? "Creating account…" : "Signing in…";
      const { data, error } = signUp ? await client.auth.signUp(credentials) : await client.auth.signInWithPassword(credentials);
      if (error) throw error;
      authForm.elements.password.value = "";
      $("auth-message").textContent = signUp && !data.session
        ? "Check your email to confirm your account, then sign in." : "Signed in.";
    } catch (error) {
      console.error("Authentication failed", error);
      $("auth-message").textContent = error.message || "Could not authenticate.";
    }
  }
  authForm.addEventListener("submit", event => { event.preventDefault(); authenticate(false); });
  $("sign-up").addEventListener("click", () => authenticate(true));
  $("sign-out").addEventListener("click", async () => {
    if (dirty && !confirm("You have unsaved changes. Sign out and discard them?")) return;
    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;
      $("auth-message").textContent = "Signed out.";
    } catch (error) {
      console.error("Could not sign out", error);
      $("auth-message").textContent = `Could not sign out: ${error.message}`;
    }
  });
  window.addEventListener("beforeunload", event => {
    if (dirty) { event.preventDefault(); event.returnValue = ""; }
  });

  render();
  try { initScene(); renderScene(); }
  catch (error) {
    console.error(error);
    $("canvas-error").hidden = false;
    $("canvas-error").textContent = error.message;
  }
  const config = window.WORKSPACE_CONFIG || {};
  if (!window.supabase || !config.supabaseUrl || !config.supabaseKey) {
    $("account-status").textContent = "Account service is not configured. See the setup instructions.";
    setStatus("Preview only · Account setup required");
  } else {
    loading = true;
    updateEditing();
    setStatus("Checking account…");
    try {
      client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey);
      client.auth.onAuthStateChange((_event, session) => {
        setTimeout(() => {
          const nextUser = session?.user || null;
          if (nextUser?.id !== user?.id || (!nextUser && loading)) loadAccount(nextUser);
        }, 0);
      });
      client.auth.getSession().then(({ data, error }) => {
        if (error) throw error;
        const nextUser = data.session?.user || null;
        if (nextUser?.id !== user?.id || (!nextUser && !authGeneration)) loadAccount(nextUser);
      }).catch(error => {
        console.error("Could not restore session", error);
        $("account-status").textContent = "Could not restore your account. Check your connection and reload.";
        setError("Account unavailable · Reload to retry");
      });
    } catch (error) {
      console.error("Could not configure accounts", error);
      $("account-status").textContent = "Account configuration is invalid. Check config.js and reload.";
      setError("Account unavailable · Check configuration");
    }
  }
})();
