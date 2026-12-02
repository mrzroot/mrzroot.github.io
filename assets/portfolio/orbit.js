(() => {
  const fullTurn = Math.PI * 2;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

  window.mountMrzOrbit = function mountMrzOrbit(map, buttons, toggle, reduced) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx || !window.ResizeObserver) return null;
    const backdrop = document.createElement('canvas');
    const backdropContext = backdrop.getContext('2d');
    canvas.className = 'atlas-radar';
    canvas.setAttribute('aria-hidden', 'true');
    map.prepend(canvas);
    map.classList.add('has-radar');
    const tools = toggle.closest('.atlas-orbit-tools');
    tools.hidden = false;

    let width = 0, height = 0, frame = 0, previous = 0;
    let phase = -0.77, scan = -1.5, astrolabeAngle = 0.25;
    let orbitVel = 0, selected = 0, pulseStart = -Infinity;
    let deckSonar = -Infinity, targetScanBoost = 0;
    let dragging = false, dragMoved = false, lastDragX = 0;
    let onscreen = true, overButton = false, keyboard = false, disposed = false;
    let palette, hue = 38, deckDirty = true, isLight = false;

    // 68 parallax twinkling stars + subtle constellation links for dark mode
    const stars = Array.from({ length: 68 }, (_, i) => ({
      rx: ((i * 73 + 17) % 97) / 97,
      ry: ((i * 41 + 29) % 89) / 89 * 0.52,
      r: 0.55 + (i % 4) * 0.38,
      twinkle: i * 0.87,
    }));
    const constellations = [[2, 9], [9, 14], [14, 21], [27, 34], [34, 41], [48, 53], [53, 61]];

    // 36 drifting sea-mist / golden dust motes illuminated as the beam passes
    const motes = Array.from({ length: 36 }, (_, i) => ({
      angle: (i / 36) * fullTurn,
      radius: 0.24 + ((i * 37) % 88) / 100,
      elev: 0.03 + ((i * 19) % 26) / 100,
      speed: 0.000035 + (i % 5) * 0.000016,
      r: 0.9 + (i % 3) * 0.55,
    }));

    const nodes = buttons.map((button, index) => ({
      button,
      index,
      elevation: index % 2 ? 0.20 : 0.10,
      x: 0, y: 0, baseX: 0, baseY: 0, near: 0, heading: 0,
    }));

    function theme() {
      isLight = document.documentElement.getAttribute('data-theme') === 'light';
      palette = isLight
        ? {
            ink: '15,76,129',
            brass: '180,108,32',
            beam: '217,119,6',
            beamWarm: '254,240,195',
            telemetry: '15,76,129',
            rim: '#7a5c3c',
            deck: '#d9e6f0',
            lower: '#a9c1d4',
            upper: '#eef5fa',
            skyTint: 'rgba(15, 76, 129, 0.12)',
            shoalDark: '#5b6c7d',
            shoalMid: '#8a99a8',
            towerLight: '#f8fafc',
            towerMid: '#cbd5e1',
            towerDark: '#7c8b9c',
            towerBand: '#b93829',
            cupola: '#1f6e6c',
            hub: '#d97706',
            hubGlow: '#fff7d6',
            swell: '15,76,129',
          }
        : {
            ink: '228,188,122',
            brass: '245,185,81',
            beam: '255,214,132',
            beamWarm: '255,248,220',
            telemetry: '56,189,248',
            rim: '#b88e58',
            deck: '#0e2235',
            lower: '#050c16',
            upper: '#1b3b54',
            skyTint: 'rgba(56, 189, 248, 0.16)',
            shoalDark: '#0a141f',
            shoalMid: '#1f3245',
            towerLight: '#f3e7d3',
            towerMid: '#bfa98a',
            towerDark: '#5a5045',
            towerBand: '#a83333',
            cupola: '#2a6f6a',
            hub: '#f5b951',
            hubGlow: '#fff9de',
            swell: '148,184,224',
          };
      deckDirty = true;
      invalidate();
    }

    function project(x, z, elevation) {
      const factor = 1 + z * 0.11;
      return [
        width * 0.50 + x * width * 0.352 * factor,
        height * 0.54 + (0.82 * z - elevation) * height * 0.33 * factor,
      ];
    }

    function polar(radius, angle, elevation) {
      return project(radius * Math.cos(angle), radius * Math.sin(angle), elevation);
    }

    function path(points, context = ctx) {
      context.beginPath();
      for (const [index, point] of points.entries()) {
        if (index) context.lineTo(point[0], point[1]);
        else context.moveTo(point[0], point[1]);
      }
    }

    function arc(radius, start, end, elevation, steps = 36) {
      return Array.from({ length: steps + 1 }, (_, i) =>
        polar(radius, start + ((end - start) * i) / steps, elevation),
      );
    }

    function circle(radius, elevation, rgb, alpha, context = ctx, lineWidth = 1) {
      path(arc(radius, 0, fullTurn, elevation, 72), context);
      context.strokeStyle = 'rgba(' + rgb + ',' + alpha + ')';
      context.lineWidth = lineWidth;
      context.stroke();
    }

    function stage() {
      const context = backdropContext;
      context.clearRect(0, 0, width, height);

      // Atmospheric sky glow behind the observatory deck
      const sky = context.createRadialGradient(
        width * 0.5, height * 0.34, 12,
        width * 0.5, height * 0.5, width * 0.68,
      );
      sky.addColorStop(0, palette.skyTint);
      sky.addColorStop(1, 'rgba(0, 0, 0, 0)');
      context.fillStyle = sky;
      context.fillRect(0, 0, width, height);

      // 3D beveled brass astrolabe rim wall
      const top = arc(1.22, 0, fullTurn, -0.08, 84);
      const rimTop = arc(1.22, 0, Math.PI, -0.08, 48);
      const rimBase = arc(1.22, Math.PI, 0, -0.195, 48);
      path([...rimTop, ...rimBase], context);
      context.closePath();
      context.fillStyle = palette.lower;
      context.fill();
      context.strokeStyle = palette.rim;
      context.lineWidth = 1.2;
      context.stroke();

      // Main tilted observatory compass deck
      const surface = context.createRadialGradient(
        width * 0.5, height * 0.44, width * 0.04,
        width * 0.5, height * 0.54, width * 0.55,
      );
      surface.addColorStop(0, palette.upper);
      surface.addColorStop(0.58, palette.deck);
      surface.addColorStop(1, palette.lower);
      path(top, context);
      context.closePath();
      context.fillStyle = surface;
      context.fill();
      context.strokeStyle = palette.rim;
      context.lineWidth = 1.2;
      context.stroke();

      // Radial compass spokes (12 primary rhumb lines)
      for (let i = 0; i < 12; i++) {
        const angle = (i * fullTurn) / 12;
        path([polar(0.22, angle, -0.078), polar(1.16, angle, -0.078)], context);
        context.strokeStyle = 'rgba(' + palette.ink + ',' + (i % 3 === 0 ? 0.34 : 0.16) + ')';
        context.lineWidth = i % 3 === 0 ? 1.1 : 0.8;
        context.stroke();
      }

      // 72-degree precision compass rim ticks
      for (let i = 0; i < 72; i++) {
        const angle = (i * fullTurn) / 72;
        const inner = i % 6 === 0 ? 1.09 : i % 2 === 0 ? 1.135 : 1.165;
        path([polar(inner, angle, -0.074), polar(1.205, angle, -0.074)], context);
        context.strokeStyle = 'rgba(' + palette.ink + ',' + (i % 6 === 0 ? 0.72 : 0.25) + ')';
        context.lineWidth = i % 6 === 0 ? 1.3 : 0.8;
        context.stroke();
      }

      // Concentric maritime latitude rings
      for (const [radius, alpha] of [[0.24, 0.36], [0.44, 0.24], [0.64, 0.32], [0.84, 0.24], [1.04, 0.42], [1.10, 0.18]]) {
        circle(radius, -0.077, palette.ink, alpha, context);
      }
      // Subtle upper orbital reference tracks
      for (const radius of [0.76, 1.02]) circle(radius, 0.14, palette.telemetry, 0.22, context);

      // Engraved Cardinal Direction Markers (E, S, W, N) on deck
      context.save();
      context.font = '700 ' + Math.max(9, Math.round(width * 0.014)) + 'px monospace';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillStyle = 'rgba(' + palette.brass + ', 0.78)';
      const cardinals = [['E', 0], ['S', Math.PI * 0.5], ['W', Math.PI], ['N', Math.PI * 1.5]];
      for (const [label, ang] of cardinals) {
        const [cx, cy] = polar(1.06, ang, -0.074);
        context.fillText(label, cx, cy);
      }
      context.restore();
    }

    function drawAtmosphere(now, dt, rotating) {
      if (!isLight) {
        // Twinkling sky stars + faint constellation filigree in Midnight Observatory mode
        ctx.save();
        ctx.strokeStyle = 'rgba(148, 184, 224, 0.09)';
        ctx.lineWidth = 0.75;
        for (const [a, b] of constellations) {
          const sa = stars[a], sb = stars[b];
          ctx.beginPath();
          ctx.moveTo(sa.rx * width, sa.ry * height);
          ctx.lineTo(sb.rx * width, sb.ry * height);
          ctx.stroke();
        }
        for (const s of stars) {
          const alpha = 0.2 + 0.48 * (0.5 + 0.5 * Math.sin(now * 0.0015 + s.twinkle));
          ctx.fillStyle = 'rgba(255, 246, 222,' + alpha.toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(s.rx * width, s.ry * height, s.r, 0, fullTurn);
          ctx.fill();
        }
        ctx.restore();
      }

      // Concentric ocean swell ripples & rotating inner brass astrolabe vernier ring
      const swellPhase = (now * 0.00028) % 1;
      for (let k = 0; k < 2; k++) {
        const p = (swellPhase + k * 0.5) % 1;
        const swellR = 0.16 + p * 0.88;
        const alpha = (1 - p) * (isLight ? 0.18 : 0.22);
        circle(swellR, -0.074, palette.swell, alpha.toFixed(3), ctx, 1.1);
      }

      // Counter-rotating astronomical inner vernier chords (hexagonal astrolabe geometry)
      ctx.save();
      ctx.strokeStyle = 'rgba(' + palette.brass + ',' + (isLight ? '0.18' : '0.22') + ')';
      ctx.lineWidth = 0.9;
      ctx.setLineDash([4, 6]);
      const chordR = 0.64;
      path(arc(chordR, astrolabeAngle, astrolabeAngle + fullTurn, -0.072, 6), ctx);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 6; i++) {
        const a = astrolabeAngle + (i * fullTurn) / 6;
        const [px, py] = polar(chordR, a, -0.072);
        ctx.fillStyle = 'rgba(' + palette.brass + ', 0.65)';
        ctx.beginPath();
        ctx.arc(px, py, 2.1, 0, fullTurn);
        ctx.fill();
      }
      ctx.restore();

      // Golden dust / sea-mist motes lit up when either Fresnel beam sweeps over them
      for (const m of motes) {
        if (rotating) m.angle = (m.angle + dt * m.speed) % fullTurn;
        const [mx, my] = polar(m.radius, m.angle, m.elev + Math.sin(now * 0.0011 + m.radius * 7) * 0.022);
        const diff1 = Math.acos(clamp(Math.cos(m.angle - scan), -1, 1));
        const diff2 = Math.acos(clamp(Math.cos(m.angle - (scan + Math.PI)), -1, 1));
        const lit = Math.max(diff1 < 0.45 ? 1 - diff1 / 0.45 : 0, diff2 < 0.28 ? (1 - diff2 / 0.28) * 0.5 : 0);
        const alpha = (isLight ? 0.15 : 0.14) + lit * 0.78;
        ctx.fillStyle = 'rgba(' + (lit > 0.2 ? palette.beam : palette.ink) + ',' + alpha.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(mx, my, m.r * (1 + lit * 0.75), 0, fullTurn);
        ctx.fill();
      }

      // Click-on-deck interactive Fresnel sonar pulse
      const sonarAge = now - deckSonar;
      if (!reduced.matches && sonarAge < 950) {
        const sp = clamp(sonarAge / 950, 0, 1);
        circle(0.18 + sp * 1.02, -0.07, palette.beam, ((1 - sp) * 0.68).toFixed(3), ctx, 1.8);
      }
    }

    function lighthouseBeam() {
      const [lampX, lampY] = project(0, 0, 0.305);
      const [farX, farY] = polar(1.24, scan, -0.065);
      const [leftX, leftY] = polar(1.24, scan - 0.32, -0.065);
      const [rightX, rightY] = polar(1.24, scan + 0.16, -0.065);

      ctx.save();
      const grad = ctx.createRadialGradient(lampX, lampY, 6, lampX, lampY, width * 0.5);
      grad.addColorStop(0, 'rgba(' + palette.beamWarm + ',' + (isLight ? '0.42' : '0.52') + ')');
      grad.addColorStop(0.28, 'rgba(' + palette.beam + ',' + (isLight ? '0.18' : '0.24') + ')');
      grad.addColorStop(0.76, 'rgba(' + palette.beam + ', 0.05)');
      grad.addColorStop(1, 'rgba(' + palette.beam + ', 0)');

      ctx.beginPath();
      ctx.moveTo(lampX, lampY);
      ctx.lineTo(leftX, leftY);
      for (const pt of arc(1.24, scan - 0.32, scan + 0.16, -0.065, 16)) ctx.lineTo(pt[0], pt[1]);
      ctx.lineTo(rightX, rightY);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Secondary opposing Fresnel beam
      const [oppLx, oppLy] = polar(1.06, scan + Math.PI - 0.17, -0.065);
      const [oppRx, oppRy] = polar(1.06, scan + Math.PI + 0.13, -0.065);
      ctx.beginPath();
      ctx.moveTo(lampX, lampY);
      ctx.lineTo(oppLx, oppLy);
      ctx.lineTo(oppRx, oppRy);
      ctx.closePath();
      ctx.fillStyle = 'rgba(' + palette.beam + ',' + (isLight ? '0.07' : '0.10') + ')';
      ctx.fill();

      // Crisp horizon sweep axis
      ctx.beginPath();
      ctx.moveTo(lampX, lampY);
      ctx.lineTo(farX, farY);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = 'rgba(' + palette.beamWarm + ',' + (isLight ? '0.45' : '0.62') + ')';
      ctx.stroke();

      // Horizontal anamorphic Fresnel glint through lantern core
      const flare = ctx.createLinearGradient(lampX - 28, lampY, lampX + 28, lampY);
      flare.addColorStop(0, 'rgba(' + palette.beamWarm + ', 0)');
      flare.addColorStop(0.5, 'rgba(' + palette.beamWarm + ', 0.85)');
      flare.addColorStop(1, 'rgba(' + palette.beamWarm + ', 0)');
      ctx.strokeStyle = flare;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(lampX - 28, lampY);
      ctx.lineTo(lampX + 28, lampY);
      ctx.stroke();
      ctx.restore();
    }

    function lighthouseTower(now) {
      const [bx, by] = project(0, 0, -0.035);
      const [mx, my] = project(0, 0, 0.235);
      const [lx, ly] = project(0, 0, 0.305);
      const [tx, ty] = project(0, 0, 0.405);

      const baseR = clamp(width * 0.033, 14, 25);
      const topR = baseR * 0.60;

      ctx.save();
      // Terraced rocky island shoal + animated surf-foam ellipse
      const foamPulse = 0.005 * Math.sin(now * 0.0024);
      circle(0.185 + foamPulse, -0.05, palette.beamWarm, isLight ? 0.35 : 0.22, ctx, 1.4);
      path(arc(0.16, 0, fullTurn, -0.04, 28));
      ctx.fillStyle = palette.shoalDark;
      ctx.fill();
      path(arc(0.125, 0, fullTurn, -0.025, 24));
      ctx.fillStyle = palette.shoalMid;
      ctx.fill();
      circle(0.162, -0.04, palette.brass, 0.52);

      // Tapered stoneware shaft with 3D cylindrical highlight & shadow
      const shaftGrad = ctx.createLinearGradient(bx - baseR, by, bx + baseR, by);
      shaftGrad.addColorStop(0, palette.towerDark);
      shaftGrad.addColorStop(0.36, palette.towerLight);
      shaftGrad.addColorStop(0.68, palette.towerMid);
      shaftGrad.addColorStop(1, palette.towerDark);

      ctx.beginPath();
      ctx.moveTo(bx - baseR, by);
      ctx.lineTo(mx - topR, my);
      ctx.lineTo(mx + topR, my);
      ctx.lineTo(bx + baseR, by);
      ctx.closePath();
      ctx.fillStyle = shaftGrad;
      ctx.fill();

      // Fine horizontal stonework masonry courses
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 0.8;
      for (const f of [0.22, 0.72]) {
        const yy = by + (my - by) * f;
        const rr = baseR + (topR - baseR) * f;
        ctx.beginPath();
        ctx.moveTo(bx - rr, yy);
        ctx.lineTo(bx + rr, yy);
        ctx.stroke();
      }

      // Dual classic maritime crimson band
      const bandY1 = by + (my - by) * 0.36;
      const bandY2 = by + (my - by) * 0.56;
      const r1 = baseR + (topR - baseR) * 0.36;
      const r2 = baseR + (topR - baseR) * 0.56;
      ctx.beginPath();
      ctx.moveTo(bx - r1, bandY1);
      ctx.lineTo(bx - r2, bandY2);
      ctx.lineTo(bx + r2, bandY2);
      ctx.lineTo(bx + r1, bandY1);
      ctx.closePath();
      ctx.fillStyle = palette.towerBand;
      ctx.fill();

      // Warm lit recessed vertical observation windows along tower shaft
      ctx.fillStyle = '#fde68a';
      for (const wf of [0.28, 0.66]) {
        const wy = by + (my - by) * wf;
        ctx.fillRect(bx - 1.5, wy - 4, 3, 6);
      }

      // Corbeled gallery balcony ring + miniature balustrade railings
      const galW = topR * 2.75;
      ctx.fillStyle = palette.rim;
      ctx.beginPath();
      ctx.roundRect(mx - galW / 2, my - 3.5, galW, 5.5, 2.5);
      ctx.fill();
      ctx.strokeStyle = palette.rim;
      ctx.lineWidth = 1;
      for (let i = -3; i <= 3; i++) {
        const rx = mx + (i / 3) * (galW * 0.44);
        ctx.beginPath();
        ctx.moveTo(rx, my - 3.5);
        ctx.lineTo(rx, my - 8);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(mx - galW * 0.46, my - 8);
      ctx.lineTo(mx + galW * 0.46, my - 8);
      ctx.stroke();

      // Multi-pane Fresnel glass lantern housing + rotating prism bars
      const glassW = topR * 1.56;
      const glassH = Math.max(11, my - ly + 6);
      ctx.fillStyle = isLight ? 'rgba(255, 238, 185, 0.55)' : 'rgba(255, 244, 204, 0.30)';
      ctx.strokeStyle = palette.rim;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.rect(mx - glassW / 2, ly - glassH * 0.46, glassW, glassH);
      ctx.fill();
      ctx.stroke();
      // Internal rotating prism mullions
      for (const frac of [-0.25, 0.25]) {
        const px = mx + glassW * frac * Math.cos(scan);
        ctx.beginPath();
        ctx.moveTo(px, ly - glassH * 0.46);
        ctx.lineTo(px, ly + glassH * 0.54);
        ctx.stroke();
      }

      // Copper cupola dome roof + brass lightning finial spire
      ctx.fillStyle = palette.cupola;
      ctx.beginPath();
      ctx.moveTo(mx - glassW * 0.64, ly - glassH * 0.46);
      ctx.quadraticCurveTo(tx, ty + 2, mx + glassW * 0.64, ly - glassH * 0.46);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = palette.rim;
      ctx.stroke();

      // Spire + brass finial ball
      ctx.beginPath();
      ctx.moveTo(tx, ty + 1);
      ctx.lineTo(tx, ty - 7);
      ctx.strokeStyle = palette.rim;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = palette.hub;
      ctx.beginPath();
      ctx.arc(tx, ty - 1, 2.2, 0, fullTurn);
      ctx.fill();

      // Breathing Fresnel lantern core bloom
      const pulse = 1 + Math.sin(now * 0.0034) * 0.14;
      const haloR = clamp(width * 0.052, 24, 46) * pulse;
      const core = ctx.createRadialGradient(lx, ly, 1, lx, ly, haloR);
      core.addColorStop(0, palette.hubGlow);
      core.addColorStop(0.28, 'rgba(' + palette.beam + ', 0.78)');
      core.addColorStop(0.65, 'rgba(' + palette.beam + ', 0.16)');
      core.addColorStop(1, 'rgba(' + palette.beam + ', 0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(lx, ly, haloR, 0, fullTurn);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(lx, ly, clamp(topR * 0.35, 3, 5.5), 0, fullTurn);
      ctx.fill();
      ctx.restore();
    }

    function render(now) {
      frame = 0;
      if (!onscreen || !width || disposed || document.hidden) return;
      const dt = previous ? clamp(now - previous, 0, 45) : 0;
      previous = now;
      const rotating = !pauseRequested() && !overButton && !keyboard && !dragging;

      if (!reduced.matches) {
        if (Math.abs(orbitVel) > 0.00001) {
          phase = (phase + orbitVel * dt) % fullTurn;
          orbitVel *= Math.pow(0.92, dt / 16.6);
        } else if (rotating) {
          phase = (phase + dt * 0.000105) % fullTurn;
        }
        if (rotating) {
          scan = (scan + dt * (0.00072 + targetScanBoost)) % fullTurn;
          astrolabeAngle = (astrolabeAngle - dt * 0.00007) % fullTurn;
          targetScanBoost *= 0.94;
        }
      }

      ctx.clearRect(0, 0, width, height);
      if (deckDirty) {
        stage();
        deckDirty = false;
      }
      ctx.drawImage(backdrop, 0, 0, width, height);
      drawAtmosphere(now, dt, rotating);
      lighthouseBeam();

      const labelWidths = nodes.map((node) => node.button.offsetWidth * 0.5);
      for (const node of nodes) {
        const angle = phase + (node.index * fullTurn) / nodes.length;
        const radius = nodes.length === 1 ? 0.8 : 0.96;
        const x = radius * Math.cos(angle), z = radius * Math.sin(angle);
        const rise = node.elevation + Math.sin(phase * 2 + node.index) * 0.036;
        [node.x, node.y] = project(x, z, rise);
        [node.baseX, node.baseY] = project(x, z, -0.072);
        node.near = z;
        node.heading = angle;
      }

      const ordered = [...nodes].sort((a, b) => a.near - b.near);
      const rayAge = now - pulseStart;
      const [lx0, ly0] = project(0, 0, 0.305);

      for (const node of ordered) {
        const active = node.index === selected;
        // Vertical mooring stem
        path([[node.baseX, node.baseY], [node.x, node.y]]);
        ctx.strokeStyle = 'rgba(' + palette.ink + ',' + (active ? 0.82 : 0.32) + ')';
        ctx.lineWidth = active ? 1.4 : 1.05;
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(node.baseX, node.baseY, active ? 5 : 3.8, active ? 2.8 : 2.1, 0, 0, fullTurn);
        ctx.fillStyle = active ? palette.hub : palette.rim;
        ctx.fill();

        const alignment = Math.acos(clamp(Math.cos(node.heading - scan), -1, 1));
        if (alignment < 0.4) {
          const glow = 1 - alignment / 0.4;
          ctx.beginPath();
          ctx.ellipse(node.baseX, node.baseY, 4 + glow * 13, 2.2 + glow * 6.5, 0, 0, fullTurn);
          ctx.strokeStyle = 'rgba(' + palette.beamWarm + ',' + (0.85 * glow).toFixed(3) + ')';
          ctx.stroke();
        }

        if (active) {
          // Curved Great-Circle quadratic Bézier arc from Fresnel lantern to active mooring point
          const ctrlX = (lx0 + node.baseX) * 0.5;
          const ctrlY = Math.min(ly0, node.baseY) - Math.max(22, Math.abs(node.baseX - lx0) * 0.16);
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(lx0, ly0);
          ctx.quadraticCurveTo(ctrlX, ctrlY, node.baseX, node.baseY);
          ctx.strokeStyle = 'rgba(' + palette.telemetry + ', 0.85)';
          ctx.lineWidth = 1.7;
          ctx.stroke();

          if (!reduced.matches && rayAge < 820) {
            const p = clamp(rayAge / 760, 0, 1);
            const omt = 1 - p;
            const px = omt * omt * lx0 + 2 * omt * p * ctrlX + p * p * node.baseX;
            const py = omt * omt * ly0 + 2 * omt * p * ctrlY + p * p * node.baseY;
            ctx.fillStyle = palette.hubGlow;
            ctx.beginPath();
            ctx.arc(px, py, 3.6, 0, fullTurn);
            ctx.fill();

            ctx.beginPath();
            ctx.ellipse(node.baseX, node.baseY, 6 + p * 26, 3 + p * 13, 0, 0, fullTurn);
            ctx.strokeStyle = 'rgba(' + palette.beam + ',' + ((1 - p) * 0.78).toFixed(3) + ')';
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
          ctx.restore();
        }

        const halfLabel = labelWidths[node.index];
        node.button.style.setProperty('--radar-x', clamp(node.x, halfLabel + 6, width - halfLabel - 6) + 'px');
        node.button.style.setProperty('--radar-y', clamp(node.y, 26, height - 26) + 'px');
        node.button.style.setProperty('--radar-z', String(Math.round(12 + node.near * 5) + (active ? 13 : 0)));
      }

      lighthouseTower(now);
      map.classList.add('radar-ready');
      const animating =
        rotating ||
        Math.abs(orbitVel) > 0.00001 ||
        (!reduced.matches && (rayAge < 820 || now - deckSonar < 950));
      if (animating) invalidate();
      else previous = 0;
    }

    function invalidate() {
      if (!frame && width && onscreen && !disposed && !document.hidden) frame = requestAnimationFrame(render);
    }

    function updateMotion() {
      toggle.setAttribute('aria-pressed', String(pauseRequested()));
      invalidate();
    }

    function pauseRequested() {
      return reduced.matches || toggle.dataset.paused === 'true';
    }

    function toggleMotion() {
      toggle.dataset.paused = String(toggle.dataset.paused !== 'true');
      updateMotion();
    }

    function mediaChanged() {
      toggle.disabled = reduced.matches;
      updateMotion();
    }

    function pointerDown(event) {
      if (event.target.closest('.atlas-point, .atlas-orbit-tools')) return;
      dragging = true;
      dragMoved = false;
      lastDragX = event.clientX;
      orbitVel = 0;
      canvas.setPointerCapture?.(event.pointerId);
    }

    function pointerMove(event) {
      if (!dragging) return;
      const dx = event.clientX - lastDragX;
      if (Math.abs(dx) > 2) dragMoved = true;
      lastDragX = event.clientX;
      const delta = (dx / Math.max(240, width)) * Math.PI * 1.4;
      phase = (phase + delta) % fullTurn;
      orbitVel = clamp(delta / 16, -0.006, 0.006);
      invalidate();
    }

    function pointerUp(event) {
      if (!dragging) return;
      dragging = false;
      canvas.releasePointerCapture?.(event.pointerId);
      if (!dragMoved && !reduced.matches) {
        deckSonar = performance.now();
        targetScanBoost = 0.0035;
      }
      invalidate();
    }

    function pointerCheck(event) {
      overButton = event.type !== 'pointerleave' && event.target.closest('.atlas-point') !== null;
      invalidate();
    }

    function focusCheck(event) {
      keyboard = Boolean(
        (event.type === 'focusout' ? event.relatedTarget : event.target)?.closest('.atlas-point:focus-visible'),
      );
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
      canvas.width = backdrop.width = Math.round(width * dpr);
      canvas.height = backdrop.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      backdropContext.setTransform(dpr, 0, 0, dpr, 0, 0);
      deckDirty = true;
      invalidate();
    });

    const observer =
      'IntersectionObserver' in window
        ? new IntersectionObserver(([entry]) => {
            onscreen = entry.isIntersecting;
            previous = 0;
            invalidate();
          }, { rootMargin: '40px' })
        : null;
    const themeObserver = new MutationObserver(theme);
    resize.observe(map);
    observer?.observe(map);
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    canvas.addEventListener('pointerdown', pointerDown);
    canvas.addEventListener('pointermove', pointerMove);
    canvas.addEventListener('pointerup', pointerUp);
    canvas.addEventListener('pointercancel', pointerUp);
    map.addEventListener('pointerover', pointerCheck);
    map.addEventListener('pointerleave', pointerCheck);
    map.addEventListener('focusin', focusCheck);
    map.addEventListener('focusout', focusCheck);
    toggle.addEventListener('click', toggleMotion);
    reduced.addEventListener('change', mediaChanged);
    document.addEventListener('visibilitychange', visibilityChanged);
    theme();
    mediaChanged();

    return {
      select(index, color, motion) {
        selected = index;
        hue = color;
        if (motion && !reduced.matches) pulseStart = performance.now();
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
        canvas.removeEventListener('pointermove', pointerMove);
        canvas.removeEventListener('pointerup', pointerUp);
        canvas.removeEventListener('pointercancel', pointerUp);
        map.removeEventListener('pointerover', pointerCheck);
        map.removeEventListener('pointerleave', pointerCheck);
        map.removeEventListener('focusin', focusCheck);
        map.removeEventListener('focusout', focusCheck);
        map.classList.remove('has-radar', 'radar-ready');
        tools.hidden = true;
        canvas.remove();
      },
    };
  };
})();
