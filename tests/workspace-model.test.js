const test = require("node:test");
const assert = require("node:assert/strict");
const model = require("../workspace-model.js");

const object = {
  id: "one", type: "shelf", name: "Shelf", width: 48, depth: 18, height: 72,
  x: 0, z: 0, rotation: 0, color: "#719891"
};

test("validates and normalizes a configurable room and storage object", () => {
  const data = model.makeDefault();
  data.room.width = "200";
  data.objects = [{ ...object, width: "48" }];
  const result = model.validate(data);
  assert.equal(result.room.width, 200);
  assert.equal(result.objects[0].width, 48);
  assert.equal(data.room.width, "200");
});

test("checks bounds using rotated object dimensions", () => {
  const data = model.makeDefault();
  data.objects = [{ ...object, rotation: 90, x: 105, z: 0 }];
  assert.doesNotThrow(() => model.validate(data));
  data.objects[0].x = 112;
  assert.throws(() => model.validate(data), /fit inside/);
  assert.deepEqual(model.clampPosition(data.objects[0], data.room, 500, -500), { x: 111, z: -66 });
});

test("refuses room shrinkage that would strand objects", () => {
  const data = model.makeDefault();
  data.objects = [{ ...object, x: 90 }];
  data.room.width = 120;
  assert.throws(() => model.validate(data), /fit inside/);
  data.room.height = 60;
  assert.throws(() => model.validate(data), /Object height/);
});

test("rejects malformed or duplicate objects", () => {
  const data = model.makeDefault();
  data.objects = [object, object];
  assert.throws(() => model.validate(data), /duplicate/);
  data.objects = [{ ...object, color: "red" }];
  assert.throws(() => model.validate(data), /color/);
  data.objects = [{ ...object, rotation: 45 }];
  assert.throws(() => model.validate(data), /rotation/);
});
