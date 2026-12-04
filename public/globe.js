// A dot-matrix globe on <canvas>: land dots from globe-dots.js, story pins on
// top, slow auto-rotation, drag to spin, and a smooth turn to any pin.
// Orthographic projection by hand; no map library is shipped to the browser.
import DOTS from './globe-dots.js';

const RAD = Math.PI / 180;

export function createGlobe(canvas, { pins, onPick }) {
  const ctx = canvas.getContext('2d');
  let size = 0, dpr = 1;
  let lon0 = -100, tilt = 18;              // view centre longitude, tilt (deg)
  let target = null;                        // { lon, tilt } while turning to a pin
  let active = 0;
  let dragging = null, idleUntil = 0, visible = true;

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    size = canvas.clientWidth;
    canvas.width = canvas.height = Math.round(size * dpr);
  }
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
  resize();

  // Returns [x, y, z] in canvas pixels; z > 0 is the visible hemisphere.
  function project(lon, lat) {
    const l = (lon - lon0) * RAD, p = lat * RAD, t = tilt * RAD;
    const x = Math.cos(p) * Math.sin(l);
    const y = Math.sin(p);
    const z = Math.cos(p) * Math.cos(l);
    const y2 = y * Math.cos(t) - z * Math.sin(t);
    const z2 = y * Math.sin(t) + z * Math.cos(t);
    const r = size * dpr * 0.46, c = size * dpr / 2;
    return [c + r * x, c - r * y2, z2];
  }

  function draw(now) {
    const W = size * dpr, c = W / 2, r = W * 0.46;
    ctx.clearRect(0, 0, W, W);

    // Sphere body and rim light.
    const body = ctx.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.1, c, c, r);
    body.addColorStop(0, '#24203a');
    body.addColorStop(1, '#0d0c16');
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fill();
    const rim = ctx.createRadialGradient(c, c, r * 0.86, c, c, r * 1.08);
    rim.addColorStop(0, 'rgba(124,92,255,0)');
    rim.addColorStop(0.7, 'rgba(124,92,255,.35)');
    rim.addColorStop(1, 'rgba(124,92,255,0)');
    ctx.fillStyle = rim;
    ctx.beginPath(); ctx.arc(c, c, r * 1.08, 0, Math.PI * 2); ctx.fill();

    // Land.
    const d = Math.max(1.2, W / 210);
    for (let i = 0; i < DOTS.length; i += 2) {
      const [x, y, z] = project(DOTS[i], DOTS[i + 1]);
      if (z <= 0) continue;
      ctx.fillStyle = `rgba(206,198,255,${0.2 + z * 0.75})`;
      ctx.beginPath(); ctx.arc(x, y, (d / 2) * (0.55 + z * 0.45), 0, Math.PI * 2); ctx.fill();
    }

    // Pins: the active one pulses.
    pins.forEach((pin, i) => {
      const [x, y, z] = project(pin.lon, pin.lat);
      pin._screen = z > 0.05 ? [x / dpr, y / dpr] : null;
      if (z <= 0.05) return;
      const on = i === active;
      if (on) {
        const k = (now / 1400) % 1;
        ctx.strokeStyle = hexA(pin.color, 1 - k);
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath(); ctx.arc(x, y, (6 + k * 22) * dpr, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = pin.color;
      ctx.shadowColor = pin.color; ctx.shadowBlur = (on ? 18 : 8) * dpr;
      ctx.beginPath(); ctx.arc(x, y, (on ? 8 : 5.5) * dpr * (0.6 + z * 0.4), 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    });
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(now - last, 50); last = now;
    if (target) {
      const dl = ((target.lon - lon0 + 540) % 360) - 180;
      lon0 += dl * Math.min(1, dt / 260);
      tilt += (target.tilt - tilt) * Math.min(1, dt / 260);
      if (Math.abs(dl) < 0.2 && Math.abs(target.tilt - tilt) < 0.2) target = null;
    } else if (!dragging && now > idleUntil) {
      lon0 += dt * 0.006;
    }
    if (visible) draw(now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  canvas.addEventListener('pointerdown', (e) => {
    dragging = { x: e.clientX, y: e.clientY, lon0, tilt, moved: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) dragging.moved = true;
    target = null;
    lon0 = dragging.lon0 - dx * 0.35;
    tilt = Math.max(-60, Math.min(60, dragging.tilt + dy * 0.25));
  });
  canvas.addEventListener('pointerup', (e) => {
    const moved = dragging?.moved;
    dragging = null;
    idleUntil = performance.now() + 4000;
    if (moved) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    let best = -1, bestD = 22;
    pins.forEach((pin, i) => {
      if (!pin._screen) return;
      const dd = Math.hypot(pin._screen[0] - px, pin._screen[1] - py);
      if (dd < bestD) { best = i; bestD = dd; }
    });
    if (best >= 0) onPick(best);
  });

  return {
    focus(i) {
      active = i;
      target = { lon: pins[i].lon, tilt: Math.max(-40, Math.min(40, pins[i].lat * 0.7)) };
      idleUntil = performance.now() + 6000;
    },
  };
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a.toFixed(3)})`;
}
