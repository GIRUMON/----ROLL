
import { FIELD } from './data.js';

const EPSILON = 1e-7;
function cross([ax, ay], [bx, by], [cx, cy]) {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}
export const normalizeAngle = (angle) => ((angle % 360) + 360) % 360;

export function corners({ item, x, y, angle }) {
  const radians = angle * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const w = item.width / 2;
  const h = item.height / 2;
  return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([u, v]) => [x + u * cos - v * sin, y + u * sin + v * cos]);
}

function contained(vertices) {
  return vertices.every((point) => FIELD.polygon.every((start, i) =>
    cross(start, FIELD.polygon[(i + 1) % FIELD.polygon.length], point) >= -EPSILON));
}

function overlaps(a, b) {
  return [a, b].every((polygon) => [0, 1].every((edge) => {
    const [x0, y0] = polygon[edge];
    const [x1, y1] = polygon[edge + 1];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const length = Math.hypot(dx, dy);
    const project = (points) => points.map(([x, y]) => (-dy * x + dx * y) / length);
    const left = project(a);
    const right = project(b);
    return Math.min(Math.max(...left), Math.max(...right)) - Math.max(Math.min(...left), Math.min(...right)) > EPSILON;
  }));
}

export function canPlace(piece, placements) {
  if (![piece.x, piece.y, piece.angle, piece.item.width, piece.item.height].every(Number.isFinite) ||
      piece.item.width <= 0 || piece.item.height <= 0) return false;
  const vertices = corners(piece);
  return contained(vertices) && placements.every((other) =>
    other.item.id === piece.item.id || !overlaps(vertices, corners(other)));
}

export function findPlacement(item, placements) {
  for (const angle of [0, 90]) {
    const width = angle === 0 ? item.width : item.height;
    const height = angle === 0 ? item.height : item.width;
    for (let y = height / 2 + 12; y + height / 2 <= FIELD.height; y += 8) {
      for (let x = width / 2 + 13; x + width / 2 <= FIELD.width; x += 8) {
        const piece = { item, angle, x, y, targetId: '' };
        if (canPlace(piece, placements)) return piece;
      }
    }
  }
  return null;
}