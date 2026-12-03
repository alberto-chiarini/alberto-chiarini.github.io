// Draws a 2D simple random walk on the square lattice, animated step by step.
// The whole path is generated first and then scaled to fit the canvas,
// so the picture always shows the walk's natural shape.
(function () {
  const canvas = document.getElementById("walk");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const STEPS = 5000;      // number of steps of the walk
  const PER_FRAME = 30;    // steps drawn per animation frame
  const PAD = 6;           // padding inside the canvas, in pixels
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  let frame = null;

  function color() {
    return getComputedStyle(document.documentElement).getPropertyValue("--walk").trim() || "#8a2b2b";
  }

  function generate() {
    const xs = new Int32Array(STEPS + 1);
    const ys = new Int32Array(STEPS + 1);
    for (let i = 1; i <= STEPS; i++) {
      const d = DIRS[(Math.random() * 4) | 0];
      xs[i] = xs[i - 1] + d[0];
      ys[i] = ys[i - 1] + d[1];
    }
    return { xs, ys };
  }

  function start() {
    if (frame) cancelAnimationFrame(frame);

    const dpr = window.devicePixelRatio || 1;
    const size = canvas.clientWidth;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const { xs, ys } = generate();
    let minX = 0, maxX = 0, minY = 0, maxY = 0;
    for (let i = 0; i <= STEPS; i++) {
      if (xs[i] < minX) minX = xs[i];
      if (xs[i] > maxX) maxX = xs[i];
      if (ys[i] < minY) minY = ys[i];
      if (ys[i] > maxY) maxY = ys[i];
    }
    const span = Math.max(maxX - minX, maxY - minY, 1);
    const scale = (size - 2 * PAD) / span;
    const offX = PAD + (size - 2 * PAD - (maxX - minX) * scale) / 2;
    const offY = PAD + (size - 2 * PAD - (maxY - minY) * scale) / 2;
    const px = (i) => offX + (xs[i] - minX) * scale;
    const py = (i) => offY + (ys[i] - minY) * scale;

    const c = color();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.min(1.2, Math.max(0.6, scale * 0.35));

    function dot(i, r) {
      ctx.globalAlpha = 1;
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(px(i), py(i), r, 0, Math.PI * 2);
      ctx.fill();
    }

    let step = 0;
    function drawUpTo(end) {
      ctx.beginPath();
      ctx.moveTo(px(step), py(step));
      for (; step < end; ) {
        step++;
        ctx.lineTo(px(step), py(step));
      }
      // later parts of the path are drawn darker
      ctx.strokeStyle = c;
      ctx.globalAlpha = 0.2 + 0.65 * (step / STEPS);
      ctx.stroke();
    }

    function tick() {
      drawUpTo(Math.min(step + PER_FRAME, STEPS));
      if (step < STEPS) frame = requestAnimationFrame(tick);
      else { dot(0, 2.5); dot(STEPS, 3); }
    }

    if (reduceMotion) {
      while (step < STEPS) drawUpTo(Math.min(step + 500, STEPS));
      dot(0, 2.5); dot(STEPS, 3);
    } else {
      tick();
    }
  }

  canvas.addEventListener("click", start);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", start);
  start();
})();
