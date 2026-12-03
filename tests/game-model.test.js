const test = require("node:test");
const assert = require("node:assert/strict");
const game = require("../game-model.js");
const model = require("../workspace-model.js");

test("each challenge can be completed using its targets", () => {
  for (let index = 0; index < game.levels.length; index++) {
    let state = game.create(index);
    for (const object of state.workspace.objects) {
      assert.doesNotThrow(() => model.replaceObject(state.workspace, object));
    }
    state = game.start(state, 1000);
    for (const target of state.targets) {
      state = game.change(state, target.id, {
        x: target.x, z: target.z, rotation: target.rotation
      }, 11000);
    }
    assert.equal(state.status, "complete");
    assert.equal(game.score(state), state.targets.length * 100 + 110);
    assert.equal(game.tick(state, 500000).status, "complete");
  }
});

test("targets require both the right position and rotation within tolerance", () => {
  let state = game.start(game.create(1), 0);
  const target = state.targets[0];
  state = game.change(state, target.id, { x: target.x + 6, z: target.z - 6, rotation: 0 }, 1000);
  assert.equal(game.placed(state, target), false);
  state = game.change(state, target.id, { rotation: 90 }, 1000);
  assert.equal(game.placed(state, target), true);
  state = game.change(state, target.id, { x: target.x + 6.1 }, 1000);
  assert.equal(game.placed(state, target), false);
  assert.equal(game.score(state), 0);
});

test("rejects collisions and room overflow without changing the layout", () => {
  const state = game.start(game.create(0), 0);
  const before = state.workspace;
  assert.throws(() => game.change(state, "shelf", { x: 65, z: 45 }, 1000), /overlaps/);
  assert.throws(() => game.change(state, "shelf", { x: 200 }, 1000), /fit inside/);
  assert.equal(state.workspace, before);
});

test("time expires before moves and cannot be restarted without a new challenge", () => {
  const ready = game.create(0);
  assert.equal(game.change(ready, "shelf", { z: -50 }, 0), ready);
  let state = game.start(game.create(0), 500);
  assert.throws(() => game.start(state, 1000), /already started/);
  state = game.change(state, "shelf", { x: -65, z: -50 }, 120500);
  assert.equal(state.status, "failed");
  assert.equal(state.remaining, 0);
  assert.equal(state.workspace.objects[0].z, 45);
  assert.equal(game.change(state, "shelf", { z: -50 }, 120501), state);
});

function randomSeed(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

test("generated challenges increase rotation and time pressure while preserving retries", () => {
  const first = game.create(3, randomSeed(10));
  const next = game.create(4, randomSeed(11));
  const later = game.create(30, randomSeed(12));
  assert.equal(first.duration, 120);
  assert.equal(next.duration, 110);
  assert.equal(later.duration, 75);
  assert.equal(first.targets.filter(target => target.rotation === 90).length, 2);
  assert.equal(next.targets.filter(target => target.rotation === 90).length, 3);
  assert.notDeepEqual(first.level.items, game.create(3, randomSeed(20)).level.items);
  let played = game.start(first, 1000);
  const target = played.targets[0];
  played = game.change(played, target.id, { rotation: target.rotation }, 2000);
  const retried = game.restart(played);
  assert.deepEqual(retried.workspace, first.workspace);
  assert.deepEqual(retried.targets, first.targets);
  assert.equal(retried.remaining, first.duration);
  assert.equal(retried.status, "ready");
  assert.equal(game.start(later, 1000).deadline, 76000);
  assert.throws(() => game.create(-1), /Challenge not found/);
});

test("generated layouts are playable through collision-free drag paths", () => {
  for (let seed = 0; seed < 200; seed++) {
    let state = game.create(3 + seed % 12, randomSeed(seed));
    for (const object of state.workspace.objects) {
      assert.doesNotThrow(() => model.replaceObject(state.workspace, object), `initial layout seed ${seed}`);
    }
    state = game.start(state, 0);
    for (const target of state.targets) {
      state = game.change(state, target.id, { rotation: target.rotation }, 1000);
      for (const [axis, destination] of [["z", 0], ["x", target.x], ["z", target.z]]) {
        let value = state.workspace.objects.find(object => object.id === target.id)[axis];
        while (value !== destination && state.status === "playing") {
          value += Math.sign(destination - value) * Math.min(3, Math.abs(destination - value));
          assert.doesNotThrow(() => {
            state = game.change(state, target.id, { [axis]: value }, 1000);
          }, `seed ${seed}, ${target.id}, ${axis} ${value}`);
        }
      }
    }
    assert.equal(state.status, "complete", `seed ${seed}`);
  }
});
