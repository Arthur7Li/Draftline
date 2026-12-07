import { getFactionPack } from '../data/blocks';
import type { CampaignWorldPlan } from '../schemas/campaign';

/** Renders deterministic live Tactical Theater preview for the Campaign Setup Screen. */
export function drawCampaignPreview(canvas: HTMLCanvasElement, plan: CampaignWorldPlan): void {
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  const size = canvas.width;
  const pad = 16;
  const half = plan.halfWidth_M;
  const scale = (size - pad * 2) / (half * 2);
  const toPx = (x: number, y: number): [number, number] => [size * 0.5 + x * scale, size * 0.5 + y * scale];

  ctx.fillStyle = '#040c15';
  ctx.fillRect(0, 0, size, size);

  // Subtle CIC radar bearing crosshairs
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, pad);
  ctx.lineTo(size * 0.5, size - pad);
  ctx.moveTo(pad, size * 0.5);
  ctx.lineTo(size - pad, size * 0.5);
  ctx.stroke();

  // Radial threat tier rings
  for (const frac of [0.36, 0.68, 1.0]) {
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.5, half * frac * scale, 0, Math.PI * 2);
    ctx.strokeStyle = frac > 0.9 ? '#15324a' : 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Outer theater border
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  // Archipelago islands
  ctx.fillStyle = '#1a3044';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
  ctx.lineWidth = 0.7;
  for (let i = 0; i < plan.islands.length; i += 1) {
    const isl = plan.islands[i];
    if (isl === undefined) continue;
    const [ix, iy] = toPx(isl.x_M, isl.y_M);
    ctx.beginPath();
    ctx.arc(ix, iy, Math.max(1.3, isl.radius_M * scale), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Resource shoals (emerald markers)
  ctx.fillStyle = 'rgba(52, 211, 153, 0.72)';
  for (let i = 0; i < plan.shoals.length; i += 1) {
    const sh = plan.shoals[i];
    if (sh === undefined) continue;
    const [sx, sy] = toPx(sh.x_M, sh.y_M);
    ctx.beginPath();
    ctx.arc(sx, sy, sh.tier === 3 ? 2.1 : 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Roaming Elite Agent patrol routes + gold diamonds
  for (let i = 0; i < plan.fleets.length; i += 1) {
    const f = plan.fleets[i];
    if (f === undefined || !f.isElite) continue;
    ctx.beginPath();
    for (let k = 0; k < f.patrolWaypoints.length; k += 1) {
      const wp = f.patrolWaypoints[k];
      if (wp === undefined) continue;
      const [wx, wy] = toPx(wp.x_M, wp.y_M);
      if (k === 0) ctx.moveTo(wx, wy);
      else ctx.lineTo(wx, wy);
    }
    ctx.closePath();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);

    const [fx, fy] = toPx(f.x_M, f.y_M);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(fx, fy - 4);
    ctx.lineTo(fx + 4, fy);
    ctx.lineTo(fx, fy + 4);
    ctx.lineTo(fx - 4, fy);
    ctx.closePath();
    ctx.fill();
  }

  // Naval Ports (distinct silhouettes per PortType)
  for (let i = 0; i < plan.ports.length; i += 1) {
    const port = plan.ports[i];
    if (port === undefined) continue;
    const [px, py] = toPx(port.x_M, port.y_M);
    const color = port.faction === 'player' ? '#38bdf8' : port.faction === 'neutral' ? '#f59e0b' : '#ef4444';
    const docHex = `#${getFactionPack(port.arsenalFaction).meta.accentColor.toString(16).padStart(6, '0')}`;
    const r = Math.max(4, port.radius_M * scale);
    ctx.beginPath();
    if (port.portType === 'defense') ctx.rect(px - r, py - r, r * 2, r * 2);
    else if (port.portType === 'trade') {
      ctx.moveTo(px, py - r); ctx.lineTo(px + r, py); ctx.lineTo(px, py + r); ctx.lineTo(px - r, py); ctx.closePath();
    } else if (port.portType === 'shipyard') {
      ctx.moveTo(px, py - r); ctx.lineTo(px + r, py + r); ctx.lineTo(px - r, py + r); ctx.closePath();
    } else {
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.moveTo(px + r * 0.5, py);
      ctx.arc(px, py, r * 0.5, 0, Math.PI * 2);
    }
    ctx.fillStyle = `${color}22`;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = port.isHomePort ? 2 : 1.1;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(px, py, port.isHomePort ? 3.2 : 1.9, 0, Math.PI * 2);
    ctx.fillStyle = docHex;
    ctx.fill();
  }
}
