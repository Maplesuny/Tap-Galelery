import { useEffect, useState } from 'react';
import type { SampleResult } from './types';

type WinRevealCanvasProps = {
  previewUrl: string;
  sample: SampleResult;
};

export function WinRevealCanvas({ previewUrl, sample }: WinRevealCanvasProps) {
  const [imageReady, setImageReady] = useState(false);
  const [animationSeed, setAnimationSeed] = useState(0);

  useEffect(() => {
    setAnimationSeed((seed) => seed + 1);
    setImageReady(false);
  }, [sample, previewUrl]);

  return (
    <div className="win-reveal-frame">
      <img
        key={`${previewUrl}-${animationSeed}-${sample.playableCount}`}
        className={['win-reveal-image', imageReady ? 'is-ready' : ''].join(' ').trim()}
        src={previewUrl}
        alt="Completed puzzle artwork"
        onLoad={() => setImageReady(true)}
      />
    </div>
  );
}