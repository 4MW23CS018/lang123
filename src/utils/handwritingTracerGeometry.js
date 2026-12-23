export const CANVAS_SIZE = 400;
export const GLYPH_FONT_SIZE = CANVAS_SIZE * 1.2;
export const GLYPH_INSET = 20;
export const PEN_SIZE = 40;

export function pointAtDistance(metrics, distance) {
  const target = Math.max(0, Math.min(metrics.length, distance));
  for (let index = 1; index < metrics.points.length; index++) {
    if (target > metrics.cumulative[index]) continue;
    const start = metrics.points[index - 1];
    const end = metrics.points[index];
    const segmentLength =
      metrics.cumulative[index] - metrics.cumulative[index - 1];
    const ratio = segmentLength
      ? (target - metrics.cumulative[index - 1]) / segmentLength
      : 0;
    const strokeWidth = metrics.strokeWidths
      ? metrics.strokeWidths[index - 1] +
        (metrics.strokeWidths[index] - metrics.strokeWidths[index - 1]) * ratio
      : PEN_SIZE;
    return {
      x: start.x + (end.x - start.x) * ratio,
      y: start.y + (end.y - start.y) * ratio,
      strokeWidth,
    };
  }
  const end = metrics.points.at(-1);
  return {
    ...end,
    strokeWidth: metrics.strokeWidths?.at(-1) || PEN_SIZE,
  };
}

export function getSpacedPathPoints(metrics, gap, minimumSpacing) {
  if (
    !Number.isFinite(gap) ||
    gap <= 0 ||
    !Number.isFinite(minimumSpacing) ||
    minimumSpacing <= 0
  ) {
    throw new Error("Path dot spacing values must be finite and positive.");
  }
  const dots = [];
  const addDot = (point) => {
    if (
      dots.some(
        (dot) =>
          Math.hypot(point.x - dot.x, point.y - dot.y) < minimumSpacing,
      )
    ) {
      return;
    }
    dots.push(point);
  };

  for (let distance = 0; distance <= metrics.length; distance += gap) {
    addDot(pointAtDistance(metrics, distance));
  }
  const first = metrics.points[0];
  const end = pointAtDistance(metrics, metrics.length);
  const distanceFromFirst = Math.hypot(end.x - first.x, end.y - first.y);
  const remainder = metrics.length % gap;
  if (distanceFromFirst >= gap * 0.5 && remainder >= gap * 0.5) {
    addDot(end);
  }
  return dots;
}

export function fitGlyph(ctx, char, canvasSize, fontSize, inset, fontFamily, fontWeight) {
  const available = canvasSize - inset * 2;
  const resolvedFontFamily = fontFamily ||
    "'Noto Sans Kannada', 'Noto Sans Tamil', 'Noto Sans Telugu', 'Noto Sans Malayalam', sans-serif";
  const measure = (size) => {
    ctx.font = `${fontWeight || "bold"} ${size}px ${resolvedFontFamily}`;
    const metrics = ctx.measureText(char);
    return {
      metrics,
      width: metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight,
      height:
        metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent,
    };
  };

  let fittedSize = fontSize;
  let bounds = measure(fittedSize);
  if (bounds.width > available || bounds.height > available) {
    let low = 1;
    let high = fontSize;
    for (let i = 0; i < 12; i++) {
      const candidate = (low + high) / 2;
      const candidateBounds = measure(candidate);
      if (
        candidateBounds.width <= available &&
        candidateBounds.height <= available
      ) {
        low = candidate;
      } else {
        high = candidate;
      }
    }
    fittedSize = low;
    bounds = measure(fittedSize);
  }

  const x =
    (canvasSize +
      bounds.metrics.actualBoundingBoxLeft -
      bounds.metrics.actualBoundingBoxRight) /
    2;
  const baseline =
    (canvasSize +
      bounds.metrics.actualBoundingBoxAscent -
      bounds.metrics.actualBoundingBoxDescent) /
    2;
  return { x, baseline };
}

