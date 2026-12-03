(() => {
  "use strict";
  const game = window.WorkshopGame;
  const model = window.WorkspaceModel;
  const $ = id => document.getElementById(id);
  const form = $("position-form");
  let state = game.create(0);
  let selectedId = null;
  let scene, camera, renderer, controls, sceneGroup, objectsGroup, raycaster, pointer, dragPlane;
  let drag = null;

  function selected() {
    return state.workspace.objects.find(item => item.id === selectedId);
  }

  function renderStats() {
    const seconds = Math.ceil(state.remaining);
    $("timer").textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    $("score").textContent = game.score(state);
    $("progress").textContent = `${state.targets.filter(target => game.placed(state, target)).length}/${state.targets.length}`;
  }

  function renderUI() {
    const level = game.levels[state.index];
    $("level-title").textContent = level.title;
    $("level-number").textContent = `${state.index + 1} / ${game.levels.length}`;
    $("level-description").textContent = level.description;
    $("start-game").textContent = state.status === "ready" ? "Start challenge" :
      state.status === "playing" ? "Restart challenge" : "Play again";
    $("next-level").hidden = state.status !== "complete" || state.index === game.levels.length - 1;
    $("game-controls").hidden = !selected();
    form.querySelectorAll("input, button").forEach(element => { element.disabled = state.status !== "playing"; });
    const list = $("game-items");
    list.replaceChildren();
    state.workspace.objects.forEach(object => {
      const target = state.targets.find(entry => entry.id === object.id);
      const button = document.createElement("button");
      button.type = "button";
      button.className = `object-item${object.id === selectedId ? " active" : ""}`;
      const dot = document.createElement("span");
      dot.className = "object-dot";
      dot.style.backgroundColor = object.color;
      const details = document.createElement("span");
      details.className = "game-item-details";
      const name = document.createElement("span");
      name.textContent = object.name;
      const targetText = document.createElement("small");
      targetText.textContent = `Target: X ${target.x}, Z ${target.z}, ${target.rotation}°`;
      details.append(name, targetText);
      const result = document.createElement("span");
      result.className = "game-item-state";
      result.textContent = game.placed(state, target) ? "Placed" : "";
      button.append(dot, details, result);
      button.addEventListener("click", () => { selectedId = object.id; renderUI(); renderScene(); });
      list.appendChild(button);
    });
    const object = selected();
    if (object) {
      $("selected-title").textContent = object.name;
      $("selected-rotation").textContent = `${object.rotation}°`;
      form.elements.x.value = object.x;
      form.elements.z.value = object.z;
    }
    renderStats();
  }

  function updateTime() {
    const previous = state.status;
    state = game.tick(state, performance.now());
    if (previous === "playing" && state.status === "failed") {
      $("game-status").textContent = "Time's up! Play again to retry this challenge.";
      renderUI();
    } else renderStats();
  }

  function change(updates) {
    updateTime();
    if (state.status !== "playing") return;
    try {
      state = game.change(state, selectedId, updates, performance.now());
      if (state.status === "complete") {
        $("game-status").textContent = state.index === game.levels.length - 1
          ? `All challenges complete! Final challenge score: ${game.score(state)}.`
          : `Challenge complete! Score: ${game.score(state)}.`;
      } else if (state.status === "failed") {
        $("game-status").textContent = "Time's up! Play again to retry this challenge.";
      } else {
        $("game-status").textContent = "";
      }
      renderUI();
      renderScene();
    } catch (error) {
      $("game-status").textContent = error.message;
    }
  }

  $("start-game").addEventListener("click", () => {
    state = game.start(game.create(state.index), performance.now());
    selectedId = null;
    $("game-status").textContent = "Go! Match the items to their targets.";
    renderUI();
    renderScene();
  });
  $("next-level").addEventListener("click", () => {
    if (state.status !== "complete" || state.index === game.levels.length - 1) return;
    state = game.create(state.index + 1);
    selectedId = null;
    $("game-status").textContent = "Ready when you are.";
    renderUI();
    renderScene();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!selected()) return;
    change({ x: Number(form.elements.x.value), z: Number(form.elements.z.value) });
  });
  $("rotate-item").addEventListener("click", () => {
    if (selected()) change({ rotation: selected().rotation === 0 ? 90 : 0 });
  });
  $("reset-camera").addEventListener("click", resetCamera);
  setInterval(updateTime, 250);

  function box(width, height, depth, color) {
    return new THREE.Mesh(new THREE.BoxGeometry(width, height, depth),
      new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.05 }));
  }

  function clearGroup(group) {
    while (group.children.length) {
      const child = group.children[0];
      group.remove(child);
      child.traverse(node => {
        if (node.geometry) node.geometry.dispose();
        if (node.material) (Array.isArray(node.material) ? node.material : [node.material]).forEach(material => material.dispose());
      });
    }
  }

  function renderScene() {
    if (!sceneGroup) return;
    clearGroup(sceneGroup);
    clearGroup(objectsGroup);
    const room = state.workspace.room;
    const floor = box(room.width, 2, room.depth, room.floorColor);
    floor.position.y = -1;
    sceneGroup.add(floor);
    const back = box(room.width, room.height, 1, room.wallColor);
    back.position.set(0, room.height / 2, -room.depth / 2);
    sceneGroup.add(back);
    const left = box(1, room.height, room.depth, room.wallColor);
    left.position.set(-room.width / 2, room.height / 2, 0);
    sceneGroup.add(left);
    const grid = new THREE.GridHelper(room.width, 20, 0x73949b, 0x61777d);
    grid.position.y = 0.1;
    grid.material.transparent = true;
    grid.material.opacity = 0.16;
    sceneGroup.add(grid);
    state.targets.forEach(target => {
      const object = state.workspace.objects.find(item => item.id === target.id);
      const bounds = model.objectBounds({ ...object, rotation: target.rotation });
      const marker = new THREE.Mesh(
        new THREE.PlaneGeometry(bounds.width + game.tolerance * 2, bounds.depth + game.tolerance * 2),
        new THREE.MeshBasicMaterial({ color: object.color, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
      );
      marker.rotation.x = -Math.PI / 2;
      marker.position.set(target.x, 0.2, target.z);
      sceneGroup.add(marker);
      const outline = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.PlaneGeometry(bounds.width + game.tolerance * 2, bounds.depth + game.tolerance * 2)),
        new THREE.LineBasicMaterial({ color: object.color })
      );
      outline.rotation.x = -Math.PI / 2;
      outline.position.set(target.x, 0.3, target.z);
      sceneGroup.add(outline);
    });
    state.workspace.objects.forEach(object => {
      const group = new THREE.Group();
      group.userData.objectId = object.id;
      const body = box(object.width, object.height, object.depth, object.color);
      body.position.y = object.height / 2;
      group.add(body);
      const outline = new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry),
        new THREE.LineBasicMaterial({ color: object.id === selectedId ? 0x8cf5d4 : 0x263e48 }));
      outline.position.copy(body.position);
      group.add(outline);
      if (object.type === "shelf") {
        for (let i = 1; i < 4; i++) {
          const line = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(object.width + 0.2, 1, object.depth + 0.2)),
            new THREE.LineBasicMaterial({ color: 0xc5e1dc }));
          line.position.y = object.height * i / 4;
          group.add(line);
        }
      }
      group.rotation.y = object.rotation * Math.PI / 180;
      group.position.set(object.x, object.y, object.z);
      objectsGroup.add(group);
    });
  }

  function rayFromEvent(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
  }

  function pointerDown(event) {
    if (event.button !== 0 || state.status !== "playing") return;
    rayFromEvent(event);
    const hit = raycaster.intersectObjects(objectsGroup.children, true)[0];
    if (!hit) return;
    let node = hit.object;
    while (node.parent && node.parent !== objectsGroup) node = node.parent;
    selectedId = node.userData.objectId;
    const object = selected();
    if (!object) return;
    const point = new THREE.Vector3();
    dragPlane.set(new THREE.Vector3(0, 1, 0), -hit.point.y);
    if (!raycaster.ray.intersectPlane(dragPlane, point)) return;
    drag = { offsetX: object.x - point.x, offsetZ: object.z - point.z };
    controls.enabled = false;
    renderer.domElement.setPointerCapture(event.pointerId);
    renderUI();
    renderScene();
    event.stopImmediatePropagation();
  }

  function pointerMove(event) {
    if (!drag || state.status !== "playing" || !selected()) return;
    rayFromEvent(event);
    const point = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(dragPlane, point)) return;
    const position = model.clampPosition(selected(), state.workspace.room, point.x + drag.offsetX, point.z + drag.offsetZ);
    change({ x: Math.round(position.x * 10) / 10, z: Math.round(position.z * 10) / 10 });
    event.stopImmediatePropagation();
  }

  function pointerUp(event) {
    if (!drag) return;
    drag = null;
    controls.enabled = true;
    if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
    event.stopImmediatePropagation();
  }

  function resize() {
    if (!renderer) return;
    const container = $("canvas-container");
    const width = Math.max(1, container.clientWidth), height = Math.max(1, container.clientHeight);
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function resetCamera() {
    if (!camera || !controls) return;
    camera.position.set(276, 228, 312);
    controls.target.set(0, 30, 0);
    controls.update();
  }

  function initScene() {
    if (!window.THREE || !THREE.OrbitControls) throw new Error("3D renderer could not load. Check your connection and reload; you can still use the position controls.");
    const container = $("canvas-container");
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101923);
    camera = new THREE.PerspectiveCamera(45, 1, 1, 10000);
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.appendChild(renderer.domElement);
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.minDistance = 36;
    controls.maxDistance = 1200;
    scene.add(new THREE.AmbientLight(0xdbeafe, 0.7));
    const light = new THREE.DirectionalLight(0xffffff, 0.85);
    light.position.set(200, 320, 240);
    scene.add(light);
    sceneGroup = new THREE.Group();
    objectsGroup = new THREE.Group();
    scene.add(sceneGroup, objectsGroup);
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
    renderScene();
    (function animate() {
      requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    })();
  }

  renderUI();
  try { initScene(); }
  catch (error) {
    console.error(error);
    sceneGroup = null;
    $("canvas-error").hidden = false;
    $("canvas-error").textContent = error.message;
  }
})();
