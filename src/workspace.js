'use strict';

const MAX_ITEMS = 500;
const UNITS = ['cm', 'in', 'ft', 'm'];
const DEFAULT_WORKSPACE = () => ({ name: 'My Workspace', units: 'cm', dimensions: { width: 200, depth: 150, height: 100 }, items: [] });

const num = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const str = (v, max) => typeof v === 'string' && v.length <= max;

// Returns { value } with sanitized workspace or { error }.
function validateWorkspace(w) {
  if (!w || typeof w !== 'object') return { error: 'Invalid workspace' };
  const name = w.name === undefined ? 'My Workspace' : w.name;
  if (!str(name, 100) || !name.trim()) return { error: 'Invalid name' };
  const units = w.units === undefined ? 'cm' : w.units;
  if (!UNITS.includes(units)) return { error: 'Invalid units' };
  const d = w.dimensions;
  if (!d || !num(d.width, 1, 100000) || !num(d.depth, 1, 100000) || !num(d.height, 1, 100000)) return { error: 'Invalid dimensions' };
  const items = w.items === undefined ? [] : w.items;
  if (!Array.isArray(items) || items.length > MAX_ITEMS) return { error: 'Invalid items' };
  const out = [];
  for (const it of items) {
    if (!it || typeof it !== 'object' || !str(it.name, 100) || !str(it.notes === undefined ? '' : it.notes, 1000)
      || !num(it.w, 0.1, 100000) || !num(it.d, 0.1, 100000) || !num(it.h, 0.1, 100000)
      || !num(it.x, 0, 100000) || !num(it.y, 0, 100000) || !num(it.z, 0, 100000)
      || !(it.color === undefined || /^#[0-9a-fA-F]{6}$/.test(it.color))) return { error: 'Invalid item' };
    if (it.x + it.w > d.width || it.z + it.d > d.depth || it.y + it.h > d.height) return { error: `Item "${it.name}" exceeds workspace dimensions` };
    out.push({ id: String(it.id || out.length + 1).slice(0, 64), name: it.name, notes: it.notes || '', color: it.color || '#4488cc',
      x: it.x, y: it.y, z: it.z, w: it.w, d: it.d, h: it.h });
  }
  return { value: { name: name.trim(), units, dimensions: { width: d.width, depth: d.depth, height: d.height }, items: out } };
}
module.exports = { validateWorkspace, DEFAULT_WORKSPACE, UNITS };
