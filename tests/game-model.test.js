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
