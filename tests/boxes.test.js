const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const elements = new Map();
const document = {
    getElementById(id) {
        if (!elements.has(id)) elements.set(id, { addEventListener() {}, value: '', textContent: '' });
        return elements.get(id);
    }
};
const context = { document, window: { addEventListener() {} }, URLSearchParams, console };
vm.createContext(context);
vm.runInContext(source, context);

test('placement rejects collisions, out-of-bounds and insufficient support', () => {
    const base = { id: 'base', x: 0, y: 0, z: 0, w: 10, h: 10, d: 10 };
    const box = { id: 'box', x: 0, y: 10, z: 0, w: 10, h: 10, d: 10 };
    const room = { width: 120, depth: 60, height: 40 };
    assert.equal(context.validBox(box, [base, box], room), '');
    assert.match(context.validBox({ ...box, x: 6 }, [base], room), /50%/);
    assert.equal(context.validBox({ ...box, x: 5 }, [base], room), '');
    assert.match(context.validBox({ ...box, y: 9 }, [base], room), /overlaps/);
    assert.match(context.validBox({ ...box, x: 111 }, [base], room), /within the room/);
    assert.match(context.validBox({ ...box, z: 51 }, [base], room), /within the room/);
    assert.match(context.validBox({ ...box, y: 31 }, [base], room), /within the room/);
    assert.match(context.validBox({ ...box, x: 0.5 }, [base], room), /whole inches/);
});

test('moving or removing a supporting box detects stranded boxes', () => {
    const base = { id: 'base', x: 0, y: 0, z: 0, w: 10, h: 10, d: 10 };
    const upper = { id: 'upper', x: 0, y: 10, z: 0, w: 10, h: 10, d: 10 };
    const room = { width: 20, depth: 20, height: 20 };
    assert.equal(context.hasUnsupportedBoxes([base, upper], room), false);
    assert.equal(context.hasUnsupportedBoxes([upper], room), true);
    assert.equal(context.hasUnsupportedBoxes([base, upper], { ...room, height: 19 }), true);
});
