import type { ArrowDirection, GameConfig, SampleCell, SampleResult } from '../types';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const clampChannel = (value: number) => clamp(value, 0, 255);

const directions: ArrowDirection[] = ['up', 'right', 'down', 'left'];

const rgbToHex = (red: number, green: number, blue: number) =>
  `#${[red, green, blue]
    .map((channel) => clampChannel(channel).toString(16).padStart(2, '0'))
    .join('')}`;

const loadImage = (file: File): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onerror = () => reject(new Error('無法讀取圖片。'));
    reader.onload = () => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('圖片載入失敗。'));
      image.src = String(reader.result);
    };

    reader.readAsDataURL(file);
  });

const getGridSize = (width: number, height: number, config: GameConfig) => {
  const aspect = width / height;
  const longSide = clamp(config.maxLongSide, 6, 64);

  if (aspect >= 1) {
    return {
      cols: longSide,
      rows: Math.max(2, Math.round(longSide / aspect)),
    };
  }

  return {
    cols: Math.max(2, Math.round(longSide * aspect)),
    rows: longSide,
  };
};

const isVisiblePixel = (
  red: number,
  green: number,
  blue: number,
  alpha: number,
  alphaThreshold: number,
  backgroundTolerance: number,
  hasTransparency: boolean,
) => {
  if (alpha <= alphaThreshold) {
    return false;
  }

  if (!hasTransparency) {
    return true;
  }

  // Keep the same behavior as canvas reference: ignore near-white background pixels.
  const isNearWhite =
    red >= 255 - backgroundTolerance &&
    green >= 255 - backgroundTolerance &&
    blue >= 255 - backgroundTolerance;

  return !isNearWhite;
};

const getKey = (row: number, col: number) => `${row}:${col}`;

const hasBlockerInDirection = (
  occupied: Set<string>,
  row: number,
  col: number,
  direction: ArrowDirection,
  width: number,
  height: number,
) => {
  let nextRow = row;
  let nextCol = col;

  while (true) {
    if (direction === 'up') {
      nextRow -= 1;
    } else if (direction === 'down') {
      nextRow += 1;
    } else if (direction === 'left') {
      nextCol -= 1;
    } else {
      nextCol += 1;
    }

    if (nextRow < 0 || nextRow >= height || nextCol < 0 || nextCol >= width) {
      return false;
    }

    if (occupied.has(getKey(nextRow, nextCol))) {
      return true;
    }
  }
};

const assignSolvableDirections = (cells: SampleCell[], width: number, height: number) => {
  const playable = cells.filter((cell) => cell.isPlayable);
  const occupied = new Set(playable.map((cell) => getKey(cell.row, cell.col)));
  const directionMap = new Map<string, ArrowDirection>();

  while (occupied.size > 0) {
    const candidates = playable
      .filter((cell) => occupied.has(getKey(cell.row, cell.col)))
      .map((cell) => {
        const openDirections = directions.filter(
          (direction) => !hasBlockerInDirection(occupied, cell.row, cell.col, direction, width, height),
        );

        return {
          id: cell.id,
          row: cell.row,
          col: cell.col,
          openDirections,
        };
      })
      .filter((candidate) => candidate.openDirections.length > 0);

    if (candidates.length === 0) {
      break;
    }

    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    const pickedDirection = picked.openDirections[Math.floor(Math.random() * picked.openDirections.length)];
    directionMap.set(picked.id, pickedDirection);
    occupied.delete(getKey(picked.row, picked.col));
  }

  return cells.map((cell) => {
    if (!cell.isPlayable) {
      return cell;
    }

    return {
      ...cell,
      direction: directionMap.get(cell.id) ?? cell.direction,
    };
  });
};

export const sampleImageWithCanvas = async (file: File, config: GameConfig): Promise<SampleResult> => {
  const image = await loadImage(file);
  const { cols, rows } = getGridSize(image.width, image.height, config);

  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;

  const context = canvas.getContext('2d', { willReadFrequently: true });

  if (!context) {
    throw new Error('無法建立 Canvas 內容。');
  }

  context.clearRect(0, 0, cols, rows);
  context.drawImage(image, 0, 0, cols, rows);

  const imageData = context.getImageData(0, 0, cols, rows).data;
  let cells: SampleCell[] = [];
  let hasTransparency = false;

  for (let i = 3; i < imageData.length; i += 4) {
    if ((imageData[i] ?? 255) < 245) {
      hasTransparency = true;
      break;
    }
  }

  let playableCount = 0;
  let centroidRow = 0;
  let centroidCol = 0;

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const i = (row * cols + col) * 4;
      const red = imageData[i] ?? 255;
      const green = imageData[i + 1] ?? 255;
      const blue = imageData[i + 2] ?? 255;
      const alpha = imageData[i + 3] ?? 255;
      const brightness = Math.round((red * 299 + green * 587 + blue * 114) / 1000);

      const isPlayable = isVisiblePixel(
        red,
        green,
        blue,
        alpha,
        clamp(config.alphaThreshold, 0, 255),
        clamp(config.backgroundTolerance, 0, 80),
        hasTransparency,
      );

      if (isPlayable) {
        playableCount += 1;
        centroidRow += row;
        centroidCol += col;
      }

      cells.push({
        id: `${col}-${row}`,
        row,
        col,
        color: rgbToHex(red, green, blue),
        rgb: [red, green, blue],
        brightness,
        isRevealed: false,
        isFlying: false,
        isPlayable,
        direction: directions[Math.floor(Math.random() * directions.length)],
        tier: brightness > 190 ? 0 : brightness > 110 ? 1 : 2,
        importance: isPlayable ? 1 : 0,
      });
    }
  }

  cells = assignSolvableDirections(cells, cols, rows);

  const centroid = playableCount > 0
    ? { x: centroidCol / playableCount, y: centroidRow / playableCount }
    : { x: cols / 2, y: rows / 2 };

  return {
    width: cols,
    height: rows,
    sourceWidth: image.width,
    sourceHeight: image.height,
    cells,
    playableCount,
    detectedBounds: {
      left: 0,
      top: 0,
      width: cols,
      height: rows,
    },
    detailScore: 0.5,
    centroid,
  };
};
