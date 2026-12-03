// Interactive simulations for the gallery page.
// Each demo is self-contained: it reads its controls from its <figure>,
// starts when it first scrolls into view, and redraws when the theme changes.
(function () {
  "use strict";

  // ---------- helpers ----------
  function cssColor(name) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const m = /^#?([0-9a-f]{6})$/i.exec(v);
    if (!m) return [128, 128, 128];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function palette() {
    return {
      bg: cssColor("--bg"), text: cssColor("--text"), muted: cssColor("--muted"),
      rule: cssColor("--rule"), accent: cssColor("--accent"), cool: cssColor("--cool"),
    };
  }
  const rgb = (c, a) => a === undefined ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  function gauss() {
    let u = 0;
    while (u === 0) u = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
  }
  // Size a canvas for the device pixel ratio; returns the context in CSS pixels.
  function fit(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }
  // Draw an RGBA pixel buffer of size n×m into a rectangle of a context.
  function blit(ctx, pixels, n, m, x, y, w, h, smooth) {
    const off = document.createElement("canvas");
    off.width = n; off.height = m;
    off.getContext("2d").putImageData(new ImageData(pixels, n, m), 0, 0);
    ctx.imageSmoothingEnabled = !!smooth;
    ctx.drawImage(off, x, y, w, h);
  }
  function whenVisible(el, fn) {
    if (!("IntersectionObserver" in window)) { fn(); return; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); fn(); }
    }, { rootMargin: "200px" });
    io.observe(el);
  }
  const redrawers = [];
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => redrawers.forEach((f) => f()));
  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => redrawers.forEach((f) => f()), 200);
  });

  // ---------- 1. Gaussian free field / membrane model and its level sets ----------
  function fieldDemo(fig) {
    const canvas = fig.querySelector("canvas");
    const hIn = fig.querySelector("input[name=h]");
    const hOut = fig.querySelector("output[name=h]");
    const stat = fig.querySelector(".stat");
    const kindBtns = fig.querySelectorAll("button[data-kind]");
    const M = 160, n = 128, off = (M - n) / 2;   // sample on a bigger box, show the middle
    let S = null, kind = "gff", phi = null;

    function sineMatrix() {
      S = new Float64Array(M * M);
      const c = Math.sqrt(2 / (M + 1));
      for (let i = 0; i < M; i++)
        for (let j = 0; j < M; j++) S[i * M + j] = c * Math.sin(Math.PI * (i + 1) * (j + 1) / (M + 1));
    }
    function mul(X, Y) {
      const Z = new Float64Array(M * M);
      for (let i = 0; i < M; i++) {
        const zi = i * M;
        for (let k = 0; k < M; k++) {
          const x = X[zi + k], yk = k * M;
          for (let j = 0; j < M; j++) Z[zi + j] += x * Y[yk + j];
        }
      }
      return Z;
    }
    // Exact sample: expand in the eigenbasis of the Dirichlet Laplacian on the box.
    // GFF has covariance (-Δ)^{-1}, the membrane model (Δ²)^{-1}.
    function sample() {
      if (!S) sineMatrix();
      const A = new Float64Array(M * M);
      for (let j = 0; j < M; j++)
        for (let k = 0; k < M; k++) {
          const lam = 4 - 2 * Math.cos(Math.PI * (j + 1) / (M + 1)) - 2 * Math.cos(Math.PI * (k + 1) / (M + 1));
          A[j * M + k] = gauss() * (kind === "gff" ? 1 / Math.sqrt(lam) : 1 / lam);
        }
      const P = mul(mul(S, A), S);
      phi = new Float64Array(n * n);
      let ss = 0;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const v = P[(y + off) * M + (x + off)];
          phi[y * n + x] = v; ss += v * v;
        }
      const rms = Math.sqrt(ss / (n * n)) || 1;
      for (let i = 0; i < n * n; i++) phi[i] /= rms;
    }
    function draw() {
      if (!phi) return;
      const h = parseFloat(hIn.value);
      hOut.textContent = h.toFixed(2);
      // label clusters of {φ ≥ h} (4-neighbour connectivity)
      const lab = new Int32Array(n * n).fill(-1);
      const stack = new Int32Array(n * n);
      let best = -1, bestSize = 0, comp = 0;
      const sizes = [];
      for (let s = 0; s < n * n; s++) {
        if (phi[s] < h || lab[s] >= 0) continue;
        let top = 0, size = 0;
        stack[top++] = s; lab[s] = comp;
        while (top) {
          const u = stack[--top]; size++;
          const x = u % n, y = (u / n) | 0;
          if (x > 0 && lab[u - 1] < 0 && phi[u - 1] >= h) { lab[u - 1] = comp; stack[top++] = u - 1; }
          if (x < n - 1 && lab[u + 1] < 0 && phi[u + 1] >= h) { lab[u + 1] = comp; stack[top++] = u + 1; }
          if (y > 0 && lab[u - n] < 0 && phi[u - n] >= h) { lab[u - n] = comp; stack[top++] = u - n; }
          if (y < n - 1 && lab[u + n] < 0 && phi[u + n] >= h) { lab[u + n] = comp; stack[top++] = u + n; }
        }
        sizes.push(size);
        if (size > bestSize) { bestSize = size; best = comp; }
        comp++;
      }
      let left = false, right = false;
      if (best >= 0) for (let y = 0; y < n; y++) {
        if (lab[y * n] === best) left = true;
        if (lab[y * n + n - 1] === best) right = true;
      }
      const pal = palette();
      const px = new Uint8ClampedArray(n * n * 4);
      for (let s = 0; s < n * n; s++) {
        const v = phi[s];
        let c;
        if (v < h) c = mix(pal.bg, pal.cool, 0.1 + 0.6 * clamp((v + 3) / (h + 3.0001), 0, 1));
        else if (lab[s] === best) c = mix(pal.bg, pal.accent, 0.7 + 0.3 * clamp((v - h) / 2, 0, 1));
        else c = mix(pal.bg, pal.accent, 0.3 + 0.15 * clamp((v - h) / 2, 0, 1));
        px[4 * s] = c[0]; px[4 * s + 1] = c[1]; px[4 * s + 2] = c[2]; px[4 * s + 3] = 255;
      }
      const { ctx, w, h: H } = fit(canvas);
      blit(ctx, px, n, n, 0, 0, w, H, false);
      const frac = (100 * bestSize / (n * n)).toFixed(1);
      stat.textContent = `Largest cluster of {φ ≥ h}: ${frac}% of the box · crosses from left to right: ${left && right ? "yes" : "no"}`;
    }
    function resample() { sample(); draw(); }
    hIn.addEventListener("input", draw);
    fig.querySelector("button[data-action=resample]").addEventListener("click", resample);
    kindBtns.forEach((b) => b.addEventListener("click", () => {
      kind = b.dataset.kind;
      kindBtns.forEach((o) => o.setAttribute("aria-pressed", o === b ? "true" : "false"));
      resample();
    }));
    redrawers.push(draw);
    whenVisible(fig, resample);
  }

  // ---------- 2. Random walk on a supercritical percolation cluster ----------
  function percolationDemo(fig) {
    const canvas = fig.querySelector("canvas");
    const pIn = fig.querySelector("input[name=p]");
    const pOut = fig.querySelector("output[name=p]");
    const stat = fig.querySelector(".stat");
    const N = 64, STEPS = 40000, PER_FRAME = 80;
    let Uh, Uv, frame = null, inBig = null, start = 0, path = null;

    // One uniform per edge; edge open iff U < p. Raising p only adds edges.
    function newEnvironment() {
      Uh = new Float64Array(N * N); Uv = new Float64Array(N * N);
      for (let i = 0; i < N * N; i++) { Uh[i] = Math.random(); Uv[i] = Math.random(); }
    }
    function neighbours(s, p) {
      const x = s % N, y = (s / N) | 0, out = [];
      if (x < N - 1 && Uh[s] < p) out.push(s + 1);
      if (x > 0 && Uh[s - 1] < p) out.push(s - 1);
      if (y < N - 1 && Uv[s] < p) out.push(s + N);
      if (y > 0 && Uv[s - N] < p) out.push(s - N);
      return out;
    }
    function largestCluster(p) {
      const lab = new Int32Array(N * N).fill(-1);
      let best = -1, bestSize = 0, comp = 0;
      for (let s = 0; s < N * N; s++) {
        if (lab[s] >= 0) continue;
        const st = [s]; lab[s] = comp; let size = 0;
        while (st.length) {
          const u = st.pop(); size++;
          for (const v of neighbours(u, p)) if (lab[v] < 0) { lab[v] = comp; st.push(v); }
        }
        if (size > bestSize) { bestSize = size; best = comp; }
        comp++;
      }
      inBig = new Uint8Array(N * N);
      for (let s = 0; s < N * N; s++) inBig[s] = lab[s] === best ? 1 : 0;
      // start from the site of the largest cluster nearest the centre
      let d = Infinity;
      for (let s = 0; s < N * N; s++) if (inBig[s]) {
        const dx = s % N - N / 2, dy = ((s / N) | 0) - N / 2, dd = dx * dx + dy * dy;
        if (dd < d) { d = dd; start = s; }
      }
      return bestSize;
    }
    function drawBase(ctx, w, p, pal) {
      ctx.fillStyle = rgb(pal.bg); ctx.fillRect(0, 0, w, w);
      const c = w / N, X = (s) => (s % N + 0.5) * c, Y = (s) => (((s / N) | 0) + 0.5) * c;
      ctx.lineWidth = 1;
      for (const big of [0, 1]) {
        ctx.strokeStyle = big ? rgb(pal.muted, 0.55) : rgb(pal.muted, 0.18);
        ctx.beginPath();
        for (let s = 0; s < N * N; s++) {
          if (inBig[s] !== big) continue;
          const x = s % N, y = (s / N) | 0;
          if (x < N - 1 && Uh[s] < p) { ctx.moveTo(X(s), Y(s)); ctx.lineTo(X(s + 1), Y(s + 1)); }
          if (y < N - 1 && Uv[s] < p) { ctx.moveTo(X(s), Y(s)); ctx.lineTo(X(s + N), Y(s + N)); }
        }
        ctx.stroke();
      }
    }
    function run() {
      if (frame) cancelAnimationFrame(frame);
      const p = parseFloat(pIn.value);
      pOut.textContent = p.toFixed(2);
      const size = largestCluster(p);
      stat.textContent = `Largest cluster: ${(100 * size / (N * N)).toFixed(0)}% of the sites · critical value in two dimensions: p = 1/2`;
      // simulate the whole walk first, then animate it
      path = new Int32Array(STEPS + 1);
      path[0] = start;
      for (let k = 1; k <= STEPS; k++) {
        const nb = neighbours(path[k - 1], p);
        path[k] = nb.length ? nb[(Math.random() * nb.length) | 0] : path[k - 1];
      }
      animate(p);
    }
    function animate(p, instant) {
      if (frame) cancelAnimationFrame(frame);
      const pal = palette();
      const { ctx, w } = fit(canvas);
      drawBase(ctx, w, p, pal);
      const c = w / N, X = (s) => (s % N + 0.5) * c, Y = (s) => (((s / N) | 0) + 0.5) * c;
      ctx.strokeStyle = rgb(pal.accent, 0.22);
      ctx.lineWidth = Math.max(1.2, c * 0.28);
      ctx.lineCap = "round";
      let k = 0;
      const step = () => {
        const end = instant ? STEPS : Math.min(k + PER_FRAME, STEPS);
        ctx.beginPath();
        ctx.moveTo(X(path[k]), Y(path[k]));
        for (; k < end; k++) ctx.lineTo(X(path[k + 1]), Y(path[k + 1]));
        ctx.stroke();
        if (k < STEPS) frame = requestAnimationFrame(step);
        else {
          ctx.fillStyle = rgb(pal.accent);
          ctx.beginPath(); ctx.arc(X(path[0]), Y(path[0]), 3, 0, 2 * Math.PI); ctx.fill();
          ctx.beginPath(); ctx.arc(X(path[STEPS]), Y(path[STEPS]), 4, 0, 2 * Math.PI); ctx.fill();
        }
      };
      step();
    }
    pIn.addEventListener("input", () => { pOut.textContent = parseFloat(pIn.value).toFixed(2); });
    pIn.addEventListener("change", run);
    fig.querySelector("button[data-action=resample]").addEventListener("click", () => { newEnvironment(); run(); });
    redrawers.push(() => { if (path) animate(parseFloat(pIn.value), true); });
    whenVisible(fig, () => { newEnvironment(); run(); });
  }

  // ---------- 3. Sinkhorn's algorithm for entropic optimal transport ----------
  function sinkhornDemo(fig) {
    const canvas = fig.querySelector("canvas.plan");
    const spark = fig.querySelector("canvas.spark");
    const eIn = fig.querySelector("input[name=eps]");
    const eOut = fig.querySelector("output[name=eps]");
    const stat = fig.querySelector(".stat");
    const n = 110, MAXIT = 400;
    const xs = Array.from({ length: n }, (_, i) => (i + 0.5) / n);
    let mu, nu, f, g, errs, it, frame = null, eps;

    function mixture() {
      const k = 2 + ((Math.random() * 2) | 0);
      const comps = Array.from({ length: k }, () => [0.1 + 0.8 * Math.random(), 0.03 + 0.08 * Math.random(), 0.3 + Math.random()]);
      const d = xs.map((x) => comps.reduce((s, [m, sd, w]) => s + w * Math.exp(-0.5 * ((x - m) / sd) ** 2) / sd, 0) + 1e-9);
      const z = d.reduce((a, b) => a + b, 0);
      return d.map((v) => v / z);
    }
    const C = (i, j) => (xs[i] - xs[j]) ** 2;
    // One Sinkhorn iteration in log-domain (stable for small ε).
    function iterate() {
      for (let i = 0; i < n; i++) {
        let m = -Infinity;
        for (let j = 0; j < n; j++) m = Math.max(m, (g[j] - C(i, j)) / eps);
        let s = 0;
        for (let j = 0; j < n; j++) s += Math.exp((g[j] - C(i, j)) / eps - m);
        f[i] = eps * Math.log(mu[i]) - eps * (m + Math.log(s));
      }
      for (let j = 0; j < n; j++) {
        let m = -Infinity;
        for (let i = 0; i < n; i++) m = Math.max(m, (f[i] - C(i, j)) / eps);
        let s = 0;
        for (let i = 0; i < n; i++) s += Math.exp((f[i] - C(i, j)) / eps - m);
        g[j] = eps * Math.log(nu[j]) - eps * (m + Math.log(s));
      }
      // after the g-update the second marginal is exact; measure the first one
      let err = 0;
      for (let i = 0; i < n; i++) {
        let r = 0;
        for (let j = 0; j < n; j++) r += Math.exp((f[i] + g[j] - C(i, j)) / eps);
        err += Math.abs(r - mu[i]);
      }
      return err;
    }
    function drawPlan() {
      const pal = palette();
      const { ctx, w, h } = fit(canvas);
      ctx.fillStyle = rgb(pal.bg); ctx.fillRect(0, 0, w, h);
      const m = 44, S = Math.min(w, h) - m;     // plan occupies [m, m+S] × [0, S]
      // plan heatmap: rows = source μ (bottom to top), columns = target ν
      let max = 0;
      const P = new Float64Array(n * n);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const v = Math.exp((f[i] + g[j] - C(i, j)) / eps); P[i * n + j] = v; if (v > max) max = v;
      }
      const px = new Uint8ClampedArray(n * n * 4);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const t = Math.pow(P[i * n + j] / max, 0.5);
        const c = mix(pal.bg, pal.accent, t);
        const o = 4 * ((n - 1 - i) * n + j);
        px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
      }
      blit(ctx, px, n, n, m, 0, S, S, true);
      ctx.strokeStyle = rgb(pal.rule); ctx.lineWidth = 1; ctx.strokeRect(m + 0.5, 0.5, S - 1, S - 1);
      // marginals
      const mmax = Math.max(...mu), nmax = Math.max(...nu), band = m - 8;
      ctx.fillStyle = rgb(pal.cool, 0.45); ctx.strokeStyle = rgb(pal.cool);
      ctx.beginPath(); ctx.moveTo(m - 4, S);
      for (let i = 0; i < n; i++) ctx.lineTo(m - 4 - band * mu[i] / mmax, S - (i + 0.5) * S / n);
      ctx.lineTo(m - 4, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(m, S + 4);
      for (let j = 0; j < n; j++) ctx.lineTo(m + (j + 0.5) * S / n, S + 4 + band * nu[j] / nmax);
      ctx.lineTo(m + S, S + 4); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = rgb(pal.muted); ctx.font = "13px Inter, system-ui, sans-serif";
      ctx.fillText("μ", 4, 16); ctx.fillText("ν", m + S - 14, S + m - 4);
    }
    function drawSpark() {
      const pal = palette();
      const { ctx, w, h } = fit(spark);
      ctx.fillStyle = rgb(pal.bg); ctx.fillRect(0, 0, w, h);
      const pad = 34, lo = -12, hi = 1;
      const X = (k) => pad + (w - pad - 8) * k / MAXIT;
      const Y = (e) => 6 + (h - 24) * (hi - clamp(Math.log10(e), lo, hi)) / (hi - lo);
      ctx.strokeStyle = rgb(pal.rule); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pad, 6); ctx.lineTo(pad, h - 18); ctx.lineTo(w - 8, h - 18); ctx.stroke();
      ctx.fillStyle = rgb(pal.muted); ctx.font = "11px Inter, system-ui, sans-serif";
      ctx.fillText("10⁰", 4, Y(1) + 4); ctx.fillText("10⁻¹²", 0, Y(1e-12) + 4);
      ctx.fillText("iteration", w - 60, h - 4);
      if (errs.length < 2) return;
      ctx.strokeStyle = rgb(pal.accent); ctx.lineWidth = 1.5; ctx.beginPath();
      errs.forEach((e, k) => (k ? ctx.lineTo(X(k + 1), Y(e)) : ctx.moveTo(X(k + 1), Y(e))));
      ctx.stroke();
    }
    function readEps() {
      eps = Math.pow(10, parseFloat(eIn.value));
      eOut.textContent = eps < 0.01 ? eps.toExponential(1) : eps.toFixed(3);
    }
    function run() {
      if (frame) cancelAnimationFrame(frame);
      readEps();
      f = new Float64Array(n); g = new Float64Array(n); errs = []; it = 0;
      const step = () => {
        const e = iterate(); it++; errs.push(e);
        drawPlan(); drawSpark();
        stat.textContent = `Iteration ${it} · error in the first marginal: ${e.toExponential(1)}`;
        if (it < MAXIT && e > 1e-12) frame = requestAnimationFrame(step);
      };
      step();
    }
    eIn.addEventListener("input", readEps);
    eIn.addEventListener("change", run);
    fig.querySelector("button[data-action=resample]").addEventListener("click", () => { mu = mixture(); nu = mixture(); run(); });
    redrawers.push(() => { if (f) { drawPlan(); drawSpark(); } });
    whenVisible(fig, () => { mu = mixture(); nu = mixture(); run(); });
  }

  // ---------- 4. Bouchaud trap model ----------
  function trapDemo(fig) {
    const canvas = fig.querySelector("canvas");
    const aIn = fig.querySelector("input[name=alpha]");
    const aOut = fig.querySelector("output[name=alpha]");
    const stat = fig.querySelector(".stat");
    const L = 2000, JUMPS = 6000, FRAMES = 300;
    let tau, T, X, frame = null;

    function simulate() {
      const a = parseFloat(aIn.value);
      tau = new Float64Array(2 * L + 1);
      for (let i = 0; i < tau.length; i++) tau[i] = Math.pow(1 - Math.random(), -1 / a);
      T = [0]; X = [0];
      let t = 0, x = 0;
      for (let k = 0; k < JUMPS && Math.abs(x) < L; k++) {
        t += tau[x + L] * -Math.log(1 - Math.random());   // exponential holding time with mean τ_x
        x += Math.random() < 0.5 ? 1 : -1;
        T.push(t); X.push(x);
      }
      // longest single stay, as a share of the total time
      let longest = 0;
      for (let k = 1; k < T.length; k++) longest = Math.max(longest, T[k] - T[k - 1]);
      stat.textContent = `${T.length - 1} jumps · the longest single stay takes ${(100 * longest / t).toFixed(0)}% of the total time`;
    }
    function draw(upto) {
      const pal = palette();
      const { ctx, w, h } = fit(canvas);
      ctx.fillStyle = rgb(pal.bg); ctx.fillRect(0, 0, w, h);
      const strip = 64, gap = 12, bottom = 22, top = 8;
      let lo = 0, hi = 0;
      for (const x of X) { if (x < lo) lo = x; if (x > hi) hi = x; }
      lo -= 2; hi += 2;
      const Ypos = (x) => top + (h - top - bottom) * (hi - x) / (hi - lo);
      const Tend = T[T.length - 1];
      const Xt = (t) => strip + gap + (w - strip - gap - 4) * t / Tend;
      // trap depths (log scale) for the sites in view
      let maxLog = 0;
      for (let x = lo; x <= hi; x++) maxLog = Math.max(maxLog, Math.log(tau[x + L]));
      const rowH = Math.max(1, (h - top - bottom) / (hi - lo + 1));
      ctx.fillStyle = rgb(pal.cool, 0.75);
      for (let x = lo; x <= hi; x++) {
        const len = (strip - 4) * Math.log(tau[x + L]) / (maxLog || 1);
        ctx.fillRect(strip - len, Ypos(x) - rowH / 2, len, Math.max(1, rowH * 0.8));
      }
      ctx.strokeStyle = rgb(pal.rule); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(strip + gap / 2, top); ctx.lineTo(strip + gap / 2, h - bottom); ctx.stroke();
      ctx.fillStyle = rgb(pal.muted); ctx.font = "12px Inter, system-ui, sans-serif";
      ctx.fillText("trap depth", 0, h - 6);
      ctx.fillText("time →", w - 50, h - 6);
      // path up to time `upto`: horizontal while waiting, vertical at jumps
      ctx.strokeStyle = rgb(pal.accent); ctx.lineWidth = 1.5; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(Xt(0), Ypos(0));
      for (let k = 1; k < T.length; k++) {
        if (T[k] > upto) { ctx.lineTo(Xt(upto), Ypos(X[k - 1])); break; }
        ctx.lineTo(Xt(T[k]), Ypos(X[k - 1]));
        ctx.lineTo(Xt(T[k]), Ypos(X[k]));
      }
      ctx.stroke();
    }
    function run() {
      if (frame) cancelAnimationFrame(frame);
      aOut.textContent = parseFloat(aIn.value).toFixed(2);
      simulate();
      const Tend = T[T.length - 1];
      let k = 0;
      const step = () => {
        k++;
        draw(Tend * k / FRAMES);
        if (k < FRAMES) frame = requestAnimationFrame(step);
      };
      step();
    }
    aIn.addEventListener("input", () => { aOut.textContent = parseFloat(aIn.value).toFixed(2); });
    aIn.addEventListener("change", run);
    fig.querySelector("button[data-action=resample]").addEventListener("click", run);
    redrawers.push(() => { if (T) { if (frame) cancelAnimationFrame(frame); draw(T[T.length - 1]); } });
    whenVisible(fig, run);
  }

  const demos = { field: fieldDemo, percolation: percolationDemo, sinkhorn: sinkhornDemo, trap: trapDemo };
  document.querySelectorAll("figure[data-demo]").forEach((fig) => demos[fig.dataset.demo](fig));
})();
