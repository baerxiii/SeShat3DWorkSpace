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

  function objectBounds(object) {
    return object.rotation === 90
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
      if (object.rotation !== 0 && object.rotation !== 90) throw new Error("Invalid object rotation.");
      const clean = {
        id: object.id, name: object.name.trim(), type: object.type,
        width: number(object.width, MIN_OBJECT, MAX_ROOM, "Object width"),
        depth: number(object.depth, MIN_OBJECT, MAX_ROOM, "Object depth"),
        height: number(object.height, MIN_OBJECT, room.height, "Object height"),
        x: number(object.x, -MAX_ROOM, MAX_ROOM, "Object X"),
        z: number(object.z, -MAX_ROOM, MAX_ROOM, "Object Z"),
        rotation: object.rotation, color: color(object.color, "object")
      };
      const bounds = objectBounds(clean);
      if (bounds.width > room.width || bounds.depth > room.depth ||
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

  return { makeDefault, validate, clampPosition, objectBounds };
});
