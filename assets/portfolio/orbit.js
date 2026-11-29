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
    let phase = -0.77, scan = -1.5, selected = 0, pulseStart = -Infinity;
    let onscreen = true, overButton = false, keyboard = false, disposed = false;
    let palette, hue = 35, deckDirty = true;

    // Atmospheric stars & drifting golden dust motes
    const stars = Array.from({ length: 42 }, (_, i) => ({
      rx: ((i * 73 + 17) % 97) / 97,
      ry: ((i * 41 + 29) % 89) / 89 * 0.56,
      r: 0.6 + (i % 3) * 0.45,
      twinkle: i * 0.9,
    }));
    const motes = Array.from({ length: 28 }, (_, i) => ({
      angle: (i / 28) * fullTurn,
      radius: 0.25 + ((i * 37) % 85) / 100,
      elev: 0.04 + ((i * 19) % 24) / 100,
      speed: 0.00004 + (i % 5) * 0.000018,
      r: 1 + (i % 3) * 0.55,
    }));

    const nodes = buttons.map((button, index) => ({
      button,
      index,
      elevation: index % 2 ? 0.19 : 0.10,
      x: 0, y: 0, baseX: 0, baseY: 0, near: 0, heading: 0,
    }));

    function theme() {
      palette = {
        ink: '217,180,123',
        beam: '255,210,125',
        beamWarm: '255,244,205',
        rim: '#b58d5c',
        deck: '#132a36',
        lower: '#07141c',
        upper: '#244554',
        towerLight: '#eadbc2',
        towerDark: '#8c7a62',
        towerBand: '#a63a3a',
        hub: '#eeba70',
        hubGlow: '#fff7d6',
      };
      deckDirty = true;
      invalidate();
    }

    function project(x, z, elevation) {
      const factor = 1 + z * 0.105;
      return [
        width * 0.50 + x * width * 0.351 * factor,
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

    function circle(radius, elevation, rgb, alpha, context = ctx) {
      path(arc(radius, 0, fullTurn, elevation, 64), context);
      context.strokeStyle = 'rgba(' + rgb + ',' + alpha + ')';
      context.lineWidth = 1;
      context.stroke();
    }

    function stage() {
      const context = backdropContext;
      context.clearRect(0, 0, width, height);

      // Subtle night-sea horizon gradient behind the compass deck
      const sky = context.createRadialGradient(
        width * 0.5, height * 0.35, 10,
        width * 0.5, height * 0.5, width * 0.65,
      );
      sky.addColorStop(0, 'rgba(36, 74, 92, 0.28)');
      sky.addColorStop(1, 'rgba(7, 20, 28, 0)');
      context.fillStyle = sky;
      context.fillRect(0, 0, width, height);

      const top = arc(1.22, 0, fullTurn, -0.08, 72);
      const rimTop = arc(1.22, 0, Math.PI, -0.08);
      const rimBase = arc(1.22, Math.PI, 0, -0.19);
      path([...rimTop, ...rimBase], context);
      context.closePath();
      context.fillStyle = palette.lower;
      context.fill();
      context.strokeStyle = palette.rim;
      context.lineWidth = 1;
      context.stroke();

      const surface = context.createLinearGradient(0, height * 0.15, 0, height * 0.9);
      surface.addColorStop(0, palette.upper);
      surface.addColorStop(0.55, palette.deck);
      surface.addColorStop(1, palette.lower);
      path(top, context);
      context.closePath();
      context.fillStyle = surface;
      context.fill();
      context.strokeStyle = palette.rim;
      context.stroke();

      for (let i = 0; i < 12; i++) {
        const angle = (i * fullTurn) / 12;
        path([polar(0.2, angle, -0.078), polar(1.16, angle, -0.078)], context);
        context.strokeStyle = 'rgba(' + palette.ink + ',.2)';
        context.stroke();
      }
      for (let i = 0; i < 60; i++) {
        const angle = (i * fullTurn) / 60;
        path([polar(i % 5 === 0 ? 1.1 : 1.15, angle, -0.075), polar(1.2, angle, -0.075)], context);
        context.strokeStyle = 'rgba(' + palette.ink + ',' + (i % 5 === 0 ? 0.6 : 0.26) + ')';
        context.stroke();
      }
      for (const radius of [0.24, 0.43, 0.63, 0.83, 1.03]) circle(radius, -0.078, palette.ink, 0.28, context);
      for (const radius of [0.76, 1.02]) circle(radius, 0.14, palette.ink, 0.36, context);
    }

    function drawAtmosphere(now, dt, rotating) {
      // Twinkling sky stars
      for (const s of stars) {
        const alpha = 0.22 + 0.35 * (0.5 + 0.5 * Math.sin(now * 0.0014 + s.twinkle));
        ctx.fillStyle = 'rgba(255, 244, 214,' + alpha.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(s.rx * width, s.ry * height, s.r, 0, fullTurn);
        ctx.fill();
      }

      // Dust motes that catch the warm lighthouse beam when it sweeps over them
      for (const m of motes) {
        if (rotating) m.angle = (m.angle + dt * m.speed) % fullTurn;
        const [mx, my] = polar(m.radius, m.angle, m.elev + Math.sin(now * 0.001 + m.radius * 6) * 0.02);
        const diff = Math.acos(clamp(Math.cos(m.angle - scan), -1, 1));
        const lit = diff < 0.45 ? 1 - diff / 0.45 : 0;
        const alpha = 0.12 + lit * 0.72;
        ctx.fillStyle = 'rgba(' + (lit > 0.2 ? palette.beamWarm : palette.ink) + ',' + alpha.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(mx, my, m.r * (1 + lit * 0.65), 0, fullTurn);
        ctx.fill();
      }
    }

    function lighthouseBeam() {
      const [lampX, lampY] = project(0, 0, 0.29);
      const [farX, farY] = polar(1.24, scan, -0.065);
      const [leftX, leftY] = polar(1.24, scan - 0.34, -0.065);
      const [rightX, rightY] = polar(1.24, scan + 0.14, -0.065);

      // Soft volumetric light cone projecting from the lantern room onto the compass deck
      ctx.save();
      const grad = ctx.createRadialGradient(lampX, lampY, 6, lampX, lampY, width * 0.48);
      grad.addColorStop(0, 'rgba(' + palette.beamWarm + ', 0.46)');
      grad.addColorStop(0.28, 'rgba(' + palette.beam + ', 0.20)');
      grad.addColorStop(0.75, 'rgba(' + palette.beam + ', 0.05)');
      grad.addColorStop(1, 'rgba(' + palette.beam + ', 0)');

      ctx.beginPath();
      ctx.moveTo(lampX, lampY);
      ctx.lineTo(leftX, leftY);
      for (const pt of arc(1.24, scan - 0.34, scan + 0.14, -0.065, 14)) {
        ctx.lineTo(pt[0], pt[1]);
      }
      ctx.lineTo(rightX, rightY);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Secondary opposing soft bounce ray (real Fresnel rotating lens)
      const [oppL_x, oppL_y] = polar(0.95, scan + Math.PI - 0.18, -0.065);
      const [oppR_x, oppR_y] = polar(0.95, scan + Math.PI + 0.12, -0.065);
      ctx.beginPath();
      ctx.moveTo(lampX, lampY);
      ctx.lineTo(oppL_x, oppL_y);
      ctx.lineTo(oppR_x, oppR_y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(' + palette.beam + ', 0.06)';
      ctx.fill();

      // Crisp leading horizon ray
      ctx.beginPath();
      ctx.moveTo(lampX, lampY);
      ctx.lineTo(farX, farY);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(' + palette.beamWarm + ', 0.58)';
      ctx.stroke();
      ctx.restore();
    }

    function lighthouseTower(now) {
      const [bx, by] = project(0, 0, -0.04);
      const [mx, my] = project(0, 0, 0.22);
      const [lx, ly] = project(0, 0, 0.29);
      const [tx, ty] = project(0, 0, 0.37);

      const baseR = clamp(width * 0.032, 13, 24);
      const topR = baseR * 0.62;

      ctx.save();
      // Stone foundation plinth
      path(arc(0.15, 0, fullTurn, -0.035, 24));
      ctx.fillStyle = palette.lower;
      ctx.fill();
      circle(0.155, -0.035, palette.ink, 0.55);

      // Tapered lighthouse shaft with 3D cylindrical shading
      const shaftGrad = ctx.createLinearGradient(bx - baseR, by, bx + baseR, by);
      shaftGrad.addColorStop(0, palette.towerDark);
      shaftGrad.addColorStop(0.42, palette.towerLight);
      shaftGrad.addColorStop(1, '#584b3c');

      ctx.beginPath();
      ctx.moveTo(bx - baseR, by);
      ctx.lineTo(mx - topR, my);
      ctx.lineTo(mx + topR, my);
      ctx.lineTo(bx + baseR, by);
      ctx.closePath();
      ctx.fillStyle = shaftGrad;
      ctx.fill();

      // Classic maritime crimson band around mid-tower
      const bandY1 = by + (my - by) * 0.38;
      const bandY2 = by + (my - by) * 0.58;
      const r1 = baseR + (topR - baseR) * 0.38;
      const r2 = baseR + (topR - baseR) * 0.58;
      ctx.beginPath();
      ctx.moveTo(bx - r1, bandY1);
      ctx.lineTo(bx - r2, bandY2);
      ctx.lineTo(bx + r2, bandY2);
      ctx.lineTo(bx + r1, bandY1);
      ctx.closePath();
      ctx.fillStyle = palette.towerBand;
      ctx.fill();

      // Gallery balcony ring
      ctx.fillStyle = palette.rim;
      ctx.beginPath();
      ctx.roundRect(mx - topR * 1.28, my - 3, topR * 2.56, 5, 3);
      ctx.fill();

      // Lantern glass room
      const glassW = topR * 1.5;
      const glassH = Math.max(10, my - ly + 5);
      ctx.fillStyle = 'rgba(255, 243, 200, 0.28)';
      ctx.strokeStyle = palette.rim;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.rect(mx - glassW / 2, ly - glassH * 0.45, glassW, glassH);
      ctx.fill();
      ctx.stroke();

      // Copper cupola dome roof
      ctx.fillStyle = '#2d5a58';
      ctx.beginPath();
      ctx.moveTo(mx - glassW * 0.62, ly - glassH * 0.45);
      ctx.quadraticCurveTo(tx, ty - 4, mx + glassW * 0.62, ly - glassH * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = palette.rim;
      ctx.stroke();

      // Warm breathing Fresnel lantern core glow
      const pulse = 1 + Math.sin(now * 0.0032) * 0.14;
      const haloR = clamp(width * 0.048, 22, 42) * pulse;
      const core = ctx.createRadialGradient(lx, ly, 1, lx, ly, haloR);
      core.addColorStop(0, palette.hubGlow);
      core.addColorStop(0.26, 'rgba(' + palette.beam + ', 0.72)');
      core.addColorStop(0.65, 'rgba(' + palette.beam + ', 0.14)');
      core.addColorStop(1, 'rgba(' + palette.beam + ', 0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(lx, ly, haloR, 0, fullTurn);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(lx, ly, clamp(topR * 0.34, 3, 5.5), 0, fullTurn);
      ctx.fill();
      ctx.restore();
    }

    function render(now) {
      frame = 0;
      if (!onscreen || !width || disposed || document.hidden) return;
      const dt = previous ? clamp(now - previous, 0, 45) : 0;
      previous = now;
      const rotating = !pauseRequested() && !overButton && !keyboard;
      if (rotating) {
        phase = (phase + dt * 0.000105) % fullTurn;
        scan = (scan + dt * 0.00072) % fullTurn;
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
        const radius = nodes.length === 1 ? 0.8 : 1;
        const x = radius * Math.cos(angle), z = radius * Math.sin(angle);
        const rise = node.elevation + Math.sin(phase * 2 + node.index) * 0.036;
        [node.x, node.y] = project(x, z, rise);
        [node.baseX, node.baseY] = project(x, z, -0.07);
        node.near = z;
        node.heading = angle;
      }

      const ordered = [...nodes].sort((a, b) => a.near - b.near);
      const rayAge = now - pulseStart;
      for (const node of ordered) {
        const active = node.index === selected;
        path([[node.baseX, node.baseY], [node.x, node.y]]);
        ctx.strokeStyle = 'rgba(' + palette.ink + ',' + (active ? 0.78 : 0.32) + ')';
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(node.baseX, node.baseY, 4, 2.3, 0, 0, fullTurn);
        ctx.fillStyle = palette.rim;
        ctx.fill();

        const alignment = Math.acos(clamp(Math.cos(node.heading - scan), -1, 1));
        if (alignment < 0.38) {
          const glow = 1 - alignment / 0.38;
          ctx.beginPath();
          ctx.ellipse(node.baseX, node.baseY, 4 + glow * 11, 2 + glow * 6, 0, 0, fullTurn);
          ctx.strokeStyle = 'rgba(' + palette.beamWarm + ',' + (0.85 * glow) + ')';
          ctx.stroke();
        }
        if (active) {
          const [x0, y0] = project(0, 0, 0.29);
          path([[x0, y0], [node.baseX, node.baseY], [node.x, node.y]]);
          ctx.strokeStyle = 'hsl(' + hue + ' 62% 76% / .8)';
          ctx.lineWidth = 1.45;
          ctx.stroke();
          if (!reduced.matches && rayAge < 760) {
            const progress = clamp(rayAge / 700, 0, 1);
            const rx = x0 + (node.baseX - x0) * progress;
            const ry = y0 + (node.baseY - y0) * progress;
            ctx.fillStyle = palette.hubGlow;
            ctx.beginPath();
            ctx.arc(rx, ry, 3.2, 0, fullTurn);
            ctx.fill();
            // Expanding sonar ring at target base
            ctx.beginPath();
            ctx.ellipse(node.baseX, node.baseY, 5 + progress * 22, 3 + progress * 11, 0, 0, fullTurn);
            ctx.strokeStyle = 'rgba(' + palette.beamWarm + ',' + (1 - progress) * 0.7 + ')';
            ctx.stroke();
          }
        }
        const halfLabel = labelWidths[node.index];
        node.button.style.setProperty('--radar-x', clamp(node.x, halfLabel + 4, width - halfLabel - 4) + 'px');
        node.button.style.setProperty('--radar-y', clamp(node.y, 26, height - 26) + 'px');
        node.button.style.setProperty('--radar-z', String(Math.round(12 + node.near * 5) + (active ? 13 : 0)));
      }

      lighthouseTower(now);
      map.classList.add('radar-ready');
      if (rotating || (!reduced.matches && rayAge < 760)) invalidate();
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
