/**
 * A browser without a screen that has the mouse captured puts its arrow back in
 * the middle, sees it move, puts it back again: tens of thousands of times per
 * second, on an empty page too, and each key waits behind them for seconds.
 * Here the capture is only said to have happened. `play_test` keeps the real one.
 *
 * `peace`: the pilots of the game are there, but attack nobody by themselves:
 * whoever stands about for minutes to try something else would be shot. What
 * they do when nobody holds them back is in `pilots_test`.
 */
export const still = (context, peace = true) =>
  context.addInitScript((peace) => {
    const hold = peace && setInterval(() => {
      const crew = window.__ARRAKIS__?.company?.crew;
      if (!crew) return;
      crew.prey = () => null;
      clearInterval(hold);
    }, 50);
    let who = null;
    const tell = () => setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')));
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => who });
    Element.prototype.requestPointerLock = function () {
      who = this;
      tell();
      return Promise.resolve();
    };
    document.exitPointerLock = () => {
      if (who) tell();
      who = null;
    };
    addEventListener('keydown', (e) => e.key === 'Escape' && document.exitPointerLock()); // as a browser does
  }, peace);
