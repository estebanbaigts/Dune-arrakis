/**
 * A browser without a screen that has the mouse captured puts its arrow back in
 * the middle, sees it move, puts it back again: tens of thousands of times per
 * second, on an empty page too, and each key waits behind them for seconds.
 * Here the capture is only said to have happened. `play_test` keeps the real one.
 */
export const still = (context) =>
  context.addInitScript(() => {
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
  });
