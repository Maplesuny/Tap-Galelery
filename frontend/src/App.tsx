import { ChangeEvent, MouseEvent, PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { WinRevealCanvas } from './WinRevealCanvas';
import { drawSampleBoard, getBoardMetrics, getCellIdFromCanvasPoint } from './lib/boardCanvas';
import { sampleImageWithCanvas } from './lib/p5CanvasSampler';
import type { GameConfig, GameplayState, SampleCell, SampleResult } from './types';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

type Screen = 'upload' | 'game';
const fixedGridScale = 0.6;

const defaultConfig: GameConfig = {
  minLongSide: 28,
  maxLongSide: 40,
  cropPadding: 0.03,
  alphaThreshold: 10,
  fillThreshold: 0.12,
  backgroundTolerance: 30,
  importanceThreshold: 0.34,
};

const configEndpoint = 'http://localhost:3000/api/game/config';
const flyDurationMs = 340;

const formatElapsed = (milliseconds: number) => {
  const totalSeconds = Math.max(0, Math.round(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
};

const buildGameplayState = (sample: SampleResult, score: number): GameplayState => {
  const clearedCount = sample.cells.filter((cell) => cell.isPlayable && cell.isRevealed).length;
  return {
    score,
    clearedCount,
    totalCount: sample.playableCount,
    isComplete: sample.playableCount > 0 && clearedCount === sample.playableCount,
  };
};

const isBlockedInDirection = (cells: SampleCell[], target: SampleCell) => {
  const blockers = cells.filter((cell) => cell.isPlayable && !cell.isRevealed && !cell.isFlying && cell.id !== target.id);

  if (target.direction === 'up') {
    return blockers.some((cell) => cell.col === target.col && cell.row < target.row);
  }

  if (target.direction === 'down') {
    return blockers.some((cell) => cell.col === target.col && cell.row > target.row);
  }

  if (target.direction === 'left') {
    return blockers.some((cell) => cell.row === target.row && cell.col < target.col);
  }

  return blockers.some((cell) => cell.row === target.row && cell.col > target.col);
};

const tightenSampleBounds = (sample: SampleResult): SampleResult => {
  const playable = sample.cells.filter((cell) => cell.isPlayable);

  if (playable.length === 0) {
    return sample;
  }

  const minCol = Math.max(0, Math.min(...playable.map((cell) => cell.col)) - 1);
  const maxCol = Math.min(sample.width - 1, Math.max(...playable.map((cell) => cell.col)) + 1);
  const minRow = Math.max(0, Math.min(...playable.map((cell) => cell.row)) - 1);
  const maxRow = Math.min(sample.height - 1, Math.max(...playable.map((cell) => cell.row)) + 1);

  const width = maxCol - minCol + 1;
  const height = maxRow - minRow + 1;

  const nextCells = sample.cells
    .filter((cell) => cell.col >= minCol && cell.col <= maxCol && cell.row >= minRow && cell.row <= maxRow)
    .map((cell) => ({
      ...cell,
      col: cell.col - minCol,
      row: cell.row - minRow,
      id: `${cell.col - minCol}-${cell.row - minRow}`,
    }));

  return {
    ...sample,
    width,
    height,
    cells: nextCells,
    playableCount: nextCells.filter((cell) => cell.isPlayable).length,
    detectedBounds: {
      left: 0,
      top: 0,
      width,
      height,
    },
    centroid: {
      x: playable.reduce((sum, cell) => sum + (cell.col - minCol), 0) / playable.length,
      y: playable.reduce((sum, cell) => sum + (cell.row - minRow), 0) / playable.length,
    },
  };
};

function App() {
  const [config, setConfig] = useState<GameConfig>(defaultConfig);
  const [screen, setScreen] = useState<Screen>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sample, setSample] = useState<SampleResult | null>(null);
  const [gameplay, setGameplay] = useState<GameplayState | null>(null);
  const [isSampling, setIsSampling] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [gameStartedAt, setGameStartedAt] = useState<number | null>(null);
  const [completionMs, setCompletionMs] = useState<number | null>(null);
  const [showWinDialog, setShowWinDialog] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const arenaRef = useRef<HTMLElement | null>(null);
  const boardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationTimersRef = useRef<number[]>([]);
  const flyingCellsRef = useRef(new Map<string, number>());
  const [arenaSize, setArenaSize] = useState({ width: 360, height: 520 });
  const [hoveredCellId, setHoveredCellId] = useState<string | null>(null);

  useEffect(() => () => {
    animationTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    fetch(configEndpoint, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('設定 API 回應失敗');
        }

        return (await response.json()) as GameConfig;
      })
      .then((remoteConfig) => setConfig(remoteConfig))
      .catch(() => {
        setConfig(defaultConfig);
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!selectedFile) {
      return undefined;
    }

    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);

    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  const progress = useMemo(() => {
    if (!gameplay || gameplay.totalCount === 0) {
      return 0;
    }

    return gameplay.clearedCount / gameplay.totalCount;
  }, [gameplay]);

  useEffect(() => {
    if (!gameplay || !gameplay.isComplete || !sample || showWinDialog) {
      return;
    }

    const startedAt = gameStartedAt ?? Date.now();
    setCompletionMs(Date.now() - startedAt);
    setShowWinDialog(true);
  }, [gameStartedAt, gameplay, sample, showWinDialog]);

  useEffect(() => {
    const element = arenaRef.current;

    if (!element || typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    const observer = new ResizeObserver(([entry]) => {
      setArenaSize({
        width: Math.round(entry.contentRect.width),
        height: Math.round(entry.contentRect.height),
      });
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, [screen]);

  const boardGap = useMemo(() => {
    if (!sample) {
      return 2;
    }

    return Math.max(sample.width, sample.height) >= 34 ? 1 : 2;
  }, [sample]);

  const tileSize = useMemo(() => {
    if (!sample) {
      return 24;
    }

    const horizontalPadding = 28;
    const verticalPadding = 76;
    const usableWidth = Math.max(140, arenaSize.width - horizontalPadding);
    const usableHeight = Math.max(140, arenaSize.height - verticalPadding);
    const widthFit = (usableWidth - (sample.width - 1) * boardGap) / sample.width;
    const heightFit = (usableHeight - (sample.height - 1) * boardGap) / sample.height;
    const fitSize = Math.floor(Math.min(widthFit, heightFit));

    return clamp(fitSize, 12, 44);
  }, [arenaSize.height, arenaSize.width, boardGap, sample]);

  const boardMetrics = useMemo(() => {
    if (!sample) {
      return null;
    }

    return getBoardMetrics(sample.width, sample.height, tileSize, boardGap);
  }, [boardGap, sample, tileSize]);

  const cellMap = useMemo(() => new Map(sample?.cells.map((cell) => [cell.id, cell]) ?? []), [sample]);

  const resolveCanvasCellId = (event: MouseEvent<HTMLCanvasElement>) => {
    if (!sample || !boardMetrics) {
      return null;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const scaleX = boardMetrics.width / rect.width;
    const scaleY = boardMetrics.height / rect.height;
    const x = (event.clientX - rect.left) * scaleX;
    const y = (event.clientY - rect.top) * scaleY;

    return getCellIdFromCanvasPoint(sample, tileSize, boardGap, x, y);
  };

  const resolveCanvasCellIdFromPointer = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!sample || !boardMetrics) {
      return null;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const scaleX = boardMetrics.width / rect.width;
    const scaleY = boardMetrics.height / rect.height;
    const x = (event.clientX - rect.left) * scaleX;
    const y = (event.clientY - rect.top) * scaleY;

    return getCellIdFromCanvasPoint(sample, tileSize, boardGap, x, y);
  };

  const isCellInteractable = (cellId: string | null) => {
    if (!cellId || !sample || !gameplay || gameplay.isComplete) {
      return false;
    }

    const cell = cellMap.get(cellId);

    if (!cell || !cell.isPlayable || cell.isRevealed || cell.isFlying) {
      return false;
    }

    return !isBlockedInDirection(sample.cells, cell);
  };

  useEffect(() => {
    const canvas = boardCanvasRef.current;

    if (!canvas || !sample) {
      return undefined;
    }

    let animationFrameId = 0;
    let isDisposed = false;

    const render = (now: number) => {
      if (isDisposed) {
        return;
      }

      drawSampleBoard(canvas, sample, {
        tileSize,
        gap: boardGap,
        hoveredCellId,
        flyingCells: flyingCellsRef.current,
        now,
        flyDurationMs,
      });

      if (sample.cells.some((cell) => cell.isFlying)) {
        animationFrameId = window.requestAnimationFrame(render);
      }
    };

    render(performance.now());

    return () => {
      isDisposed = true;
      window.cancelAnimationFrame(animationFrameId);
    };
  }, [boardGap, hoveredCellId, sample, tileSize]);

  const runSampling = async (file: File, nextScreen: Screen = 'game') => {
    setIsSampling(true);
    setErrorMessage(null);
    setShowWinDialog(false);
    setCompletionMs(null);
    setHoveredCellId(null);
    flyingCellsRef.current.clear();
    animationTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    animationTimersRef.current = [];

    try {
      const isSmallViewport = window.innerWidth <= 430 || window.innerHeight <= 720;
      const baseLongSide = isSmallViewport ? 26 : 30;
      const longSide = clamp(Math.round(baseLongSide * fixedGridScale), 8, 40);
      const tunedConfig: GameConfig = {
        ...config,
        minLongSide: longSide,
        maxLongSide: longSide,
        fillThreshold: config.fillThreshold,
        importanceThreshold: config.importanceThreshold,
      };

      const rawResult = await sampleImageWithCanvas(file, tunedConfig);
      const result = tightenSampleBounds(rawResult);
      setSample(result);
      setGameplay(buildGameplayState(result, 0));
      setGameStartedAt(Date.now());
      setScreen(nextScreen);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '採樣失敗。');
    } finally {
      setIsSampling(false);
    }
  };

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    setSelectedFile(file);
    await runSampling(file, 'game');
  };

  const handleResample = async () => {
    if (!selectedFile) {
      return;
    }

    await runSampling(selectedFile, 'game');
  };

  const handleOpenPicker = () => {
    fileInputRef.current?.click();
  };

  const handleResetToUpload = () => {
    setScreen('upload');
    setErrorMessage(null);
    setShowWinDialog(false);
    setHoveredCellId(null);
    flyingCellsRef.current.clear();
  };

  const handleCloseWinDialog = () => {
    setShowWinDialog(false);
    setScreen('upload');
    setSample(null);
    setGameplay(null);
    setSelectedFile(null);
    setPreviewUrl(null);
    setGameStartedAt(null);
    setCompletionMs(null);
    setHoveredCellId(null);
    flyingCellsRef.current.clear();
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleCellClick = (cellId: string) => {
    if (!sample || !gameplay || gameplay.isComplete) {
      return;
    }

    const targetCell = sample.cells.find((cell) => cell.id === cellId && cell.isPlayable);

    if (!targetCell || targetCell.isRevealed || targetCell.isFlying) {
      return;
    }

    if (isBlockedInDirection(sample.cells, targetCell)) {
      return;
    }

    const flyingSample: SampleResult = {
      ...sample,
      cells: sample.cells.map((cell) => (cell.id === cellId ? { ...cell, isFlying: true } : cell)),
    };

    flyingCellsRef.current.set(cellId, performance.now());
    setSample(flyingSample);

    const timerId = window.setTimeout(() => {
      setSample((currentSample) => {
        if (!currentSample) {
          return currentSample;
        }

        const nextCells = currentSample.cells.map((cell) => {
          if (cell.id !== cellId) {
            return cell;
          }

          return {
            ...cell,
            isFlying: false,
            isRevealed: true,
          };
        });

        const nextSample: SampleResult = {
          ...currentSample,
          cells: nextCells,
        };

        setGameplay((currentGameplay) => buildGameplayState(nextSample, (currentGameplay?.score ?? 0) + 1));
        flyingCellsRef.current.delete(cellId);
        return nextSample;
      });
    }, flyDurationMs);

    animationTimersRef.current.push(timerId);
  };

  if (screen === 'upload') {
    return (
      <main className="upload-screen">
        <section className="upload-card-shell">
          <p className="upload-kicker">Tap Gallery Web</p>
          <h1>先上傳圖片，再直接開始玩</h1>
          <p className="upload-lead">上傳圖片後會自動生成箭頭方塊，並切換到遊戲畫面。</p>
          <button type="button" className="upload-cta" onClick={handleOpenPicker} disabled={isSampling}>
            {isSampling ? '分析圖片中...' : '選擇圖片開始'}
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" onChange={handleUpload} className="hidden-input" />
          {previewUrl ? (
            <div className="upload-preview-wrap">
              <img className="upload-preview-image" src={previewUrl} alt="預覽圖" />
            </div>
          ) : null}
          {errorMessage ? <p className="error-text">{errorMessage}</p> : null}
        </section>
      </main>
    );
  }

  return (
    <main className="game-screen">
      <section className="game-shell">
        <header className="game-topbar">
          <button type="button" className="icon-badge" onClick={handleResetToUpload}>
            ↩
          </button>
          <div className="life-group">❤ ❤ ❤</div>
          <div className="coin-badge">1003</div>
        </header>

        <div className="combo-strip">
          <strong>Combo Bonus</strong>
          <div className="progress-track">
            <div style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        </div>

        <section className="game-arena" ref={arenaRef}>
          <div className="mini-panel top-left">網格 60%</div>
          <div className="mini-panel top-right">{gameplay ? `${gameplay.clearedCount}/${gameplay.totalCount}` : '0/0'}</div>
          {sample ? (
            <div className="board-canvas-shell" style={boardMetrics ? { width: `${boardMetrics.width}px`, height: `${boardMetrics.height}px` } : undefined}>
              <canvas
                ref={boardCanvasRef}
                className="board-canvas"
                width={boardMetrics?.width ?? 0}
                height={boardMetrics?.height ?? 0}
                onPointerDown={(event) => {
                  const cellId = resolveCanvasCellIdFromPointer(event);

                  if (cellId && isCellInteractable(cellId)) {
                    handleCellClick(cellId);
                  }
                }}
                onMouseMove={(event) => {
                  const cellId = resolveCanvasCellId(event);
                  setHoveredCellId(isCellInteractable(cellId) ? cellId : null);
                }}
                onMouseLeave={() => setHoveredCellId(null)}
                style={{ cursor: hoveredCellId ? 'pointer' : 'default' }}
                aria-label="遊戲盤面"
              />
            </div>
          ) : (
            <div className="empty-game">沒有可玩的拼圖，請重新上傳。</div>
          )}
        </section>

        <footer className="game-footer">
          <button type="button" className="tool-button active">
            提示
          </button>
          <button type="button" className="tool-button" onClick={handleResample} disabled={!selectedFile || isSampling}>
            {isSampling ? '分析中' : '重抽'}
          </button>
          <button type="button" className="tool-button" onClick={handleOpenPicker}>
            換圖
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" onChange={handleUpload} className="hidden-input" />
        </footer>
      </section>
      {errorMessage ? <p className="error-text">{errorMessage}</p> : null}

      {showWinDialog && sample && gameplay ? (
        <div className="win-overlay" role="dialog" aria-modal="true" aria-labelledby="win-title">
          <section className="win-card">
            <div className="win-confetti" aria-hidden="true">
              {Array.from({ length: 18 }).map((_, index) => (
                <span key={index} style={{ ['--i' as string]: `${index}` }} />
              ))}
            </div>
            <h2 id="win-title">CONGRATULATIONS!</h2>
            <p>You cleared the puzzle.</p>
            {previewUrl ? (
              <div className="win-thumb-shell">
                <WinRevealCanvas previewUrl={previewUrl} sample={sample} />
              </div>
            ) : null}
            <div className="win-stats">
              <div>
                <span>Time</span>
                <strong>{formatElapsed(completionMs ?? 0)}</strong>
              </div>
              <div>
                <span>Grid Count</span>
                <strong>{gameplay.totalCount}</strong>
              </div>
            </div>
            <button type="button" className="win-close" onClick={handleCloseWinDialog}>
              Close
            </button>
          </section>
        </div>
      ) : null}
    </main>
  );
}

export default App;
