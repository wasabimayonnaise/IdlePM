// Idle PM - does a card name fit each mini card (62px short phone, 70px phone, 78px desktop)? 17.0 step 7.
// The mini's name wraps between words, after a word's own hyphens, and inside a word only where that word cannot fit a
// line by itself (its soft hyphens, src/feedback.js nameBreaks / fitNameBreaks), at one size: names never shrink.
// This models that wrapping with widths measured in Firefox (tests/name-widths.json, written by the browser flow
// name-widths, which also checks this model against the lines Firefox draws). Used by tests/tests.js (Node) and the flow.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.namefit = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SHY = '\u00AD', EPS = 0.01, FIT = 0.25;

  // A name as the mini draws it: words, each in parts after its own hyphens ("Same-", "Hub"), each part with its
  // hyphenation points (syllables) from nameBreaks.
  function words(name, F) {
    return F.nameBreaks(name).split(' ').map(function (w) {
      return w.split(/(?<=-)/).map(function (part) { return part.split(SHY); });
    });
  }
  // Every string whose width the model may need: each part whole, a space, and every run of a part's syllables (with
  // the hyphen drawn at a break).
  function strings(names, F) {
    const out = [' '];
    const add = function (s) { if (out.indexOf(s) < 0) out.push(s); };
    names.forEach(function (n) {
      words(n, F).forEach(function (w) {
        w.forEach(function (syl) {
          add(syl.join(''));
          if (syl.length < 2) return;
          for (let i = 0; i < syl.length; i++) for (let j = i + 1; j <= syl.length; j++) add(syl.slice(i, j).join('') + (j < syl.length ? '-' : ''));
        });
      });
    });
    return out;
  }
  // { lines, cut, missing }: the lines the name takes on a line `width` px wide (cut: a piece wider than a line).
  function layout(name, F, data, width) {
    const W = width || data.nameWidth, missing = [];
    const wd = function (s) { const v = data.widths[s]; if (v === undefined) { missing.push(s); return 0; } return v; };
    let lines = 1, lineW = 0, empty = true, cut = false;
    const newLine = function () { lines++; lineW = 0; empty = true; };
    words(name, F).forEach(function (w) {
      w.forEach(function (syl, p) {
        const sp = p === 0 && !empty ? wd(' ') : 0, whole = syl.join('');
        // A part that fits a line by itself moves whole (16.1; within ui.js fitNames' 0.25px); so does one without points.
        if (syl.length < 2 || wd(whole) <= W + FIT) {
          if (!empty && lineW + sp + wd(whole) > W + EPS) newLine();
          lineW += (empty ? 0 : sp) + wd(whole); empty = false;
          if (wd(whole) > W + FIT) cut = true;
          return;
        }
        // Too long for a line: it breaks at its points, filling each line as far as it goes.
        let i = 0, first = true;
        while (i < syl.length) {
          const room = W - lineW - (empty ? 0 : (first ? sp : 0));
          let j = 0;
          for (let k = syl.length; k > i; k--) { if (wd(syl.slice(i, k).join('') + (k < syl.length ? '-' : '')) <= room + EPS) { j = k; break; } }
          if (!j) {
            if (!empty) { newLine(); continue; }
            cut = true; j = i + 1; // even one syllable is too wide: it is cut
          }
          lineW += (empty ? 0 : (first ? sp : 0)) + wd(syl.slice(i, j).join('') + (j < syl.length ? '-' : ''));
          empty = false; first = false; i = j;
          if (i < syl.length) newLine();
        }
      });
    });
    return { lines: lines, cut: cut, missing: missing };
  }
  // The name's room under a top line `top` px tall: lines that fit, a name cut only when more than half a line is hidden
  // (as the browser flow mini-labels counts it; the mini also never shows more than 4 lines).
  function fits(lines, top, data) {
    const room = data.contentHeight - top - data.gap;
    // A name may reach into its line's leading below the room (about 1px), never further: the mini cuts it there.
    return lines <= data.maxLines && lines * data.lineHeight - room <= 1 + EPS;
  }
  return { words: words, strings: strings, layout: layout, fits: fits };
});
