(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WorkspaceModel = api;
})(typeof globalThis === "object" ? globalThis : this, function () {
  "use strict";

  const MIN_ROOM = 36;
  const MAX_ROOM = 1200;
  const MIN_OBJECT = 1;
  const COLOR = /^#[0-9a-f]{6}$/i;
  const EPSILON = 0.000001;
  const SNAP_DISTANCE = 3;

  function number(value, min, max, label) {
    const result = Number(value);
    if (!Number.isFinite(result) || result < min || result > max) {
      throw new Error(`${label} must be between ${min} and ${max} inches.`);
    }
    return result;
  }

  function color(value, label) {
    if (typeof value !== "string" || !COLOR.test(value)) throw new Error(`Invalid ${label} color.`);
    return value;
  }

  function makeDefault() {
    return {
      room: { width: 240, depth: 180, height: 120, floorColor: "#425563", wallColor: "#a9bdc6" },
      objects: []
    };
  }

  function validateTemplate(item) {
    const room = { ...makeDefault().room, width: MAX_ROOM, depth: MAX_ROOM, height: MAX_ROOM };
    const clean = validate({ room, objects: [{ ...item, id: "template", x: 0, y: 0, z: 0, rotation: 0 }] }).objects[0];
    return { name: clean.name, type: clean.type, width: clean.width, depth: clean.depth, height: clean.height, color: clean.color };
  }

  function objectBounds(object) {
    return object.rotation === 90 || object.rotation === 270
      ? { width: object.depth, depth: object.width }
      : { width: object.width, depth: object.depth };
  }

  function validate(data) {
    if (!data || !data.room || !Array.isArray(data.objects)) throw new Error("Invalid workspace data.");
    const room = {
      width: number(data.room.width, MIN_ROOM, MAX_ROOM, "Room width"),
      depth: number(data.room.depth, MIN_ROOM, MAX_ROOM, "Room depth"),
      height: number(data.room.height, MIN_ROOM, MAX_ROOM, "Room height"),
      floorColor: color(data.room.floorColor, "floor"),
      wallColor: color(data.room.wallColor, "wall")
    };
    const ids = new Set();
    const objects = data.objects.map(object => {
      if (!object || typeof object.id !== "string" || !object.id || ids.has(object.id)) {
        throw new Error("Invalid or duplicate object ID.");
      }
      ids.add(object.id);
      if (typeof object.name !== "string" || !object.name.trim() || object.name.length > 80) {
        throw new Error("Object name must be between 1 and 80 characters.");
      }
      if (!["box", "shelf", "bench"].includes(object.type)) throw new Error("Invalid object type.");
      if (![0, 90, 180, 270].includes(object.rotation)) throw new Error("Invalid object rotation.");
      const clean = {
        id: object.id, name: object.name.trim(), type: object.type,
        width: number(object.width, MIN_OBJECT, MAX_ROOM, "Object width"),
        depth: number(object.depth, MIN_OBJECT, MAX_ROOM, "Object depth"),
        height: number(object.height, MIN_OBJECT, room.height, "Object height"),
        x: number(object.x, -MAX_ROOM, MAX_ROOM, "Object X"),
        y: number(object.y === undefined ? 0 : object.y, 0, MAX_ROOM, "Object elevation"),
        z: number(object.z, -MAX_ROOM, MAX_ROOM, "Object Z"),
        rotation: object.rotation, color: color(object.color, "object")
      };
      const bounds = objectBounds(clean);
      if (clean.y + clean.height > room.height + EPSILON ||
          bounds.width > room.width || bounds.depth > room.depth ||
          Math.abs(clean.x) + bounds.width / 2 > room.width / 2 + 0.001 ||
          Math.abs(clean.z) + bounds.depth / 2 > room.depth / 2 + 0.001) {
        throw new Error(`"${clean.name}" must fit inside the room.`);
      }
      return clean;
    });
    return { room, objects };
  }

  function clampPosition(object, room, x, z) {
    const bounds = objectBounds(object);
    if (bounds.width > room.width || bounds.depth > room.depth) {
      throw new Error(`"${object.name}" must fit inside the room.`);
    }
    return {
      x: Math.max(-(room.width - bounds.width) / 2, Math.min((room.width - bounds.width) / 2, x)),
      z: Math.max(-(room.depth - bounds.depth) / 2, Math.min((room.depth - bounds.depth) / 2, z))
    };
  }

  function footprint(object) {
    const bounds = objectBounds(object);
    return {
      left: object.x - bounds.width / 2, right: object.x + bounds.width / 2,
      back: object.z - bounds.depth / 2, front: object.z + bounds.depth / 2
    };
  }

  function contains(base, object) {
    const a = footprint(base), b = footprint(object);
    return b.left >= a.left - EPSILON && b.right <= a.right + EPSILON &&
      b.back >= a.back - EPSILON && b.front <= a.front + EPSILON;
  }

  function overlaps(a, b) {
    const first = footprint(a), second = footprint(b);
    return first.left < second.right - EPSILON && first.right > second.left + EPSILON &&
      first.back < second.front - EPSILON && first.front > second.back + EPSILON &&
      a.y < b.y + b.height - EPSILON && a.y + a.height > b.y + EPSILON;
  }

  function checkSupports(objects) {
    for (const object of objects) {
      if (object.y > EPSILON && !objects.some(base =>
        base.id !== object.id && Math.abs(base.y + base.height - object.y) <= EPSILON &&
        contains(base, object))) {
        throw new Error(`"${object.name}" must be fully supported. Move items on top first.`);
      }
    }
  }

  function replaceObject(data, replacement) {
    const exists = data.objects.some(object => object.id === replacement.id);
    const objects = exists
      ? data.objects.map(object => object.id === replacement.id ? replacement : object)
      : [...data.objects, replacement];
    const result = validate({ ...data, objects });
    const changed = result.objects.find(object => object.id === replacement.id);
    const collision = result.objects.find(object => object.id !== changed.id && overlaps(changed, object));
    if (collision) throw new Error(`"${changed.name}" overlaps "${collision.name}".`);
    checkSupports(result.objects);
    return result;
  }

  function removeObject(data, id) {
    const result = validate({ ...data, objects: data.objects.filter(object => object.id !== id) });
    checkSupports(result.objects);
    return result;
  }

  function rotateObject(data, id) {
    const object = data.objects.find(item => item.id === id);
    if (!object) throw new Error("Object not found.");
    return replaceObject(data, { ...object, rotation: (object.rotation + 90) % 360 });
  }

  function placeAt(data, object, x, z) {
    const position = clampPosition(object, data.room, x, z);
    const candidate = { ...object, ...position, y: 0 };
    const bounds = objectBounds(candidate);
    let support = null;
    for (const base of data.objects) {
      if (base.id === object.id) continue;
      const edges = footprint(base);
      const minX = edges.left + bounds.width / 2, maxX = edges.right - bounds.width / 2;
      const minZ = edges.back + bounds.depth / 2, maxZ = edges.front - bounds.depth / 2;
      if (minX > maxX + EPSILON || minZ > maxZ + EPSILON) continue;
      const snapX = Math.max(minX, Math.min(maxX, position.x));
      const snapZ = Math.max(minZ, Math.min(maxZ, position.z));
      const height = base.y + base.height;
      if (Math.abs(snapX - position.x) <= SNAP_DISTANCE &&
          Math.abs(snapZ - position.z) <= SNAP_DISTANCE &&
          (!support || height > support.height)) support = { x: snapX, z: snapZ, height };
    }
    if (support) Object.assign(candidate, { x: support.x, z: support.z, y: support.height });
    return replaceObject(data, candidate);
  }

  function addObject(data, object) {
    const bounds = objectBounds(object);
    const x = [-(data.room.width - bounds.width) / 2];
    const z = [-(data.room.depth - bounds.depth) / 2];
    for (const existing of data.objects) {
      const edges = footprint(existing);
      x.push(edges.right + bounds.width / 2);
      z.push(edges.front + bounds.depth / 2);
    }
    for (const px of x) {
      for (const pz of z) {
        const candidate = { ...object, x: px, y: 0, z: pz };
        const edges = footprint(candidate);
        if (edges.left < -data.room.width / 2 - EPSILON || edges.right > data.room.width / 2 + EPSILON ||
            edges.back < -data.room.depth / 2 - EPSILON || edges.front > data.room.depth / 2 + EPSILON ||
            data.objects.some(existing => overlaps(candidate, existing))) continue;
        return replaceObject(data, candidate);
      }
    }
    throw new Error(`No floor space available for "${object.name}". Move or resize items first.`);
  }

  return { makeDefault, validate, validateTemplate, clampPosition, objectBounds, replaceObject, rotateObject, removeObject, placeAt, addObject };
});
