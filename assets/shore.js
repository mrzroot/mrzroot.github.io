/*! © 2026 Mohammadreza Zare (mrzroot). All rights reserved. */
(async () => {
  const view = document.querySelector(".coast-view"),
    hero = document.querySelector(".coast");
  if (!view) return;
  const fa = document.documentElement.lang === "fa",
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
  async function photo(name) {
    const img = new Image(),
      embedded = document.getElementById("photo-" + name);
    if (embedded) return embedded.decode().then(() => embedded);
    const res = await fetch("/assets/coast-" + name + ".svg?v=moon4");
    if (!res.ok) throw Error(res.status);
    const src = (await res.text()).match(/data:image\/webp;base64,[\w+/=]+/);
    if (!src) throw Error("Missing coast image");
    img.src = src[0];
    await img.decode();
    return img;
  }
  const [night, dawn] = await Promise.all(["night", "dawn"].map(photo));
  function canvas(w, h) {
    const el = document.createElement("canvas");
    el.width = w;
    el.height = h;
    el.dir = "ltr";
    return el.getContext("2d");
  }
  const c = canvas(1536, 1024),
    base = canvas(1536, 1024),
    sea = canvas(1024, 192);
  const stage = c.canvas;
  stage.className = "shore-stage";
  view.append(stage);
  view.classList.add("shore-live");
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
          w * (rgb[left] + ((rgb[left + 636] - rgb[left]) * x) / 159 - rgb[k]);
      }
    }
  let pixels, weather, season;
  const water = sea.createImageData(1024, 192);
  function landscape(ms) {
    const { alt, hour, phase, cold, light, dusk } = (weather = sky(ms));
    season = Math.floor((Number(month.format(ms)) - 1) / 3);
    const b = base;
    b.drawImage(night, 0, 0);
    b.putImageData(clearSky, 521, 118);
    const d = ms / day;
    weather.front = clamp(
      0.41 +
        0.29 * sin(d * 1.13) +
        0.23 * cos(d * 0.47) +
        0.19 * sin(d * 2.32) +
        0.15 * cold,
    );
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
    const haze = 1 - 0.72 * weather.front ** 3;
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
    glow(b, x, ridge, 465, morning ? "#ffba87" : "#ff6633", dusk * 0.67 * haze);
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
    b.save();
    b.translate(mx, my);
    b.scale((phase < 0.5 ? 1 : -1) * 0.84, 0.84);
    b.globalAlpha = moonlight * 0.94;
    b.beginPath();
    b.arc(0, 0, 44, -PI / 2, PI / 2);
    for (let i = 44; i >= -44; i--)
      b.lineTo(cos(tau * phase) * sqrt(1936 - i * i), i);
    b.clip();
    b.drawImage(night, 557, 154, 88, 88, -44, -44, 88, 88);
    b.restore();
    b.fillStyle = ["#71be94", "#ffbb44", "#d57438", "#c6dcff"][season];
    b.globalAlpha = 0.065 * light;
    b.fillRect(0, 0, 1536, 1024);
    b.fillStyle = "#455869";
    b.globalAlpha = weather.front ** 3 * 0.31;
    b.fillRect(0, 0, 1536, 1024);
    b.globalAlpha = 1;
    sea.drawImage(b.canvas, 0, 736, 1536, 288, 0, 0, 1024, 192);
    pixels = sea.getImageData(0, 0, 1024, 192).data;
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
  const table = waves.map(() => new Float32Array(2048));
  const reflectionMask = Float32Array.from({ length: 1024 }, (_, x) =>
    max(0, 1 - abs(x - 340) / 115),
  );
  const highlights = new Float32Array(1024);
  function ocean(t, power) {
    for (let x = 0; x < 1024; x++) {
      const dx = (x * 1.5 - weather.reflection) / 96;
      highlights[x] = weather.glint / (1 + dx * dx);
    }

    const dst = water.data;
    for (let j = 0; j < waves.length; j++) {
      const [kx, , speed, a] = waves[j],
        v = table[j];
      for (let x = 0; x < 1024; x++) {
        v[x] = a * sin(x * kx + t * speed);
        v[x + 1024] = a * cos(x * kx + t * speed);
      }
    }
    const sy = [],
      cy = [];
    for (let y = 0; y < 192; y++) {
      const depth = (y + 16) / 208;
      for (let j = 0; j < waves.length; j++) {
        const p = waves[j][1] * 165 * Math.log(depth);
        sy[j] = sin(p);
        cy[j] = cos(p);
      }
      for (let x = 0; x < 1024; x++) {
        const edge =
          x < 335
            ? 0
            : x < 392
              ? (x - 335) * 0.73
              : x < 730
                ? 41 + (x - 392) * 0.018
                : 48 + (x - 730) * 0.055;
        const mix = clamp((y - edge) / 10);
        const i = (y * 1024 + x) * 4;
        if (!mix) {
          dst[i + 3] = 0;
          continue;
        }
        let h = 0,
          slope = 0,
          cross = 0;
        for (let j = 0; j < waves.length; j++) {
          const a = table[j][x],
            b = table[j][x + 1024],
            normal = b * cy[j] - a * sy[j];
          h += a * cy[j] + b * sy[j];
          slope += normal * waves[j][1];
          cross += normal * waves[j][0];
        }
        // Sample the ocean surface along the viewing ray and shade its changing normal.
        const scale = power * mix,
          height = h * depth * scale * smooth((191 - y) / 15);
        const v = max(0, min(190.999, y + height * 0.63)),
          k = ((v | 0) * 1024 + x) * 4,
          f = v - (v | 0);
        const face = scale * (slope * 0.74 - cross * 0.38);
        const crest = clamp((h * 0.094 + face * 0.36) * scale - 0.61);
        const foam = crest * crest * 112;
        const sparkle = max(0, 1 - abs(face - 0.44) * 3.8 - abs(cross) * 2.1);
        const sun = highlights[x] * sparkle ** 3 * scale * 126;
        const oldReflection = reflectionMask[x] * (1 - weather.light);
        const lum =
          (1 + face * 0.25 + height * 0.012) * (1 - 0.52 * oldReflection);
        for (let a = 0; a < 3; a++)
          dst[i + a] =
            (pixels[k + a] * (1 - f) + pixels[k + 4096 + a] * f) * lum +
            foam +
            sun * (1 - 0.17 * a);
        dst[i + 3] = 255 * mix;
      }
    }
    sea.putImageData(water, 0, 0);
    c.drawImage(sea.canvas, 0, 736, 1536, 288);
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
        a = (cycle % 1) * period,
        force = power * (0.45 + noise(Math.floor(cycle) + x));
      for (let i = 1; i < 165; i++) {
        const seed = i + x + Math.floor(cycle) * 193;
        const u = a - noise(seed) * 0.56;
        if (u < 0 || u > 1.9) continue;
        const vy = (22 + noise(seed + 3) * 69) * sqrt(force),
          z = vy * u - 73 * u * u;
        const px =
          x + (noise(seed + 17) - 0.5) * 48 - u * (8 + noise(seed + 8) * 38);
        c.globalAlpha = (1 - u / 1.9) * 0.31 * min(1, force);
        if (z > 0) disc(c, px, y - z, noise(i + 11) * 1.5 + 0.3, "#edfaff");
        else {
          c.fillStyle = "#e3f5ff";
          const wash = y + noise(seed + 2) * 6 + u * 4;
          c.beginPath();
          c.ellipse(px, wash, 1 + u * 2, 0.6, 0, 0, tau);
          c.fill();
        }
      }
    }
    c.globalAlpha = 1;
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
      0.38 * sin(x * 0.14)
    );
  }
  function keeper(time) {
    const t = time % 39,
      back = t >= 17.5,
      elapsed = min(t, 35 - t);
    const night = 1 - weather.light,
      door = smooth((elapsed - 0.35) / 1.18) - smooth((elapsed - 3.05) / 1.12);
    if (door > 0) {
      c.save();
      c.translate(1259, 634);
      c.beginPath();
      c.rect(0, 0, 12.2, 39);
      c.clip();
      const room = c.createLinearGradient(0, 0, 0, 39);
      room.addColorStop(0, "#462616");
      room.addColorStop(0.64, "#ffd787");
      room.addColorStop(1, "#b75d24");
      c.fillStyle = room;
      c.fillRect(0, 0, 13, 39);
      c.globalAlpha = weather.light * 0.85;
      c.fillStyle = "#211b17";
      c.fillRect(0, 0, 13, 39);
      c.globalAlpha = 1;
      const edge = 12 * sin((door * PI) / 2);
      c.drawImage(base.canvas, 1259, 634, 12, 39, edge, 0, 12.2 - edge, 39);
      line("#3b211b", 0.65, edge, 0, edge, 39);
      c.restore();
      c.save();
      c.globalAlpha = door * night * 0.34;
      c.fillStyle = "#ffd188";
      c.beginPath();
      c.moveTo(1259, 673);
      c.lineTo(1259 + edge, 673);
      c.lineTo(1267, 680);
      c.lineTo(1231, 677);
      c.fill();
      c.restore();
      glow(c, 1264, 664, 32, "#ffae47", night * 0.42 * door);
    }
    if (elapsed < 1.05) return;
    const stepOut = smooth((elapsed - 1.05) / 1.28);
    const q = clamp((elapsed - 2.05) / 12.4) * 12.4,
      r = min(q, 12.4 - q);
    // Twelve full strides. Use travelled distance for phase, including acceleration and braking.
    const dist =
      (q <= 6.2 ? 0 : 264) +
      ((q <= 6.2 ? 1 : -1) * (r < 0.8 ? (r * r) / 1.6 : r - 0.4) * 264) / 11.6;
    const x = 1265 - dist,
      y = ground(x) - 4.1 * (1 - stepOut);
    const move = smooth(r / 0.68),
      stride = (back ? 528 - dist : dist) / 22,
      phase = tau * stride;
    const dir = 2 * smooth((t - 16.85) / 1.3) - 1,
      profile = abs(dir);
    const breathe = sin(3.32 * time),
      wind = weather.front + 0.15 * sin(t * 1.9);
    const look = smooth((t - 14.5) / 0.94) - smooth((t - 16.2) / 0.83);
    c.save();
    if (stepOut < 1) {
      c.beginPath();
      c.rect(1259 - 6 * stepOut, 634, 12 + 12 * stepOut, 41 + 5 * stepOut);
      c.clip();
    }
    c.translate(x + (1 - stepOut) * 10, y);
    const scale = 0.86 + 0.14 * stepOut;
    c.scale(scale, scale);
    c.lineCap = "round";
    c.lineJoin = "round";
    const hip =
      -18.21 +
      0.49 * move +
      0.51 * move * cos(2 * phase) +
      0.1 * look +
      0.46 * sin(PI * stepOut * 2);
    const swing = cos(phase - 0.1) * move,
      sway = 0.48 * sin(phase) * move;
    oval(0, 0, 9, 1.32, "#0e13217a", 0.08);
    oval(
      7 * weather.light,
      -0.25,
      4 + 11 * weather.light,
      0.93,
      "#20161666",
      0.077,
    );
    for (const sign of [-1, 1]) {
      const p = (stride + (sign < 0 ? 0.5 : 0)) % 1;
      const fly = clamp((p - 0.5) * 2);
      const forward = p < 0.5 ? 5.5 - 22 * p : -5.5 + 11 * smooth(fly);
      const fx = dir * move * forward + sign * (1 - move) * 2.35;
      const lift = sin(PI * fly) * move;
      const fy =
        -1.3 +
        ground(x + fx) -
        ground(x) -
        3.5 * lift -
        (sign === 1 ? 1.5 : 0) * sin(PI * stepOut);
      const root = sign * (1.7 - profile) + sway * 0.35;
      const dx = fx - root,
        dy = fy - hip,
        len = Math.hypot(dx, dy);
      const bend = sqrt(max(0, 8.62 ** 2 - len ** 2 / 4));
      const kneeX = root + dx / 2 + (dir * dy * bend) / len,
        kneeY = hip + dy / 2 - (dir * dx * bend) / len;
      line(
        sign === 1 ? "#26262d" : "#101620",
        3.8,
        root,
        hip,
        kneeX,
        kneeY,
        fx,
        fy,
      );
      line(
        "#12151c",
        2.35,
        fx - dir,
        fy - lift,
        fx + 2.65 * dir,
        fy + lift * cos(PI * fly),
      );
      line(
        "#070e16",
        0.83,
        fx - dir,
        fy + 1 - lift,
        fx + 2.8 * dir,
        fy + 1 + lift * cos(PI * fly),
      );
    }
    c.translate(sway, hip + 0.19 * breathe);
    c.rotate(dir * (0.088 * move + 0.042 * wind - 0.04 * look));
    const jacket = weather.cold > 0.57 ? "#94603a" : "#b67637";
    const sleeve = weather.cold > 0.57 ? "#6c412b" : "#885028";
    const hand = dir * (4.6 + 2.7 * swing) + 3 * (1 - profile);
    line("#322e29", 3.3, -1, -10, dir * (1 + 1.4 * swing), -5, hand, -2);
    const hem = wind * sin(time * 5) * 0.8;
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
    line("#261e1b", 0.9, -4, 0, 4, 0.1);
    line("#1b2c35", 2.35, -2.8, -11.45, 2.8, -11.25);
    if (weather.cold > 0.42)
      line(
        "#722e22",
        1.75,
        -2,
        -11,
        -6,
        -10 + hem,
        -8.5,
        -8 + sin(5 * t) * wind,
      );
    c.save();
    c.translate(dir * 0.45, -13);
    c.rotate(-dir * (0.31 * look - 0.08 * move + 0.04 * breathe));
    oval(0.5 * dir, -2.1, 2.8, 3.4, "#b57955");
    oval(dir * 3, -1.8, 0.75, 0.68, "#cb8e61");
    oval(dir * 0.62, -0.36, 2.42, 1.25, "#523a30");
    oval(0, -4.1, 3.1, 2.7, "#192230");
    line("#30333a", 1.65, -2.8, -3.45, 2.8, -3.45);
    line("#17202b", 1, 0, -3.4, dir * 4.8, -3.1);
    if (weather.cold > 0.72 && night > 0.35) {
      const breath = (time * 0.52) % 1;
      glow(
        c,
        3 * dir + breath * 9,
        -1 - breath * 5,
        1 + 5 * breath,
        "#dbf1ff",
        0.27 * sin(PI * breath),
      );
    }
    c.restore();
    const elbow = dir * (-1 - 3 * swing + 6 * look) - 2.7 * (1 - profile);
    const wrist = dir * (1.2 - 5.7 * swing + 4 * look) - 3.9 * (1 - profile);
    const wristY = -0.55 - 15 * look - 1.3 * abs(swing);
    line(sleeve, 3.45, 0, -10, elbow, -5 - 5.2 * look, wrist, wristY);
    line("#efb55d", 0.61, 0.4, -10.6, elbow + 0.75, -5.6 - 5.2 * look);
    disc(c, wrist, wristY, 1.35, "#2c2623");
    if (night > 0.01) {
      const lantern =
        hand + 1.7 * sin(phase - 0.65) * move + 0.32 * sin(t * 3.2);
      c.globalAlpha = night;
      line(
        "#141a21",
        0.72,
        hand,
        -2,
        lantern - 1.45,
        1.6,
        lantern + 1.45,
        1.6,
        hand,
        -2,
      );
      c.fillStyle = "#2a231c";
      c.fillRect(lantern - 1.9, 1.5, 3.8, 5.1);
      const flame = night * (0.87 + 0.075 * sin(t * 18) + 0.05 * cos(t * 13));
      glow(c, lantern, 4, 13, "#ff871a", flame * 0.63);
      c.fillStyle = "#fff3ad";
      c.fillRect(lantern - 1.22, 2.3, 2.44, 3.2);
      c.save();
      c.translate(lantern + 2 * dir, -hip);
      c.scale(1, 0.18);
      glow(c, 0, 0, 15, "#ffc967", 0.71 * flame);
      c.restore();
    }
    c.restore();
  }
  // Feather the three fixed birds into the surrounding sky so the flock can fly.
  const dayPlate = canvas(1536, 1024);
  dayPlate.drawImage(dawn, 0, 0);
  for (const [x, y, w, h] of [
    [538, 188, 45, 21],
    [579, 166, 47, 21],
    [602, 210, 48, 24],
  ]) {
    const patch = dayPlate.getImageData(x, y, w, h),
      a = patch.data;
    for (let j = 1; j < h - 1; j++)
      for (let i = 0; i < w * 4; i++) {
        const k = j * w * 4 + i,
          src = a[i] + ((a[(h - 1) * w * 4 + i] - a[i]) * j) / (h - 1);
        a[k] = src;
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
      b.globalAlpha = moonlight * 0.64;
      disc(b, mx, my, 36.9, "#273653");
      b.globalAlpha = 1;
      glow(b, mx, my, 158, "#ffe5c5", moonlight * 0.13);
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
      light * max(0, 1 - abs(front - 0.68) * 12) * smooth((32 - alt) / 15);
    if (bow > 0.001) {
      for (let i = 0; i < 7; i++) {
        b.beginPath();
        b.arc(x < 420 ? 1280 : 178, 701, 375 - i * 4, PI * 1.18, PI * 1.82);
        b.strokeStyle = "hsl(" + i * 43 + " 95% 76%)";
        b.lineWidth = 5;
        b.globalAlpha = bow * 0.123;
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
  }).filter(
    (p) => p.y > 0 && (p.x < 947 || p.x > 1135 || p.y < 58) && p.y < 510,
  );
  function skyMotion(t) {
    const { front, light, moonX, moonY, moonlight, dusk } = weather;
    const dark = (1 - light) * (1 - 0.85 * front ** 3);
    c.save();
    if (dark > 0.015) {
      c.globalCompositeOperation = "screen";
      for (const { x, y, size, phase } of stars) {
        const shade =
          moonlight > 0
            ? clamp((Math.hypot(x - moonX, y - moonY) - 37) / 85)
            : 1;
        const a =
          dark *
          (0.62 +
            0.23 * sin(phase + t * (1.3 + size)) +
            0.11 * cos(phase * 9 + t * 3)) *
          shade *
          clamp((510 - y) / 190);
        c.globalAlpha = a * (0.49 + 0.5 * size);
        const r = 0.85 + 1.35 * size;
        c.fillStyle = phase > 4 ? "#ffe4bf" : "#d8ecff";
        c.fillRect(x, y, r, r);
        if (size > 0.84) {
          glow(c, x + 1, y + 1, 6, "#b9dfff", a * 0.49);
          line("#c5e1ff", 0.65, x - 1.8, y + 1, x + 3.8, y + 1);
          line("#c5e1ff", 0.65, x + 1, y - 2, x + 1, y + 4);
        }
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
        ((noise(i + 17) * 1830 + t * (1.4 + noise(i + 121) * 3)) % 1830) - 145;
      const y = 242 + noise(i + 85) * 258;
      c.save();
      c.translate(x, y);
      c.rotate(-0.06);
      c.scale(1, 0.09 + 0.13 * noise(37 + i));
      glow(
        c,
        0,
        0,
        115 + noise(i + 165) * 138,
        light > 0.5 ? "#fff5e3" : "#8da9c7",
        (0.055 + 0.16 * front) * clamp((963 - x) / 155),
      );
      c.restore();
    }
    for (let i = 0; i < 7; i++) {
      const x = ((t * (2 + i * 0.37) + 156 * i) % 1220) - 170;
      c.save();
      c.translate(x, 666 + 27 * sin(i * 5.4 + t * 0.045));
      c.scale(1, 0.126);
      glow(
        c,
        0,
        0,
        225,
        "#c7dceb",
        (0.11 + 0.18 * front + 0.17 * dusk) * clamp((900 - x) / 163),
      );
      c.restore();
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
        232 + sin(i * 1.3) * 73 + 36 * sin(0.19 * t + i) + 30 * cos(x * 0.009);
      const flap =
        sin(t * (6 + i * 0.21) + i) * smooth(0.6 + sin(i + t * 0.88));
      c.save();
      c.translate(x, y);
      c.scale(s, s);
      c.rotate(0.15 * sin(i + t * 0.55));
      c.globalAlpha =
        weather.light * clamp((937 - x) / 125) * (0.92 - weather.front * 0.45);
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
    const swell = sin(t * 1.7) * power;
    const boatY = 755 + swell;
    c.globalAlpha = clamp((455 - boatX) / 78) * (1 - front * 0.64);
    for (let i = 0; i < 34; i++) {
      const x = boatX + 16 + i * 1.5;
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
    c.rotate(0.043 * swell);
    c.fillStyle = "#172532";
    c.beginPath();
    c.moveTo(-19, -5);
    c.lineTo(17, -5);
    c.lineTo(14, 0);
    c.lineTo(-13, 0);
    c.fill();
    c.fillStyle = "#796055";
    c.fillRect(-9, -5, 21, 1);
    c.fillStyle = "#a2a6a2";
    c.fillRect(-1, -10, 11, 5);
    c.fillStyle = night > 0.46 ? "#ffc075" : "#28435a";
    c.fillRect(0, -9, 6, 2.4);
    line("#293546", 1, -4, -5, -4, -18, 6, -11);
    line("#27303b", 1, -7, -14, 1, -14);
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
          y = 803 + (x - 440) * 0.03 + noise(i + 37) * 64 + sin(t * 2 + i) * 3;
        if (a > 0.045) {
          c.globalAlpha = a * 0.71;
          oval(x, y, 2.1, 0.81, "#45e4e9");
          glow(c, x, y, 5, "#32dbed", a * 0.37);
        }
      }
    }
    if (front > 0.67 && season !== 3) {
      c.strokeStyle = "#cce9f5";
      c.lineWidth = 0.84;
      for (let i = 0; i < 89; i++) {
        const u = (t * 1.64 + noise(i + 57)) % 1;
        c.globalAlpha = (1 - u) * 0.48 * clamp((front - 0.67) / 0.21);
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
        const wind = (47 + 96 * front) * u * u;
        const px =
          x +
          wind +
          sin(t * 0.76 + u * 9 + x) * 12 * u +
          sin(3 * t - 27 * u + x) * 3 * u;
        const py = y - (x === 1176 ? 118 : 88) * u + 4 * u * sin(u * 12 + t);
        glow(
          c,
          px,
          py,
          4 + u * 31,
          "#ced3da",
          (0.008 + 0.15 * cold) *
            (x === 1176 ? 1 : 0.47) *
            (1 - u) *
            smooth(u * 10),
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
    if (season === 3) {
      const snow = cold * smooth((front - 0.49) / 0.38);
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
    const wind = sin(t * 0.77) * 2 + front * 3;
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
  function beacon(t) {
    const night = 1 - weather.light,
      angle = t * 0.65,
      beam = cos(angle),
      facing = max(0, sin(angle)) ** 10;
    if (night < 0.005) return;
    c.save();
    c.translate(1041, 284);
    c.globalCompositeOperation = "screen";
    c.save();
    c.scale(beam, 1);
    const ray = c.createLinearGradient(0, 0, 785, 0);
    ray.addColorStop(0, "#ffe7aa");
    ray.addColorStop(1, "#ffeac000");
    for (let i = 1; i <= 9; i++) {
      c.globalAlpha = night * (0.022 + 0.017 * weather.front);
      const edge = 55 + i * 8;
      c.fillStyle = ray;
      c.beginPath();
      c.moveTo(0, -6);
      c.lineTo(785, -edge);
      c.lineTo(785, edge);
      c.lineTo(0, 6);
      c.fill();
    }
    c.restore();
    glow(c, 0, 0, 107, "#ffb452", night * (0.18 + 0.33 * facing));
    glow(c, 0, 0, 39, "#ffe596", night * (0.3 + 0.52 * facing));
    c.save();
    c.scale(1, 0.022);
    glow(c, 0, 0, 390, "#ffdf99", 0.78 * facing * night);
    c.restore();
    for (let i = 0; i < 32; i++) {
      const x = 25 + noise(i) * 358;
      c.globalAlpha = night * max(0, 1 - x / 400) * 0.28 * abs(beam);
      disc(c, x * beam, sin(i + t * 0.5) * (4 + x * 0.063), 0.72, "#fff3bc");
    }
    c.restore();
    c.save();
    c.translate(1041 - 89 * beam, 927);
    c.scale(0.8, 1.55);
    glow(c, 0, 0, 109, "#ffb44f", night * facing * 0.22);
    c.restore();
  }

  function render(t) {
    const { light, cold } = weather;
    const power =
      mode.value === "calm"
        ? 0.31
        : mode.value === "rough"
          ? 1.55
          : 0.38 +
            0.25 * cold +
            0.68 * weather.front +
            0.14 * sin(t * 0.31) +
            0.09 * cos(t * 0.7);
    const near = dialog.open && closeup.getAttribute("aria-pressed") === "true";
    const target = near ? 1 : 0;
    const progress = reduced.matches ? 1 : smooth((t - zoomStart) / 0.84);
    zoom = fromZoom + (target - fromZoom) * progress;
    c.save();
    const mag = 1 + 2.6 * zoom;
    c.translate(768, 512);
    c.scale(mag, mag);
    c.translate(-768 - 363 * zoom, -512 - 120 * zoom);
    c.drawImage(base.canvas, 0, 0);
    skyMotion(t);
    flock(t);
    ocean(t, power);
    breakers(t, power);
    seaLife(t, power);
    coastLife(t);
    beacon(t);
    keeper(t);
    if (weather.front > 0.67) {
      for (let i = 1; i < 255; i++) {
        const s = noise(i);
        c.globalAlpha =
          (0.16 + s * 0.41) * smooth((weather.front - 0.67) / 0.27);
        if (season !== 3) {
          const x = (noise(i) * 1536 + t * 87) % 1536,
            y = (noise(i + 3) * 1024 + t * (320 + 130 * s)) % 1024;
          line("#d4e4ea", 0.7, x, y, x + 2, y + 10);
          continue;
        }
        disc(
          c,
          (noise(i + 7) * 1536 + t * (6 + s * 15) + 9 * sin(i + t)) % 1536,
          (noise(i + 2) * 1024 + t * (17 + 28 * s)) % 1024,
          0.45 + s,
          "#f8fcff",
        );
      }
      c.globalAlpha = 1;
    }
    c.restore();
  }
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
  dialog.innerHTML = `<div class="shore-screen"></div><div class="shore-head"><strong id="shore-name"></strong><button class="shore-zoom" aria-pressed="false" style="margin-inline-start:auto">${tr("Close-up", "نمای نزدیک")}</button><button class="shore-close" aria-label="${tr("Close", "بستن")}" autofocus>×</button></div>
<div class="shore-controls"><div class="shore-time"><output dir="ltr"></output><input type="range" min="0" max="1439" aria-label="${tr("Local time", "ساعت محلی")}"><button class="shore-play"></button></div>
<div class="shore-fields"><input type="date" min="1900-01-01" max="2100-12-31" aria-label="${tr("Preview date", "تاریخ پیش‌نمایش")}">
<select aria-label="${tr("Sea state", "وضعیت دریا")}"><option value="auto">${tr("Natural", "موج طبیعی")}</option><option value="calm">${tr("Calm", "آرام")}</option><option value="rough">${tr("Rough", "مواج")}</option></select>
<button class="shore-now">${tr("Now", "اکنون")}</button><span class="shore-phase"></span></div></div>`;
  hero.append(open);
  document.body.append(dialog);
  const get = (s) => dialog.querySelector(s),
    date = get("[type=date]"),
    clock = get("[type=range]"),
    mode = get("select"),
    play = get(".shore-play"),
    closeup = get(".shore-zoom");
  let zoom = 0,
    fromZoom = 0,
    zoomStart = 0;
  closeup.onclick = () => {
    const on = closeup.getAttribute("aria-pressed") !== "true";
    closeup.setAttribute("aria-pressed", String(on));
    closeup.textContent = on
      ? tr("Wide view", "نمای باز")
      : tr("Close-up", "نمای نزدیک");
    zoomStart = seconds;
    fromZoom = zoom;
    if (reduced.matches) render(seconds);
  };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let timer,
    visible = true,
    last = 0,
    seconds = 0;
  function update() {
    if (!date.value || !date.validity.valid) return;
    const m = clock.valueAsNumber,
      ms = date.valueAsNumber + m * 60000;
    landscape(ms);
    const label = [Math.floor(m / 60), m % 60]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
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
    if (reduced.matches || !timer) render(seconds);
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    play.textContent = tr("▶ Day cycle", "▶ گردش روز");
    play.setAttribute("aria-pressed", "false");
  }
  function now() {
    stop();
    const d = new Date(Date.now() + offset);
    date.value = d.toISOString().slice(0, 10);
    clock.value = d.getUTCHours() * 60 + d.getUTCMinutes();
    update();
  }
  open.onclick = () => {
    get(".shore-screen").append(stage);
    dialog.showModal();
    seconds = 0;
    zoomStart = 0;
    now();
  };
  get(".shore-close").onclick = () => dialog.close();
  dialog.onclose = () => {
    view.append(stage);
    closeup.setAttribute("aria-pressed", "false");
    closeup.textContent = tr("Close-up", "نمای نزدیک");
    zoom = fromZoom = 0;
    now();
  };
  get(".shore-now").onclick = now;
  clock.oninput = date.onchange = () => {
    stop();
    update();
  };
  mode.onchange = update;
  play.onclick = () => {
    if (timer) return stop();
    if (!date.value || !date.validity.valid) return date.reportValidity();
    play.textContent = tr("Pause", "توقف");
    play.setAttribute("aria-pressed", "true");
    timer = setInterval(() => {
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
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(hero);
  setInterval(() => {
    if (!dialog.open && !document.hidden) now();
  }, 30000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !dialog.open) now();
  });
  function frame(ts) {
    requestAnimationFrame(frame);
    if (reduced.matches || (!visible && !dialog.open)) {
      last = ts;
      return;
    }
    if (ts - last < 30) return;
    seconds += min(0.1, (ts - last) / 1000);
    last = ts;
    render(seconds);
  }
  now();
  requestAnimationFrame(frame);
})().catch(console.error);
