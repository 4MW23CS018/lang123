import assert from "node:assert/strict";
import { BASICS_DATA } from "../src/data/basics.js";
import {
  HANDWRITING_PATHS,
  VERIFIED_HANDWRITING_PATHS,
} from "../src/data/handwritingPaths.js";
import {
  alignHandwritingPathsToGlyph,
  centerPathMetricsOnGlyph,
  getSpacedPathPoints,
  getPathMetrics,
  isPathInsideGlyph,
} from "../src/utils/handwritingTracerGeometry.js";

const SIZE = 400;
const commandPattern = /[A-Za-z]|[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/g;

function validateStroke(pathData, viewBox) {
  assert.equal(typeof pathData, "string", "stroke path must be a string");
  const box = viewBox.split(/[ ,]+/).map(Number);
  assert.equal(box.length, 4, "viewBox must contain four numbers");
  assert.ok(box.every(Number.isFinite), "viewBox values must be finite");
  assert.ok(box[2] > 0 && box[3] > 0, "viewBox dimensions must be positive");

  const tokens = pathData.match(commandPattern) || [];
  assert.ok(tokens.length, "stroke path must not be empty");
  let index = 0;
  let command = null;
  let moves = 0;
  let pointCount = 0;
  while (index < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[index])) command = tokens[index++];
    assert.ok(["M", "L", "Q", "C"].includes(command), `unsupported command ${command}`);
    if (command === "M") {
      moves += 1;
      assert.equal(moves, 1, "each pen motion must use one move command");
      command = "L";
    }
    const coordinateCount = command === "C" ? 6 : command === "Q" ? 4 : 2;
    const values = tokens.slice(index, index + coordinateCount).map(Number);
    assert.equal(values.length, coordinateCount, `incomplete ${command} command`);
    assert.ok(values.every(Number.isFinite), "coordinates must be finite");
    for (let coordinate = 0; coordinate < values.length; coordinate += 2) {
      const x = (values[coordinate] / box[2]) * SIZE;
      const y = (values[coordinate + 1] / box[3]) * SIZE;
      assert.ok(x >= 0 && x <= SIZE, `x=${x} outside the board`);
      assert.ok(y >= 0 && y <= SIZE, `y=${y} outside the board`);
    }
    pointCount += command === "C" ? 3 : command === "Q" ? 2 : 1;
    index += coordinateCount;
  }
  assert.equal(moves, 1, "each stroke needs one starting point");
  assert.ok(pointCount >= 2, "stroke needs at least two points");
}

