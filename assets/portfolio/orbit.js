(() => {
  const TAU = Math.PI * 2;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  // Shortest signed angle from a to b.
  const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  // Seeded random so the sky is the same on every visit.
  const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  // Deck geometry in scene units (radius 1 = the ring the projects ride on).
  const DECK = 1.22, TOP = -0.08, BASE = -0.2, FLOOR = -0.077;
  // Lighthouse heights.
  const T_BASE = -0.04, T_GALLERY = 0.4, T_GLASS = 0.43, T_LAMP = 0.51, T_ROOF = 0.59, T_DOME = 0.68, T_TIP = 0.77;

  // Midnight observatory (dark) and daylight chart (light). Light mode paints with normal blending,
  // because additive light disappears on a pale background.
  const DARK = {
    sky: ['#040a14', '#09192a', '#0f273d', '#050c16'], haze: '56,189,248', hazeA: 0.16, lampHaze: 0.1,
    surface: ['#21445e', '#142f47', '#0c2033', '#081726'],
    brass: ['#1a140e', '#5a4329', '#a5804f', '#d9b37a', '#7a5a35', '#1a140e'], rimShade: 'rgba(4,8,12,.62)',
    shadow: 0.6, reflect: '90,180,200', reflectA: 0.12, vignette: 'rgba(3,8,12,.55)',
    ink: '228,188,122', brassInk: '245,185,81', warm: '255,214,150', hot: '255,240,205', link: '255,240,205',
    letters: 'rgba(244,208,150,.8)', edgeBack: 'rgba(184,142,88,.55)', edgeFront: 'rgba(255,228,172,.62)',
    plinth: ['#0c1a23', '#162c37'], shaft: ['rgba(6,12,18,.62)', 'rgba(4,8,12,.66)'],
    blend: 'lighter', beamGain: 1, stars: true,
  };
  const LIGHT = {
    sky: ['#e9f1f7', '#dae7f1', '#cddeea', '#bcd1e0'], haze: '15,76,129', hazeA: 0.08, lampHaze: 0.16,
    surface: ['#f6fafd', '#e4eef6', '#d0dfeb', '#bccfdf'],
    brass: ['#6a4f30', '#9a7346', '#c99f63', '#efd39f', '#a57b46', '#6a4f30'], rimShade: 'rgba(60,40,20,.28)',
    shadow: 0.22, reflect: '15,76,129', reflectA: 0.06, vignette: 'rgba(30,60,90,.12)',
    ink: '15,76,129', brassInk: '180,108,32', warm: '217,119,6', hot: '245,158,11', link: '15,76,129',
    letters: 'rgba(180,108,32,.9)', edgeBack: 'rgba(122,92,60,.5)', edgeFront: 'rgba(255,255,255,.9)',
    plinth: ['#5b6c7d', '#8a99a8'], shaft: ['rgba(30,40,55,.42)', 'rgba(30,40,55,.46)'],
    blend: 'source-over', beamGain: 1.7, stars: false,
  };

  window.mountMrzOrbit = function mountMrzOrbit(map, buttons, toggle, reduced) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx || !window.ResizeObserver) return null;
    const layer = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d')]; };
    const [skyCanvas, skyCtx] = layer();
    const [deckCanvas, deckCtx] = layer();
    canvas.className = 'atlas-radar';
    canvas.setAttribute('aria-hidden', 'true');
    map.prepend(canvas);
    map.classList.add('has-radar');
    const tools = toggle.closest('.atlas-orbit-tools');
    tools.hidden = false;

    let width = 0, height = 0, frame = 0, previous = 0, dirty = true, disposed = false, onscreen = true;
    let P = DARK, phase = -0.77, scan = -1.5, astrolabe = 0.25, selected = 0, hue = 38;
    let pulseStart = -Infinity, lockUntil = 0, hoverIndex = -1, keyIndex = -1, scanBoost = 0;
    let orbitVel = 0, dragging = false, dragMoved = false, lastDragX = 0;
    let tiltX = 0, tiltY = 0, aimX = 0, aimY = 0, nextRipple = 0, nextMeteor = 0;
    const ripples = [];
    const meteor = { t0: -Infinity, dur: 950, x: 0, y: 0, dx: 0, dy: 0 };
    const rand = seeded(20261205);

    // Three depths of stars; the nearest layer sparkles and moves most with the pointer.
    const stars = Array.from({ length: 76 }, (_, i) => {
      const depth = i < 48 ? 0 : i < 68 ? 1 : 2;
      return {
        x: rand(), y: rand() ** 1.4 * 0.6, depth,
        r: [0.45, 0.8, 1.05][depth] + rand() * 0.4,
        tw: rand() * TAU, speed: 0.0007 + rand() * 0.0018,
      };
    });
    const constellations = [
      [[0.06, 0.1], [0.11, 0.17], [0.17, 0.13], [0.23, 0.2], [0.28, 0.16]],
      [[0.6, 0.07], [0.65, 0.13], [0.71, 0.1], [0.69, 0.2]],
    ];
    const motes = Array.from({ length: 34 }, (_, i) => ({
      angle: (i / 34) * TAU,
      radius: 0.24 + ((i * 37) % 88) / 100,
      elev: 0.03 + ((i * 19) % 26) / 100,
      speed: 0.000035 + (i % 5) * 0.000016,
      r: 0.9 + (i % 3) * 0.5,
    }));
    const nodes = buttons.map((button, index) => ({
      button, index, elevation: index % 2 ? 0.2 : 0.1,
      x: 0, y: 0, baseX: 0, baseY: 0, near: 0, heading: 0, lit: 0,
    }));

    /* ---------- projection ---------- */
    function project(x, z, elevation) {
      const factor = 1 + z * 0.11;
      return [
        width * 0.5 + x * width * 0.352 * factor,
        height * 0.54 + (0.82 * z - elevation) * height * 0.33 * factor,
      ];
    }
    const polar = (radius, angle, elevation) => project(radius * Math.cos(angle), radius * Math.sin(angle), elevation);
    // Vertical squash of a flat circle at the deck centre.
    const squash = () => (0.82 * height * 0.33) / (width * 0.352);
    const rgba = (rgb, a) => 'rgba(' + rgb + ',' + (+a).toFixed(3) + ')';

    function path(points, c = ctx) {
      c.beginPath();
      points.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    }
    function arc(radius, start, end, elevation, steps = 36) {
      return Array.from({ length: steps + 1 }, (_, i) => polar(radius, start + ((end - start) * i) / steps, elevation));
    }
    function ring(radius, elevation, rgb, alpha, c = ctx, lineWidth = 1) {
      path(arc(radius, 0, TAU, elevation, 72), c);
      c.closePath();
      c.strokeStyle = rgba(rgb, alpha);
      c.lineWidth = lineWidth;
      c.stroke();
    }
    function glow(c, x, y, r, stops) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      for (const [at, color] of stops) g.addColorStop(at, color);
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
    }
    function gradient(g, colors) {
      colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
      return g;
    }

    function theme() {
      P = document.documentElement.getAttribute('data-theme') === 'light' ? LIGHT : DARK;
      repaint();
    }

    /* ---------- cached layers: sky and deck ---------- */
    function paintSky() {
      const c = skyCtx;
      c.fillStyle = gradient(c.createLinearGradient(0, 0, 0, height), P.sky);
      c.fillRect(0, 0, width, height);
      // Haze along the horizon and a warm breath of light behind the lantern.
      c.save();
      c.translate(width * 0.5, height * 0.4);
      c.scale(1, 0.42);
      glow(c, 0, 0, width * 0.62, [[0, rgba(P.haze, P.hazeA)], [0.55, rgba(P.haze, P.hazeA * 0.4)], [1, rgba(P.haze, 0)]]);
      c.restore();
      const [lx, ly] = project(0, 0, T_LAMP);
      glow(c, lx, ly, width * 0.3, [[0, rgba(P.warm, P.lampHaze)], [1, rgba(P.warm, 0)]]);
    }

    function paintDeck() {
      const c = deckCtx;
      c.clearRect(0, 0, width, height);
      const k = squash();
      const [, frontBase] = project(0, DECK, BASE);

      // Shadow and a soft reflection on the water under the deck.
      c.save();
      c.translate(width * 0.5, frontBase - height * 0.02);
      c.scale(1, 0.11);
      glow(c, 0, 0, width * 0.5, [[0, 'rgba(0,0,0,' + P.shadow + ')'], [0.7, 'rgba(0,0,0,' + P.shadow * 0.4 + ')'], [1, 'rgba(0,0,0,0)']]);
      glow(c, 0, height * 0.25, width * 0.46, [[0, rgba(P.reflect, P.reflectA)], [1, rgba(P.reflect, 0)]]);
      c.restore();

      // Brass rim: the visible front half of the deck's side.
      const [rimL] = polar(DECK, Math.PI, TOP), [rimR] = polar(DECK, 0, TOP);
      path([...arc(DECK, 0, Math.PI, TOP, 48), ...arc(DECK, Math.PI, 0, BASE, 48)], c);
      c.closePath();
      const brass = c.createLinearGradient(rimL, 0, rimR, 0);
      [0, 0.18, 0.42, 0.55, 0.7, 1].forEach((at, i) => brass.addColorStop(at, P.brass[i]));
      c.fillStyle = brass;
      c.fill();
      const shade = c.createLinearGradient(0, project(0, DECK, TOP)[1], 0, frontBase);
      shade.addColorStop(0, 'rgba(0,0,0,0)');
      shade.addColorStop(1, P.rimShade);
      c.fillStyle = shade;
      c.fill();
      path(arc(DECK, 0.02, Math.PI - 0.02, (TOP + BASE) / 2, 48), c);
      c.strokeStyle = 'rgba(255,226,170,.22)';
      c.lineWidth = 1;
      c.stroke();
      path(arc(DECK, 0, Math.PI, BASE, 48), c);
      c.strokeStyle = 'rgba(0,0,0,.45)';
      c.stroke();

      // Deck surface, lit from the centre; filled in a squashed space so the light stays elliptical.
      const [ox, oy] = project(0, 0, TOP);
      path(arc(DECK, 0, TAU, TOP, 96), c);
      c.closePath();
      const surface = c.createRadialGradient(0, 0, 0, 0, 0, width * 0.44);
      [0, 0.45, 0.85, 1].forEach((at, i) => surface.addColorStop(at, P.surface[i]));
      c.save();
      c.clip();
      c.translate(ox, oy);
      c.scale(1, k);
      c.fillStyle = surface;
      c.fillRect(-width, -height / k, width * 2, (height * 2) / k);
      c.restore();

      // Engraving: rings, spokes and the degree scale.
      for (const r of [0.24, 0.43, 0.63, 0.83, 1.03]) ring(r, FLOOR, P.ink, 0.22, c);
      ring(1.07, FLOOR, P.ink, 0.34, c);
      ring(1.19, FLOOR, P.ink, 0.42, c);
      for (let i = 0; i < 12; i++) {
        const a = (i * TAU) / 12;
        path([polar(0.26, a, FLOOR), polar(1.03, a, FLOOR)], c);
        c.strokeStyle = rgba(P.ink, i % 3 ? 0.1 : 0.22);
        c.stroke();
      }
      for (let i = 0; i < 72; i++) {
        const a = (i * TAU) / 72, major = i % 6 === 0, mid = i % 3 === 0;
        path([polar(major ? 1.08 : mid ? 1.12 : 1.15, a, FLOOR), polar(1.19, a, FLOOR)], c);
        c.strokeStyle = rgba(P.ink, major ? 0.75 : mid ? 0.45 : 0.24);
        c.lineWidth = major ? 1.3 : 1;
        c.stroke();
      }
      c.lineWidth = 1;

      // Compass rose under the tower: light and shadow halves on each point.
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 - Math.PI / 2, tip = i % 2 ? 0.27 : 0.42;
        const centre = polar(0, 0, FLOOR), point = polar(tip, a, FLOOR);
        path([centre, point, polar(0.08, a - Math.PI / 8, FLOOR)], c);
        c.closePath();
        c.fillStyle = rgba(P.ink, i % 2 ? 0.14 : 0.24);
        c.fill();
        path([centre, point, polar(0.08, a + Math.PI / 8, FLOOR)], c);
        c.closePath();
        c.fillStyle = rgba(P.ink, i % 2 ? 0.05 : 0.09);
        c.fill();
        c.strokeStyle = rgba(P.ink, 0.22);
        c.stroke();
      }

      // Cardinal letters.
      c.font = '700 ' + Math.round(clamp(width * 0.016, 9, 13)) + 'px "JetBrains Mono", ui-monospace, monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = P.letters;
      for (const [letter, a] of [['N', -Math.PI / 2], ['E', 0], ['S', Math.PI / 2], ['W', Math.PI]]) {
        const [x, y] = polar(0.95, a, FLOOR);
        c.fillText(letter, x, y);
      }

      // The track the projects travel on, floating above the deck.
      c.setLineDash([1.5, 5]);
      ring(0.96, 0.15, P.warm, 0.32, c);
      c.setLineDash([]);

      // Polished edge: bright toward the viewer, dim at the back.
      path(arc(DECK, Math.PI, TAU, TOP, 48), c);
      c.strokeStyle = P.edgeBack;
      c.stroke();
      path(arc(DECK, 0.06, Math.PI - 0.06, TOP, 48), c);
      c.strokeStyle = P.edgeFront;
      c.lineWidth = 1.4;
      c.stroke();
      c.lineWidth = 1;

      // Vignette.
      const v = c.createRadialGradient(width * 0.5, height * 0.5, width * 0.3, width * 0.5, height * 0.5, width * 0.78);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, P.vignette);
      c.fillStyle = v;
      c.fillRect(0, 0, width, height);
    }

    /* ---------- live layers ---------- */
    function drawSkyLife(now, live) {
      if (!P.stars) return;
      for (const s of stars) {
        const shift = [3, 7, 12][s.depth];
        const x = s.x * width - tiltX * shift, y = s.y * height - tiltY * shift * 0.6;
        const t = 0.5 + 0.5 * Math.sin(now * s.speed + s.tw);
        const alpha = [0.18, 0.3, 0.45][s.depth] + t * [0.22, 0.35, 0.5][s.depth];
        ctx.fillStyle = rgba('255,244,220', alpha);
        ctx.beginPath();
        ctx.arc(x, y, s.r, 0, TAU);
        ctx.fill();
        if (s.depth === 2) {
          const len = s.r * (3 + t * 3);
          ctx.strokeStyle = rgba('255,244,220', alpha * 0.45);
          path([[x - len, y], [x + len, y]]);
          ctx.stroke();
          path([[x, y - len], [x, y + len]]);
          ctx.stroke();
        }
      }
      ctx.lineWidth = 1;
      for (const shape of constellations) {
        const pts = shape.map(([x, y]) => [x * width - tiltX * 7, y * height - tiltY * 4]);
        path(pts);
        ctx.strokeStyle = 'rgba(160,200,235,.12)';
        ctx.stroke();
        for (const [x, y] of pts) {
          ctx.fillStyle = 'rgba(230,240,250,.6)';
          ctx.beginPath();
          ctx.arc(x, y, 1.1, 0, TAU);
          ctx.fill();
        }
      }
      // A shooting star every few seconds.
      if (live && now >= nextMeteor) {
        if (nextMeteor) {
          const a = 0.3 + rand() * 0.35;
          Object.assign(meteor, { t0: now, x: (0.08 + rand() * 0.55) * width, y: (0.03 + rand() * 0.16) * height, dx: Math.cos(a), dy: Math.sin(a) });
        }
        nextMeteor = now + 6500 + rand() * 9000;
      }
      const p = (now - meteor.t0) / meteor.dur;
      if (p >= 0 && p < 1) {
        const travel = width * 0.3 * p, tail = width * 0.13 * (1 - p * 0.4);
        const hx = meteor.x + meteor.dx * travel, hy = meteor.y + meteor.dy * travel;
        const g = ctx.createLinearGradient(hx, hy, hx - meteor.dx * tail, hy - meteor.dy * tail);
        g.addColorStop(0, rgba('255,248,230', 0.9 * (1 - p)));
        g.addColorStop(1, 'rgba(255,248,230,0)');
        path([[hx, hy], [hx - meteor.dx * tail, hy - meteor.dy * tail]]);
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.lineWidth = 1;
      }
    }

    function drawFloorLight() {
      ctx.save();
      path(arc(DECK, 0, TAU, TOP, 72));
      ctx.closePath();
      ctx.clip();
      ctx.globalCompositeOperation = P.blend;
      const [cx, cy] = project(0, 0, FLOOR);
      path([[cx, cy], ...arc(1.3, scan - 0.27, scan + 0.27, FLOOR, 18)]);
      ctx.closePath();
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, width * 0.5);
      g.addColorStop(0, rgba(P.warm, 0.24));
      g.addColorStop(0.5, rgba(P.warm, 0.1));
      g.addColorStop(1, rgba(P.warm, 0));
      ctx.fillStyle = g;
      ctx.fill();
      const [hx, hy] = polar(1.12, scan, FLOOR);
      glow(ctx, hx, hy, width * 0.07, [[0, rgba(P.hot, 0.2)], [1, rgba(P.hot, 0)]]);
      ctx.restore();
    }

    function drawDeckLife(now, dt, rotating) {
      // A rotating instrument ring gives the lighthouse a stronger navigational centre.
      const spin = now * 0.00022;
      ctx.save();
      ctx.globalCompositeOperation = P.blend;
      for (const [radius, alpha] of [[0.34, 0.28], [0.56, 0.2], [0.78, 0.14]]) {
        path(arc(radius, spin * (radius < 0.5 ? 1 : -0.65), spin * (radius < 0.5 ? 1 : -0.65) + Math.PI * (radius < 0.5 ? 1.35 : 0.72), FLOOR, 28));
        ctx.strokeStyle = rgba(P.warm, alpha);
        ctx.lineWidth = radius < 0.5 ? 1.3 : 1;
        ctx.stroke();
      }
      for (let i = 0; i < 12; i++) {
        const a = spin * 0.7 + (i * TAU) / 12;
        const [px, py] = polar(0.92, a, FLOOR);
        glow(ctx, px, py, i % 3 === 0 ? 5 : 3, [[0, rgba(P.hot, i % 3 === 0 ? 0.62 : 0.3)], [1, rgba(P.hot, 0)]]);
      }
      ctx.restore();

      // Sonar ripples spreading over the deck.
      for (let i = ripples.length - 1; i >= 0; i--) {
        const p = (now - ripples[i].t0) / 2800;
        if (p >= 1) { ripples.splice(i, 1); continue; }
        ring(0.2 + p * 1.0, FLOOR, P.warm, (1 - p) ** 2 * ripples[i].strength, ctx, 1.2);
      }
      // Counter-rotating astrolabe vernier: a dashed hexagon with brass studs.
      ctx.save();
      ctx.strokeStyle = rgba(P.brassInk, 0.22);
      ctx.lineWidth = 0.9;
      ctx.setLineDash([4, 6]);
      path(arc(0.64, astrolabe, astrolabe + TAU, -0.072, 6));
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = rgba(P.brassInk, 0.65);
      for (let i = 0; i < 6; i++) {
        const [px, py] = polar(0.64, astrolabe + (i * TAU) / 6, -0.072);
        ctx.beginPath();
        ctx.arc(px, py, 2.1, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      // Dust motes that flare as the beam passes.
      for (const m of motes) {
        if (rotating) m.angle = (m.angle + dt * m.speed) % TAU;
        const [mx, my] = polar(m.radius, m.angle, m.elev + Math.sin(now * 0.0011 + m.radius * 7) * 0.022);
        const diff = Math.abs(turn(m.angle, scan));
        const lit = diff < 0.45 ? 1 - diff / 0.45 : 0;
        ctx.fillStyle = rgba(lit > 0.2 ? P.hot : P.ink, 0.13 + lit * 0.75);
        ctx.beginPath();
        ctx.arc(mx, my, m.r * (1 + lit * 0.7), 0, TAU);
        ctx.fill();
      }
      ctx.lineWidth = 1;
    }

    function drawStem(node, active, now) {
      const { baseX: bx, baseY: by, x, y, lit } = node;
      const tone = active ? P.hot : P.ink;
      const stem = ctx.createLinearGradient(bx, by, x, y);
      stem.addColorStop(0, rgba(tone, active ? 0.9 : 0.5));
      stem.addColorStop(1, rgba(tone, active ? 0.35 : 0.06));
      path([[bx, by], [x, y]]);
      ctx.strokeStyle = stem;
      ctx.lineWidth = active ? 1.4 : 1.1;
      ctx.stroke();
      ctx.lineWidth = 1;
      if (lit > 0) glow(ctx, bx, by, 6 + lit * 16, [[0, rgba(P.hot, 0.5 * lit)], [1, rgba(P.hot, 0)]]);
      ctx.beginPath();
      ctx.ellipse(bx, by, active ? 5 : 4.2, active ? 2.6 : 2.1, 0, 0, TAU);
      ctx.fillStyle = active ? rgba(P.hot, 1) : P.brass[2];
      ctx.fill();
      if (!active) return;
      // Two sonar rings breathing out from the selected project's base.
      for (let k = 0; k < 2; k++) {
        const p = reduced.matches ? 0.35 : ((((now - k * 900) % 1800) + 1800) % 1800) / 1800;
        ctx.beginPath();
        ctx.ellipse(bx, by, 5 + p * 24, 2.4 + p * 11, 0, 0, TAU);
        ctx.strokeStyle = rgba(P.warm, (1 - p) * 0.65);
        ctx.stroke();
      }
    }

    function drawAtmosphere(now, facing) {
      const [cx, cy] = project(0, 0, T_LAMP);
      const k = squash();
      const baseY = project(0, 0, T_BASE)[1];
      const tipY = project(0, 0, T_TIP)[1];
      const pulse = reduced.matches ? 1 : 1 + Math.sin(now * 0.0026) * 0.06;
      ctx.save();
      ctx.globalCompositeOperation = P.blend;
      // A soft vertical haze makes the lamp feel embedded in night air.
      const haze = ctx.createLinearGradient(cx, tipY, cx, baseY);
      haze.addColorStop(0, rgba(P.hot, 0));
      haze.addColorStop(0.45, rgba(P.warm, 0.06 * pulse));
      haze.addColorStop(0.78, rgba(P.warm, 0.12 * pulse));
      haze.addColorStop(1, rgba(P.warm, 0));
      ctx.fillStyle = haze;
      ctx.fillRect(cx - width * 0.12, tipY, width * 0.24, baseY - tipY);
      glow(ctx, cx, cy, width * 0.09 * pulse, [[0, rgba(P.hot, 0.24)], [0.45, rgba(P.warm, 0.1)], [1, rgba(P.warm, 0)]]);
      ctx.save();
      ctx.translate(cx, baseY);
      ctx.scale(1, k);
      ctx.beginPath();
      ctx.ellipse(0, 0, width * 0.075, width * 0.022, 0, 0, TAU);
      ctx.strokeStyle = rgba(P.hot, 0.25 * pulse);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
      // Small lens rings rotate with the beacon and add a glass-like glint.
      for (let i = 0; i < 3; i++) {
        const a = now * 0.0008 * (i % 2 ? -1 : 1) + i * TAU / 3;
        const r = width * (0.025 + i * 0.012);
        path(arc(r, a, a + Math.PI * 0.62, T_LAMP, 18));
        ctx.strokeStyle = rgba(P.hot, (0.28 - i * 0.06) * (0.7 + facing * 0.3));
        ctx.lineWidth = i === 0 ? 1.2 : 0.8;
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawTower(now, facing) {
      const k = squash();
      const cx = width * 0.5;
      const by = project(0, 0, T_BASE)[1], gy = project(0, 0, T_GALLERY)[1];
      const g0 = project(0, 0, T_GLASS)[1], g1 = project(0, 0, T_ROOF)[1];
      const dy = project(0, 0, T_DOME)[1], ty = project(0, 0, T_TIP)[1];
      const baseR = clamp(width * 0.038, 14, 28), topR = baseR * 0.6;

      ctx.save();
      // Contact shadow, a ring of surf and a stone plinth in two steps.
      ctx.save();
      ctx.translate(cx, by);
      ctx.scale(1, k);
      glow(ctx, 0, 0, baseR * 2.8, [[0, 'rgba(0,0,0,' + P.shadow * 0.8 + ')'], [1, 'rgba(0,0,0,0)']]);
      ctx.restore();
      const surf = reduced.matches ? 0 : Math.sin(now * 0.0024) * 0.06;
      ctx.beginPath();
      ctx.ellipse(cx, by, baseR * (2.15 + surf), baseR * (2.15 + surf) * k, 0, 0, TAU);
      ctx.strokeStyle = rgba(P.hot, 0.28);
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.lineWidth = 1;
      for (const [r, lift, fill, line] of [[1.9, 0, P.plinth[0], 0.5], [1.42, 3, P.plinth[1], 0.4]]) {
        ctx.beginPath();
        ctx.ellipse(cx, by - lift, baseR * r, baseR * r * k, 0, 0, TAU);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = rgba(P.brassInk, line);
        ctx.stroke();
      }

      // Shaft: a tapered cylinder with red and white bands.
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx + baseR, by - 3);
      ctx.ellipse(cx, by - 3, baseR, baseR * k, 0, 0, Math.PI);
      ctx.lineTo(cx - topR, gy);
      ctx.lineTo(cx + topR, gy);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = '#f3ead9';
      ctx.fillRect(cx - baseR * 1.2, gy - 2, baseR * 2.4, by - gy + baseR);
      const bands = 6, span = by - 3 - gy;
      for (let i = 1; i < bands; i += 2) {
        const yTop = gy + (span * i) / bands, yBot = gy + (span * (i + 1)) / bands, r = baseR * 1.3;
        ctx.beginPath();
        ctx.ellipse(cx, yBot, r, r * k * 0.5, 0, 0, Math.PI);
        ctx.lineTo(cx - r, yTop);
        ctx.ellipse(cx, yTop, r, r * k * 0.5, 0, Math.PI, 0, true);
        ctx.closePath();
        ctx.fillStyle = '#b63c35';
        ctx.fill();
      }
      const shading = ctx.createLinearGradient(cx - baseR, 0, cx + baseR, 0);
      shading.addColorStop(0, P.shaft[0]);
      shading.addColorStop(0.3, 'rgba(255,255,255,.08)');
      shading.addColorStop(0.44, 'rgba(255,255,255,.2)');
      shading.addColorStop(0.62, 'rgba(0,0,0,0)');
      shading.addColorStop(1, P.shaft[1]);
      ctx.fillStyle = shading;
      ctx.fillRect(cx - baseR * 1.2, gy - 2, baseR * 2.4, by - gy + baseR);
      // Two warm windows.
      for (const at of [0.3, 0.66]) {
        const wy = gy + span * at, ww = Math.max(1.6, topR * 0.22), wh = Math.max(3, span * 0.07);
        ctx.fillStyle = 'rgba(255,214,140,.9)';
        ctx.fillRect(cx - ww / 2 - topR * 0.12, wy, ww, wh);
      }
      ctx.restore();

      // Gallery deck and railing.
      const gr = topR * 1.5;
      ctx.beginPath();
      ctx.ellipse(cx, gy + 2, gr, gr * k, 0, 0, TAU);
      ctx.fillStyle = '#3a2c1d';
      ctx.fill();
      const plate = ctx.createLinearGradient(cx - gr, 0, cx + gr, 0);
      plate.addColorStop(0, '#6e5232');
      plate.addColorStop(0.45, '#e2bf85');
      plate.addColorStop(1, '#5c4429');
      ctx.beginPath();
      ctx.ellipse(cx, gy, gr, gr * k, 0, 0, TAU);
      ctx.fillStyle = plate;
      ctx.fill();
      const railH = Math.max(3, (gy - g1) * 0.32);
      ctx.strokeStyle = 'rgba(236,206,156,.85)';
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * Math.PI, px = cx + Math.cos(a) * gr * 0.94, py = gy + Math.sin(a) * gr * k * 0.94;
        path([[px, py], [px, py - railH]]);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(cx, gy - railH, gr * 0.94, gr * k * 0.94, 0, 0, Math.PI);
      ctx.stroke();

      // Lantern room: glass, glowing lamp, mullions and a lens glint that follows the beam.
      const gw = topR * 1.32;
      ctx.fillStyle = '#16252b';
      ctx.fillRect(cx - gw / 2, g1, gw, g0 - g1);
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - gw / 2, g1, gw, g0 - g1);
      ctx.clip();
      glow(ctx, cx, (g0 + g1) / 2, gw, [[0, 'rgba(255,250,230,1)'], [0.35, 'rgba(255,214,140,.85)'], [1, 'rgba(255,170,80,.2)']]);
      const glintX = cx + Math.cos(scan) * gw * 0.42;
      ctx.fillStyle = rgba('255,255,255', 0.35 + facing * 0.6);
      ctx.fillRect(glintX - 1.2, g1, 2.4, g0 - g1);
      ctx.restore();
      ctx.strokeStyle = 'rgba(60,44,28,.85)';
      for (const f of [-0.17, 0.17]) {
        path([[cx + gw * f, g1], [cx + gw * f, g0]]);
        ctx.stroke();
      }
      ctx.strokeStyle = '#c69d64';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(cx - gw / 2, g1, gw, g0 - g1);
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - gw / 2 + 1, g1 + 1, gw - 2, g0 - g1 - 2);
      ctx.clip();
      ctx.fillStyle = 'rgba(190,235,244,.13)';
      ctx.beginPath();
      ctx.moveTo(cx - gw * 0.42, g1);
      ctx.lineTo(cx - gw * 0.08, g1);
      ctx.lineTo(cx - gw * 0.28, g0);
      ctx.lineTo(cx - gw * 0.42, g0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Copper dome, brim and finial.
      ctx.beginPath();
      ctx.ellipse(cx, g1, gw * 0.74, Math.max(2, gw * 0.74 * k * 0.6), 0, 0, TAU);
      ctx.fillStyle = '#28504b';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx, g1, gw * 0.62, g1 - dy, 0, Math.PI, TAU);
      ctx.closePath();
      const dome = ctx.createLinearGradient(cx - gw * 0.62, 0, cx + gw * 0.62, 0);
      dome.addColorStop(0, '#173733');
      dome.addColorStop(0.38, '#5aa196');
      dome.addColorStop(0.6, '#2f6760');
      dome.addColorStop(1, '#11292a');
      ctx.fillStyle = dome;
      ctx.fill();
      ctx.strokeStyle = 'rgba(214,180,124,.7)';
      ctx.lineWidth = 1;
      ctx.stroke();
      path([[cx, dy], [cx, ty]]);
      ctx.strokeStyle = '#dcbb82';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#ffe2a8';
      ctx.beginPath();
      ctx.arc(cx, ty, 1.7, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function drawLink(node, now, fresh) {
      const [lx, ly] = project(0, 0, T_LAMP);
      const nx = node.x, ny = node.y;
      const cx = (lx + nx) / 2, cy = Math.min(ly, ny) - height * 0.1 - Math.abs(nx - lx) * 0.08;
      const curve = () => { ctx.beginPath(); ctx.moveTo(lx, ly); ctx.quadraticCurveTo(cx, cy, nx, ny); };
      ctx.save();
      ctx.globalCompositeOperation = P.blend;
      curve();
      ctx.strokeStyle = rgba(P.link, fresh ? 0.24 : 0.13);
      ctx.lineWidth = 6;
      ctx.stroke();
      curve();
      ctx.setLineDash([3, 6]);
      ctx.lineDashOffset = reduced.matches ? 0 : -(now * 0.04) % 9;
      ctx.strokeStyle = rgba(P.link, 0.88);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
      if (!reduced.matches) {
        // A photon travelling the arc, tinted with the project's own colour.
        const since = Number.isFinite(pulseStart) ? now - pulseStart : now;
        const t = ((since % 1500) + 1500) % 1500 / 1500, u = 1 - t;
        const px = u * u * lx + 2 * u * t * cx + t * t * nx, py = u * u * ly + 2 * u * t * cy + t * t * ny;
        glow(ctx, px, py, 10, [[0, 'hsla(' + hue + ',90%,72%,.95)'], [0.4, 'hsla(' + hue + ',90%,62%,.35)'], [1, 'hsla(' + hue + ',90%,55%,0)']]);
        ctx.fillStyle = '#fffaf0';
        ctx.beginPath();
        ctx.arc(px, py, 1.8, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawBeam(facing) {
      const [lx, ly] = project(0, 0, T_LAMP);
      ctx.save();
      ctx.globalCompositeOperation = P.blend;
      // Main beam: nested cones fake soft volumetric edges; the far end fades into the night.
      const cone = (angle, spread, alpha, reach) => {
        const [fx, fy] = polar(reach, angle, T_LAMP);
        const g = ctx.createLinearGradient(lx, ly, fx, fy);
        g.addColorStop(0, rgba(P.hot, alpha));
        g.addColorStop(0.35, rgba(P.warm, alpha * 0.55));
        g.addColorStop(1, rgba(P.warm, 0));
        path([[lx, ly], polar(reach, angle - spread, T_LAMP), polar(reach, angle + spread, T_LAMP)]);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();
      };
      const gain = P.beamGain * (1 + facing * 0.5);
      [[0.2, 0.035], [0.14, 0.05], [0.09, 0.07], [0.05, 0.09], [0.022, 0.14]].forEach(([s, a]) => cone(scan, s, a * gain, 2.5));
      // Fainter counter-beam from the lens's opposite face.
      [[0.1, 0.03], [0.045, 0.05]].forEach(([s, a]) => cone(scan + Math.PI, s, a * P.beamGain, 1.7));
      const [ex, ey] = polar(1.35, scan, T_LAMP);
      const edge = ctx.createLinearGradient(lx, ly, ex, ey);
      edge.addColorStop(0, rgba(P.hot, 0.38 * P.beamGain));
      edge.addColorStop(1, rgba(P.hot, 0));
      path([[lx, ly], [ex, ey]]);
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    function drawLamp(now, facing) {
      const [lx, ly] = project(0, 0, T_LAMP);
      ctx.save();
      ctx.globalCompositeOperation = P.blend;
      const pulse = reduced.matches ? 1 : 1 + Math.sin(now * 0.0034) * 0.1;
      const r = clamp(width * 0.05, 22, 44) * pulse * (1 + facing ** 3 * 0.9);
      glow(ctx, lx, ly, r, [[0, 'rgba(255,252,238,.95)'], [0.22, 'rgba(255,214,150,.6)'], [0.6, 'rgba(255,190,110,.12)'], [1, 'rgba(255,190,110,0)']]);
      // Anamorphic flare when the beam swings toward the viewer.
      const f = facing ** 4;
      if (f > 0.01) {
        ctx.save();
        ctx.translate(lx, ly);
        ctx.scale(1, 0.05);
        glow(ctx, 0, 0, width * 0.34 * f, [[0, rgba('255,236,190', 0.7 * f)], [1, 'rgba(255,236,190,0)']]);
        ctx.restore();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + now * 0.0002, len = r * 1.3 * f;
          const g = ctx.createLinearGradient(lx, ly, lx + Math.cos(a) * len, ly + Math.sin(a) * len);
          g.addColorStop(0, rgba('255,240,210', 0.5 * f));
          g.addColorStop(1, 'rgba(255,240,210,0)');
          path([[lx, ly], [lx + Math.cos(a) * len, ly + Math.sin(a) * len]]);
          ctx.strokeStyle = g;
          ctx.stroke();
        }
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(lx, ly, clamp(width * 0.005, 2.4, 4.5), 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    /* ---------- frame ---------- */
    function render(now) {
      frame = 0;
      if (!onscreen || !width || disposed || document.hidden) return;
      const dt = previous ? clamp(now - previous, 0, 45) : 0;
      previous = now;
      const still = reduced.matches, paused = pauseRequested(), live = !paused;
      const rotating = live && hoverIndex < 0 && keyIndex < 0 && !dragging;

      // A flick of the deck keeps spinning and slows down; otherwise the orbit drifts on its own.
      const coasting = !still && Math.abs(orbitVel) > 0.00001;
      if (coasting) {
        phase = (phase + orbitVel * dt) % TAU;
        orbitVel *= Math.pow(0.92, dt / 16.6);
      } else if (rotating) phase = (phase + dt * 0.000105) % TAU;
      if (rotating) astrolabe = (astrolabe - dt * 0.00007) % TAU;

      // Pointer parallax eases in and out.
      const ease = still ? 1 : 1 - Math.exp(-dt / 220);
      tiltX += ((still ? 0 : aimX) - tiltX) * ease;
      tiltY += ((still ? 0 : aimY) - tiltY) * ease;

      for (const node of nodes) {
        const angle = phase + (node.index * TAU) / nodes.length;
        const radius = nodes.length === 1 ? 0.8 : 0.96;
        const x = radius * Math.cos(angle), z = radius * Math.sin(angle);
        const rise = node.elevation + Math.sin(phase * 2 + node.index) * 0.036;
        [node.x, node.y] = project(x, z, rise);
        [node.baseX, node.baseY] = project(x, z, -0.07);
        node.near = z;
        node.heading = angle;
      }

      // The beam sweeps freely, or swings to the hovered, focused or just-chosen project.
      const focus = hoverIndex >= 0 ? hoverIndex : keyIndex >= 0 ? keyIndex : now < lockUntil || paused ? selected : -1;
      let settled = true;
      if (focus >= 0 && nodes[focus]) {
        const miss = turn(scan, nodes[focus].heading);
        scan += still ? miss : miss * (1 - Math.exp(-dt / 140));
        settled = Math.abs(miss) < 0.002;
      } else if (rotating) {
        scan += dt * (0.00072 + scanBoost);
        scanBoost *= Math.pow(0.94, dt / 16.6);
      }
      scan = ((scan % TAU) + TAU) % TAU;
      const facing = Math.max(0, Math.sin(scan));

      if (live && now >= nextRipple) {
        if (nextRipple) ripples.push({ t0: now, strength: 0.42 });
        nextRipple = now + 3400;
      }
      for (const node of nodes) {
        const off = Math.abs(turn(node.heading, scan));
        node.lit = off < 0.36 ? 1 - off / 0.36 : 0;
      }

      if (dirty) { paintSky(); paintDeck(); dirty = false; }
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(skyCanvas, 0, 0, width, height);
      drawSkyLife(now, live && !still);
      ctx.drawImage(deckCanvas, 0, 0, width, height);
      drawFloorLight();
      drawDeckLife(now, dt, rotating);
      drawAtmosphere(now, facing);

      const ordered = [...nodes].sort((a, b) => a.near - b.near);
      for (const node of ordered) if (node.near < 0) drawStem(node, node.index === selected, now);
      drawTower(now, facing);
      for (const node of ordered) if (node.near >= 0) drawStem(node, node.index === selected, now);
      if (nodes[selected]) drawLink(nodes[selected], now, now - pulseStart < 900);
      drawBeam(facing);
      drawLamp(now, facing);

      const labelWidths = nodes.map((node) => node.button.offsetWidth * 0.5);
      for (const node of ordered) {
        const active = node.index === selected, half = labelWidths[node.index], s = node.button.style;
        s.setProperty('--radar-x', clamp(node.x, half + 6, width - half - 6) + 'px');
        s.setProperty('--radar-y', clamp(node.y, 26, height - 26) + 'px');
        s.setProperty('--radar-z', String(Math.round(12 + node.near * 5) + (active ? 13 : 0)));
        s.setProperty('--depth', ((node.near + 1) / 2).toFixed(3));
        s.setProperty('--lit', node.lit.toFixed(2));
      }

      map.classList.add('radar-ready');
      const easing = Math.abs(aimX - tiltX) + Math.abs(aimY - tiltY) > 0.002;
      if (live || coasting || !settled || easing || (!still && ripples.length)) invalidate();
      else previous = 0;
    }

    function invalidate() {
      if (!frame && width && onscreen && !disposed && !document.hidden) frame = requestAnimationFrame(render);
    }
    function repaint() {
      dirty = true;
      invalidate();
    }
    function pauseRequested() {
      return reduced.matches || toggle.dataset.paused === 'true';
    }
    function updateMotion() {
      toggle.setAttribute('aria-pressed', String(pauseRequested()));
      invalidate();
    }
    function toggleMotion() {
      toggle.dataset.paused = String(toggle.dataset.paused !== 'true');
      updateMotion();
    }
    function mediaChanged() {
      toggle.disabled = reduced.matches;
      updateMotion();
    }

    // Drag the deck to spin the orbit; a tap on the deck sends a sonar pulse and speeds up the beam.
    function pointerDown(event) {
      if (event.target.closest('.atlas-point, .atlas-orbit-tools')) return;
      dragging = true;
      dragMoved = false;
      lastDragX = event.clientX;
      orbitVel = 0;
      canvas.setPointerCapture?.(event.pointerId);
    }
    function dragMove(event) {
      if (!dragging) return;
      const dx = event.clientX - lastDragX;
      if (Math.abs(dx) > 2) dragMoved = true;
      lastDragX = event.clientX;
      const delta = (dx / Math.max(240, width)) * Math.PI * 1.4;
      phase = (phase + delta) % TAU;
      orbitVel = clamp(delta / 16, -0.006, 0.006);
      invalidate();
    }
    function pointerUp(event) {
      if (!dragging) return;
      dragging = false;
      canvas.releasePointerCapture?.(event.pointerId);
      if (!dragMoved && !reduced.matches) {
        ripples.push({ t0: performance.now(), strength: 0.9 });
        scanBoost = 0.0035;
      }
      invalidate();
    }
    // Hovering a project aims the beam at it; the pointer also tilts the sky a little.
    function pointerMove(event) {
      const box = map.getBoundingClientRect();
      aimX = clamp(((event.clientX - box.left) / box.width - 0.5) * 2, -1, 1);
      aimY = clamp(((event.clientY - box.top) / box.height - 0.5) * 2, -1, 1);
      hoverIndex = dragging ? -1 : buttons.indexOf(event.target.closest?.('.atlas-point'));
      invalidate();
    }
    function pointerLeave() {
      aimX = aimY = 0;
      hoverIndex = -1;
      invalidate();
    }
    function focusCheck(event) {
      const target = (event.type === 'focusout' ? event.relatedTarget : event.target)?.closest?.('.atlas-point:focus-visible');
      keyIndex = target ? buttons.indexOf(target) : -1;
      invalidate();
    }
    function visibilityChanged() {
      previous = 0;
      invalidate();
    }

    const resize = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      height = entry.contentRect.height;
      if (!width || !height) return;
      const dpr = Math.min(2, devicePixelRatio || 1);
      for (const [c, x] of [[canvas, ctx], [skyCanvas, skyCtx], [deckCanvas, deckCtx]]) {
        c.width = Math.round(width * dpr);
        c.height = Math.round(height * dpr);
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      repaint();
    });
    const observer = 'IntersectionObserver' in window
      ? new IntersectionObserver(([entry]) => { onscreen = entry.isIntersecting; previous = 0; invalidate(); }, { rootMargin: '40px' })
      : null;
    const themeObserver = new MutationObserver(theme);
    resize.observe(map);
    observer?.observe(map);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointermove', dragMove);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', pointerUp);
    map.addEventListener('pointermove', pointerMove);
    map.addEventListener('pointerleave', pointerLeave);
    map.addEventListener('focusin', focusCheck);
    map.addEventListener('focusout', focusCheck);
    toggle.addEventListener('click', toggleMotion);
    reduced.addEventListener('change', mediaChanged);
    document.addEventListener('visibilitychange', visibilityChanged);
    // The cardinal letters use the mono web font; repaint once it is ready.
    document.fonts?.ready.then(() => { if (!disposed) repaint(); });
    theme();
    mediaChanged();

    return {
      select(index, color, motion) {
        selected = index;
        hue = color;
        if (motion && !reduced.matches) {
          const now = performance.now();
          pulseStart = now;
          lockUntil = now + 2600;
          ripples.push({ t0: now, strength: 0.9 });
        }
        invalidate();
      },
      destroy() {
        disposed = true;
        cancelAnimationFrame(frame);
        resize.disconnect();
        observer?.disconnect();
        themeObserver.disconnect();
        document.removeEventListener('visibilitychange', visibilityChanged);
        reduced.removeEventListener('change', mediaChanged);
        toggle.removeEventListener('click', toggleMotion);
        canvas.removeEventListener('pointerdown', pointerDown);
        canvas.removeEventListener('pointermove', dragMove);
        canvas.removeEventListener('pointerup', pointerUp);
        canvas.removeEventListener('pointercancel', pointerUp);
        map.removeEventListener('pointermove', pointerMove);
        map.removeEventListener('pointerleave', pointerLeave);
        map.removeEventListener('focusin', focusCheck);
        map.removeEventListener('focusout', focusCheck);
        map.classList.remove('has-radar', 'radar-ready');
        tools.hidden = true;
        canvas.remove();
      },
    };
  };
})();
