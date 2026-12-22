import { useEffect, useState, type RefObject } from 'react';
import type { Experience } from '../experience/core/Experience';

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
          `${(d.triangles / 1e6).toFixed(2)} M triangles, ${d.drawCalls} draw calls\n${d.megabytes.toFixed(1)} MB of terrain\n${d.gpu}`,
      );
    }, 1000);
    return () => window.clearInterval(id);
  }, [world]);
  return <pre className="stats">{text}</pre>;
}
