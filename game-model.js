(function (root, factory) {
  const api = factory(typeof module === "object" && module.exports ? require("./workspace-model.js") : root.WorkspaceModel);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WorkshopGame = api;
})(typeof globalThis === "object" ? globalThis : this, function (model) {
  "use strict";

  const tolerance = 6;
  const timeLimit = 120;
  const items = {
    shelf: { id: "shelf", name: "Shelf", type: "shelf", width: 48, depth: 18, height: 65, color: "#719891" },
    bench: { id: "bench", name: "Bench", type: "bench", width: 48, depth: 24, height: 34, color: "#ba8763" },
    cabinet: { id: "cabinet", name: "Cabinet", type: "box", width: 32, depth: 20, height: 60, color: "#a65c50" },
    toolbox: { id: "toolbox", name: "Tool chest", type: "box", width: 30, depth: 18, height: 36, color: "#4a87c9" },
    box: { id: "box", name: "Storage box", type: "box", width: 24, depth: 18, height: 18, color: "#d7a96e" },
    machine: { id: "machine", name: "Machine", type: "box", width: 30, depth: 26, height: 48, color: "#b196bf" }
  };
  const levels = [
    { title: "Clear the floor", description: "Move the shelf and bench into their marked spaces.", items: [
      { id: "shelf", start: [-65, 45], target: [-65, -50, 0] },
      { id: "bench", start: [65, 45], target: [65, -50, 0] }
    ] },
    { title: "Turn the corner", description: "Rotate the shelf to fit its marked space.", items: [
      { id: "shelf", start: [-70, 45], target: [-70, -45, 90] },
      { id: "bench", start: [0, 45], target: [0, -50, 0] },
      { id: "cabinet", start: [75, 45], target: [75, -50, 0] }
    ] },
    { title: "A place for everything", description: "Turn the bench and cabinet to finish the layout.", items: [
      { id: "shelf", start: [-75, 45], target: [75, -50, 0] },
      { id: "bench", start: [0, 45], target: [-75, -45, 90] },
      { id: "cabinet", start: [75, 45], target: [0, -50, 90] }
    ] }
  ];

  function shuffle(values, random) {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function generate(index, random) {
    const round = index - levels.length;
    const itemIds = shuffle(Object.keys(items), random).slice(0, 3);
    // Keep lanes and rows separated enough for rotated items to pass through the center.
    const startLanes = shuffle([-75, 0, 75], random);
    const targetLanes = shuffle([-75, 0, 75], random);
    const turns = shuffle([0, 1, 2], random).slice(0, Math.min(3, 2 + round));
    const jitter = () => Math.floor(random() * 13) - 6;
    const duration = Math.max(75, timeLimit - round * 10);
    return {
      title: `Generated challenge ${round + 1}`,
      description: `Arrange three items, including ${turns.length} to rotate. Time limit: ${duration} seconds.`,
      duration,
      items: itemIds.map((id, i) => ({
        id,
        start: [startLanes[i] + jitter(), 54 + Math.floor(random() * 5)],
        target: [targetLanes[i] + jitter(), -54 - Math.floor(random() * 5), turns.includes(i) ? 90 : 0]
      }))
    };
  }

  function createLevel(index, level) {
    const objects = level.items.map(entry => ({
      ...items[entry.id], x: entry.start[0], y: 0, z: entry.start[1], rotation: 0
    }));
    const duration = level.duration ?? timeLimit;
    return {
      index, level, duration, workspace: model.validate({ ...model.makeDefault(), objects }),
      targets: level.items.map(entry => ({ id: entry.id, x: entry.target[0], z: entry.target[1], rotation: entry.target[2] })),
      status: "ready", deadline: null, remaining: duration
    };
  }

  function create(index, random = Math.random) {
    if (!Number.isSafeInteger(index) || index < 0) throw new Error("Challenge not found.");
    return createLevel(index, levels[index] || generate(index, random));
  }

  function restart(state) {
    return createLevel(state.index, state.level);
  }

  function placed(state, target) {
    const object = state.workspace.objects.find(item => item.id === target.id);
    return object.rotation === target.rotation &&
      Math.abs(object.x - target.x) <= tolerance && Math.abs(object.z - target.z) <= tolerance;
  }

  function score(state) {
    return state.targets.filter(target => placed(state, target)).length * 100 +
      (state.status === "complete" ? Math.floor(state.remaining) : 0);
  }

  function start(state, now) {
    if (state.status !== "ready") throw new Error("Challenge has already started.");
    return { ...state, status: "playing", deadline: now + state.duration * 1000 };
  }

  function tick(state, now) {
    if (state.status !== "playing") return state;
    const remaining = Math.max(0, (state.deadline - now) / 1000);
    return { ...state, remaining, status: remaining === 0 ? "failed" : "playing" };
  }

  function change(state, id, updates, now) {
    state = tick(state, now);
    if (state.status !== "playing") return state;
    const object = state.workspace.objects.find(item => item.id === id);
    if (!object) throw new Error("Item not found.");
    const workspace = model.replaceObject(state.workspace, { ...object, ...updates });
    const next = { ...state, workspace };
    if (next.targets.every(target => placed(next, target))) next.status = "complete";
    return next;
  }

  return { levels, tolerance, timeLimit, create, restart, placed, score, start, tick, change };
});
