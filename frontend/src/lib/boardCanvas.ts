import type { ArrowDirection, SampleResult } from '../types';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const getTileFill = ([red, green, blue]: [number, number, number]) => `rgba(${red}, ${green}, ${blue}, 0.74)`;

const getArrowFill = ([red, green, blue]: [number, number, number]) => {
  const average = (red + green + blue) / 3;
  const saturationBoost = 1.35;
  const boostedRed = clamp(Math.round(average + (red - average) * saturationBoost), 0, 255);
  const boostedGreen = clamp(Math.round(average + (green - average) * saturationBoost), 0, 255);
  const boostedBlue = clamp(Math.round(average + (blue - average) * saturationBoost), 0, 255);
  const luminance = (boostedRed * 299 + boostedGreen * 587 + boostedBlue * 114) / 1000;
  const shade = luminance > 150 ? 0.72 : 1.08;

  return `rgba(${clamp(Math.round(boostedRed * shade), 0, 255)}, ${clamp(Math.round(boostedGreen * shade), 0, 255)}, ${clamp(Math.round(boostedBlue * shade), 0, 255)}, 0.9)`;
};

const getDotFill = ([red, green, blue]: [number, number, number]) =>
  `rgba(${clamp(Math.round(red * 0.82), 0, 255)}, ${clamp(Math.round(green * 0.82), 0, 255)}, ${clamp(Math.round(blue * 0.82), 0, 255)}, 0.98)`;

const getDirectionAngle = (direction: ArrowDirection) => {
  if (direction === 'right') {
    return Math.PI / 2;
  }

  if (direction === 'down') {
    return Math.PI;
  }

  if (direction === 'left') {
    return (Math.PI * 3) / 2;
  }

  return 0;
};

const roundedRect = (context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) => {
  const corner = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + corner, y);
  context.arcTo(x + width, y, x + width, y + height, corner);
  context.arcTo(x + width, y + height, x, y + height, corner);
  context.arcTo(x, y + height, x, y, corner);
  context.arcTo(x, y, x + width, y, corner);
  context.closePath();
};

const drawPlayableTile = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rgb: [number, number, number],
  direction: ArrowDirection,
  isHovered: boolean,
  alpha: number,
) => {
  const inset = 0.6;
  const drawX = x + inset;
  const drawY = y + inset;
  const drawSize = size - inset * 2;
  const radius = Math.max(2, Math.min(5, drawSize * 0.2));
  const centerX = x + size / 2;
  const centerY = y + size / 2;
  const discRadius = drawSize * 0.28;
  const highlightAlpha = isHovered ? 0.24 : 0.16;

  context.save();
  context.globalAlpha = alpha;

  roundedRect(context, drawX, drawY, drawSize, drawSize, radius);
  context.fillStyle = getTileFill(rgb);
  context.fill();

  const highlight = context.createLinearGradient(drawX, drawY, drawX, drawY + drawSize);
  highlight.addColorStop(0, `rgba(255,255,255,${highlightAlpha})`);
  highlight.addColorStop(0.38, 'rgba(255,255,255,0.05)');
  highlight.addColorStop(1, 'rgba(255,255,255,0)');
  roundedRect(context, drawX, drawY, drawSize, drawSize, radius);
  context.fillStyle = highlight;
  context.fill();

  roundedRect(context, drawX, drawY, drawSize, drawSize, radius);
  context.strokeStyle = 'rgba(255,255,255,0.72)';
  context.lineWidth = 0.9;
  context.stroke();

  context.beginPath();
  context.arc(centerX, centerY, discRadius, 0, Math.PI * 2);
  context.fillStyle = getArrowFill(rgb);
  context.fill();

  context.beginPath();
  context.arc(centerX, centerY, discRadius, 0, Math.PI * 2);
  context.strokeStyle = 'rgba(255,255,255,0.12)';
  context.lineWidth = 0.8;
  context.stroke();

  context.translate(centerX, centerY);
  context.rotate(getDirectionAngle(direction));
  context.strokeStyle = 'rgba(255,255,255,0.95)';
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.lineWidth = Math.max(1.25, drawSize * 0.11);

  context.beginPath();
  context.moveTo(0, discRadius * 0.44);
  context.lineTo(0, -discRadius * 0.34);
  context.moveTo(0, -discRadius * 0.42);
  context.lineTo(-discRadius * 0.34, -discRadius * 0.08);
  context.moveTo(0, -discRadius * 0.42);
  context.lineTo(discRadius * 0.34, -discRadius * 0.08);
  context.stroke();

  context.restore();
};

const drawRevealedDot = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rgb: [number, number, number],
  alpha: number,
) => {
  context.save();
  context.globalAlpha = alpha;
  context.beginPath();
  context.arc(x + size / 2, y + size / 2, size * 0.16, 0, Math.PI * 2);
  context.fillStyle = getDotFill(rgb);
  context.fill();
  context.restore();
};

export const getBoardMetrics = (width: number, height: number, tileSize: number, gap: number) => ({
  width: width * tileSize + Math.max(0, width - 1) * gap,
  height: height * tileSize + Math.max(0, height - 1) * gap,
});

export const getCellIdFromCanvasPoint = (
  sample: SampleResult,
  tileSize: number,
  gap: number,
  x: number,
  y: number,
) => {
  const stride = tileSize + gap;
  const col = Math.floor(x / stride);
  const row = Math.floor(y / stride);

  if (col < 0 || col >= sample.width || row < 0 || row >= sample.height) {
    return null;
  }

  const cell = sample.cells[row * sample.width + col];

  if (!cell || !cell.isPlayable) {
    return null;
  }

  return cell.id;
};

export const drawSampleBoard = (
  canvas: HTMLCanvasElement,
  sample: SampleResult,
  options: {
    tileSize: number;
    gap: number;
    hoveredCellId: string | null;
    flyingCells: Map<string, number>;
    now: number;
    flyDurationMs: number;
  },
) => {
  const { tileSize, gap, hoveredCellId, flyingCells, now, flyDurationMs } = options;
  const { width, height } = getBoardMetrics(sample.width, sample.height, tileSize, gap);
  const dpr = Math.max(1, window.devicePixelRatio || 1);

  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  }

  const context = canvas.getContext('2d');

  if (!context) {
    return;
  }

  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, width, height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';

  const stride = tileSize + gap;

  sample.cells.forEach((cell) => {
    if (!cell.isPlayable) {
      return;
    }

    const startX = cell.col * stride;
    const startY = cell.row * stride;
    const isHovered = hoveredCellId === cell.id && !cell.isRevealed && !cell.isFlying;
    const flyingStartedAt = flyingCells.get(cell.id);

    if (cell.isRevealed && !cell.isFlying && flyingStartedAt === undefined) {
      drawRevealedDot(context, startX, startY, tileSize, cell.rgb, 1);
      return;
    }

    let drawX = startX;
    let drawY = startY;
    let alpha = 1;

    if (flyingStartedAt !== undefined) {
      const progress = clamp((now - flyingStartedAt) / flyDurationMs, 0, 1);
      const distance = tileSize * 2.6 * progress;

      if (cell.direction === 'up') {
        drawY -= distance;
      } else if (cell.direction === 'down') {
        drawY += distance;
      } else if (cell.direction === 'left') {
        drawX -= distance;
      } else {
        drawX += distance;
      }

      alpha = progress > 0.68 ? 1 - (progress - 0.68) / 0.32 : 1;
    }

    drawPlayableTile(context, drawX, drawY, tileSize, cell.rgb, cell.direction, isHovered, alpha);
  });
};