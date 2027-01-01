// The world-map grid: origin at the centre of the radar's world map (world-map.png, 1874 x 1412), x right (east),
// y up (north), 1 unit = 1/50 pixel (0.02 px). Built from the picture alone - no game-coordinate maths.
//
// The minimap tracker (lib/featureLocator.js, lib/mapFix.js) matches the in-game minimap against this same picture
// (48 px per nm on the 1874-px copy), so its raw answer converts straight into the grid. data/ptfs-locations.json is
// the catalogue of named places on the grid (airports, waypoints, VORs, airspace, islands, carriers, oil rig);
// airports/waypoints/airspace there come from 24SPY by tiaguinho_2009 (non-commercial use, attribution required).
const fs = require('fs');
const path = require('path');

const WIDTH = 1874;
const HEIGHT = 1412;
const ORIGIN_PX = { x: WIDTH / 2, y: HEIGHT / 2 }; // (937, 706)
const UNITS_PER_PX = 50;
const PX_PER_NM = 48; // the tracker's world picture (data/featureRefs/index.json)
const UNITS_PER_NM = UNITS_PER_PX * PX_PER_NM; // 2400

/** Picture pixel (1874-px world map, from its top-left) -> grid {x, y}. */
const pxToGrid = (px, py) => ({ x: (px - ORIGIN_PX.x) * UNITS_PER_PX, y: (ORIGIN_PX.y - py) * UNITS_PER_PX });
/** Grid {x, y} -> picture pixel. */
const gridToPx = (x, y) => ({ px: ORIGIN_PX.x + x / UNITS_PER_PX, py: ORIGIN_PX.y - y / UNITS_PER_PX });
/** The tracker's raw answer (nm from the picture's top-left, y down) -> grid. */
const pictureNmToGrid = (xNm, yNm) => pxToGrid(xNm * PX_PER_NM, yNm * PX_PER_NM);

let catalogue = null;
function locations() {
  if (!catalogue) catalogue = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'ptfs-locations.json'), 'utf8')).locations;
  return catalogue;
}

const compass = (deg) => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];

/**
 * The named places nearest a grid point: [{name, id, type, distance (grid units), distanceNm, bearingDeg (from the
 * place to the point, 0 = north / up), where ("1.2 nm SE of IRFD Rockford")}]. `types` limits the kinds of place.
 */
function nearest(x, y, { types = ['airport', 'airfield', 'seabase', 'waypoint', 'vor', 'carrier', 'oil rig'], count = 3 } = {}) {
  return locations()
    .filter((l) => types.includes(l.type))
    .map((l) => {
      const dx = x - l.x, dy = y - l.y;
      const distance = Math.hypot(dx, dy);
      const bearingDeg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
      const distanceNm = distance / UNITS_PER_NM;
      const label = l.id && l.id !== l.name ? `${l.id} ${l.name}` : l.name;
      const where = distanceNm < 0.1 ? `at ${label}` : `${distanceNm.toFixed(1)} nm ${compass(bearingDeg)} of ${label}`;
      return { name: l.name, id: l.id, type: l.type, distance: Math.round(distance), distanceNm: +distanceNm.toFixed(2), bearingDeg: Math.round(bearingDeg), where };
    })
    .sort((a, b) => a.distance - b.distance)
    .slice(0, count);
}

/** The island a grid point is on (inside its bounding box, closest centre first), or null over open water. */
function islandAt(x, y) {
  const hits = locations().filter((l) => l.type === 'island' && l.box && x >= l.box.xMin && x <= l.box.xMax && y >= l.box.yMin && y <= l.box.yMax);
  hits.sort((a, b) => Math.hypot(x - a.x, y - a.y) - Math.hypot(x - b.x, y - b.y));
  return hits[0] ? hits[0].name : null;
}

/** Everything about a grid point: {x, y, px, py, island, nearest: [...]} */
function describe(x, y) {
  const { px, py } = gridToPx(x, y);
  return { x: Math.round(x), y: Math.round(y), px: +px.toFixed(2), py: +py.toFixed(2), island: islandAt(x, y), nearest: nearest(x, y) };
}

module.exports = { pxToGrid, gridToPx, pictureNmToGrid, nearest, islandAt, describe, locations, UNITS_PER_PX, UNITS_PER_NM, PX_PER_NM, ORIGIN_PX };
