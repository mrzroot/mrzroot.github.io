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
    b.drawImage(dawn, 0, 0);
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
        const oldReflection =
          max(0, 1 - abs(x - 340) / 115) * (1 - weather.light);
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
  function breakers(t, power) {
    for (const [x, y, period] of [
      [553, 790, 6.7],
      [692, 796, 5.3],
      [887, 801, 8.1],
      [1170, 816, 7.2],
      [1310, 822, 5.9],
    ]) {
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
  function keeper(time) {
    const t = time % 38,
      door =
        smooth((t - 0.3) / 1.1) -
        smooth((t - 3) / 1.15) +
        smooth((t - 29.6) / 1.1) -
        smooth((t - 32.6) / 1.2);
    const night = 1 - weather.light;
    if (door > 0) {
      c.save();
      c.translate(1259, 634);
      c.fillStyle = "#3c251c";
      c.fillRect(0, 0, 12, 39);
      c.fillStyle = night > 0.5 ? "#ffca78" : "#302521";
      c.fillRect(0, 0, 12 * door, 38);
      c.fillStyle = "#523729";
      c.fillRect(12 * door, 0, 12 * (1 - door), 39);
      c.restore();
      glow(c, 1265, 672, 37, "#ffa349", door * (0.17 + 0.5 * night));
    }
    if (t < 1.35 || t > 32.65) return;
    const back = t > 17,
      elapsed = back ? 32.65 - t : t - 1.35;
    const exit = smooth(elapsed / 1.1);
    // Ease into a constant walking speed, then stop over the last stride.
    const q = max(0, min(12, elapsed - 0.8)),
      r = min(q, 12 - q);
    const distance =
      (q <= 6 ? 0 : 264) +
      (q <= 6 ? 1 : -1) * (r < 1 ? (r * r) / 2 : r - 0.5) * 24;
    const x = 1265 - distance,
      y =
        673 +
        4 * exit -
        min(distance, 170) * 0.091 -
        max(0, distance - 170) * 0.045;
    const moving = smooth(r / 0.6),
      stride = (back ? 528 - distance : distance) / 24;
    c.save();
    if (exit < 1) {
      c.beginPath();
      c.rect(1259 - 6 * exit, 634, 12 + 12 * exit, 40 + exit * 5);
      c.clip();
    }
    const turn = smooth((t - 16.5) / 1.0);
    c.translate(x + (1 - exit) * 11, y);
    c.scale(0.85 + 0.15 * exit, 0.85 + 0.15 * exit);
    c.scale(back ? 1 : -1, 1);
    const profile = abs(2 * turn - 1);
    c.lineCap = "round";
    c.fillStyle = "#100e166b";
    c.beginPath();
    c.ellipse(0, 0, 11, 1.65, 0, 0, tau);
    c.fill();
    const hip = -16.65 + 0.56 * cos(2 * tau * stride) * moving;
    for (let j = 0; j < 2; j++) {
      const p = (stride + j / 2) % 1;
      const fx =
        moving * (p < 0.5 ? 6 - 24 * p : -6 + 12 * smooth(2 * p - 1)) +
        (j ? 2 : -2) * (1 - moving);
      const fy = -1.3 - (p > 0.5 ? 4.4 * sin(tau * (p - 0.5)) * moving : 0);
      const dy = fy - hip,
        len = Math.hypot(fx, dy),
        bend = sqrt(max(0, 8.65 ** 2 - (len * len) / 4));
      line(
        j ? "#22212a" : "#10131b",
        3.45,
        0,
        hip,
        fx / 2 + (dy / len) * bend,
        hip + dy / 2 - (fx / len) * bend,
        fx,
        fy,
      );
      const lift = p > 0.5 ? sin(tau * (p - 0.5)) * moving : 0;
      line(
        "#100f14",
        2.3,
        fx - 1,
        fy - lift,
        fx + 2.8 * profile,
        fy + lift * cos(tau * p),
      );
    }
    c.translate(0, hip + 0.25 * sin(t * 3));
    c.rotate(0.055 * moving - 0.035 * sin(t * 1.6) * (1 - moving));
    const swing = cos(tau * stride - 0.22) * moving;
    const coat = weather.cold > 0.58 ? "#433533" : "#774729";
    line("#1b1e24", 9, 0, 0, 1, -10);
    line(coat, 6, -1, 0, 0, -10);
    line("#151821", 2, -4, 1, 4, 1);
    disc(c, profile, -16, 3.25, "#946046");
    disc(c, 0, -17, 3.3, "#22222a");
    line("#18191f", 1.6, -2, -17, 5 * profile, -17);
    line("#242129", 3.4, 0, -10, -3 - 3 * swing, -4, 2 - 5 * swing, 0);
    const hand = 5 * profile + 3 * swing;
    line(coat, 3.1, 1, -10, 2 + 2 * swing, -5, hand, -2);
    if (night > 0.03) {
      c.globalAlpha = night;
      line("#171822", 1, hand, -2, hand + swing, 3);
      glow(c, hand + swing, 4, 14, "#ff9528", 0.54 * night);
      disc(c, hand + swing, 4, 1.9, "#ffdf87");
    }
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
    c.drawImage(base.canvas, 0, 0);
    ocean(t, power);
    breakers(t, power);
    c.save();
    c.translate(1041, 284);
    const beam = cos(t * 0.65);
    c.scale(beam, 1);
    const ray = c.createLinearGradient(0, 0, 640, 0);
    ray.addColorStop(0, "#ffe7aa");
    ray.addColorStop(1, "#ffeac000");
    c.globalAlpha = (1 - light) * 0.28;
    c.fillStyle = ray;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(640, -80);
    c.lineTo(640, 80);
    c.fill();
    c.restore();
    glow(
      c,
      1041,
      284,
      105,
      "#ffb452",
      (1 - light) * (0.4 + 0.4 * sin(t * 0.65)),
    );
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
  dialog.innerHTML = `<div class="shore-screen"></div><div class="shore-head"><strong id="shore-name"></strong><button class="shore-close" aria-label="${tr("Close", "بستن")}" autofocus>×</button></div>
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
    play = get(".shore-play");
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
    now();
  };
  get(".shore-close").onclick = () => dialog.close();
  dialog.onclose = () => {
    view.append(stage);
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
