import { useEffect, useMemo, useRef } from 'react';
import type { QuizFigure } from '@/lib/quizModel';

// ─────────────────────────────────────────────────────────────
// Dessin programmatique des schémas (canvas).
// L'IA ne fournit que des données (courbe y=ax²+bx+c, points sur une
// droite graduée, hauteurs d'un histogramme…). Le dessin est réalisé ici,
// avec les couleurs du thème, et reste net sur les écrans haute densité.
// ─────────────────────────────────────────────────────────────

function token(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!raw) return fallback;
  return raw.includes('(') ? raw : `oklch(${raw})`;
}

interface Palette {
  ink: string;
  grid: string;
  curve: string;
  fill: string;
  surface: string;
}

function palette(): Palette {
  return {
    ink: token('--foreground-700', '#3f3f46'),
    grid: token('--background-300', '#d4d4d8'),
    curve: token('--accent-600', '#b45309'),
    fill: token('--accent-200', '#fde68a'),
    surface: token('--background-50', '#ffffff'),
  };
}

function drawAxes(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  pad: number,
  colors: Palette,
  mapX: (value: number) => number,
  mapY: (value: number) => number,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
) {
  ctx.save();
  ctx.strokeStyle = colors.grid;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.85;
  for (let step = 0; step <= 4; step += 1) {
    const y = pad + ((height - pad * 2) * step) / 4;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(width - pad, y);
    ctx.stroke();
  }
  for (let step = 0; step <= 4; step += 1) {
    const x = pad + ((width - pad * 2) * step) / 4;
    ctx.beginPath();
    ctx.moveTo(x, pad);
    ctx.lineTo(x, height - pad);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const axisY = yMin <= 0 && yMax >= 0 ? mapY(0) : height - pad;
  const axisX = xMin <= 0 && xMax >= 0 ? mapX(0) : pad;
  ctx.strokeStyle = colors.ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(pad, axisY);
  ctx.lineTo(width - pad, axisY);
  ctx.moveTo(axisX, height - pad);
  ctx.lineTo(axisX, pad);
  ctx.stroke();

  ctx.fillStyle = colors.ink;
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('x', width - pad, axisY + 4);
  ctx.textAlign = 'left';
  ctx.fillText('y', axisX + 5, pad - 2);
  ctx.restore();
}

function paint(canvas: HTMLCanvasElement, figure: QuizFigure, width: number, height: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const colors = palette();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = colors.surface;
  ctx.fillRect(0, 0, width, height);
  const pad = 32;

  if (figure.kind === 'graph') {
    const xMin = figure.xMin ?? -5;
    const xMax = figure.xMax ?? 5;
    const a = figure.a ?? 1;
    const b = figure.b ?? 0;
    const c = figure.c ?? 0;
    const evaluate = (x: number) => a * x * x + b * x + c;

    const samples: number[] = [];
    let yMin = 0;
    let yMax = 0;
    for (let index = 0; index <= 160; index += 1) {
      const x = xMin + ((xMax - xMin) * index) / 160;
      const y = evaluate(x);
      if (!Number.isFinite(y)) continue;
      samples.push(x, y);
      yMin = Math.min(yMin, y);
      yMax = Math.max(yMax, y);
    }
    if (yMax - yMin < 1) {
      yMax += 1;
      yMin -= 1;
    }
    const spanY = yMax - yMin;
    const mapX = (x: number) => pad + ((x - xMin) / (xMax - xMin || 1)) * (width - pad * 2);
    const mapY = (y: number) => height - pad - ((y - yMin) / (spanY || 1)) * (height - pad * 2);

    drawAxes(ctx, width, height, pad, colors, mapX, mapY, xMin, xMax, yMin, yMax);

    ctx.strokeStyle = colors.curve;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let index = 0; index < samples.length; index += 2) {
      const px = mapX(samples[index]);
      const py = mapY(samples[index + 1]);
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Équation affichée discrètement en haut à droite.
    ctx.fillStyle = colors.ink;
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    const parts = [`y = ${a !== 1 ? a : ''}x²`];
    if (b !== 0) parts.push(`${b > 0 ? '+' : '-'} ${Math.abs(b)}x`);
    if (c !== 0) parts.push(`${c > 0 ? '+' : '-'} ${Math.abs(c)}`);
    ctx.fillText(parts.join(' '), width - pad, 6);
    return;
  }

  if (figure.kind === 'numberline') {
    const points = (figure.points || []).slice().sort((left, right) => left - right);
    const minValue = Math.min(0, ...points) - 1;
    const maxValue = Math.max(0, ...points) + 1;
    const lineY = height / 2 + 8;
    const mapX = (value: number) => pad + ((value - minValue) / (maxValue - minValue || 1)) * (width - pad * 2);

    ctx.strokeStyle = colors.ink;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(pad, lineY);
    ctx.lineTo(width - pad, lineY);
    ctx.stroke();

    const tickCount = Math.min(21, Math.max(2, Math.round(maxValue - minValue) + 1));
    ctx.fillStyle = colors.ink;
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let index = 0; index < tickCount; index += 1) {
      const value = minValue + ((maxValue - minValue) * index) / (tickCount - 1);
      const x = mapX(value);
      ctx.beginPath();
      ctx.moveTo(x, lineY - 4);
      ctx.lineTo(x, lineY + 4);
      ctx.stroke();
      ctx.fillText(String(Math.round(value)), x, lineY + 8);
    }

    points.forEach((point) => {
      const x = mapX(point);
      ctx.fillStyle = colors.curve;
      ctx.beginPath();
      ctx.arc(x, lineY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = colors.ink;
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textBaseline = 'bottom';
      ctx.fillText(String(point), x, lineY - 10);
    });
    return;
  }

  if (figure.kind === 'bars') {
    const values = (figure.values || [3, 5, 2]).map((value) => Math.max(0, value));
    const labels = figure.labels || [];
    const maxValue = Math.max(1, ...values);
    const chartHeight = height - pad * 2;
    const slot = (width - pad * 2) / values.length;

    ctx.strokeStyle = colors.ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pad, height - pad);
    ctx.lineTo(width - pad, height - pad);
    ctx.stroke();

    values.forEach((value, index) => {
      const barWidth = Math.min(52, slot * 0.6);
      const barHeight = (value / maxValue) * (chartHeight - 22);
      const x = pad + slot * index + (slot - barWidth) / 2;
      const y = height - pad - barHeight;
      ctx.fillStyle = index % 2 === 0 ? colors.curve : colors.fill;
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barHeight, 6);
      ctx.fill();
      ctx.fillStyle = colors.ink;
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(String(value), x + barWidth / 2, y - 4);
      const label = labels[index];
      if (label) {
        ctx.textBaseline = 'top';
        ctx.fillText(label.slice(0, 8), x + barWidth / 2, height - pad + 6);
      }
    });
    return;
  }

  if (figure.kind === 'triangle') {
    const legA = figure.a ?? 3;
    const legB = figure.b ?? 4;
    const scale = Math.min((width - pad * 2) / Math.max(legA, 1), (height - pad * 2) / Math.max(legB, 1)) * 0.8;
    const originX = pad + 16;
    const originY = height - pad - 8;
    const pointA = { x: originX, y: originY };
    const pointB = { x: originX + legA * scale, y: originY };
    const pointC = { x: originX, y: originY - legB * scale };

    ctx.fillStyle = colors.fill;
    ctx.beginPath();
    ctx.moveTo(pointA.x, pointA.y);
    ctx.lineTo(pointB.x, pointB.y);
    ctx.lineTo(pointC.x, pointC.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = colors.curve;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = colors.ink;
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(String(legA), (pointA.x + pointB.x) / 2, pointA.y + 6);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(legB), pointA.x - 6, (pointA.y + pointC.y) / 2);
    ctx.textAlign = 'left';
    ctx.fillText(`hyp. ${Math.round(Math.hypot(legA, legB) * 100) / 100}`, pointC.x + 6, pointC.y + 4);
    return;
  }

  // circle
  const radiusValue = figure.radius ?? 3;
  const centerX = width / 2;
  const centerY = height / 2;
  const pixelRadius = Math.min(width, height) * 0.3;
  ctx.fillStyle = colors.fill;
  ctx.beginPath();
  ctx.arc(centerX, centerY, pixelRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = colors.curve;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = colors.ink;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(centerX, centerY);
  ctx.lineTo(centerX + pixelRadius, centerY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = colors.ink;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`r = ${radiusValue}`, centerX + pixelRadius / 2, centerY - 6);
}

export default function FigureCanvas({ figure, className = '' }: { figure: QuizFigure; className?: string }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const signature = useMemo(() => JSON.stringify(figure), [figure]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const render = () => {
      const width = Math.max(240, wrap.clientWidth || 360);
      const height = Math.max(170, Math.min(240, Math.round(width * 0.52)));
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.style.width = '100%';
      canvas.style.height = `${height}px`;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      paint(canvas, figure, width, height);
    };

    render();
    const observer = new ResizeObserver(render);
    observer.observe(wrap);
    return () => observer.disconnect();
    // signature résume la figure : évite un redessin inutile à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return (
    <div ref={wrapRef} className={`w-full ${className}`}>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={figure.caption || 'Schéma'}
        className="block w-full rounded-lg border border-background-200/60 bg-background-50"
      ></canvas>
      {figure.caption ? (
        <p className="mt-1.5 text-center text-[11px] text-foreground-500">{figure.caption}</p>
      ) : null}
    </div>
  );
}