/** Convert supported SVG path commands to a scaled polyline in canvas space. */
export function getPathMetrics(pathData, viewBox, size) {
  const box = viewBox.split(/[ ,]+/).map(Number);
  const [, , viewWidth, viewHeight] = box;
  if (
    box.length !== 4 ||
    !box.every(Number.isFinite) ||
    viewWidth <= 0 ||
    viewHeight <= 0 ||
    typeof pathData !== "string"
  ) {
    throw new Error("Handwriting paths need a valid viewBox and path string.");
  }
  const tokens =
    pathData.match(/[A-Za-z]|[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/g) || [];
  const points = [];
  let index = 0;
  let command = null;
  let current = { x: 0, y: 0 };
  let hasMove = false;
  const readPoint = () => {
    const xToken = tokens[index++];
    const yToken = tokens[index++];
    const point = { x: Number(xToken), y: Number(yToken) };
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      throw new Error("Handwriting paths need finite coordinate pairs.");
    }
    return point;
  };
  const appendCurve = (evaluate, estimate) => {
    const steps = Math.max(1, Math.ceil(estimate / 0.25));
    for (let step = 1; step <= steps; step++)
      points.push(evaluate(step / steps));
  };

  while (index < tokens.length) {
    if (/^[a-z]$/i.test(tokens[index])) command = tokens[index++];
    if (!command || command !== command.toUpperCase())
      throw new Error(
        "Handwriting SVG paths must use supported absolute commands.",
      );
    if (command === "M") {
      if (hasMove) {
        throw new Error("Each pen motion must be stored as a separate stroke.");
      }
      hasMove = true;
      current = readPoint();
      points.push(current);
      command = "L";
    } else if (command === "L") {
      const start = current;
      const end = readPoint();
      const distance = Math.hypot(end.x - start.x, end.y - start.y);
      appendCurve(
        (t) => ({
          x: start.x + (end.x - start.x) * t,
          y: start.y + (end.y - start.y) * t,
        }),
        distance,
      );
      current = end;
    } else if (command === "Q") {
      const start = current;
      const control = readPoint();
      const end = readPoint();
      const estimate =
        Math.hypot(control.x - start.x, control.y - start.y) +
        Math.hypot(end.x - control.x, end.y - control.y);
      appendCurve(
        (t) => ({
          x:
            (1 - t) ** 2 * start.x +
            2 * (1 - t) * t * control.x +
            t ** 2 * end.x,
          y:
            (1 - t) ** 2 * start.y +
            2 * (1 - t) * t * control.y +
            t ** 2 * end.y,
        }),
        estimate,
      );
      current = end;
    } else if (command === "C") {
      const start = current;
      const firstControl = readPoint();
      const secondControl = readPoint();
      const end = readPoint();
      const estimate =
        Math.hypot(firstControl.x - start.x, firstControl.y - start.y) +
        Math.hypot(
          secondControl.x - firstControl.x,
          secondControl.y - firstControl.y,
        ) +
        Math.hypot(end.x - secondControl.x, end.y - secondControl.y);
      appendCurve(
        (t) => ({
          x:
            (1 - t) ** 3 * start.x +
            3 * (1 - t) ** 2 * t * firstControl.x +
            3 * (1 - t) * t ** 2 * secondControl.x +
            t ** 3 * end.x,
          y:
            (1 - t) ** 3 * start.y +
            3 * (1 - t) ** 2 * t * firstControl.y +
            3 * (1 - t) * t ** 2 * secondControl.y +
            t ** 3 * end.y,
        }),
        estimate,
      );
      current = end;
    } else {
      throw new Error(`Unsupported handwriting SVG command: ${command}`);
    }
  }

  if (points.length < 2) {
    throw new Error("A handwriting stroke needs at least two points.");
  }
  const scaleX = size / viewWidth;
  const scaleY = size / viewHeight;
  const scaledPoints = points.map((point) => ({
    x: point.x * scaleX,
    y: point.y * scaleY,
  }));
  if (
    scaledPoints.some(
      (point) => point.x < 0 || point.x > size || point.y < 0 || point.y > size,
    )
  ) {
    throw new Error("Handwriting paths must stay inside the practice board.");
  }
  const cumulative = [0];
  for (let i = 1; i < scaledPoints.length; i++) {
    cumulative.push(
      cumulative[i - 1] +
        Math.hypot(
          scaledPoints[i].x - scaledPoints[i - 1].x,
          scaledPoints[i].y - scaledPoints[i - 1].y,
        ),
    );
  }
  const length = cumulative.at(-1) || 0;
  if (!Number.isFinite(length) || length <= 0) {
    throw new Error("A handwriting stroke needs non-zero length.");
  }
  return { points: scaledPoints, cumulative, length };
}

