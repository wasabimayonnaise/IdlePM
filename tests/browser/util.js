// Small helpers shared by the drivers and flows.
'use strict';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Wrap an expression (sync or async) so its value comes back as a JSON string through either protocol.
function wrapExpr(expr) {
  return '(async () => { const __v = await (' + expr + '\n); return __v === undefined ? undefined : JSON.stringify(__v); })()';
}

// A function plus JSON arguments, as an expression to run in the page. The function must not use outside variables.
function fnExpr(fn, args) {
  return '(' + fn.toString() + ')(' + (args || []).map((a) => JSON.stringify(a)).join(', ') + ')';
}

// First differing path between two JSON-like values (for readable failures).
function firstDiff(a, b, at) {
  at = at || '$';
  if (a === b) return null;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return at + ': ' + JSON.stringify(a)?.slice(0, 80) + ' vs ' + JSON.stringify(b)?.slice(0, 80);
  if (Array.isArray(a) !== Array.isArray(b)) return at + ': array vs object';
  const keys = new Set(Object.keys(a).concat(Object.keys(b)));
  for (const k of keys) { const d = firstDiff(a[k], b[k], at + '.' + k); if (d) return d; }
  return null;
}

module.exports = { sleep, wrapExpr, fnExpr, firstDiff };
