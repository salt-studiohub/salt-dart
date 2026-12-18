// The fun bits: confetti and a small chime. Both are optional and respect the mute switch.
import { ui } from '../ui.js';

export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti';
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const colors = ['#e5361f', '#f0b400', '#2a43c2', '#1d6b46', '#d1306b', '#fffaf0', '#1a1814'];
  const bits = Array.from({ length: 140 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 200,
    y: innerHeight * 0.6,
    vx: (Math.random() - 0.5) * 16,
    vy: -Math.random() * 16 - 4,
    r: Math.random() * 6 + 3,
    c: colors[(Math.random() * colors.length) | 0],
    a: Math.random() * 6,
    va: (Math.random() - 0.5) * 0.4,
  }));
  const start = performance.now();
  (function frame(now) {
    const t = now - start;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const b of bits) {
      b.vy += 0.45;
      b.vx *= 0.99;
      b.x += b.vx;
      b.y += b.vy;
      b.a += b.va;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.a);
      ctx.globalAlpha = Math.max(0, 1 - t / 1800);
      ctx.fillStyle = b.c;
      ctx.fillRect(-b.r, -b.r / 2, b.r * 2, b.r);
      ctx.restore();
    }
    if (t < 1800) requestAnimationFrame(frame);
    else canvas.remove();
  })(start);
}

let audio;
export function chime() {
  if (!ui.sound) return;
  try {
    audio ||= new AudioContext();
    [523.25, 659.25, 783.99].forEach((f, i) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, audio.currentTime + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.12, audio.currentTime + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + i * 0.09 + 0.3);
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + i * 0.09);
      o.stop(audio.currentTime + i * 0.09 + 0.32);
    });
  } catch {
    /* audio is a nicety, never a blocker */
  }
}

export function celebrate() {
  confetti();
  chime();
}