export function centerPathMetricsOnGlyph(
  metricsList,
  glyphPixels,
  size,
  searchRadius = 40,
) {
  if (
    !Number.isInteger(size) ||
    size <= 0 ||
    glyphPixels.length < size * size * 4 ||
    !Number.isFinite(searchRadius) ||
    searchRadius <= 0
  ) {
    throw new Error("Glyph pixels and size are required to center handwriting paths.");
  }

  const searchStep = 1;
  const smoothingRadius = 20;
  const maxGlyphCrossSection = 72;
  return metricsList.map((metrics) => {
    const { points } = metrics;
    const normals = points.map((point, index) => {
      const before = points[Math.max(0, index - 2)];
      const after = points[Math.min(points.length - 1, index + 2)];
      const dx = after.x - before.x;
      const dy = after.y - before.y;
      const length = Math.hypot(dx, dy);
      return length > 0 ? { x: -dy / length, y: dx / length } : { x: 0, y: 0 };
    });

    const crossSections = points.map((point, index) => {
      const normal = normals[index];
      if (!normal.x && !normal.y) {
        return { offset: 0, width: PEN_SIZE };
      }
      const intervals = [];
      let intervalStart = null;
      let intervalEnd = null;
      const finishInterval = () => {
        if (intervalStart !== null) {
          intervals.push({ start: intervalStart, end: intervalEnd });
          intervalStart = null;
          intervalEnd = null;
        }
      };

      for (
        let distance = -searchRadius;
        distance <= searchRadius;
        distance += searchStep
      ) {
        const x = Math.round(point.x + normal.x * distance);
        const y = Math.round(point.y + normal.y * distance);
        const inside =
          x >= 0 &&
          y >= 0 &&
          x < size &&
          y < size &&
          glyphPixels[(y * size + x) * 4 + 3] > 16;
        if (inside) {
          if (intervalStart === null) intervalStart = distance;
          intervalEnd = distance;
        } else {
          finishInterval();
        }
      }
      finishInterval();

      const completeIntervals = intervals.filter(
        ({ start, end }) =>
          start > -searchRadius &&
          end < searchRadius &&
          end - start <= maxGlyphCrossSection,
      );
      const interval =
        completeIntervals.find(({ start, end }) => start <= 0 && end >= 0) ||
        completeIntervals.sort((a, b) => {
          const distanceToCenter = ({ start, end }) =>
            start > 0 ? start : end < 0 ? -end : 0;
          return distanceToCenter(a) - distanceToCenter(b);
        })[0];
      return {
        offset: interval ? (interval.start + interval.end) / 2 : 0,
        width: interval ? interval.end - interval.start : PEN_SIZE,
      };
    });

    const smoothValues = (values, index) => {
      let total = 0;
      let weightTotal = 0;
      for (
        let neighbor = Math.max(0, index - smoothingRadius);
        neighbor <= Math.min(points.length - 1, index + smoothingRadius);
        neighbor++
      ) {
        const weight = smoothingRadius + 1 - Math.abs(neighbor - index);
        total += values[neighbor] * weight;
        weightTotal += weight;
      }
      return weightTotal ? total / weightTotal : 0;
    };
    const offsets = crossSections.map((width) => width.offset);
    const rawStrokeWidths = crossSections.map((width) => width.width);
    const strokeWidths = rawStrokeWidths.map((width, index) =>
      Math.max(12, Math.min(PEN_SIZE, smoothValues(rawStrokeWidths, index))),
    );
    const centeredPoints = points.map((point, index) => {
      const offset = smoothValues(offsets, index);
      return {
        x: point.x + normals[index].x * offset,
        y: point.y + normals[index].y * offset,
      };
    });

    const cumulative = [0];
    for (let index = 1; index < centeredPoints.length; index++) {
      cumulative.push(
        cumulative[index - 1] +
          Math.hypot(
            centeredPoints[index].x - centeredPoints[index - 1].x,
            centeredPoints[index].y - centeredPoints[index - 1].y,
          ),
      );
    }
    return {
      points: centeredPoints,
      strokeWidths,
      cumulative,
      length: cumulative.at(-1) || 0,
    };
  });
}

