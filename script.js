(() => {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const stage = $("#stage"),
    cv = $("#sky"),
    g = cv.getContext("2d"),
    rocket = $("#rocket"),
    pad = $("#pad");
  const count = $("#count"),
    reveal = $("#reveal"),
    flash = $("#flash"),
    six = $("#six"),
    seven = $("#seven"),
    slot = $("#slot");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const COLORS = ["#E8C477", "#FFF9ED", "#DCE5F2", "#8EBBD9"];
  const FLIGHT = calm ? 3 : 5.6;

  let W,
    H,
    k,
    padY,
    burstY,
    stars = [],
    parts = [],
    rings = [],
    events = [];
  let state = "intro",
    clock = 0,
    stateAt = 0,
    last = 0,
    cam = 0,
    nextFire = 0,
    run = 0;
  let mx = 0,
    my = 0,
    px = 0,
    py = 0;

  /* Soft sprite for smoke and glow, drawn once */
  function sprite(rgb) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const x = c.getContext("2d"),
      gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, `rgba(${rgb},1)`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = gr;
    x.fillRect(0, 0, 64, 64);
    return c;
  }
  const SMOKE = sprite("150,165,190"),
    FIRE = sprite("232,180,100"),
    CORE = sprite("255,249,237");

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = stage.clientWidth;
    H = stage.clientHeight;
    cv.width = W * dpr;
    cv.height = H * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    k = Math.min(1, H / 800, W / 340 + 0.1);
    padY = H - 112;
    burstY = H * 0.34;
    stage.style.setProperty("--by", burstY + "px");
    stars = Array.from({ length: Math.min(520, ((W * H) / 2200) | 0) }, () => {
      const z = pick([0.15, 0.15, 0.15, 0.4, 0.4, 1]);
      return {
        x: rand(0, W),
        y: rand(0, H),
        z,
        r: rand(0.3, 0.7) + z * 0.8,
        p: rand(0, 6.3),
      };
    });
  }

  /* ---------- Audio (synthesised, no files) ---------- */
  let ac,
    master,
    muted = false;
  function audio() {
    if (!ac) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return;
      ac = new A();
      master = ac.createGain();
      master.connect(ac.destination);
    }
    ac.resume();
    master.gain.value = muted ? 0 : 0.5;
  }
  function tone(f, dur, vol) {
    if (!ac) return;
    const o = ac.createOscillator(),
      a = ac.createGain(),
      t = ac.currentTime;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(28, t + dur);
    a.gain.setValueAtTime(vol, t);
    a.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(a).connect(master);
    o.start(t);
    o.stop(t + dur);
  }
  function noise(dur, freq, vol, swell) {
    if (!ac) return;
    const b = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate),
      d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ac.createBufferSource(),
      f = ac.createBiquadFilter(),
      a = ac.createGain(),
      t = ac.currentTime;
    s.buffer = b;
    f.type = "lowpass";
    f.frequency.value = freq;
    a.gain.setValueAtTime(0.001, t);
    a.gain.exponentialRampToValueAtTime(vol, t + swell);
    a.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(a).connect(master);
    s.start(t);
  }

  /* ---------- Timeline: all events use the frame clock ---------- */
  const at = (sec, fn) => events.push({ t: clock + sec, fn });
  function setState(s) {
    state = s;
    stateAt = clock;
    document.body.className = s === "intro" ? "intro" : s;
  }

  function launch() {
    if (state !== "intro") return;
    audio();
    setState("count");
    scrollTo(0, 0);
    noise(5 + FLIGHT, 220, 0.9, 5);
    [5, 4, 3, 2, 1].forEach((n, i) => at(0.4 + i, () => showNumber(n)));
    at(5.4, () => {
      setState("flight");
      noise(FLIGHT, 900, 0.5, 1);
    });
    at(5.4 + FLIGHT, detonate);
  }

  function showNumber(n) {
    const el = document.createElement("span");
    el.textContent = n;
    count.replaceChildren(el);
    el.animate(
      calm
        ? [{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }]
        : [
            { opacity: 0, transform: "scale(1.6)", filter: "blur(24px)" },
            {
              opacity: 1,
              transform: "scale(1)",
              filter: "blur(0)",
              offset: 0.3,
            },
            {
              opacity: 0.85,
              transform: "scale(.95)",
              filter: "blur(0)",
              offset: 0.7,
            },
            { opacity: 0, transform: "scale(.7)", filter: "blur(14px)" },
          ],
      { duration: 1000, easing: "cubic-bezier(.2,.7,.2,1)", fill: "forwards" },
    );
    rings.push({ x: W / 2, y: H * 0.36, r: 40, v: 260, a: 0.35 });
    tone(110, 0.8, 0.9);
  }

  /* SCENE 04: rocket vanishes exactly where it bursts */
  function detonate() {
    const x = W / 2,
      y = burstY;
    setState("burst");
    rocket.style.visibility = "hidden";
    count.replaceChildren();
    tone(160, 2.4, 1);
    noise(3, 1400, 0.8, 0.03);
    if (!calm)
      flash.animate(
        [{ opacity: 0 }, { opacity: 0.95, offset: 0.08 }, { opacity: 0 }],
        1400,
      );
    const n = calm ? 300 : W < 700 ? 1200 : 2400,
      reach = Math.min(W, H) / 600 + 0.35;
    for (let i = 0; i < n; i++) {
      const a = rand(0, 6.283),
        v = Math.pow(Math.random(), 0.6) * 560 * reach;
      spark(
        x,
        y,
        Math.cos(a) * v,
        Math.sin(a) * v,
        pick([COLORS[0], COLORS[0], COLORS[1], COLORS[2]]),
        rand(1, 3.8),
        rand(0.5, 2.4),
        55,
        1.7,
      );
    }
    for (let i = 0; i < 26; i++) {
      // hull fragments
      const a = rand(0, 6.283),
        v = rand(80, 340);
      parts.push({
        type: "shard",
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        g: 150,
        d: 0.6,
        age: 0,
        life: rand(1.4, 2.6),
        s: rand(4, 13),
        rot: a,
        spin: rand(-7, 7),
        c: pick([COLORS[2], COLORS[0]]),
      });
    }
    rings.push({ x, y, r: 8, v: 900, a: 0.9 }, { x, y, r: 4, v: 480, a: 0.6 });

    /* SCENE 05: 2026 -> cracks -> shatter -> 2027 */
    at(0.45, () => {
      reveal.classList.add("on");
      reveal.animate(
        [
          { opacity: 0, scale: 0.82, filter: "brightness(3) blur(12px)" },
          { opacity: 1, scale: 1, filter: "none" },
        ],
        { duration: 1300, easing: "cubic-bezier(.19,1,.22,1)" },
      );
    });
    at(2.2, fracture);
    at(3.6, shatter);
    at(5, () => $("#future").classList.add("show"));
    at(6.1, () => $("#happy").classList.add("show"));
    at(4.6, () => {
      setState("party");
      nextFire = clock;
    });
    at(14, finish);
  }

  /* Cut the 6 into triangles; staggered hairline gaps read as cracks */
  let shards = [];
  function fracture() {
    const pts = [];
    for (let r = 0; r <= 4; r++)
      for (let c = 0; c <= 3; c++)
        pts.push([
          (c * 100) / 3 + (c % 3 ? rand(-11, 11) : 0),
          r * 25 + (r % 4 ? rand(-8, 8) : 0),
        ]);
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 3; c++) {
        const a = r * 4 + c;
        [
          [a, a + 1, a + 5],
          [a, a + 5, a + 4],
        ].forEach((tri) => {
          const el = six.cloneNode(true);
          el.removeAttribute("id");
          el.style.clipPath = `polygon(${tri.map((i) => pts[i][0] + "% " + pts[i][1] + "%").join()})`;
          const cx = tri.reduce((s, i) => s + pts[i][0], 0) / 3 - 50,
            cy = tri.reduce((s, i) => s + pts[i][1], 0) / 3 - 50;
          slot.append(el);
          shards.push({ el, cx, cy });
          el.animate(
            [
              { translate: "0 0" },
              { translate: `${cx * 0.05}px ${cy * 0.04}px` },
            ],
            { duration: 250, delay: Math.hypot(cx, cy) * 12, fill: "forwards" },
          );
        });
      }
    six.style.visibility = "hidden";
    noise(0.5, 5000, 0.25, 0.01);
    tone(900, 0.15, 0.15);
  }

  function shatter() {
    const box = slot.getBoundingClientRect(),
      o = stage.getBoundingClientRect();
    shards.forEach(({ el, cx, cy }) => {
      el.animate(
        [
          {
            translate: `${cx * 0.05}px ${cy * 0.04}px`,
            rotate: "0deg",
            opacity: 1,
            filter: "blur(0)",
          },
          {
            translate: `${cx * (calm ? 0.5 : 3)}px ${cy * (calm ? 0.5 : 2) + 60}px`,
            rotate: rand(-90, 90) + "deg",
            opacity: 0,
            filter: "blur(5px)",
          },
        ],
        {
          duration: 1500,
          easing: "cubic-bezier(.3,.3,.3,1)",
          fill: "forwards",
        },
      );
      for (let i = 0; i < (calm ? 4 : 18); i++)
        spark(
          box.left - o.left + (box.width * (cx + 50)) / 100,
          box.top - o.top + (box.height * (cy + 50)) / 100,
          cx * rand(1, 5),
          cy * rand(1, 4),
          pick(COLORS),
          rand(0.8, 2.2),
          rand(0.8, 2),
          90,
          1,
        );
    });
    seven.animate(
      [
        { opacity: 0, scale: 0.25, filter: "blur(20px) brightness(3)" },
        {
          opacity: 1,
          scale: 1.16,
          filter: "blur(0) brightness(1.8)",
          offset: 0.6,
        },
        { opacity: 1, scale: 1, filter: "blur(0) brightness(1)" },
      ],
      {
        duration: 1600,
        delay: 250,
        easing: "cubic-bezier(.19,1,.22,1)",
        fill: "forwards",
      },
    );
    at(0.5, () =>
      rings.push({
        x: box.left - o.left + box.width / 2,
        y: burstY,
        r: 10,
        v: 380,
        a: 0.7,
      }),
    );
    tone(70, 1.6, 0.8);
  }

  /* ---------- Particles ---------- */
  function spark(x, y, vx, vy, c, s, life, grav, drag) {
    parts.push({
      type: "spark",
      x,
      y,
      vx,
      vy,
      c,
      s,
      life,
      age: 0,
      g: grav,
      d: drag,
    });
  }
  function puff(img, x, y, vx, vy, s, grow, life, a) {
    parts.push({
      type: "puff",
      img,
      x,
      y,
      vx,
      vy,
      s,
      grow,
      life,
      a,
      age: 0,
      g: 0,
      d: 0.8,
    });
  }
  function firework() {
    const x = rand(W * 0.08, W * 0.92),
      y = rand(H * 0.08, H * 0.55),
      depth = rand(0.45, 1);
    const c = pick([COLORS[0], COLORS[0], COLORS[1], COLORS[2], COLORS[3]]),
      form = pick(["sphere", "ring", "willow"]);
    const n = ((W < 700 ? 60 : 130) * depth) | 0,
      v = rand(130, 250) * depth,
      tilt = rand(0.35, 1);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rand(-0.05, 0.05),
        m = form === "ring" ? v : v * Math.sqrt(Math.random());
      spark(
        x,
        y,
        Math.cos(a) * m,
        Math.sin(a) * m * (form === "ring" ? tilt : 1),
        c,
        rand(0.7, 2) * depth,
        form === "willow" ? rand(2.2, 3.4) : rand(1.1, 2.1),
        form === "willow" ? 70 : 40,
        form === "willow" ? 1.5 : 1.1,
      );
    }
    tone(rand(70, 100), 0.5, 0.25 * depth);
  }

  /* ---------- One animation loop ---------- */
  function frame(now) {
    const dt = Math.min((now - last) / 1000 || 0, 0.05);
    last = now;
    clock += dt;
    for (const e of events.filter((e) => e.t <= clock)) {
      events.splice(events.indexOf(e), 1);
      e.fn();
    }
    if (scrollY > H) return requestAnimationFrame(frame); // offscreen: skip drawing
    const t = clock - stateAt;
    px += (mx - px) * 0.04;
    py += (my - py) * 0.04;
    g.clearRect(0, 0, W, H);

    /* Camera: push in on countdown, then pan up with the rocket */
    const p =
      state === "flight"
        ? Math.min(t / FLIGHT, 1)
        : ["intro", "count"].includes(state)
          ? 0
          : 1;
    const ease = p * p * (2 - p); // slow lift-off, strong acceleration
    const zoom = calm
      ? 1
      : state === "count"
        ? 1 + 0.1 * Math.min(t / 5, 1)
        : state === "flight"
          ? 1.1 - 0.1 * p
          : 1;
    const prevCam = cam;
    cam = ease * H * 0.9;
    const dCam = cam - prevCam;

    g.fillStyle = COLORS[2];
    for (const s of stars) {
      const y = (s.y + cam * s.z) % H,
        x = s.x + px * s.z * 22;
      g.globalAlpha = 0.25 + s.z * 0.5 + Math.sin(clock * 1.3 + s.p) * 0.15;
      const streak =
        state === "flight" && !calm ? Math.min(dCam * s.z * 2.5, 28) : 0;
      g.fillRect(x, y + py * s.z * 14, s.r, s.r + streak);
    }
    g.globalAlpha = 1;

    /* Rocket: position is a pure function of p, so resize is safe */
    const s0 = k * zoom,
      startY = padY - 130 * k * zoom;
    const s = s0 + (k * 0.36 - s0) * ease;
    const rise = state === "intro" && !calm ? Math.sin(clock * 1.4) * 2 : 0;
    const shake = calm
      ? 0
      : state === "count"
        ? Math.min(t / 5, 1) * 1.8
        : state === "flight"
          ? 1.5 * (1 - p)
          : 0;
    const rx = W / 2 + rand(-shake, shake),
      ry = startY + (burstY - startY) * ease + rise;
    rocket.style.transform = `translate(${rx - 50}px,${ry - 130}px) scale(${s})`;
    pad.style.transform = `translateY(${padY + cam}px) scale(${zoom})`;
    const tail = ry + 121 * s;

    if (state === "intro" && Math.random() < 0.25 && !calm)
      puff(
        SMOKE,
        rx + rand(-50, 50) * k,
        padY,
        rand(-22, 22),
        rand(-9, 0),
        30 * k,
        18,
        3.5,
        0.13,
      );
    if (state === "count" || state === "flight") {
      const power = state === "flight" ? 1 : Math.pow(Math.min(t / 5.4, 1), 2);
      for (let i = 0; i < (calm ? 1 : 5); i++)
        if (Math.random() < power)
          puff(
            i < 2 ? CORE : FIRE,
            rx + rand(-7, 7) * s,
            tail,
            rand(-18, 18),
            rand(150, 330) * s * (0.5 + power),
            (i < 2 ? 17 : 30) * s,
            -12 * s,
            rand(0.18, 0.5),
            0.9,
          );
      const onPad = tail > padY - 90;
      for (let i = 0; i < (calm ? 1 : 3); i++)
        if (Math.random() < power)
          puff(
            SMOKE,
            rx + rand(-9, 9),
            Math.min(tail + 25 * s, padY + cam),
            rand(-1, 1) * (onPad ? 170 : 28),
            rand(-12, 45),
            26 * k,
            rand(28, 60),
            rand(1.8, 3.6),
            0.2,
          );
      if (state === "flight") {
        // light trail
        const len = Math.min(H * 0.5, dCam * 45 + p * 80),
          gr = g.createLinearGradient(0, tail, 0, tail + len);
        gr.addColorStop(0, "rgba(255,230,180,.55)");
        gr.addColorStop(1, "rgba(232,196,119,0)");
        g.fillStyle = gr;
        g.fillRect(rx - 3 * s, tail, 6 * s, len);
      }
    }

    if (
      state === "party" &&
      clock > nextFire &&
      clock - stateAt < (calm ? 5 : 11)
    ) {
      firework();
      if (Math.random() < 0.3 && !calm) at(0.18, firework);
      nextFire = clock + rand(0.35, 0.9) * (calm ? 3 : 1);
    }

    let alive = 0;
    for (const q of parts) {
      q.age += dt;
      if (q.age >= q.life) continue;
      parts[alive++] = q;
      const drag = Math.exp(-q.d * dt),
        f = 1 - q.age / q.life;
      q.vx *= drag;
      q.vy = q.vy * drag + q.g * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (state === "flight") q.y += dCam; // smoke stays behind in the world
      g.globalCompositeOperation = q.img === SMOKE ? "source-over" : "lighter";
      if (q.type === "puff") {
        const size = Math.max(1, q.s + q.grow * q.age) * 2;
        g.globalAlpha = q.a * f;
        g.drawImage(q.img, q.x - size / 2, q.y - size / 2, size, size);
      } else if (q.type === "spark") {
        g.globalAlpha = f;
        g.strokeStyle = q.c;
        g.lineWidth = q.s;
        g.beginPath();
        g.moveTo(q.x, q.y);
        g.lineTo(q.x - q.vx * 0.045 - 0.5, q.y - q.vy * 0.045);
        g.stroke();
      } else {
        q.rot += q.spin * dt;
        g.globalAlpha = f;
        g.fillStyle = q.c;
        g.save();
        g.translate(q.x, q.y);
        g.rotate(q.rot);
        g.scale(1, Math.cos(q.rot * 2));
        g.beginPath();
        g.moveTo(-q.s, 0);
        g.lineTo(q.s, -q.s / 2);
        g.lineTo(q.s / 3, q.s);
        g.fill();
        g.restore();
      }
    }
    parts.length = alive;

    g.globalCompositeOperation = "lighter";
    rings = rings.filter((r) => r.a > 0.01);
    for (const r of rings) {
      r.r += r.v * dt;
      r.a *= Math.exp(-2.2 * dt);
      g.globalAlpha = r.a;
      g.strokeStyle = COLORS[0];
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(r.x, r.y, r.r, 0, 6.283);
      g.stroke();
    }
    if (state === "burst" && t < 2.5) {
      const size = Math.min(W, H) * (0.5 + t * 0.5);
      g.globalAlpha = 0.7 * (1 - t / 2.5);
      g.drawImage(FIRE, W / 2 - size, burstY - size, size * 2, size * 2);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    requestAnimationFrame(frame);
  }

  /* ---------- Finish, note reveal, replay ---------- */
  function finish() {
    document.body.classList.add("done");
    $("#after").hidden = false;
    $("#note").hidden = false;
  }
  const seen = new IntersectionObserver(
    (es) =>
      es.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add("seen");
          seen.unobserve(e.target);
        }
      }),
    { threshold: 0.2 },
  );
  const watch = () =>
    document
      .querySelectorAll("#note > h2, #note > blockquote, #note li")
      .forEach((el) => {
        el.classList.remove("seen");
        el.classList.add("rise");
        seen.observe(el);
      });

  function replay() {
    scrollTo({ top: 0, behavior: "instant" });
    events = [];
    parts = [];
    rings = [];
    cam = 0;
    [reveal, slot, flash, count].forEach((el) =>
      el.getAnimations({ subtree: true }).forEach((a) => a.cancel()),
    );
    shards.forEach((s) => s.el.remove());
    shards = [];
    six.style.visibility = rocket.style.visibility = "";
    reveal.classList.remove("on");
    count.replaceChildren();
    document
      .querySelectorAll(".show")
      .forEach((el) => el.classList.remove("show"));
    $("#after").hidden = $("#note").hidden = true;
    watch();
    setState("intro");
    $("#launch").focus({ preventScroll: true });
  }

  $("#launch").addEventListener("click", launch);
  document
    .querySelectorAll(".replay")
    .forEach((b) => b.addEventListener("click", replay));
  $("#sound").addEventListener("click", (e) => {
    muted = !muted;
    audio();
    e.target.textContent = muted ? "Sound off" : "Sound on";
    e.target.setAttribute("aria-pressed", !muted);
  });
  addEventListener("pointermove", (e) => {
    if (calm || e.pointerType !== "mouse") return;
    mx = e.clientX / innerWidth - 0.5;
    my = e.clientY / innerHeight - 0.5;
    const c = $("#cursor");
    c.style.opacity = 1;
    c.style.translate = `${e.clientX}px ${e.clientY}px`;
    c.style.scale = e.target.closest("button,a") ? 1.8 : 1;
    document.querySelectorAll("[data-depth]").forEach((el) => {
      el.style.setProperty("--px", -mx * el.dataset.depth + "px");
      el.style.setProperty("--py", -my * el.dataset.depth + "px");
    });
  });
  addEventListener("resize", resize);
  resize();
  watch();
  requestAnimationFrame(frame);
})();
