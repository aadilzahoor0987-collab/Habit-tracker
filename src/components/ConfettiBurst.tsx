import { useEffect, useRef } from 'react';

export interface ConfettiEvent {
  id: number;
  x: number;
  y: number;
  variant: 'check' | 'levelup';
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vr: number;
  alpha: number;
  life: number;
  maxLife: number;
  shape: 'rect' | 'circle';
}

const CHECK_COLORS = ['#10B981', '#34D399', '#A78BFA', '#FBBF24'];
const LEVEL_COLORS = ['#10B981', '#8B5CF6', '#F59E0B', '#FBBF24', '#34D399', '#C4B5FD'];

export function ConfettiBurst({ event }: { event: ConfettiEvent | null }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!event) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const isLevelUp = event.variant === 'levelup';
    const count = isLevelUp ? 72 : 24;
    const colors = isLevelUp ? LEVEL_COLORS : CHECK_COLORS;

    for (let i = 0; i < count; i += 1) {
      const originX = isLevelUp ? width * (0.25 + Math.random() * 0.5) : event.x;
      const originY = isLevelUp ? height * 0.24 : event.y;
      const angle = isLevelUp
        ? -Math.PI * 0.9 + Math.random() * Math.PI * 0.8
        : Math.random() * Math.PI * 2;
      const speed = isLevelUp ? 4 + Math.random() * 6 : 2.2 + Math.random() * 3.8;

      particlesRef.current.push({
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (isLevelUp ? 2.5 : 1.8),
        size: isLevelUp ? 6 + Math.random() * 5 : 4 + Math.random() * 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.25,
        alpha: 1,
        life: 0,
        maxLife: isLevelUp ? 68 + Math.random() * 24 : 40 + Math.random() * 14,
        shape: Math.random() > 0.4 ? 'rect' : 'circle',
      });
    }

    const tick = () => {
      ctx.clearRect(0, 0, width, height);
      const next: Particle[] = [];

      for (const p of particlesRef.current) {
        p.life += 1;
        if (p.life >= p.maxLife) continue;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.16;
        p.vx *= 0.985;
        p.rotation += p.vr;
        p.alpha = 1 - p.life / p.maxLife;

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.shape === 'rect') {
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        next.push(p);
      }

      particlesRef.current = next;
      if (next.length > 0) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
        rafRef.current = null;
      }
    };

    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(tick);
    }
  }, [event]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50"
    />
  );
}
