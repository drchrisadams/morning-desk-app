  /* Original line drawings. They carry no data and take their colors from the theme. */
  /* The small divider: a sprig for the land palettes, a fan for the brand palette. Both are here; the palette shows one. */
  function sprig() { return h('span', { class: 'orn', 'aria-hidden': 'true' }, useSvg('sprig', 'i-sprig'), useSvg('fan', 'i-fan')); }
  function svgNode(tag, attrs) {
    var el = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    for (var i = 2; i < arguments.length; i++) el.appendChild(arguments[i]);
    return el;
  }
  /* A half sunburst: two thin arcs and a fan of rays, long and short by turns, drawn in the Rose Gold gradient. */
  function burstSvg(cls, id, w, hgt, cx, cy, arcs, r0, rLong, rShort, n) {
    var d = '';
    arcs.forEach(function (r) { d += 'M' + (cx - r) + ' ' + cy + 'a' + r + ' ' + r + ' 0 0 1 ' + (2 * r) + ' 0'; });
    for (var i = 1; i < n; i++) {
      var a = Math.PI * i / n, r1 = i % 2 ? rShort : rLong, c = Math.cos(a), s = Math.sin(a);
      d += 'M' + (cx + r0 * c).toFixed(1) + ' ' + (cy - r0 * s).toFixed(1) + 'L' + (cx + r1 * c).toFixed(1) + ' ' + (cy - r1 * s).toFixed(1);
    }
    return svgNode('svg', { class: cls, viewBox: '0 0 ' + w + ' ' + hgt, 'aria-hidden': 'true', focusable: 'false' },
      svgNode('defs', null, svgNode('linearGradient', { id: id, gradientUnits: 'userSpaceOnUse', x1: String(cx - rLong), y1: '0', x2: String(cx + rLong), y2: '0' },
        svgNode('stop', { class: 'ga', offset: '0' }), svgNode('stop', { class: 'gb', offset: '.5' }), svgNode('stop', { class: 'ga', offset: '1' }))),
      svgNode('path', { d: d, stroke: 'url(#' + id + ')' }));
  }
  var sceneShown = false;
  function sceneEl() {
    var hills = drawing('hills', '0 0 400 100', [
      ['r1', 'M0 73C60 62 125 61 200 67s140 11 200 1V100H0z'],
      ['r2', 'M0 84C70 75 150 88 230 82s120-11 170-5V100H0z'],
      ['r4', 'M0 96C80 89 160 98 240 93s110-5 160 0V100H0z']
    ]);
    hills.setAttribute('preserveAspectRatio', 'none');
    var burst = burstSvg('burst', 'md-gold', 240, 104, 120, 86, [13, 17], 23, 80, 56, 16);
    var svg = drawing('land', '0 0 400 100', [
      ['r1', 'M0 40C45 22 80 18 120 30s80 24 130 4 95-26 150-6V100H0z'],
      ['r2', 'M0 62C50 44 95 58 145 52s85-22 140-8 80 18 115 4V100H0z'],
      ['r3', 'M0 80C60 66 110 82 170 74s100-14 160-2 50 8 70 2V100H0z'],
      ['r4', 'M0 96C70 84 130 97 200 90s120-8 200 2V100H0z']
    ]);
    svg.setAttribute('preserveAspectRatio', 'none');
    var el = h('div', { class: 'scene' + (sceneShown ? '' : ' rise'), 'aria-hidden': 'true' }, h('span', { class: 'sun' }), svg, burst, hills);
    sceneShown = true;
    return el;
  }
  function contoursEl() {
    return [burstSvg('sunmark', 'md-gold-2', 240, 92, 120, 88, [13, 17], 23, 80, 56, 16), contoursOnly()];
  }
  function contoursOnly() {
    return drawing('contours', '0 0 320 124', [
      ['', 'M24 64c0-36 60-60 136-60s136 22 136 58-56 58-134 58S24 100 24 64z'],
      ['', 'M58 63c0-27 45-45 102-45s102 17 102 43-42 45-100 45S58 90 58 63z'],
      ['', 'M90 62c0-18 31-30 70-30s71 11 71 29-29 30-70 30-71-11-71-29z'],
      ['', 'M120 61c0-10 18-16 41-16s41 6 41 16-17 16-41 16-41-6-41-16z'],
      ['', 'M146 60c0-4 7-7 16-7s15 3 15 7-6 7-15 7-16-3-16-7z']
    ]);
  }
