import { onBeforeUnmount, onMounted, type Ref } from 'vue';
import { readThemeColors } from '../utils/theme';

interface Particle {
  x: number;
  y: number;
  v: number;
  r: number;
}

export function useBackground(canvasRef: Ref<HTMLCanvasElement | null>) {
  let frame = 0;
  const particles: Particle[] = Array.from({ length: 90 }, () => ({
    x: Math.random(),
    y: Math.random(),
    v: 0.0008 + Math.random() * 0.0012,
    r: 0.8 + Math.random() * 2.2,
  }));

  function resize(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
    canvas.width = window.innerWidth * devicePixelRatio;
    canvas.height = window.innerHeight * devicePixelRatio;
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  }

  function start() {
    const canvas = canvasRef.value;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const draw = () => {
      const c = readThemeColors();
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.fillStyle = c.primary;
      particles.forEach((p) => {
        p.y += p.v;
        if (p.y > 1.05) p.y = -0.05;
        ctx.globalAlpha = 0.12 + p.r / 12;
        ctx.beginPath();
        ctx.arc(p.x * window.innerWidth, p.y * window.innerHeight, p.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
      frame = requestAnimationFrame(draw);
    };

    resize(canvas, ctx);
    draw();
  }

  function onResize() {
    const canvas = canvasRef.value;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) resize(canvas, ctx);
  }

  onMounted(() => {
    start();
    window.addEventListener('resize', onResize);
  });

  onBeforeUnmount(() => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', onResize);
  });
}
