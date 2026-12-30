import { useEffect, useState, type RefObject } from 'react';
import type { Experience } from '../experience/core/Experience';

/** The parts of a picture, in the order they are drawn. */
const PARTS: Record<string, string> = { shadows: 'ombres', scene: 'décor', steady: 'netteté', air: 'poussière', finish: 'image finale' };

/** ?stats: what this machine really does, to be read on real hardware. */
export function Stats({ world }: { world: RefObject<Experience | null> }) {
  const [text, setText] = useState('');
  useEffect(() => {
    let frames = 0;
    let since = performance.now();
    const id = window.setInterval(() => {
      const d = world.current?.diagnostics;
      if (!d) return;
      const now = performance.now();
      const fps = ((d.frames - frames) * 1000) / (now - since);
      frames = d.frames;
      since = now;
      setText(
        `${fps.toFixed(0)} images/s${d.rhythm > 20 ? ` (tenues à ${Math.round(1000 / d.rhythm)} par l'appareil)` : ''}\n` +
          `${d.resolution.join(' x ')} px, affinés ${Math.round(d.scale * 100)}% par ${Math.round(d.scale * 100)}%\n` +
          `carte graphique ${d.gpuMs > 0 ? `${d.gpuMs.toFixed(1)} ms` : 'muette'}, processeur ${d.cpuMs.toFixed(1)} ms par image\n` +
          `${Object.entries(d.parts).map(([part, ms]) => `${PARTS[part] ?? part} ${ms.toFixed(1)}`).join(' · ')}\n` +
          `${(d.triangles / 1e6).toFixed(2)} M triangles, ${d.drawCalls} draw calls\n${d.gpu}`,
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [world]);
  return <pre className="stats">{text}</pre>;
}