export function alignHandwritingPathsToGlyph(
  strokeDefinitions,
  metricsList,
  glyphPixels,
  size,
) {
  if (strokeDefinitions.length !== metricsList.length) {
    throw new Error("Every handwriting stroke needs corresponding path metrics.");
  }
  return metricsList.map((metrics, index) => {
    const stroke = strokeDefinitions[index];
    if (stroke.preserveCenterline) return metrics;
    const centered = centerPathMetricsOnGlyph(
      [metrics],
      glyphPixels,
      size,
    )[0];
    if (!stroke.preserveEndLength) return centered;

    const blendDistance = Math.min(12, stroke.preserveEndLength / 4);
    const centeredPoints = metrics.points.map((point, pointIndex) => {
      const distanceFromEnd = metrics.length - metrics.cumulative[pointIndex];
      if (distanceFromEnd <= stroke.preserveEndLength) return point;
      if (distanceFromEnd >= stroke.preserveEndLength + blendDistance) {
        return centered.points[pointIndex];
      }

      const progress =
        (stroke.preserveEndLength + blendDistance - distanceFromEnd) /
        blendDistance;
      const blend = progress * progress * (3 - 2 * progress);
      return {
        x:
          centered.points[pointIndex].x * (1 - blend) +
          point.x * blend,
        y:
          centered.points[pointIndex].y * (1 - blend) +
          point.y * blend,
      };
    });
    const cumulative = [0];
    for (let pointIndex = 1; pointIndex < centeredPoints.length; pointIndex++) {
      cumulative.push(
        cumulative[pointIndex - 1] +
          Math.hypot(
            centeredPoints[pointIndex].x - centeredPoints[pointIndex - 1].x,
            centeredPoints[pointIndex].y - centeredPoints[pointIndex - 1].y,
          ),
      );
    }
    return {
      points: centeredPoints,
      strokeWidths: centered.strokeWidths,
      cumulative,
      length: cumulative.at(-1) || 0,
    };
  });
}

export function isPathInsideGlyph(metricsList, glyphPixels, size, radius = 4) {
  for (const metrics of metricsList) {
    for (const point of metrics.points) {
      const centerX = Math.round(point.x);
      const centerY = Math.round(point.y);
      let foundInk = false;
      for (let y = centerY - radius; y <= centerY + radius && !foundInk; y++) {
        for (let x = centerX - radius; x <= centerX + radius; x++) {
          if (x < 0 || y < 0 || x >= size || y >= size) continue;
          if (Math.hypot(x - centerX, y - centerY) > radius) continue;
          if (glyphPixels[(y * size + x) * 4 + 3] > 16) {
            foundInk = true;
            break;
          }
        }
      }
      if (!foundInk) return false;
    }
  }
  return metricsList.length > 0;
}
