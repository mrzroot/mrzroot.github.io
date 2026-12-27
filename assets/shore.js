/*! © 2026 Mohammadreza Zare (mrzroot). All rights reserved. */
(async () => {
  const worker = typeof document === "undefined";
  const fa = !worker && document.documentElement.lang === "fa",
    tr = (en, ir) => (fa ? ir : en);
  const { sin, cos, PI, sqrt, max, min, abs } = Math,
    tau = PI * 2,
    rad = PI / 180;
  const clamp = (x) => max(0, min(1, x)),
    smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x));
  const day = 86400000,
    offset = 210 * 60000;
  const calendar = new Intl.DateTimeFormat(
    fa ? "fa-IR" : "en-US-u-ca-persian",
    { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" },
  );
  const month = new Intl.DateTimeFormat("en-u-ca-persian", {
    month: "numeric",
    timeZone: "UTC",
  });
  // Open-Meteo current values are 15-minute model estimates for Mashhad.
  function conditions(v) {
    if (!v || !Number.isInteger(v.time) || !Number.isInteger(v.weather_code)) return null;
    for (const [key, low, high] of [
      ["temperature_2m", -90, 65], ["precipitation", 0, 500], ["cloud_cover", 0, 100],
      ["wind_speed_10m", 0, 500], ["wind_gusts_10m", 0, 500], ["wind_direction_10m", 0, 360],
      ["visibility", 0, 500000], ["weather_code", 0, 99],
    ]) {
      if (!Number.isFinite(v[key]) || v[key] < low || v[key] > high) return null;
    }
    const code = v.weather_code;
    const snow = [71, 73, 75, 77, 85, 86].includes(code);
    const wet = snow || code >= 51 || v.precipitation > 0;
    const fog = code === 45 || code === 48;
    const wind = v.wind_speed_10m;
    const gust = max(wind, v.wind_gusts_10m);
    const clouds = v.cloud_cover / 100;
    return {
      time: v.time, temperature: v.temperature_2m, wind, snow,
      front: max(clouds, fog ? 0.85 : wet ? 0.65 : 0),
      mist: max(fog ? 0.8 : 0, smooth(1 - v.visibility / 5000)),
      fall: wet ? clamp(0.18 + 0.54 * sqrt(v.precipitation) + (code >= 95 ? 0.25 : 0)) : 0,
      drift: -sin(v.wind_direction_10m * rad) * min(1.6, wind / 28),
      gust: clamp((gust - wind) / 30),
      swell: clamp((wind + 0.25 * (gust - wind)) / 48),
      kind: code >= 95 ? "storm" : snow ? "snow" : wet ? "rain" : fog ? "fog" :
        clouds >= 0.8 ? "cloudy" : clouds > 0.2 ? "partly" : "clear",
    };
  }
  function sky(ms) {
    const year = new Date(ms).getUTCFullYear(),
      start = Date.UTC(year, 0);
    const g = (tau * (ms - start - day / 2)) / (Date.UTC(year + 1, 0) - start);
    // NOAA fractional-year approximation, Mashhad, Iran standard time.
    const eq =
      229.18 *
      (0.000075 +
        0.001868 * cos(g) -
        0.032077 * sin(g) -
        0.014615 * cos(2 * g) -
        0.040849 * sin(2 * g));
    const dec =
      0.006918 -
      0.399912 * cos(g) +
      0.070257 * sin(g) -
      0.006758 * cos(2 * g) +
      0.000907 * sin(2 * g) -
      0.002697 * cos(3 * g) +
      0.00148 * sin(3 * g);
    const hour =
      ((((ms - start) % day) / 60000 + eq + 4 * 59.61 - 210 - 720) * rad) / 4;
    const lat = 36.3 * rad;
    const alt =
      Math.asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(hour)) / rad;
    const phase =
      ((((ms - offset - Date.UTC(2000, 0, 6, 18, 14)) / day / 29.53058885) %
        1) +
        1) %
      1;
    const cold = (1 - cos(g - 3.55)) / 2;
    return {
      alt,
      hour,
      phase,
      cold,
      light: smooth((alt + 10) / 18),
      dusk: Math.exp(-((alt + 1) ** 2) / 40),
    };
  }
  // The upper limb meets a level horizon near -0.833 degrees including refraction.
  function horizon(midnight, rising) {
    let low = rising ? 0 : 720, high = low + 720;
    while (high - low > 1) {
      const minute = Math.floor((low + high) / 2);
      if ((sky(midnight + minute * 60000).alt >= -0.833) === rising) high = minute;
      else low = minute;
    }
    return high;
  }
  function timeLabel(minutes) {
    return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, "0")).join(":");
  }
  // Run the frame clock alongside the canvas, independent of main-thread scroll events.
  function animate(paint, ready) {
    let state, frameId, previous, t = 0, zoom = 0, from = 0, start = 0;
    function frame(ts) {
      frameId = undefined;
      if (previous !== undefined) t += min(0.1, (ts - previous) / 1000);
      previous = state.paused ? undefined : ts;
      const progress = state.paused || !state.open ? 1 : smooth((t - start) / 0.84);
      zoom = from + (Number(state.near) - from) * progress;
      paint({ ...state, t, magnification: zoom });
      if (ready) {
        ready();
        ready = null;
      }
      if (!state.paused) frameId = requestAnimationFrame(frame);
    }
    return next => {
      if (state?.near !== next.near) {
        from = zoom;
        start = t;
      }
      state = next;
      if (!state.visible) {
        if (frameId !== undefined) cancelAnimationFrame(frameId);
        frameId = previous = undefined;
      } else if (frameId === undefined) frameId = requestAnimationFrame(frame);
    };
  }
  if (worker) {
    self.postMessage(!!self.OffscreenCanvas && typeof requestAnimationFrame === "function");
    self.onmessage = ({ data: { stage, night, dawn } }) => {
      const update = animate(scene(stage, night, dawn), () => self.postMessage(null));
      dawn.close();
      self.onmessage = ({ data }) => update(data);
    };
    return;
  }

  function scene(stage, night, dawn) {
    function canvas(w, h) {
      if (worker) return new OffscreenCanvas(w, h).getContext("2d");
      const el = document.createElement("canvas");
      el.width = w;
      el.height = h;
      el.dir = "ltr";
      return el.getContext("2d");
    }
    const c = stage.getContext("2d"),
      base = canvas(1536, 1024),
      sea = canvas(1024, 192);
    let zoom, lastTime, climate, primed = false;
    function glow(ctx, x, y, r, color, strength) {
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, color);
      grad.addColorStop(1, color + "00");
      ctx.save();
      ctx.globalAlpha = strength;
      ctx.fillStyle = grad;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      ctx.restore();
    }
    function disc(ctx, x, y, r, color) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, tau);
      ctx.fillStyle = color;
      ctx.fill();
    }
    // Reconstruct the sky under the fixed moon once, preserving the local gradient.
    base.drawImage(night, 0, 0);
    const clearSky = base.getImageData(521, 118, 160, 160);
    const rgb = clearSky.data;
    for (let y = 0; y < 160; y++)
      for (let x = 0; x < 160; x++) {
        const w = smooth((80 - Math.hypot(x - 80, y - 80)) / 30);
        for (let channel = 0; channel < 3; channel++) {
          const left = y * 640 + channel,
            k = left + x * 4;
          rgb[k] +=
            w *
            (rgb[left] + ((rgb[left + 636] - rgb[left]) * x) / 159 - rgb[k]);
        }
      }
    let sourcePixels, weather, season;
    const water = sea.createImageData(1024, 192);
    const lunarDisc = canvas(96, 96);
    lunarDisc.drawImage(night, 557, 154, 88, 88, 0, 0, 96, 96);
    const craters = lunarDisc.getImageData(0, 0, 96, 96),
      lunarPixels = lunarDisc.createImageData(96, 96);
    function drawMoon(b, x, y, phase, visibility) {
      if (visibility < 0.005) return;
      const sx = sin(tau * phase),
        sz = -cos(tau * phase);
      const low = smooth((y - 277) / 245);
      // Project the light onto a sphere instead of cutting the moon with a straight edge.
      for (let i = 0; i < 96 * 96; i++) {
        const u = ((i % 96) - 47.5) / 48,
          v = (Math.floor(i / 96) - 47.5) / 48;
        const zz = 1 - u * u - v * v;
        if (zz <= 0) continue;
        const z = sqrt(zz),
          dot = u * sx + z * sz;
        const lit =
          smooth((dot + 0.055) / 0.15) * (0.66 + 0.34 * sqrt(max(0, dot)));
        const edge = clamp(zz * 20);
        const j = i * 4;
        for (let ch = 0; ch < 3; ch++) {
          const sample = craters.data[j + ch];
          const earth = 17 + ch * 14 + sample * 0.068;
          lunarPixels.data[j + ch] =
            earth + (sample * (1 - 0.16 * ch * low) - earth) * lit;
        }
        lunarPixels.data[j + 3] =
          edge *
          (24 * smooth((-weather.alt - 5) / 14) + 231 * clamp(lit * 1.46));
      }
      lunarDisc.putImageData(lunarPixels, 0, 0);
      b.save();
      b.translate(x, y);
      b.rotate(-0.24 * sx);
      b.globalAlpha = visibility * 0.92;
      b.drawImage(lunarDisc.canvas, -36, -36, 72, 72);
      b.restore();
    }

    function landscape(ms, live) {
      weather = sky(ms);
      if (live) weather.cold = smooth((20 - live.temperature) / 26);
      const { alt, hour, phase, cold, light, dusk } = weather;
      season = Math.floor((Number(month.format(ms)) - 1) / 3);
      const b = base;
      b.drawImage(night, 0, 0);
      b.putImageData(clearSky, 521, 118);
      const d = ms / day;
      weather.starAngle = (d * 1.0027379) % 1;
      const seasonal = clamp(0.41 + 0.29 * sin(d * 1.13) + 0.23 * cos(d * 0.47) +
        0.19 * sin(d * 2.32) + 0.15 * cold);
      const preview = climate === "auto" ? seasonal : climate === "clear" ? 0 : climate === "fog" ? 0.66 : 0.98;
      weather.front = live?.front ?? preview;
      weather.fall = live?.fall ?? smooth((preview - 0.67) / 0.27);
      weather.snow = live?.snow ?? (climate === "snow" || (climate === "auto" && season === 3));
      weather.mist = live?.mist ?? Number(climate === "fog");
      weather.live = live;
      b.globalAlpha = light;
      b.drawImage(dayPlate.canvas, 0, 0);
      b.globalAlpha = 1;
      const tint = b.createLinearGradient(0, 0, 0, 1024);
      tint.addColorStop(0, "#3067a5");
      tint.addColorStop(0.55, "#a1cbdf");
      tint.addColorStop(1, "#186c95");
      b.fillStyle = tint;
      b.globalAlpha = cold * 0.12 + light * smooth(alt / 40) * 0.12;
      b.fillRect(0, 0, 1536, 1024);
      b.globalAlpha = 1;
      const morning = hour < 0,
        x = 415 + 292 * sin(hour),
        ridge = 645 - x * 0.116;
      const y = ridge - 515 * sin(alt * rad);
      const haze = (1 - 0.96 * weather.front ** 3) * (1 - 0.72 * weather.mist);
      b.save();
      const skyColor = b.createLinearGradient(0, 0, 0, 720);
      skyColor.addColorStop(0, morning ? "#233f83" : "#402951");
      skyColor.addColorStop(0.72, morning ? "#fcaf82" : "#ff7245");
      skyColor.addColorStop(1, "#ed7e4900");
      b.fillStyle = skyColor;
      b.globalAlpha = dusk * 0.48;
      b.fillRect(0, 0, 1536, 720);
      b.globalAlpha = 1;
      b.globalCompositeOperation = "screen";
      glow(
        b,
        x,
        ridge,
        465,
        morning ? "#ffba87" : "#ff6633",
        dusk * 0.67 * haze,
      );
      b.beginPath();
      b.moveTo(0, 0);
      b.lineTo(900, 0);
      b.lineTo(900, 540);
      b.lineTo(0, 645);
      b.clip();
      const sunlight = smooth((alt + 4) / 8) * haze;
      glow(b, x, y, 175, "#ffca77", sunlight * 0.63);
      glow(b, x, y, 53, "#ffda91", sunlight * 0.94);
      b.globalAlpha = sunlight;
      disc(b, x, y, 17, "#fffacf");
      b.restore();
      const lunarHour = hour - phase * tau;
      const mx = 496 + 240 * sin(lunarHour),
        my = 565 - 390 * cos(lunarHour);
      const moon = (1 - cos(tau * phase)) / 2,
        moonlight =
          smooth((cos(lunarHour) - 0.09) / 0.2) * smooth((4 - alt) / 11) * haze;
      skies(b, x, y, mx, my, moonlight);
      weather.reflection = light * x + (1 - light) * mx;
      weather.glint = moon * moonlight + 0.65 * sunlight;
      glow(b, mx, my, 112, "#ffcba1", moon * moonlight * 0.22);
      drawMoon(b, mx, my, phase, moonlight);
      b.fillStyle = ["#71be94", "#ffbb44", "#d57438", "#c6dcff"][season];
      b.globalAlpha = 0.065 * light;
      b.fillRect(0, 0, 1536, 1024);
      b.fillStyle = "#455869";
      b.globalAlpha = weather.front ** 3 * 0.31;
      b.fillRect(0, 0, 1536, 1024);
      b.globalAlpha = 1;
      sea.drawImage(b.canvas, 0, 736, 1536, 288, 0, 0, 1024, 192);
      sourcePixels = sea.getImageData(0, 0, 1024, 192).data;
    }
    // Project directional wave trains into the foreground. Short waves travel more slowly.
    const waves = [
      [0.013, 0.066, 0.98, 4.1],
      [-0.022, 0.089, 1.19, 2.8],
      [0.031, 0.106, 1.36, 2.4],
      [-0.056, 0.18, 1.95, 1.9],
      [0.102, 0.27, 2.57, 1.2],
      [-0.17, 0.39, 3.34, 0.6],
      [0.38, 0.63, 4.6, 0.29],
      [-0.63, 0.97, 5.62, 0.15],
    ];
    // Pack all wave components for one column together for the inner shading loop.
    const count = waves.length, stride = 2 * count;
    const table = new Float32Array(1024 * stride);
    const kx = Float64Array.from(waves, w => w[0]);
    const ky = Float64Array.from(waves, w => w[1]);
    const reflectionMask = Float32Array.from({ length: 1024 }, (_, x) =>
      max(0, 1 - abs(x - 340) / 115),
    );
    const highlights = new Float32Array(1024),
      glints = new Float32Array(1024);
    // Perspective and shoreline are fixed. Compute them once instead of per frame.
    const edgeY = Float32Array.from({ length: 1024 }, (_, x) =>
      x < 335
        ? 0
        : x < 392
          ? (x - 335) * 0.73
          : x < 730
            ? 41 + (x - 392) * 0.018
            : 48 + (x - 730) * 0.055,
    );
    const rows = Array.from({ length: 192 }, (_, y) => {
      const depth = (y + 16) / 208;
      const p = waves.map((w) => w[1] * 165 * Math.log(depth));
      return {
        sy: Float64Array.from(p, sin),
        cy: Float64Array.from(p, cos),
        heightScale: depth * smooth((191 - y) / 15),
      };
    });
    function ocean(t, power, mag, crop) {
      const halfWidth = 768 / mag,
        left = max(crop, Math.floor((768 + 363 * zoom - halfWidth) / 1.5) - 2),
        right = min(1024 - crop, Math.ceil((768 + 363 * zoom + halfWidth) / 1.5) + 2),
        bottom = min(
          192,
          Math.ceil((512 + 120 * zoom + 512 / mag - 736) / 1.5) + 2,
        );
      if (bottom <= 0) return;
      const beam = cos(t * 0.65),
        facing = max(0, sin(t * 0.65)) ** 10,
        night = 1 - weather.light;
      for (let x = 0; x < 1024; x++) {
        const lens = (x * 1.5 - 1041 - beam * 131) / 86;
        glints[x] = (night * (0.32 + 1.52 * facing)) / (1 + lens * lens);
        const dx = (x * 1.5 - weather.reflection) / 96;
        highlights[x] = weather.glint / (1 + dx * dx);
      }

      const dst = water.data, pixels = sourcePixels;
      const step = stage.width <= 870 && mag === 1 ? 2 : 1;
      for (let j = 0; j < waves.length; j++) {
        const [frequency, , speed, amplitude] = waves[j];
        for (let x = left; x < right; x += step) {
          const phase = x * frequency + t * speed;
          const slot = x * stride + 2 * j;
          table[slot] = amplitude * sin(phase);
          table[slot + 1] = amplitude * cos(phase);
        }
      }
      const foamLight = 87 * (0.54 + 0.46 * weather.light);
      for (let y = 0; y < bottom; y += step) {
        const { sy, cy, heightScale } = rows[y];
        for (let x = left; x < right; x += step) {
          const mix = clamp((y - edgeY[x]) / 10);
          const i = ((y * 1024 + x) * 4) / step;
          if (!mix) {
            dst[i + 3] = 0;
            continue;
          }
          let h = 0,
            slope = 0,
            cross = 0;
          for (let j = 0, slot = x * stride; j < count; j++, slot += 2) {
            const a = table[slot],
              b = table[slot + 1],
              normal = b * cy[j] - a * sy[j];
            h += a * cy[j] + b * sy[j];
            slope += normal * ky[j];
            cross += normal * kx[j];
          }
          // Sample the ocean surface along the viewing ray and shade its changing normal.
          const scale = power * mix,
            height = h * heightScale * scale;
          const v = max(0, min(190.999, y + height * 0.63)),
            k = ((v | 0) * 1024 + x) * 4,
            f = v - (v | 0);
          const face = scale * (slope * 0.74 - cross * 0.38);
          const crest = clamp((h * 0.094 + face * 0.36) * scale - 0.61);
          const foam = crest * crest * foamLight;
          const sparkle = max(0, 1 - abs(face - 0.44) * 3.8 - abs(cross) * 2.1);
          const sun = (highlights[x] + glints[x]) * (sparkle * sparkle * sparkle) * scale * 173;
          const oldReflection = reflectionMask[x] * night;
          const lum =
            (1 + face * 0.25 + height * 0.012) * (1 - 0.52 * oldReflection);
          const top = (1 - f) * lum, below = f * lum;
          dst[i] = pixels[k] * top + pixels[k + 4096] * below + foam + sun;
          dst[i + 1] = pixels[k + 1] * top + pixels[k + 4097] * below + foam + sun * 0.83;
          dst[i + 2] = pixels[k + 2] * top + pixels[k + 4098] * below + foam + sun * 0.66;
          dst[i + 3] = 255 * mix;
        }
      }
      sea.putImageData(
        water,
        0,
        0,
        left / step,
        0,
        (right - left) / step,
        bottom / step,
      );
      c.drawImage(sea.canvas, 0, 0, 1024 / step, 192 / step, 0, 736, 1536, 288);
    }
    const noise = (i) => {
      const n = sin(i * 723.13) * 43758.543;
      return n - Math.floor(n);
    };
    const impacts = [
      [553, 790, 6.7],
      [692, 796, 5.3],
      [887, 801, 8.1],
      [1170, 816, 7.2],
      [1310, 822, 5.9],
    ];
    function breakers(t, power) {
      for (const [x, y, period] of impacts) {
        const cycle = (t + x) / period,
          n = Math.floor(cycle),
          age = (cycle - n) * period;
        const force = power * (0.61 + 0.64 * noise(n + x));
        const drift = breeze(t);
        // An approaching crest shoals, breaks into spray, then drains as a widening foam fan.
        const incoming = (period - age) / 1.72;
        if (incoming < 1) {
          c.save();
          for (let i = 0; i < 35; i++) {
            const dx = (i - 17) * 3,
              foamy = sin(i * 0.26 + t * 2) + sin(i * 0.64 + t);
            const px = x + dx - 47 * incoming,
              py = y + 2 + incoming * 23 + 0.0018 * dx * dx + foamy;
            c.globalAlpha =
              0.39 *
              clamp(force) *
              smooth(1 - incoming) *
              clamp(1 - abs(dx) / 54);
            line(
              "#e7f4fa",
              0.6 + noise(i + 13) * 1.8,
              px,
              py,
              px + 4,
              py + 0.64 * cos(i),
            );
            line("#0c293f", 1.6, px, py + 2, px + 4, py + 2.34);
          }
          c.restore();
        }
        if (age > 3.35) continue;
        for (let i = 0; i < 8; i++) {
          const u = clamp((age - 0.34 * noise(i + x)) / 2.78);
          const h = (11 + noise(i + 37) * 27) * sqrt(force);
          const xx = x - 18 + noise(i + x) * 45 + u * (drift * 31 - 38);
          const yy = y - 1 - h * sin(PI * sqrt(u));
          puff(
            xx,
            yy,
            21 + u * 63,
            16 + u * 29,
            i * 0.47 - u,
            0.44 * clamp(force) * smooth(u * 7) * (1 - u) ** 2,
            i,
          );
        }
        c.save();
        for (let i = 1; i < 158; i++) {
          const seed = i + 17 * x + n * 193;
          const u = age - noise(seed) * 0.54;
          if (u < 0 || u > 2.42) continue;
          const vy = (18 + noise(seed + 3) * 76) * sqrt(force);
          const z = vy * u - 74 * u * u;
          const speed = 9 + noise(seed + 8) * 36;
          const px =
            x + (noise(seed + 17) - 0.5) * 52 - u * speed + u * u * drift * 6;
          if (z > 0) {
            c.globalAlpha = 0.55 * (1 - u / 2.42) * min(1, force);
            const size = 0.34 + noise(seed + 11) * 1.02;
            oval(
              px,
              y - z,
              size,
              size + 0.008 * abs(vy - 148 * u),
              "#f2faff",
              -Math.atan2(speed, vy - 148 * u),
            );
          } else {
            const wash = y + noise(seed + 2) * 6 + u * 4;
            c.globalAlpha = 0.36 * (1 - u / 2.42) * clamp(force);
            oval(px, wash, 0.85 + u * 2.1, 0.65, "#d7ebf2", sin(i) * 0.15);
          }
        }
        c.restore();
      }
    }

    function line(color, w, ...points) {
      c.strokeStyle = color;
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(points[0], points[1]);
      for (let i = 2; i < points.length; i += 2)
        c.lineTo(points[i], points[i + 1]);
      c.stroke();
    }
    function oval(x, y, rx, ry, color, angle = 0) {
      c.beginPath();
      c.ellipse(x, y, rx, ry, angle, 0, tau);
      c.fillStyle = color;
      c.fill();
    }
    function ground(x) {
      return (
        676.8 -
        0.098 * min(154, 1265 - x) -
        0.051 * max(0, 1111 - x) +
        0.36 * sin(x * 0.14) +
        0.13 * sin(x * 0.35)
      );
    }
    // At each landing the sole stays at a fixed world coordinate until toe-off.
    function footPlacement(travel, sign, back) {
      const side = back ? 1 : -1;
      const start = back ? 1001 : 1265;
      const phases = travel / 22 + (sign < 0 ? 0.5 : 0);
      const p = phases % 1,
        step = travel - 22 * p;
      const anchor = (d) =>
        d < 0.001
          ? start + side * sign * 2.3
          : d > 252.999
            ? start + side * 264 + side * sign * 2.3
            : start + side * (d + 5.5);
      const swing = clamp((p - 0.54) / 0.46);
      const progress = smooth(swing);
      const x = anchor(step) + (anchor(step + 22) - anchor(step)) * progress;
      const heel =
        smooth((p - 0.41) / 0.13) *
        (1 - smooth(swing / 0.53)) *
        smooth(min(travel, 264 - travel) / 4);
      const lift = sin(PI * swing) * (3.06 + 0.52 * cos(swing * PI));
      return {
        x,
        heel,
        lift,
        pitch: side * (0.35 * heel - 0.21 * sin(PI * swing) ** 2),
      };
    }
    function drawBoot(x, y, pitch, dir) {
      c.save();
      c.translate(x, y);
      c.rotate(pitch + 0.065);
      c.scale((dir < 0 ? -1 : 1) * (0.44 + 0.56 * abs(dir)), 1);
      c.fillStyle = "#17171b";
      c.beginPath();
      c.moveTo(-1.78, -2.2);
      c.lineTo(1.28, -2.2);
      c.quadraticCurveTo(1.48, -0.56, 3.51, -0.31);
      c.quadraticCurveTo(4.1, -0.04, 3.8, 0.92);
      c.lineTo(-1.78, 0.92);
      c.fill();
      line("#080f14", 0.64, -1.72, 1.02, 3.7, 1.02);
      line("#80634c", 0.33, 1.61, -0.62, 3.18, -0.22);
      c.restore();
    }
    function limbs(x, hip, dir, sway, stride, back, stepOut) {
      for (const sign of [-1, 1]) {
        const foot = footPlacement((stride - (back ? 12 : 0)) * 22, sign, back);
        const step = sin(PI * stepOut);
        const pivot = 1 - abs(dir);
        const fx =
          (foot.x - x) * (1 - pivot) +
          sign * 2.3 * pivot +
          (sign === 1 ? 1.25 : -1.25) * step;
        const fy =
          ground(x + fx) -
          ground(x) -
          1.36 -
          foot.lift -
          1.1 * foot.heel -
          (sign === 1 ? 1.8 : 1.1) * sin(PI * abs(dir)) * pivot -
          (sign === 1 ? 1.75 : 0.32) * step;
        const root = sign * (1.67 - abs(dir)) + 0.34 * sway;
        const dx = fx - root,
          dy = fy - hip,
          len = Math.hypot(dx, dy);
        const bend = sqrt(max(0, 8.67 ** 2 - len ** 2 / 4));
        const kneeX = root + dx / 2 + (dir * dy * bend) / len,
          kneeY = hip + dy / 2 - (dir * dx * bend) / len;
        c.save();
        c.globalAlpha = 0.44 * clamp(1 - foot.lift / 3.1);
        oval(
          fx + 0.7 * dir,
          fy + 1.51 + foot.lift,
          3.4,
          0.59,
          "#0a0c12",
          0.073,
        );
        c.restore();
        const cloth = sign === 1 ? "#242832" : "#111822";
        line(cloth, 4.14, root, hip, kneeX, kneeY);
        line(cloth, 3.21, kneeX, kneeY, fx, fy - 0.98);
        line(
          "#ffffff20",
          0.52,
          root + 0.82,
          hip + 1,
          kneeX + 1.21,
          kneeY - 0.64,
          kneeX + 0.8,
          kneeY + 1,
        );
        drawBoot(fx, fy, foot.pitch, dir);
      }
    }

    function keeper(time) {
      const t = time % 39,
        back = t >= 17.5,
        elapsed = min(t, 35 - t);
      const night = 1 - weather.light,
        door =
          smooth((elapsed - 0.35) / 1.18) - smooth((elapsed - 3.05) / 1.12);
      if (door > 0) {
        c.save();
        c.translate(1259, 634);
        c.beginPath();
        c.rect(0, 0, 12.25, 39);
        c.clip();
        const room = c.createLinearGradient(0, 0, 0, 39);
        room.addColorStop(0, "#542d1b");
        room.addColorStop(0.58, "#ffdb89");
        room.addColorStop(1, "#986538");
        c.fillStyle = room;
        c.fillRect(0, 0, 13, 39);
        c.globalAlpha = 0.78 * weather.light;
        c.fillStyle = "#241d1c";
        c.fillRect(0, 0, 13, 39);
        c.globalAlpha = 1;
        const angle = door * 1.49,
          width = 12.2 * cos(angle),
          edge = 12.2 - width,
          inset = 1.16 * sin(angle);
        c.drawImage(
          base.canvas,
          1259,
          634,
          12,
          39,
          edge,
          inset,
          width,
          39 - 2 * inset,
        );
        c.fillStyle = "rgba(43,21,11," + 0.49 * door + ")";
        c.fillRect(edge, 0, width, 39);
        line("#432a1c", 0.93, edge, 0, edge, 39);
        line("#f7cd86", 0.38, edge - 0.48, 2, edge - 0.48, 36);
        disc(c, edge + 0.15 * width, 25, 0.54, "#bd894c");
        c.restore();
        c.save();
        const spill = c.createLinearGradient(1264, 673, 1253, 680);
        spill.addColorStop(0, "#ffd482");
        spill.addColorStop(1, "#ffb65700");
        c.globalAlpha = door * night * 0.61;
        c.fillStyle = spill;
        c.beginPath();
        c.moveTo(1259, 673);
        c.lineTo(1259 + edge, 673);
        c.lineTo(1273, 683);
        c.lineTo(1232, 679);
        c.fill();
        c.restore();
        glow(c, 1264, 664, 35, "#ffaa45", night * door * 0.42);
      }

      if (elapsed < 1.05) return;
      const stepOut = smooth((elapsed - 1.05) / 1.28);
      const q = clamp((elapsed - 2.05) / 12.4) * 12.4,
        r = min(q, 12.4 - q);
      // Twelve full strides. Use travelled distance for phase, including acceleration and braking.
      const pathDistance =
        (q <= 6.2 ? 0 : 264) +
        ((q <= 6.2 ? 1 : -1) * (r < 0.8 ? (r * r) / 1.6 : r - 0.4) * 264) /
          11.6;
      // Vary the cadence slightly while keeping the threshold and lookout fixed.
      const dist =
        pathDistance +
        smooth(r / 1.8) * (0.42 * sin(time * 1.89) + 0.27 * cos(time * 3.74));
      const x = 1265 - dist,
        y = ground(x) - 4.1 * (1 - stepOut);
      const move = smooth(r / 0.76),
        stride = (back ? 528 - dist : dist) / 22,
        phase = tau * stride;
      const dir = 2 * smooth((t - 16.85) / 1.3) - 1,
        profile = abs(dir);
      const breathe = sin(3.32 * time),
        wind = breeze(time);
      const look = smooth((t - 14.5) / 0.94) - smooth((t - 16.2) / 0.83);
      const glance = smooth((t - 18.4) / 0.64) - smooth((t - 19.66) / 0.75);
      const gust = clamp((wind - 0.5) * 2);

      c.save();
      if (stepOut < 1) {
        c.beginPath();
        c.rect(1259 - 6 * stepOut, 634, 12 + 12 * stepOut, 41 + 5 * stepOut);
        c.clip();
      }
      c.translate(x + (1 - stepOut) * 13, y);
      const scale = 0.83 + 0.17 * stepOut;
      c.scale(scale, scale);
      c.lineCap = "round";
      c.lineJoin = "round";
      const hip =
        -18.21 +
        0.49 * move +
        0.51 * move * cos(2 * phase) +
        0.1 * look +
        0.46 * sin(PI * stepOut * 2);
      const swing = cos(phase - 0.19) * move,
        sway = 0.32 * sin(phase) * move + 0.42 * sin(t * 2.14) * (1 - move);
      oval(0, 0, 9, 1.32, "#0e13217a", 0.08);
      oval(
        7 * weather.light,
        -0.25,
        4 + 11 * weather.light,
        0.93,
        "#20161666",
        0.077,
      );
      limbs(x, hip, dir, sway, stride, back, stepOut);
      c.translate(sway, hip + 0.19 * breathe);
      c.rotate(
        dir * (0.061 * move - 0.04 * look + 0.045 * glance) - 0.051 * gust,
      );
      const jacket = weather.cold > 0.57 ? "#94603a" : "#b67637";
      const sleeve = weather.cold > 0.57 ? "#6c412b" : "#885028";
      const hand =
        dir * (4.6 + 2.42 * swing + 1.62 * glance) + 3 * (1 - profile);
      line("#322e29", 3.3, -1, -10, dir * (1 + 1.4 * swing), -5, hand, -2);
      const hem = breeze(time) * sin(time * 5) * 0.85 - dir * move * 0.43;
      c.beginPath();
      c.moveTo(-3.8, -11);
      c.quadraticCurveTo(0, -14, 3.6, -11);
      c.lineTo(5 + hem, 1.8);
      c.quadraticCurveTo(0, 3, -5.1 + hem, 1.4);
      c.closePath();
      const cloth = c.createLinearGradient(-5, 0, 5, 0);
      cloth.addColorStop(0, "#342d2a");
      cloth.addColorStop(0.52, sleeve);
      cloth.addColorStop(1, jacket);
      c.fillStyle = cloth;
      c.fill();
      line("#261e1b", 0.75, -4, 0, 4, 0.1);
      line(
        "#eac89744",
        0.46,
        2.95 * dir,
        -10.5,
        3.2 * dir,
        -2.2,
        3.25 * dir + hem,
        0.76,
      );
      line("#40291ebe", 0.46, -3, -3.9, -1, -4.4);
      line("#eac8974f", 0.47, -3.6 + hem, 1.27, 0, 1.83, 4 + hem, 1.28);
      if (weather.front > 0.74)
        line("#e6cb8877", 0.68, -3.1, -8.24, 3.25, -8.24);

      line("#1b2c35", 2.35, -2.8, -11.45, 2.8, -11.25);
      if (weather.cold > 0.42) {
        const draft = 3.6 * breeze(time) - 4.2 * dir * move;
        const edge = -0.8 + draft;
        line(
          "#772f24",
          1.6,
          -1.3,
          -11,
          edge,
          -10 + hem * 0.55,
          edge + draft * 0.47,
          -7.8 + sin(5 * t) * wind,
        );
      }

      c.save();
      const headTurn = 2 * smooth((t - 16.4) / 1.17) - 1;
      c.translate(headTurn * 0.46, -13.05 + 0.085 * sin(2 * phase) * move);

      c.rotate(
        -dir *
          (0.24 * look -
            0.104 * move +
            0.042 * breathe +
            0.044 * sin(t * 1.7) -
            0.23 * glance -
            0.093 * gust),
      );
      const face = headTurn;
      oval(0.44 * face, -2.1, 2.66, 3.14, "#a86c48");
      oval(face * 2.94, -1.72, 0.61, 0.63, "#ba7953");
      oval(face * 0.74, -0.38, 2.26, 1.04, "#50372c");
      oval(-1.26 * face, -1.85, 0.64, 0.92, "#bb8055");
      line("#392a28", 0.38, 1.44 * face, -2.19, 2.2 * face, -2.25);
      oval(0, -4.1, 3.05, 2.65, "#17202b");
      line("#2d3640", 1.59, -2.78, -3.42, 2.78, -3.42);
      line("#12202a", 0.91, 0, -3.29, face * 4.43, -3.11);
      line("#a997733f", 0.36, -2, -5.4, 0, -6, 1.44, -5.8);

      if (weather.cold > 0.72 && night > 0.35) {
        const breath = (time * 0.52) % 1;
        glow(
          c,
          3 * headTurn + breath * (headTurn * 4 + 6 * breeze(time)),
          -1 - breath * 5,
          1 + 5 * breath,
          "#dbf1ff",
          0.27 * sin(PI * breath),
        );
      }
      c.restore();
      const glove = "#352926";
      const wrist =
        dir * (1.25 - 5.2 * swing + 3.62 * look) - 4.34 * (1 - profile);
      const wristY = -0.57 - 15.41 * look - 1.29 * abs(swing);
      const shoulder = -0.54 * dir,
        dy = wristY + 10,
        dx = wrist - shoulder;
      const span = max(0.01, Math.hypot(dx, dy));
      const flex = sqrt(max(0, 5.56 ** 2 - span ** 2 / 4));
      const elbow = shoulder + dx / 2 - (dir * dy * flex) / span;
      const elbowY = -10 + dy / 2 + (dir * dx * flex) / span;
      line(sleeve, 3.65, shoulder, -10, elbow, elbowY);
      line(sleeve, 3.13, elbow, elbowY, wrist, wristY);
      line(
        "#f0b36599",
        0.52,
        shoulder + 0.64,
        -10.95,
        elbow + 0.92,
        elbowY - 0.25,
      );
      line(
        "#472b20",
        0.79,
        wrist - 0.96,
        wristY - 1.23,
        wrist + 1.02,
        wristY - 0.93,
      );
      oval(wrist, wristY, 1.23, 1.5, glove, -dir * look);
      if (night > 0.01) {
        c.save();
        c.translate(hand, -2);
        c.rotate(
          -dir * (0.25 * sin(phase - 0.81) * move + 0.065 * sin(t * 3.27)) +
            0.053 * wind,
        );
        c.globalAlpha = night;
        c.strokeStyle = "#35271c";
        c.lineWidth = 0.57;
        c.beginPath();
        c.arc(0, 3.2, 1.67, PI, 2 * PI);
        c.stroke();
        line("#302116", 0.57, 0, 0, 0, 1.56);
        const flame =
          night *
          (0.86 + 0.05 * sin(t * 17) + 0.04 * cos(t * 27) + 0.032 * cos(t * 9));
        glow(c, 0, 6, 14, "#ff8414", flame * 0.53);
        oval(0, 6, 1.61, 2.33, "#f4a23c");
        oval(0, 6.25, 0.91, 1.68, "#fff7bb");
        line("#412c19", 0.69, -1.9, 3.76, 1.9, 3.76);
        line("#2d211a", 0.78, -1.88, 8.46, 1.88, 8.46);
        for (const i of [-1, 1])
          line("#57331e", 0.38, 1.66 * i, 4, 1.57 * i, 8);
        c.restore();
        c.save();
        c.translate(hand + 2 * dir, -hip);
        c.scale(1, 0.164);
        glow(c, 0, 0, 16, "#ffc967", night * 0.53);
        c.restore();
      }
      c.restore();
    }

    // Feather the three fixed birds into the surrounding sky so the flock can fly.
    const dayPlate = canvas(1536, 1024);
    dayPlate.drawImage(dawn, 0, 0);
    for (const [x, y, w, h] of [
      [532, 187, 55, 24],
      [575, 164, 53, 25],
      [598, 207, 55, 27],
    ]) {
      const patch = dayPlate.getImageData(x, y, w, h),
        a = patch.data;
      for (let j = 1; j < h - 1; j++)
        for (let i = 0; i < w * 4; i++) {
          const k = j * w * 4 + i,
            src = a[i] + ((a[(h - 1) * w * 4 + i] - a[i]) * j) / (h - 1);
          a[k] +=
            (src - a[k]) * smooth(min(i / 4, w - 1 - Math.floor(i / 4)) / 4);
        }
      dayPlate.putImageData(patch, x, y);
    }
    function skies(b, x, y, mx, my, moonlight) {
      const { light, front, alt } = weather;
      weather.moonX = mx;
      weather.moonY = my;
      weather.moonlight = moonlight;
      const night = 1 - light;
      b.save();
      const blue = b.createLinearGradient(0, 0, 0, 690);
      blue.addColorStop(0, "#020b24");
      blue.addColorStop(0.68, "#0e254b");
      blue.addColorStop(1, "#30346700");
      b.globalAlpha = night * 0.47;
      b.fillStyle = blue;
      b.fillRect(0, 0, 1536, 690);
      b.globalAlpha = 1;
      if (moonlight > 0.01) {
        b.globalAlpha = 1;
        glow(b, mx, my, 158, "#ffe5c5", moonlight * 0.095);
      }
      if (alt > 0 && alt < 26) {
        b.save();
        b.translate(x, y);
        b.globalCompositeOperation = "screen";
        for (let i = 0; i < 11; i++) {
          b.rotate(0.41 + noise(i) * 0.48);
          const len = 160 + noise(i + 8) * 310;
          const g = b.createLinearGradient(0, 0, len, 0);
          g.addColorStop(0, "#ffda90");
          g.addColorStop(1, "#ffe5b700");
          b.globalAlpha = 0.085 * sin((PI * alt) / 26) * (1 - front);
          b.fillStyle = g;
          b.beginPath();
          b.moveTo(0, 0);
          b.lineTo(len, 10 + i * 2);
          b.lineTo(len, -12);
          b.fill();
        }
        b.restore();
      }
      const bow =
        light * weather.fall * max(0, 1 - abs(front - 0.68) * 12) * smooth((32 - alt) / 15);
      if (bow > 0.001) {
        b.beginPath();
        b.rect(0, 0, 952, 529);
        b.rect(1137, 0, 399, 502);
        b.clip();
        for (let i = 0; i < 7; i++) {
          b.beginPath();
          b.arc(x < 420 ? 1280 : 178, 701, 375 - i * 4, PI * 1.18, PI * 1.82);
          b.strokeStyle = "hsl(" + i * 43 + " 95% 76%)";
          b.lineWidth = 5;
          b.globalAlpha = bow * 0.08;
          b.stroke();
        }
      }
      b.restore();
    }
    const stars = Array.from({ length: 760 }, (_, i) => {
      const x = noise(i + 244) * 1536,
        y =
          i < 500
            ? noise(i + 1480) * 560
            : 495 - 0.42 * x + 110 * (noise(i + 2200) + noise(i + 990) - 1);
      return { x, y, size: noise(i + 3300) ** 6, phase: noise(i + 47) * tau };
    }).filter((p) => p.y > 0 && p.y < 510);
    function skyMotion(t) {
      const wind = weather.live ? weather.live.drift * 3.5 : 1;
      const travel = (x, length) => ((x % length) + length) % length;
      const { front, light, moonX, moonY, moonlight, dusk } = weather;
      const dark =
        smooth((-weather.alt - 2.85) / 9.6) * (1 - 0.87 * front ** 3);
      c.save();
      if (dark > 0.009) {
        c.globalCompositeOperation = "screen";
        for (const star of stars) {
          const { size, phase } = star;
          const x = (star.x + weather.starAngle * 1536) % 1536;
          const y = star.y + 21 * sin(x * 0.004 + phase);
          if (y < 0 || y > 510 || (x > 954 && x < 1127 && y > 58)) continue;
          const moonDist = Math.hypot(x - moonX, y - moonY);
          if (moonlight > 0.05 && moonDist < 37) continue;
          const brightness =
            dark *
            (1 - moonlight * 0.79 * (1 - clamp((moonDist - 38) / 148))) *
            smooth((502 - y) / 230) *
            smooth(
              (x < 1040 ? 982 - x : x - 1097) / 96 + smooth((76 - y) / 52),
            );
          const shimmer =
            0.77 +
            0.12 * sin(phase * 7 + t * (0.9 + size)) +
            0.08 * cos(phase + t * 3.5);
          const a = brightness * shimmer * (0.38 + 0.61 * size);
          c.globalAlpha = a;
          disc(
            c,
            x,
            y,
            0.57 + 0.92 * size,
            phase > 4.85 ? "#ffe8c0" : phase > 1.94 ? "#f9fbff" : "#bfd9ff",
          );
          if (size > 0.79) glow(c, x, y, 4.6, "#b4d7ff", a * 0.36);
        }

        const satellite = (t * 8 + 103) % 1560;
        c.globalAlpha = dark * 0.73 * clamp((940 - satellite) / 110);
        disc(c, satellite, 295 - satellite * 0.25, 1.12, "#fff6db");
        const n = Math.floor((t + 18) / 24),
          u = (t + 18) % 24;
        if (u < 1.18) {
          const x = 585 + noise(n + 18) * 205 - u * 312,
            y = 67 + noise(n + 91) * 85 + u * 154;
          const tail = c.createLinearGradient(x, y, x + 156, y - 77);
          tail.addColorStop(0, "#fffbda");
          tail.addColorStop(0.23, "#c2e0f7");
          tail.addColorStop(1, "#97ceff00");
          c.globalAlpha = dark * sin((PI * u) / 1.18);
          line(tail, 1.67, x, y, x + 156, y - 77);
          glow(c, x, y, 9, "#e4f7ff", c.globalAlpha * 0.91);
        }
      }
      c.globalCompositeOperation = "source-over";
      for (let i = 0; i < 18; i++) {
        const x =
          travel(noise(i + 17) * 1830 + wind * t * (1.4 + noise(i + 121) * 3), 1830) -
          145;
        const y = 242 + noise(i + 85) * 258 + 4 * sin(t * 0.11 + i);
        puff(
          x,
          y,
          325 + noise(i + 165) * 282,
          70 + 69 * noise(i + 37),
          -0.073 + sin(i) * 0.037,
          (0.045 + 0.235 * front) *
            (0.75 + 0.25 * light) *
            clamp((955 - x) / 132),
          i,
        );
      }
      for (let i = 0; i < 7; i++) {
        const x = travel(wind * t * (2 + i * 0.37) + 156 * i, 1220) - 170;
        puff(
          x,
          666 + 27 * sin(i * 5.4 + t * 0.045),
          560,
          75 + 36 * sin(i),
          -0.04 + sin(i) * 0.08,
          (0.104 + 0.172 * front + 0.093 * dusk) * clamp((900 - x) / 163),
          i,
        );
      }
      c.restore();
    }
    function flock(t) {
      if (weather.light < 0.03) return;
      c.save();
      for (let i = 0; i < 6; i++) {
        const s = 0.4 + 0.67 * noise(14 + i);
        const x = ((t * 27 + 710 + i * 61) % 1550) - 230;
        const y =
          232 +
          sin(i * 1.3) * 73 +
          36 * sin(0.19 * t + i) +
          30 * cos(x * 0.009);
        const flap =
          sin(t * (6 + i * 0.21) + i) * smooth(0.6 + sin(i + t * 0.88));
        c.save();
        c.translate(x, y);
        c.scale(s, s);
        c.rotate(0.15 * sin(i + t * 0.55));
        c.globalAlpha =
          weather.light *
          clamp((937 - x) / 125) *
          (0.92 - weather.front * 0.45);
        for (const sign of [-1, 1]) {
          c.beginPath();
          c.moveTo(0, 0);
          c.quadraticCurveTo(8 * sign, -6 - flap * 5, 17 * sign, -1 - 9 * flap);
          c.quadraticCurveTo(10 * sign, -4 - flap * 4, 0, 2);
          c.fillStyle = "#46566b";
          c.fill();
          c.strokeStyle = "#f5eee3";
          c.lineWidth = 0.78;
          c.stroke();
        }
        oval(1, 1, 3.5, 1.5, "#fff4db");
        line("#ca7b35", 1, 4, 1, 6, 0.6);
        c.restore();
      }
      c.restore();
    }
    function seaLife(t, power) {
      const { front, light, cold } = weather,
        night = 1 - light;
      c.save();
      const boatX = 475 - ((t * 4.75 + 150) % 560);
      const swell =
        (0.67 * sin(t * 1.7) +
          0.41 * sin(t * 2.83 + 0.14) +
          0.28 * sin(t * 0.95)) *
        power;
      const boatY = 755 + swell;
      c.globalAlpha = clamp((455 - boatX) / 78) * (1 - front * 0.64);
      for (let i = 0; i < 5; i++) {
        const x = boatX - 13 + 1.76 * sin(t * 2.3 + i);
        c.fillStyle = "rgba(13,24,32," + (0.26 - 0.049 * i) + ")";
        c.fillRect(x, boatY + 1 + i * 1.46, 26 - 2 * i, 0.98);
      }
      for (let i = 0; i < 34; i++) {
        const x = boatX + 15 + i * 1.84;
        c.fillStyle = "rgba(227,243,255," + 0.44 * (1 - i / 34) + ")";
        c.fillRect(
          x,
          boatY + noise(i + 12) * 2 + 0.96 * sin(t * 2 - i * 0.7),
          3,
          0.68,
        );
      }
      c.save();
      c.translate(boatX, boatY);
      c.rotate(power * (0.029 * cos(t * 1.7) + 0.018 * cos(t * 2.83 + 0.14)));
      c.fillStyle = "#172532";
      c.beginPath();
      c.moveTo(-19, -5);
      c.lineTo(17, -5);
      c.lineTo(14, 0);
      c.lineTo(-13, 0);
      c.fill();
      c.fillStyle = "#796055";
      c.fillRect(-9, -5, 21, 1);
      c.fillStyle = light > 0.55 ? "#a2a6a2" : "#464957";
      c.fillRect(-1, -10, 11, 5);
      c.fillStyle = night > 0.46 ? "#ffc075" : "#28435a";
      c.fillRect(0, -9, 6, 2.4);
      line("#293546", 1, -4, -5, -4, -18, 6, -11);
      line("#27303b", 1, -7, -14, 1, -14);
      line("#333a42", 0.55, -4, -15, -15, -5);
      line("#292d32", 0.48, 4, -10, 13, -5);
      line("#292f35", 0.78, 3, -11, 3, -13);
      line("#292f35", 0.48, -12, -5, -12, -7, 0, -7);
      const blink = 0.2 + 0.8 * max(0, cos(t * 2.2)) ** 8;
      glow(c, -4, -18, 5, "#ff6f40", night * blink * c.globalAlpha);
      disc(c, -4, -18, 0.99, "#ff5c38");
      c.restore();
      for (let i = 0; i < 7; i++) {
        c.fillStyle = "rgba(255,176,83," + night * 0.42 * (1 - i / 7) + ")";
        c.fillRect(boatX + 3 * sin(i + t * 3), boatY + 2 + i * 1.45, 4, 0.9);
      }
      c.globalAlpha = 1;
      // A thin sheet of water recedes unevenly from each rock after a breaker.
      for (const [x, y, period] of impacts) {
        const u = ((t + x) % period) / period;
        const width = 30 + 64 * u,
          drain = sin(PI * u) * power;
        c.save();
        c.translate(x, y + 3 + drain * 7);
        c.scale(1, 0.13);
        glow(c, 0, 0, width, "#c6e4f2", clamp(drain * 0.48));
        c.restore();
        for (let j = 0; j < 33; j++) {
          const dx = (noise(j + x) * 2 - 1) * width;
          c.globalAlpha = 0.28 * clamp(drain) * (1 - abs(dx) / width);
          const sy = y + sin(t + j * 0.48) * 2 + noise(j + y) * 6 + 13 * u;
          line(
            "#effcff",
            0.85,
            x + dx,
            sy,
            x + dx + noise(j + 47) * 11,
            sy + sin(dx),
          );
        }
      }
      const bloom = night * (1 - cold) * smooth((0.78 - front) / 0.35);
      if (bloom > 0.03) {
        for (let i = 1; i <= 113; i++) {
          const a = max(0, sin(t * 1.32 + 11 * i)) ** 5 * bloom;
          const x = 440 + noise(i) * 610,
            y =
              803 + (x - 440) * 0.03 + noise(i + 37) * 64 + sin(t * 2 + i) * 3;
          if (a > 0.045) {
            c.globalAlpha = a * 0.71;
            oval(x, y, 2.1, 0.81, "#45e4e9");
            glow(c, x, y, 5, "#32dbed", a * 0.37);
          }
        }
      }
      if (weather.fall && !weather.snow) {
        c.strokeStyle = "#cce9f5";
        c.lineWidth = 0.84;
        for (let i = 0; i < 89; i++) {
          const u = (t * 1.64 + noise(i + 57)) % 1;
          c.globalAlpha = (1 - u) * 0.48 * weather.fall;
          c.beginPath();
          c.ellipse(
            noise(i + 21) * 1536,
            854 + noise(i + 17) * 170,
            1 + u * 9,
            0.5 + u * 1.7,
            0,
            0,
            tau,
          );
          c.stroke();
        }
      }
      c.restore();
    }
    function coastLife(t) {
      const { front, cold, light } = weather,
        night = 1 - light;
      c.save();
      // Wind advects each puff farther as the chimney smoke rises and thins.
      for (const [x, y] of [
        [1176, 548],
        [1261, 557],
      ]) {
        for (let i = 0; i < 18; i++) {
          const u = (t * (x === 1176 ? 0.125 : 0.091) + i / 18) % 1;
          const wind = ((weather.live ? 0 : 35) + 88 * breeze(t - u * 4)) * u * u;
          const px =
            x +
            wind +
            sin(t * 0.76 + u * 9 + x) * 12 * u +
            sin(3 * t - 27 * u + x) * 3 * u;
          const py = y - (x === 1176 ? 118 : 88) * u + 4 * u * sin(u * 12 + t);
          puff(
            px,
            py,
            10 + u * 79,
            18 + u * 59,
            0.22 * sin(x + u * 8 + t),
            (0.013 + 0.159 * cold) *
              (x === 1176 ? 1 : 0.45) *
              (1 - u) *
              smooth(u * 10),
            i,
          );
        }
      }
      for (const [x, y] of [
        [1075, 627],
        [1073, 557],
        [1068, 427],
        [1239, 645],
        [1294, 648],
      ]) {
        glow(c, x, y, 32, "#ff9c34", night * (0.27 + 0.04 * sin(t * 1.55 + x)));
      }
      const curtain = clamp(1 - abs((t % 39) - 34) / 2);
      if (curtain) {
        c.globalAlpha = 0.54 * curtain;
        c.fillStyle = "#4a2e26";
        c.fillRect(1235 + sin(t * 1.8) * 2, 637, 4, 18);
      }
      if (weather.snow && weather.fall) {
        const snow = cold * weather.fall;
        for (let i = 0; i < 275; i++) {
          const f = noise(i + 44),
            x = 966 + f * 340;
          c.globalAlpha = snow * (0.045 + noise(i + 10) * 0.12);
          oval(
            x,
            ground(x) + noise(i + 25) * 5,
            1 + noise(i) * 4,
            0.78,
            "#e6f1ff",
          );
          const tile = 1190 + f * 108;
          oval(
            tile,
            587 + f * 6 + noise(i) * 12,
            1 + noise(i + 45) * 2.3,
            1,
            "#e5f5ff",
            0.06,
          );
        }
      }
      const wind = 4.8 * breeze(t);
      for (const [x, y] of [
        [916, 660],
        [952, 657],
        [1149, 667],
        [1200, 674],
        [1316, 679],
        [1376, 679],
      ]) {
        for (let i = 0; i < 14; i++) {
          const u = x + noise(i + x) * 21,
            h = 2 + 6 * noise(y + i);
          c.globalAlpha = (0.32 + light * 0.26) * (0.55 + noise(i) * 0.45);
          c.beginPath();
          c.moveTo(u, y);
          c.quadraticCurveTo(
            u,
            y - h * 0.65,
            u + wind + sin(i + t * 2) + 3 * cos(i + x),
            y - h,
          );
          c.strokeStyle =
            season === 2 ? "#bd8540" : light > 0.4 ? "#68652e" : "#534c35";
          c.lineWidth = 0.67;
          c.stroke();
        }
      }
      if (season < 2 && night > 0.1) {
        for (let i = 1; i < 19; i++) {
          const x = 804 + noise(i + 1) * 588 + 10 * sin(t * 0.6 + i),
            y = ground(x) - 14 + 12 * cos(i + t * 0.59);
          const a = night * (1 - front) * max(0, sin(t * 1.85 + i * 5)) ** 3;
          c.globalAlpha = a;
          disc(c, x, y, 1.27, "#fff596");
          glow(c, x, y, 6, "#ceff66", a * 0.72);
        }
      }
      if (season === 2 || season === 0) {
        for (let i = 1; i < 13; i++) {
          const u = (i * 0.081 + t * 0.107) % 1;
          const x = 1303 + u * 251 + sin(i) * 21,
            y = 628 + 68 * u + sin(i + t * 2) * 12;
          c.globalAlpha = 0.8 * sin(PI * u) * light;
          oval(
            x,
            y,
            2.1,
            0.24 + abs(sin(i + t * 2)),
            season === 2 ? "#b15d26" : "#f7d5c8",
            t + i,
          );
        }
      }
      c.restore();
    }
    // Cache a tapered shaft with smooth falloff across its width. Dither only the alpha edge.
    function lightShaft() {
      const sheet = canvas(880, 300),
        out = sheet.createImageData(880, 300);
      for (let x = 0; x < 880; x++) {
        const d = x / 880,
          w = 12 + 124 * d;
        for (let y = 0; y < 300; y++) {
          const v = abs(y - 150) / w;
          const energy =
            (1 - smooth(d)) *
            (0.68 * Math.exp(-v * v * 2.6) + 0.32 * Math.exp(-v * v * 8));
          const i = 4 * (y * 880 + x);
          out.data[i] = 255;
          out.data[i + 1] = 224;
          out.data[i + 2] = 161;
          out.data[i + 3] = energy * 248 + noise(i) - 0.5;
        }
      }
      sheet.putImageData(out, 0, 0);
      return sheet.canvas;
    }
    const shaft = lightShaft();
    // Several octaves of coherent density give smoke, sea spray and mist ragged edges.
    function makeVapor(seed) {
      const tex = canvas(192, 128),
        img = tex.createImageData(192, 128);
      const random = Float32Array.from({ length: 4096 }, (_, i) =>
        noise(seed + i),
      );
      function layer(x, y) {
        const ix = Math.floor(x),
          iy = Math.floor(y),
          fx = smooth(x - ix),
          fy = smooth(y - iy);
        const i = ix + 64 * iy;
        return (
          (random[i] * (1 - fx) + random[i + 1] * fx) * (1 - fy) +
          (random[i + 64] * (1 - fx) + random[i + 65] * fx) * fy
        );
      }
      for (let y = 0; y < 128; y++)
        for (let x = 0; x < 192; x++) {
          let v = 0;
          for (let k = 1; k <= 16; k *= 2)
            v += layer((x * k) / 52, (y * k) / 52) / k;
          const i = (y * 192 + x) * 4;
          img.data[i] = 221;
          img.data[i + 1] = 232;
          img.data[i + 2] = 239;
          img.data[i + 3] =
            235 *
            smooth((v - 0.49) / 0.94) *
            smooth(1 - ((x - 96) / 96) ** 2 - ((y - 64) / 64) ** 2);
        }
      tex.putImageData(img, 0, 0);
      return tex.canvas;
    }
    const vapor = [makeVapor(3107), makeVapor(284)];
    function puff(x, y, w, h, angle, alpha, index) {
      if (alpha < 0.002) return;
      c.save();
      c.globalAlpha = clamp(alpha);
      c.translate(x, y);
      c.rotate(angle);
      c.drawImage(vapor[index % 2], -w / 2, -h / 2, w, h);
      c.restore();
    }
    function breeze(t) {
      if (weather.live) {
        const { drift, gust } = weather.live;
        return drift * (1 + 0.13 * sin(t * 0.61) + gust * sin(t * 1.42) * 0.55);
      }
      return (
        (0.32 + 0.62 * weather.front) *
        (0.85 +
          0.24 * sin(t * 0.61) +
          0.16 * sin(t * 1.42 + 0.9) +
          0.15 * cos(t * 0.275))
      );
    }
    function beacon(t) {
      const night = 1 - weather.light;
      if (night < 0.002) return;
      const angle = t * 0.65,
        beam = cos(angle),
        toward = sin(angle),
        flash = max(0, toward) ** 14;
      c.save();
      c.translate(1041, 284);
      c.globalCompositeOperation = "screen";
      c.save();
      c.rotate(0.014 * beam);
      c.scale(beam, 0.83 + 0.27 * toward);
      c.globalAlpha =
        night *
        (0.26 + 0.15 * weather.front) *
        smooth(abs(beam) * 3) *
        (0.86 + 0.14 * toward);
      c.drawImage(shaft, 0, -150);
      // Wind carries thin banks of mist through the rotating light.
      const density = c.globalAlpha * (0.27 + 0.65 * weather.front);
      for (let i = 0; i < 6; i++) {
        const drift = (t * (8 + i) + i * 139) % 820;
        const x = beam > 0 ? drift : 820 - drift;
        const haze = density * sin(PI * x / 820);
        puff(x, sin(i + t * 0.34) * x * 0.025, 185, 15 + x * 0.13, 0.018, haze, i);
      }
      c.restore();
      glow(c, beam * 11, 0, 112, "#ffad47", night * (0.19 + 0.39 * flash));
      glow(c, beam * 12, 0, 28, "#ffe596", night * (0.45 + 0.49 * flash));
      glow(c, beam * 9, 0, 12, "#fff6be", night * (0.51 + 0.41 * flash));
      c.save();
      c.scale(1, 0.022);
      glow(c, 0, 0, 360, "#ffd183", 0.52 * flash * night);
      c.restore();
      c.restore();
    }

    return ({ t, ms, state, skyMode, live, magnification, width, crop = 0 }) => {
      if (ms !== lastTime || climate !== skyMode || weather?.live?.time !== live?.time) {
        climate = skyMode;
        landscape(ms, live);
        lastTime = ms;
      }
      if (stage.width !== width) {
        stage.width = width;
        stage.height = (width * 2) / 3;
        c.scale(width / 1536, width / 1536);
      }
      zoom = magnification;
      const { cold } = weather;
      const power =
        state === "calm"
          ? 0.31
          : state === "rough"
            ? 1.55
            : live ? 0.32 + 1.21 * live.swell + 0.06 * sin(t * 0.31) + 0.08 * live.gust * cos(t * 0.7)
            : 0.38 +
              0.25 * cold +
              0.68 * weather.front +
              0.14 * sin(t * 0.31) +
              0.09 * cos(t * 0.7);
      c.save();
      const mag = 1 + 2.6 * zoom;
      c.translate(768, 512);
      c.scale(mag, mag);
      c.translate(-768 - 363 * zoom, -512 - 120 * zoom);
      // Prime the meteor and keeper gradients before the opaque first frame covers them.
      if (!primed) {
        skyMotion(6.3);
        keeper(6.3);
        primed = true;
      }
      c.drawImage(base.canvas, 0, 0);
      skyMotion(t);
      flock(t);
      ocean(t, power, mag, crop);
      breakers(t, power);
      seaLife(t, power);
      coastLife(t);
      if (weather.mist) {
        c.save();
        c.globalAlpha = weather.mist;
        c.fillStyle = "rgba(170,192,206,0.14)";
        c.fillRect(0, 0, 1536, 1024);
        for (let i = 0; i < 16; i++) {
          const drift = (live ? 2 * live.drift : 1) * t * (5 + i * 0.65);
          const x = ((i * 457 + drift) % 2420 + 2420) % 2420 - 442;
          const y = 430 + 310 * noise(i + 31) + 24 * sin(i + t * 0.09);
          puff(x, y, 880, 170 + 65 * sin(i), 0.04 * cos(i), 0.33 * weather.mist, i);
        }
        c.restore();
      }
      beacon(t);
      keeper(t);
      if (weather.fall) {
        const air = breeze(t);
        const drift = live ? live.drift : 1;
        const wrap = x => ((x % 1536) + 1536) % 1536;

        // Nearby drops are longer and cross the frame faster than distant spray.
        for (let i = 1; i < (weather.snow ? 300 : 480) * sqrt(weather.fall); i++) {
          const s = noise(i);
          c.globalAlpha =
            (0.16 + s * 0.41) * sqrt(weather.fall);
          if (!weather.snow) {
            const x = wrap(noise(i) * 1536 + drift * t * (69 + 45 * s)),
              y = (noise(i + 3) * 1024 + t * (320 + 130 * s)) % 1024;
            line(
              "#d4e4ea",
              0.48 + 0.42 * s,
              x,
              y,
              x + (1.3 + 3.9 * s) * air,
              y + 5 + 13 * s * s,
            );
            continue;
          }
          disc(
            c,
            wrap(noise(i + 7) * 1536 + drift * t * (6 + s * 15) + 11 * sin(i + t * (0.7 + s))),
            (noise(i + 2) * 1024 + t * (17 + 28 * s)) % 1024,
            0.45 + s,
            "#f8fcff",
          );
        }
        c.globalAlpha = 1;
      }
      c.restore();
    };
  }

  const view = document.querySelector("body > .coast-view");
  if (!view) return;
  const script = document.currentScript.src;
  const root = document.documentElement;
  function contrast() {
    const channels = color => color.match(/[\d.]+/g).map(Number);
    const rgb = channels(getComputedStyle(document.body).color);
    const dark = rgb[0] + 2 * rgb[1] + rgb[2] > 512;
    root.classList.toggle("shore-dark", dark);
    // Some project sections reverse the page palette. Keep their original contrast.
    if (!hero) {
      const panels = document.querySelectorAll("main > section");
      for (const panel of panels) panel.classList.remove("shore-panel");
      const colors = Array.from(panels, panel => getComputedStyle(panel).backgroundColor);
      panels.forEach((panel, i) => {
        if (!colors[i].startsWith("rgb(")) return;
        const [r, g, b] = channels(colors[i]);
        const reversed = (r + 2 * g + b < 512) !== dark;
        panel.style.setProperty("--panel-veil", "rgba(" + [r,g,b,reversed ? 0.82 : 0.17].join(",") + ")");
        panel.classList.add("shore-panel");
      });
    }
  }
  const hero = document.querySelector(".hero.coast");
  if (hero) new IntersectionObserver(([entry]) => {
    view.classList.toggle("past-hero", !entry.isIntersecting);
  }).observe(hero);
  contrast();
  new MutationObserver(contrast).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  let stage = document.createElement("canvas");
  stage.width = 1536;
  stage.height = 1024;
  stage.className = "shore-stage";
  stage.dir = "ltr";
  async function photo(name) {
    const embedded = document.getElementById("photo-" + name);
    const img = embedded || new Image();
    if (!embedded) img.src = "/assets/coast-" + name + ".webp";
    await img.decode();
    return img;
  }
  const names = ["night", "dawn"];
  let draw;
  function painted() {
    view.classList.add("shore-live");
  }
  async function fallback() {
    const images = await Promise.all(names.map(photo));
    draw = animate(scene(stage, ...images), painted);
  }
  if (
    script &&
    stage.transferControlToOffscreen &&
    window.Worker &&
    window.createImageBitmap
  ) {
    let thread;
    try {
      thread = new Worker(script);
      const started = new Promise((resolve, reject) => {
        thread.onerror = reject;
        thread.onmessage = ({ data }) => (data ? resolve() : reject());
      });
      const [night, dawn] = await Promise.all([
        ...names.map(async (name) => {
          const response = await fetch("/assets/coast-" + name + ".webp", {
            priority: "low",
          });
          if (!response.ok) throw Error(response.status);
          return createImageBitmap(await response.blob());
        }),
        started,
      ]);
      thread.onerror = null;
      const surface = stage.transferControlToOffscreen();
      thread.onmessage = painted;
      thread.postMessage({ stage: surface, night, dawn }, [
        surface,
        night,
        dawn,
      ]);
      draw = data => thread.postMessage(data);
    } catch {
      thread?.terminate();
      stage = stage.cloneNode();
      await fallback();
    }
  } else await fallback();
  view.append(stage);
  const open = document.createElement("button"),
    dialog = document.createElement("dialog");
  open.className = "shore-open";
  open.type = "button";
  open.title = tr("Explore the coast", "تماشای ساحل");
  open.setAttribute("aria-label", open.title);
  open.setAttribute("aria-haspopup", "dialog");
  open.innerHTML =
    '<svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" aria-hidden="true"><path d="M3 9V3H9 M15 3H21V9 M21 15V21H15 M9 21H3V15"/></svg>';
  dialog.className = "shore-cinema";
  dialog.setAttribute("aria-labelledby", "shore-name");
  dialog.innerHTML = `<div class="shore-screen"><button class="shore-expand" type="button" aria-pressed="false">${open.innerHTML}</button></div><div class="shore-head"><strong id="shore-name"></strong><button class="shore-zoom" aria-pressed="false" style="margin-inline-start:auto">${tr("Close-up", "نمای نزدیک")}</button><button class="shore-close" aria-label="${tr("Close", "بستن")}" autofocus>×</button></div>
<div class="shore-controls"><div class="shore-time"><output dir="ltr"></output><input type="range" min="0" max="1439" aria-label="${tr("Local time", "ساعت محلی")}"><button class="shore-play"></button></div>
<div class="shore-sun"><button class="shore-rise" type="button"></button><span></span><button class="shore-set" type="button"></button></div>
<div class="shore-fields"><input type="date" min="1900-01-01" max="2100-12-31" aria-label="${tr("Preview date", "تاریخ پیش‌نمایش")}">
<select aria-label="${tr("Sea state", "وضعیت دریا")}"><option value="auto">${tr("Natural", "موج طبیعی")}</option><option value="calm">${tr("Calm", "آرام")}</option><option value="rough">${tr("Rough", "مواج")}</option></select>
<select class="shore-weather" aria-label="${tr("Weather", "آب‌وهوا")}">
<option value="auto">${tr("Mashhad", "هوای مشهد")}</option><option value="clear">${tr("Clear", "صاف")}</option>
<option value="fog">${tr("Fog", "مه")}</option><option value="rain">${tr("Rain", "باران")}</option><option value="snow">${tr("Snow", "برف")}</option></select>
<select class="shore-strength" aria-label="${tr("Page background", "پس‌زمینهٔ صفحات")}">
<option value="73">${tr("Balanced", "متعادل")}</option><option value="60">${tr("Vivid", "پررنگ")}</option>
<option value="88">${tr("Reading", "مطالعه")}</option></select>
<button class="shore-now">${tr("Live now", "اکنون مشهد")}</button><span class="shore-phase"></span></div>
<div class="shore-report"><span></span><a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" dir="ltr">Open-Meteo ↗</a></div></div>`;
  const pause = document.createElement("button");
  pause.className = "shore-open shore-toggle";
  pause.type = "button";
  const tools = document.createElement("div");
  tools.className = "shore-tools";
  tools.append(pause, open);
  document.body.append(tools);
  document.body.append(dialog);
  const get = (s) => dialog.querySelector(s),
    date = get("[type=date]"),
    clock = get("[type=range]"),
    mode = get("select"),
    skyMode = get(".shore-weather"),
    play = get(".shore-play"),
    closeup = get(".shore-zoom");
  const screen = get(".shore-screen"), expand = get(".shore-expand");
  function describeScreen() {
    const wide = document.fullscreenElement === screen || dialog.classList.contains("immersive");
    expand.setAttribute("aria-pressed", String(wide));
    expand.title = wide ? tr("Return to controls", "بازگشت به تنظیمات") : tr("Full screen", "تمام‌صفحه");
    expand.setAttribute("aria-label", expand.title);
  }
  describeScreen();
  document.addEventListener("fullscreenchange", describeScreen);
  expand.onclick = async () => {
    if (document.fullscreenElement === screen) {
      await document.exitFullscreen();
      expand.focus();
      return;
    }
    if (!dialog.classList.contains("immersive") && document.fullscreenEnabled && screen.requestFullscreen) {
      try { await screen.requestFullscreen(); return; } catch { /* Fit the viewport instead. */ }
    }
    dialog.classList.toggle("immersive");
    describeScreen();
  };
  let sunDate;
  function solarTimes() {
    if (sunDate === date.value) return;
    sunDate = date.value;
    const rise = horizon(date.valueAsNumber, true), set = horizon(date.valueAsNumber, false);
    for (const [selector, minute, label] of [
      [".shore-rise", rise, tr("Sunrise", "طلوع")],
      [".shore-set", set, tr("Sunset", "غروب")],
    ]) {
      const button = get(selector);
      button.textContent = label + " " + timeLabel(minute);
      button.title = tr("Preview approximate local time", "پیش‌نمایش زمان تقریبی مشهد");
      button.onclick = () => {
        if (!date.validity.valid) return date.reportValidity();
        clock.value = minute;
        clock.oninput();
      };
    }
    get(".shore-sun span").textContent = tr("Daylight ", "طول روز ") + timeLabel(set - rise);
    clock.style.setProperty("--rise", rise / 14.4 + "%");
    clock.style.setProperty("--set", set / 14.4 + "%");
  }
  closeup.onclick = () => {
    const on = closeup.getAttribute("aria-pressed") !== "true";
    closeup.setAttribute("aria-pressed", String(on));
    closeup.textContent = on
      ? tr("Wide view", "نمای باز")
      : tr("Close-up", "نمای نزدیک");
    render();
  };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  function saved(key) {
    try { return localStorage.getItem("shore:" + key); } catch { return null; }
  }
  function remember(key, value) {
    try { localStorage.setItem("shore:" + key, value); } catch {}
  }
  const strength = get(".shore-strength");
  function veil() {
    document.body.style.setProperty("--shore-veil", Number(strength.value) / 100);
  }
  for (const [key, field] of [["sea", mode], ["veil", strength]]) {
    const value = saved(key);
    if ([...field.options].some(o => o.value === value)) field.value = value;
    field.onchange = () => { remember(key, field.value); veil(); update(); };
  }
  veil();
  const report = get(".shore-report span");
  const localTime = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tehran", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const labels = {
    clear: tr("Clear", "صاف"), partly: tr("Partly cloudy", "نیمه‌ابری"),
    cloudy: tr("Overcast", "ابری"), fog: tr("Fog", "مه"),
    rain: tr("Rain", "باران"), snow: tr("Snow", "برف"), storm: tr("Thunderstorm", "رعدوبرق"),
  };
  const url = "https://api.open-meteo.com/v1/forecast?latitude=36.30&longitude=59.61&current=temperature_2m,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility&timeformat=unixtime&timezone=Asia%2FTehran";
  let sample = null, checking = false, retryAt = 0, following = true;
  function usable(value) {
    const age = Date.now() - value?.time * 1000;
    return age >= -60000 && age < 3600000;
  }
  async function refreshWeather() {
    if (checking || document.hidden || Date.now() < retryAt) return;
    try {
      const cached = conditions(JSON.parse(saved("mashhad")));
      if (usable(cached)) sample = cached;
    } catch {}
    if (sample && Date.now() < sample.time * 1000 + 900000) return;
    checking = true;
    retryAt = Date.now() + 180000;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch(url, { signal: controller.signal, cache: "no-store", referrerPolicy: "no-referrer" });
      if (!response.ok) throw Error("Weather unavailable");
      const { current } = await response.json();
      const next = conditions(current);
      if (usable(next) && (!usable(sample) || next.time >= sample.time)) {
        sample = next;
        if (next.time * 1000 + 900000 > Date.now()) retryAt = 0;
        remember("mashhad", JSON.stringify(current));
      }
    } catch { /* The last valid report expires after one hour. */ }
    finally {
      clearTimeout(timeout);
      checking = false;
      update();
    }
  }
  function liveWeather() {
    return following && skyMode.value === "auto" && usable(sample) ? sample : null;
  }
  function describeWeather() {
    const live = liveWeather();
    if (!following || skyMode.value !== "auto") {
      report.textContent = tr("Simulated preview", "پیش‌نمایش شبیه‌سازی‌شده");
    } else if (live) {
      const stale = Date.now() - live.time * 1000 >= 900000;
      report.textContent = [
        stale ? tr("Last report", "آخرین داده") : tr("Mashhad", "مشهد"),
        localTime.format(live.time * 1000), labels[live.kind],
        "⁦" + live.temperature + " °C⁩", tr("Wind ", "باد ") + "⁦" + live.wind + " km/h⁩",
      ].join(" · ");
    } else {
      report.textContent = checking ? tr("Updating weather…", "در حال دریافت هوا…") :
        tr("Weather offline · simulated scene", "داده در دسترس نیست · هوای شبیه‌سازی‌شده");
    }
    open.title = open.getAttribute("aria-label") + " · " + report.textContent;
  }
  let paused = reduced.matches || saved("paused") === "true",
    currentTime,
    crop = 0, width = 1536;
  function toggleMotion(on) {
    paused = !on;
    render();
    pause.title = paused
      ? tr("Play coast animation", "پخش حرکت ساحل")
      : tr("Pause coast animation", "توقف حرکت ساحل");
    pause.setAttribute("aria-label", pause.title);
    pause.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="' +
      (paused ? "M6 3L21 12 6 21Z" : "M5 4H10V20H5ZM14 4H19V20H14Z") +
      '"/></svg>';
  }
  pause.onclick = () => {
    toggleMotion(paused);
    remember("paused", String(paused));
  };
  reduced.addEventListener("change", () => toggleMotion(!reduced.matches));
  function render() {
    draw({
      ms: currentTime,
      state: mode.value,
      skyMode: skyMode.value,
      live: liveWeather(),
      crop: dialog.open ? 0 : crop,
      open: dialog.open,
      near: dialog.open && closeup.getAttribute("aria-pressed") === "true",
      visible: !document.hidden && (dialog.open || visible),
      paused,
      width,
    });
  }
  if (script && window.ResizeObserver)
    new ResizeObserver(([entry]) => {
      const ratio = min(2, max(1.4, devicePixelRatio));
      // Cover uses a 50% or 70% anchor. Both hide at least 30% of the overflow on each side.
      const box = entry.contentRect;
      const overflow = box.height ? 1 - box.width / (1.5 * box.height) : 0;
      crop = 2 * max(0, Math.floor(overflow * 1024 * 0.3 / 2) - 2);
      width =
        3 *
        min(512, max(120, Math.ceil((entry.contentRect.width * ratio) / 3)));
      render();
    }).observe(stage);
  let timer, visible = true;
  function update() {
    if (!date.value || !date.validity.valid) return;
    const m = clock.valueAsNumber,
      ms = date.valueAsNumber + m * 60000;
    currentTime = ms;
    describeWeather();
    const season = Math.floor((Number(month.format(ms)) - 1) / 3);
    const weather = sky(ms);
    if (!dialog.open)
      document.documentElement.classList.toggle(
        "coast-night",
        weather.light < 0.56,
      );
    const label = timeLabel(m);
    if (dialog.open) solarTimes();
    get("output").value = label;
    clock.setAttribute("aria-valuetext", label);
    get("strong").textContent =
      tr("Mashhad · ", "مشهد · ") + calendar.format(ms);
    get(".shore-phase").textContent =
      (fa
        ? ["بهار", "تابستان", "پاییز", "زمستان"]
        : ["Spring", "Summer", "Autumn", "Winter"])[season] +
      tr(" · Moon ", " · ماه ") +
      ((1 - cos(weather.phase * tau)) / 2).toLocaleString(fa ? "fa" : "en", {
        style: "percent",
      });
    render();
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    play.textContent = tr("▶ Day cycle", "▶ گردش روز");
    play.setAttribute("aria-pressed", "false");
  }
  function syncClock() {
    const instant = Date.now();
    date.value = new Date(instant + offset).toISOString().slice(0, 10);
    const [hours, minutes] = localTime.format(instant).split(":").map(Number);
    clock.value = hours * 60 + minutes;
    update();
  }
  function now() {
    stop();
    following = true;
    skyMode.value = "auto";
    syncClock();
  }
  open.onclick = () => {
    screen.append(stage);
    dialog.showModal();
    now();
  };
  get(".shore-close").onclick = () => dialog.close();
  dialog.onclose = () => {
    dialog.classList.remove("immersive");
    describeScreen();
    view.append(stage);
    closeup.setAttribute("aria-pressed", "false");
    closeup.textContent = tr("Close-up", "نمای نزدیک");
    now();
  };
  get(".shore-now").onclick = () => {
    mode.value = "auto";
    remember("sea", "auto");
    now();
    refreshWeather();
  };
  skyMode.onchange = () => {
    if (skyMode.value === "auto") now();
    else update();
  };
  clock.oninput = date.onchange = () => {
    following = false;
    stop();
    update();
  };

  play.onclick = () => {
    if (timer) return stop();
    if (!date.value || !date.validity.valid) return date.reportValidity();
    following = false;
    play.textContent = tr("Pause", "توقف");
    play.setAttribute("aria-pressed", "true");
    timer = setInterval(() => {
      if (document.hidden) return;
      let m = clock.valueAsNumber + 2;
      if (m >= 1440) {
        if (date.value === date.max) return stop();
        date.valueAsNumber += day;
        m -= 1440;
      }
      clock.value = m;
      update();
    }, 90);
  };
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (!dialog.open) render();
  }).observe(view);
  function tick() {
    if (document.hidden) return;
    refreshWeather();
    if (following) syncClock();
  }
  function minuteTick() {
    setTimeout(() => {
      tick();
      minuteTick();
    }, 60000 - Date.now() % 60000);
  }
  minuteTick();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || !following) render();
    else tick();
  });
  window.addEventListener("online", () => { retryAt = 0; tick(); });
  refreshWeather();
  now();
  toggleMotion(!paused);
})().catch(console.error);