for (const [key, path] of Object.entries(HANDWRITING_PATHS)) {
  assert.equal(key, `${path.script}:${path.char}`, `${key} key must match its record`);
  assert.ok(["verified", "provisional"].includes(path.verificationStatus));
  assert.ok(path.verificationNote, `${key} needs a verification note`);
  assert.ok(Array.isArray(path.strokes) && path.strokes.length > 0);
  for (const stroke of path.strokes) validateStroke(stroke.d, path.viewBox);
}
const kannadaA = HANDWRITING_PATHS["Kannada:\u0C85"];
assert.equal(
  kannadaA?.strokes.length,
  1,
  "Kannada ಅ must be authored as one continuous stroke",
);
const kannadaAMetrics = kannadaA.strokes.map(({ d }) =>
  getPathMetrics(d, kannadaA.viewBox, SIZE),
);
assert.ok(
  kannadaA.strokes[0].d.startsWith("M 85 150"),
  "Kannada ಅ must preserve the authored starting point",
);
assert.ok(
  kannadaAMetrics[0].points[1].x > kannadaAMetrics[0].points[0].x &&
    kannadaAMetrics[0].points[1].y > kannadaAMetrics[0].points[0].y,
  "Kannada ಅ must preserve the authored initial loop direction",
);
assert.ok(
  kannadaA.strokes[0].d.endsWith("L 196 182"),
  "Kannada ಅ must preserve the finishing bar's leftward direction",
);
assert.ok(
  kannadaA.strokes[0].d.includes(
    "C 58 145, 44.4 165, 45 170 C 51 220",
  ) &&
    kannadaA.strokes[0].d.includes(
      "C 253 124, 244 138, 263 151 C 262 160, 278 165, 280 166 C 290 166, 292 182, 280 182 L 196 182",
    ),
  "Kannada ಅ curl must connect to the leftward finishing bar",
);
const glyphMask = new Uint8ClampedArray(SIZE * SIZE * 4);
for (let y = 60; y <= 100; y++) {
  for (let x = 10; x <= 390; x++) {
    glyphMask[(y * SIZE + x) * 4 + 3] = 255;
  }
}
const alignedKannadaA = alignHandwritingPathsToGlyph(
  kannadaA.strokes,
  kannadaAMetrics,
  glyphMask,
  SIZE,
)[0];
assert.ok(
  alignedKannadaA.points.every(
    (point, index) =>
      kannadaAMetrics[0].length - kannadaAMetrics[0].cumulative[index] > 84 ||
      (point.x === kannadaAMetrics[0].points[index].x && point.y === 182),
  ),
  "Kannada ಅ finishing bar must remain straight through its tangent join",
);
const spacedDots = getSpacedPathPoints(alignedKannadaA, 16, 7.2);
assert.ok(
  spacedDots.every((dot, index) =>
    spacedDots
      .slice(index + 1)
      .every(
        (otherDot) =>
          Math.hypot(dot.x - otherDot.x, dot.y - otherDot.y) >= 7.2,
      ),
  ),
  "Kannada ಅ tracing dots must not overlap around its curled bar transition",
);
assert.equal(
  (kannadaA.strokes[0].d.match(/M/g) || []).length,
  1,
  "Kannada ಅ must not introduce pen lifts within the combined path",
);
assert.ok(
  Math.max(
    ...kannadaAMetrics.flatMap(({ points }) =>
      points.slice(1).map((point, index) =>
        Math.hypot(
          point.x - points[index].x,
          point.y - points[index].y,
        ),
      ),
    ),
  ) <= 1,
  "Kannada ಅ curves must be sampled densely enough for smooth guidance",
);
const offsetPath = getPathMetrics("M 20 70 L 380 70", "0 0 400 400", SIZE);
const centeredPath = centerPathMetricsOnGlyph(
  [offsetPath],
  glyphMask,
  SIZE,
)[0];
assert.ok(
  centeredPath.points.every((point) => Math.abs(point.y - 80) <= 1) &&
    isPathInsideGlyph([centeredPath], glyphMask, SIZE, 0) &&
    centeredPath.strokeWidths.every((width) => Math.abs(width - 40) <= 1),
  "guide points must move to the rendered stroke's centerline",
);
assert.equal(
  centeredPath.points.length,
  offsetPath.points.length,
  "centering must preserve the authored stroke flow and point order",
);
const authoredBar = getPathMetrics("M 20 80 L 380 80", "0 0 400 400", SIZE);
const alignedAuthoredBar = alignHandwritingPathsToGlyph(
  [{ preserveCenterline: true }],
  [authoredBar],
  glyphMask,
  SIZE,
)[0];
assert.ok(
  alignedAuthoredBar.points.every((point) => point.y === 80),
  "an authored straight finishing stroke must not bend toward a connected glyph loop",
);
const endAnchoredPath = alignHandwritingPathsToGlyph(
  [{ preserveEndLength: 40 }],
  [offsetPath],
  glyphMask,
  SIZE,
)[0];
assert.ok(
  endAnchoredPath.points[0].y === 80 &&
    endAnchoredPath.points.every(
      (point, index) =>
        offsetPath.length - offsetPath.cumulative[index] > 40 ||
        point.y === 70,
    ),
  "an anchored finishing segment must stay straight while the rest centers on the glyph",
);
assert.equal(
  kannadaA.verificationStatus,
  "provisional",
  "the animation transcription must not be presented as a verified teaching standard",
);
assert.equal(
  Object.keys(VERIFIED_HANDWRITING_PATHS).length,
  Object.values(HANDWRITING_PATHS).filter(
    (path) => path.verificationStatus === "verified",
  ).length,
  "the legacy verified-path export must exclude provisional paths",
);

const categories = ["vowels", "consonants", "numbers"];
for (const category of categories) {
  const items = BASICS_DATA.Kannada[category] || [];
  const counts = { verified: 0, provisional: 0, missing: 0 };
  for (const item of items) {
    const glyph = item.char?.split(" ")[0];
    const path = glyph && HANDWRITING_PATHS[`Kannada:${glyph}`];
    if (!path) counts.missing += 1;
    else counts[path.verificationStatus] += 1;
  }
  console.log(
    `Kannada ${category}: ${counts.verified} verified, ${counts.provisional} provisional, ${counts.missing} missing (dataset ${items.length})`,
  );
}

const expectedKodavaConsonants = [
  "ka", "ga", "ṅa", "ca", "ja", "ña", "ṭa", "ḍa", "ṇa", "ta", "da", "na",
  "pa", "ba", "ma", "ya", "ra", "la", "va", "śa", "ṣa", "sa", "ha", "ḷa",
];
const kodavaConsonants = BASICS_DATA.Kodava?.consonants || [];
assert.deepEqual(
  kodavaConsonants.map((item) => item.ph),
  expectedKodavaConsonants,
  "Kodava consonants must retain the supported 24-item inventory and order",
);
console.log(`Kodava consonants: ${kodavaConsonants.length} in the expected order.`);

const penMotions = Object.values(HANDWRITING_PATHS).reduce(
  (total, path) => total + path.strokes.length,
  0,
);
console.log(
  `Validated ${Object.keys(HANDWRITING_PATHS).length} path record(s) and ${penMotions} pen motion(s) for syntax, bounds, metadata and dataset mapping.`,
);
