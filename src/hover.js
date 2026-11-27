// Idle PM - Crew Check-In replacement pickup. Pure decision logic: no DOM, no game-state changes.
//
// When Crew Check-In is autoclicking a hovered job and that job leaves the spot under a still pointer
// (it finishes Construction, moves, or disappears), the UI arms a pickup. After PICKUP_DELAY_MS it asks
// what is now under the pointer's last position and binds to it only if it is a different, ACTIVE
// Construction job that can take a Follow Up. Nothing else ever arms a pickup (pause/resume, dialogs,
// the report's Start, page load), and any pointer movement cancels the wait.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.hover = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PICKUP_DELAY_MS = 500;

  // candidate: what sits under the pointer after the wait, or null.
  //   { jobId, stage, active (its enabled Follow Up target is the element under the pointer), available, autoHz }
  function canPickUp(candidate, boundJobId) {
    return !!candidate && candidate.jobId !== boundJobId && candidate.stage === 'construction' &&
      candidate.active === true && candidate.available === true && candidate.autoHz > 0;
  }

  function createPickup(delayMs) {
    const delay = delayMs === undefined ? PICKUP_DELAY_MS : delayMs;
    let pending = null; // { boundJobId, dueAt, x, y }
    return {
      // Only the replacement case calls this: the bound job left the spot under a pointer that has not moved.
      arm: function (now, boundJobId, x, y) { pending = { boundJobId: boundJobId, dueAt: now + delay, x: x, y: y }; },
      cancel: function () { pending = null; },
      isPending: function () { return pending !== null; },
      position: function () { return pending ? [pending.x, pending.y] : null; },
      // Any real movement cancels the wait; normal hover handling then decides.
      pointerMoved: function (x, y) { if (pending && (x !== pending.x || y !== pending.y)) pending = null; },
      // Called on each tick. getCandidate is only called once the wait is over.
      // Returns { state: 'idle' } (nothing armed), { state: 'waiting' }, { state: 'stop' } or { state: 'pickup', jobId }.
      poll: function (now, getCandidate) {
        if (!pending) return { state: 'idle' };
        if (now < pending.dueAt) return { state: 'waiting' };
        const bound = pending.boundJobId;
        pending = null; // one decision per arm
        const c = getCandidate();
        return canPickUp(c, bound) ? { state: 'pickup', jobId: c.jobId } : { state: 'stop' };
      }
    };
  }

  return { PICKUP_DELAY_MS: PICKUP_DELAY_MS, canPickUp: canPickUp, createPickup: createPickup };
});
