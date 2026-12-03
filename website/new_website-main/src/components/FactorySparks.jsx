import { useEffect, useRef } from 'react';

/**
 * Canvas welding / grinding sparks for factory atmosphere.
 * Lightweight, pauses off-screen and respects prefers-reduced-motion.
 */
export default function FactorySparks({
  className = '',
  intensity = 'high', // high | medium | low
}) {
  const canvasRef = useRef(null);
  const rafRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return undefined;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return undefined;

    // Cap work on small/mobile screens (Speed Index / main-thread)
    const isNarrow = window.matchMedia('(max-width: 768px)').matches;
    const base = {
      high: { max: 140, spawn: 4, bursts: 0.045 },
      medium: { max: 90, spawn: 2.5, bursts: 0.03 },
      low: { max: 50, spawn: 1.5, bursts: 0.018 },
      off: { max: 0, spawn: 0, bursts: 0 },
    }[intensity] || { max: 90, spawn: 2.5, bursts: 0.03 };
    const profile = isNarrow
      ? { max: Math.min(base.max, 28), spawn: Math.min(base.spawn, 1), bursts: Math.min(base.bursts, 0.012) }
      : base;

    let w = 0;
    let h = 0;
    let dpr = 1;
    let visible = true;
    const particles = [];
    let last = performance.now();

    const colors = [
      [255, 220, 120],
      [255, 170, 60],
      [255, 110, 40],
      [255, 255, 220],
      [255, 90, 30],
    ];

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = parent.clientWidth;
      h = parent.clientHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const spawnBurst = (originX, originY, count, upward = true) => {
      for (let i = 0; i < count; i += 1) {
        if (particles.length >= profile.max) break;
        const angle = upward
          ? -Math.PI / 2 + (Math.random() - 0.5) * 1.4
          : Math.random() * Math.PI * 2;
        const speed = 1.2 + Math.random() * 4.5;
        const c = colors[(Math.random() * colors.length) | 0];
        particles.push({
          x: originX + (Math.random() - 0.5) * 18,
          y: originY + (Math.random() - 0.5) * 10,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0.45 + Math.random() * 0.7,
          age: 0,
          size: 0.8 + Math.random() * 2.2,
          r: c[0],
          g: c[1],
          b: c[2],
          drag: 0.985 + Math.random() * 0.01,
        });
      }
    };

    const tick = (now) => {
      rafRef.current = requestAnimationFrame(tick);
      if (!visible || w < 2 || h < 2) return;

      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;

      // Ambient floor sparks + occasional weld burst
      const spawnN = profile.spawn * (dt * 60);
      for (let i = 0; i < spawnN; i += 1) {
        const side = Math.random();
        let ox;
        let oy;
        if (side < 0.55) {
          ox = w * (0.08 + Math.random() * 0.84);
          oy = h * (0.72 + Math.random() * 0.24);
        } else if (side < 0.78) {
          ox = w * (0.05 + Math.random() * 0.2);
          oy = h * (0.35 + Math.random() * 0.45);
        } else {
          ox = w * (0.75 + Math.random() * 0.2);
          oy = h * (0.35 + Math.random() * 0.45);
        }
        spawnBurst(ox, oy, 1 + (Math.random() * 2) | 0, true);
      }

      if (Math.random() < profile.bursts) {
        spawnBurst(
          w * (0.2 + Math.random() * 0.6),
          h * (0.55 + Math.random() * 0.3),
          10 + (Math.random() * 18) | 0,
          true
        );
      }

      ctx.clearRect(0, 0, w, h);

      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          particles.splice(i, 1);
          continue;
        }
        p.vy += 6.5 * dt;
        p.vx *= p.drag;
        p.vy *= p.drag;
        p.x += p.vx;
        p.y += p.vy;

        const t = 1 - p.age / p.life;
        const alpha = t * t;
        const radius = p.size * (0.5 + t);

        ctx.beginPath();
        ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},${alpha})`;
        ctx.shadowColor = `rgba(${p.r},${p.g},${40},${alpha * 0.9})`;
        ctx.shadowBlur = 8 * t;
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();

        // streak trail
        ctx.beginPath();
        ctx.strokeStyle = `rgba(${p.r},${p.g},${p.b},${alpha * 0.45})`;
        ctx.lineWidth = Math.max(0.5, radius * 0.55);
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 1.8, p.y - p.vy * 1.8);
        ctx.stroke();
      }

      ctx.shadowBlur = 0;
    };

    const onVisibility = () => {
      visible = document.visibilityState === 'visible';
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting && document.visibilityState === 'visible';
      },
      { threshold: 0.05 }
    );
    io.observe(canvas);

    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    last = performance.now();
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      io.disconnect();
    };
  }, [intensity]);

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none absolute inset-0 z-[1] ${className}`}
      aria-hidden="true"
    />
  );
}
