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

test("rotates through four orientations and preserves dimensions", () => {
  let data = model.validate({ ...model.makeDefault(), objects: [object] });
  for (const rotation of [90, 180, 270, 0]) {
    data = model.rotateObject(data, object.id);
    assert.equal(data.objects[0].rotation, rotation);
    assert.deepEqual(model.objectBounds(data.objects[0]), rotation % 180
      ? { width: 18, depth: 48 } : { width: 48, depth: 18 });
    assert.deepEqual(model.validate(data), data);
  }
});

test("rejects rotations that exceed room bounds, collide, or leave stacks unsupported", () => {
  let data = model.validate({ ...model.makeDefault(), objects: [{ ...object, z: 75 }] });
  assert.throws(() => model.rotateObject(data, object.id), /fit inside/);
  assert.equal(data.objects[0].rotation, 0);

  const base = { ...object, id: "base", width: 60, depth: 40, height: 30 };
  const top = { ...object, id: "top", width: 40, depth: 20, height: 10, y: 30, x: 10 };
  data = model.validate({ ...model.makeDefault(), objects: [base, top] });
  assert.throws(() => model.rotateObject(data, "base"), /supported/);
  assert.equal(data.objects[0].rotation, 0);

  const other = { ...object, id: "other", width: 20, depth: 30, height: 20, x: 32 };
  const square = { ...base, width: 40, depth: 40 };
  data = model.validate({ ...model.makeDefault(), objects: [square, other] });
  assert.throws(() => model.rotateObject(data, "other"), /overlaps/);
  assert.equal(data.objects[1].rotation, 0);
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

test("loads legacy overlapping objects at floor level", () => {
  const data = model.makeDefault();
  data.objects = [object, { ...object, id: "two" }];
  const loaded = model.validate(data);
  assert.deepEqual(loaded.objects.map(item => item.y), [0, 0]);
  assert.throws(() => model.replaceObject(loaded, loaded.objects[0]), /overlaps/);
});

test("stacks on a fully supporting surface and returns to the floor", () => {
  let data = model.makeDefault();
  const base = { ...object, id: "base", width: 60, depth: 40, height: 30, x: 0 };
  const top = { ...object, id: "top", width: 20, depth: 20, height: 10, x: 70 };
  data = model.validate({ ...data, objects: [base, top] });
  data = model.placeAt(data, data.objects[1], 0, 0);
  assert.equal(data.objects[1].y, 30);
  const third = { ...top, id: "third", width: 10, depth: 10, x: 80 };
  data = model.addObject(data, third);
  data = model.placeAt(data, data.objects[2], 0, 0);
  assert.equal(data.objects[2].y, 40);
  data = model.placeAt(data, data.objects[2], 80, 0);
  assert.equal(data.objects[2].y, 0);
});

test("snaps nearby items onto supports, including equal-sized boxes", () => {
  let data = model.makeDefault();
  const box = { ...object, type: "box", width: 20, depth: 20, height: 20 };
  data = model.validate({ ...data, objects: [box, { ...box, id: "two", x: 50 }] });
  data = model.placeAt(data, data.objects[1], 2, -2);
  assert.deepEqual([data.objects[1].x, data.objects[1].y, data.objects[1].z], [0, 20, 0]);
});

test("blocks partial overlaps, rotation collisions, and ceiling overflow", () => {
  let data = model.makeDefault();
  const base = { ...object, id: "base", width: 40, depth: 40, height: 110, x: 0 };
  const other = { ...object, id: "other", width: 20, depth: 30, height: 20, x: 60 };
  data = model.validate({ ...data, objects: [base, other] });
  assert.throws(() => model.placeAt(data, data.objects[1], 25, 0), /overlaps/);
  assert.throws(() => model.placeAt(data, data.objects[1], 0, 0), /fit inside/);
  data = model.replaceObject(data, { ...data.objects[1], x: 32, rotation: 0 });
  assert.throws(() => model.replaceObject(data, { ...data.objects[1], rotation: 90 }), /overlaps/);
  assert.equal(data.objects[1].rotation, 0);
});

test("prevents unsupported stacks after moving, editing, or deleting a support", () => {
  let data = model.makeDefault();
  const base = { ...object, id: "base", width: 60, depth: 40, height: 30 };
  const top = { ...object, id: "top", width: 20, depth: 20, height: 10, y: 30 };
  data = model.validate({ ...data, objects: [base, top] });
  assert.throws(() => model.placeAt(data, data.objects[0], 80, 0), /supported/);
  assert.throws(() => model.replaceObject(data, { ...data.objects[0], width: 10 }), /supported/);
  assert.throws(() => model.replaceObject(data, { ...data.objects[0], height: 20 }), /supported/);
  assert.throws(() => model.removeObject(data, "base"), /supported/);
  data = model.placeAt(data, data.objects[1], 80, 0);
  assert.doesNotThrow(() => model.removeObject(data, "base"));
});

test("adds objects in available floor space and rejects a full room", () => {
  let data = model.makeDefault();
  data.room = { ...data.room, width: 36, depth: 36 };
  const box = { ...object, type: "box", width: 18, depth: 18, height: 18 };
  for (let i = 0; i < 4; i++) data = model.addObject(data, { ...box, id: String(i) });
  assert.equal(new Set(data.objects.map(item => `${item.x},${item.z}`)).size, 4);
  assert.throws(() => model.addObject(data, { ...box, id: "full" }), /No floor space/);
});

test("validates reusable item dimensions independently of the current room", () => {
  const template = model.validateTemplate({ name: "  Long cabinet ", type: "box", width: "500", depth: "30", height: "70", color: "#123456" });
  assert.deepEqual(template, { name: "Long cabinet", type: "box", width: 500, depth: 30, height: 70, color: "#123456" });
  assert.throws(() => model.validateTemplate({ ...template, width: 0 }), /Object width/);
  assert.throws(() => model.validateTemplate({ ...template, type: "unknown" }), /type/);
  assert.throws(() => model.addObject(model.makeDefault(), { ...template, id: "large", rotation: 0 }), /No floor space/);
});
