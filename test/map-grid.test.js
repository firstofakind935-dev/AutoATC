// The world-map grid (monitor/tracker/mapGrid.js) and the screenshot locator (monitor/tracker/locate.js).
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const grid = require('../monitor/tracker/mapGrid');
const { locate, readImage } = require('../monitor/tracker/locate');

test('grid: centre origin, 0.02 px, x right, y up; round trips', () => {
  assert.deepStrictEqual(grid.pxToGrid(937, 706), { x: 0, y: 0 });
  assert.deepStrictEqual(grid.pxToGrid(938, 705), { x: 50, y: 50 });
  assert.strictEqual(Math.round(grid.pxToGrid(937.02, 706).x), 1, 'one unit is 0.02 px');
  assert.deepStrictEqual(grid.gridToPx(-46850, 35300), { px: 0, py: 0 });
  assert.deepStrictEqual(grid.pictureNmToGrid(937 / 48, 706 / 48), { x: 0, y: 0 });
  const d = grid.describe(3040, -15610);
  assert.strictEqual(d.island, 'Greater Rockford');
  assert.strictEqual(d.nearest[0].where, 'at IRFD Rockford');
  assert.strictEqual(grid.islandAt(0, 0), null, 'the centre of the map is sea');
});

test('a real PTFS screenshot (parked at Rockford stand 14) locates on the grid', async () => {
  const r = await locate(readImage(path.join(__dirname, 'fixtures', 'ptfs_irfd_stand14.jpg')));
  assert.ok(r.ok, r.reason);
  assert.strictEqual(r.island, 'Greater Rockford');
  assert.ok(Math.abs(r.x - 3078) < 500 && Math.abs(r.y - -16016) < 500, `grid ${r.x}, ${r.y}`);
  assert.match(r.nearest[0].where, /S of IRFD Rockford/);
});

test('smaller screens: the same screenshot at 1280 and 960 px wide still locates (minimap found, enlarged to match)', async () => {
  for (const f of ['ptfs_irfd_stand14_1280.jpg', 'ptfs_irfd_stand14_960.jpg']) {
    const r = await locate(readImage(path.join(__dirname, 'fixtures', f)));
    assert.ok(r.ok, `${f}: ${r.reason}`);
    assert.ok(Math.abs(r.x - 3078) < 500 && Math.abs(r.y - -16016) < 500, `${f}: grid ${r.x}, ${r.y}`);
  }
});
