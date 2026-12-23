import * as THREE from 'three';

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d') };
}

function finalizeTexture(canvas, { color = true, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-resolution black clock dial face for the Panasonic RC-1091 "Spencer"
 * Matches reference photos: crosshairs, inner minute ticks, wide 6/9/12 blocks,
 * thin radial batons, 3 o'clock AM window pointer, AUTO | OFF | ON, PANASONIC,
 * CLOCK U.S.A. DIAL JAPAN.
 */
export function createClockDialTexture() {
  const size = 1024;
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.49;
  const { canvas, ctx } = makeCanvas(size, size);

  // Matte deep charcoal-black dial stock
  const bgGrad = ctx.createRadialGradient(cx, cy * 0.92, r * 0.08, cx, cy, r * 1.05);
  bgGrad.addColorStop(0, '#1a1a1d');
  bgGrad.addColorStop(0.65, '#131316');
  bgGrad.addColorStop(1, '#0e0e10');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle satin print grain
  ctx.fillStyle = 'rgba(255,255,255,0.012)';
  for (let i = 0; i < 4200; i++) {
    const gx = Math.random() * size;
    const gy = Math.random() * size;
    ctx.fillRect(gx, gy, 2, 2);
  }

  // Fine vertical (12-6) & horizontal (9-3) crosshair lines
  ctx.strokeStyle = 'rgba(225, 222, 212, 0.50)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 0.72);
  ctx.lineTo(cx, cy + r * 0.68);
  ctx.moveTo(cx - r * 0.66, cy);
  ctx.lineTo(cx + r * 0.50, cy);
  ctx.stroke();

  // Inner ring of minute/second ticks (4 ticks between each hour)
  const cream = '#ded9ca';
  ctx.strokeStyle = 'rgba(222, 217, 202, 0.85)';
  ctx.lineWidth = 3.2;
  for (let m = 0; m < 60; m++) {
    if (m % 5 === 0) continue; // hour markers drawn separately
    // Skip right-side 3 o'clock AM tuning window sector (minutes 11..19)
    if (m >= 11 && m <= 19) continue;
    const angle = (m / 60) * Math.PI * 2 - Math.PI / 2;
    const r0 = r * 0.68;
    const r1 = r * 0.73;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0);
    ctx.lineTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
    ctx.stroke();
  }

  // Hour markers
  ctx.fillStyle = cream;
  for (let h = 0; h < 12; h++) {
    if (h === 3) continue; // occupied by AM drum window
    const angle = (h / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle + Math.PI / 2);

    if (h === 0 || h === 6 || h === 9) {
      // Wide rectangular block at 12, 6, 9
      const blockW = r * 0.112;
      const blockH = r * 0.225;
      const yTop = h === 0 ? -r * 0.88 : -r * 0.885;
      ctx.fillRect(-blockW / 2, yTop, blockW, blockH);
    } else {
      // Thin elongated radial baton
      const batonW = r * 0.025;
      const batonH = r * 0.245;
      ctx.fillRect(-batonW / 2, -r * 0.895, batonW, batonH);
    }
    ctx.restore();
  }

  // Subtle dark circular shadow where the 12 o'clock selector knob sits
  ctx.fillStyle = '#0c0c0e';
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.76, r * 0.095, 0, Math.PI * 2);
  ctx.fill();

  // "AUTO | OFF | ON" printed beneath 12 o'clock knob
  ctx.fillStyle = 'rgba(235, 231, 220, 0.82)';
  ctx.font = '600 22px "Space Grotesk", "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AUTO  |  OFF  |  ON', cx, cy - r * 0.545);

  // Small white triangular index pointer immediately left of 3 o'clock window (pointing left/inward)
  const tipX = cx + r * 0.485;
  const baseX = cx + r * 0.535;
  ctx.fillStyle = '#ebe6d8';
  ctx.beginPath();
  ctx.moveTo(tipX, cy);
  ctx.lineTo(baseX, cy - 13);
  ctx.lineTo(baseX, cy + 13);
  ctx.closePath();
  ctx.fill();

  // Wide-tracked "PANASONIC" below center hub
  ctx.fillStyle = cream;
  ctx.font = '700 40px "Space Grotesk", "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const brand = 'PANASONIC';
  const tracking = 10;
  let totalW = 0;
  for (let i = 0; i < brand.length; i++) {
    totalW += ctx.measureText(brand[i]).width + (i < brand.length - 1 ? tracking : 0);
  }
  let bx = cx - totalW / 2;
  const by = cy + r * 0.315;
  for (const ch of brand) {
    const cw = ctx.measureText(ch).width;
    ctx.fillText(ch, bx + cw / 2, by);
    bx += cw + tracking;
  }

  // "CLOCK U.S.A. DIAL JAPAN" along the bottom edge under 6 o'clock
  ctx.fillStyle = 'rgba(230, 225, 214, 0.80)';
  ctx.font = '500 17px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('CLOCK  U.S.A.  DIAL  JAPAN', cx, cy + r * 0.935);

  return finalizeTexture(canvas);
}

/**
 * Rotating AM frequency drum texture wrapped around a horizontal cylinder.
 * Cylinder circumference maps V (or U depending on rotation) so we draw the
 * AM scale vertically down the texture along the cylinder circumference.
 *
 * Freqs 530..1600 kHz map cleanly onto the visible arc with bold white numerals.
 */
export function createTuningDrumTexture() {
  const width = 512;
  const height = 1024;
  const { canvas, ctx } = makeCanvas(width, height);

  ctx.fillStyle = '#111113';
  ctx.fillRect(0, 0, width, height);

  // Subtle horizontal brushed sheen across the black drum
  const grad = ctx.createLinearGradient(0, 0, width, 0);
  grad.addColorStop(0, 'rgba(0,0,0,0.45)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.03)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.06)');
  grad.addColorStop(0.82, 'rgba(255,255,255,0.03)');
  grad.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Map AM marks across Y in [0.16..0.84] so they cover ~245 deg of the drum
  const marks = [
    { freq: 530, label: '5.3', major: false },
    { freq: 600, label: '6', major: true },
    { freq: 700, label: '7', major: true },
    { freq: 800, label: '8', major: true },
    { freq: 900, label: '·', major: false },
    { freq: 1000, label: '10', major: true },
    { freq: 1100, label: '·', major: false },
    { freq: 1200, label: '12', major: true },
    { freq: 1300, label: '·', major: false },
    { freq: 1400, label: '14', major: true },
    { freq: 1500, label: '·', major: false },
    { freq: 1600, label: '16', major: true },
  ];

  // Remember: Three.js CylinderGeometry wraps UV.y from 0 (bottom) to 1 (top)
  // around the height axis, and UV.x around the circumference!
  // We'll rotate the cylinder around X and flip our UV mapping by drawing along X
  // OR using a rotated drum with U wrapping vertically. Let's draw along X
  // (circumference) centered vertically, and rotate cylinder Z by PI/2 so axis is horizontal!
  // Even simpler: draw directly onto U = circumference angle!
  ctx.fillStyle = '#111113';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#ece7d8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Wait: let's make height = circumference? No, CylinderGeometry UV.x is circumference (0..1),
  // UV.y is axial (0..1). So make canvas 1024 wide (circumference) x 256 tall (width of drum).
  const cw = 1024;
  const ch = 256;
  const { canvas: c2, ctx: x2 } = makeCanvas(cw, ch);

  x2.fillStyle = '#121215';
  x2.fillRect(0, 0, cw, ch);

  const edgeGrad = x2.createLinearGradient(0, 0, 0, ch);
  edgeGrad.addColorStop(0, 'rgba(0,0,0,0.62)');
  edgeGrad.addColorStop(0.16, 'rgba(255,255,255,0.03)');
  edgeGrad.addColorStop(0.5, 'rgba(255,255,255,0.05)');
  edgeGrad.addColorStop(0.84, 'rgba(255,255,255,0.03)');
  edgeGrad.addColorStop(1, 'rgba(0,0,0,0.62)');
  x2.fillStyle = edgeGrad;
  x2.fillRect(0, 0, cw, ch);

  // Subtle tick marks on left edge of band
  x2.strokeStyle = 'rgba(220,215,202,0.28)';
  x2.lineWidth = 3;
  for (let f = 550; f <= 1600; f += 25) {
    const t = (f - 530) / (1600 - 530);
    // Decreasing u puts lower AM freqs (6,7,8) ABOVE 10 and higher freqs (12,14,16) BELOW 10!
    const u = 0.86 - t * 0.72;
    const px = u * cw;
    const tickLen = f % 100 === 0 ? 18 : 9;
    x2.beginPath();
    x2.moveTo(px, 14);
    x2.lineTo(px, 14 + tickLen);
    x2.stroke();
  }

  // Labels oriented so when CylinderGeometry is rotated Z=Math.PI/2 (axis along X),
  // the numerals sit upright facing +Z!
  x2.fillStyle = '#f2ede0';
  x2.textAlign = 'center';
  x2.textBaseline = 'middle';

  for (const m of marks) {
    const t = (m.freq - 530) / (1600 - 530);
    const u = 0.86 - t * 0.72;
    const px = u * cw;
    x2.save();
    x2.translate(px, ch * 0.50);
    x2.rotate(Math.PI / 2);
    // Compensate cylinder circumference-vs-width ratio for chunky wide mid-century numerals
    x2.scale(1.62, 0.92);
    if (m.major) {
      x2.font = '700 94px "Space Grotesk", "Helvetica Neue", Arial, sans-serif';
      x2.fillText(m.label, 0, 0);
    } else if (m.label === '5.3') {
      x2.font = '700 58px "Space Grotesk", "Helvetica Neue", Arial, sans-serif';
      x2.fillText(m.label, 0, 0);
    } else {
      x2.beginPath();
      x2.arc(0, 0, 7, 0, Math.PI * 2);
      x2.fill();
    }
    x2.restore();
  }

  const tex = finalizeTexture(c2);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Vintage Matsushita / Panasonic square "N" emblem on lower cream bezel
 */
export function createPanasonicEmblemTexture() {
  const s = 256;
  const { canvas, ctx } = makeCanvas(s, s);

  // Silver chrome border
  ctx.fillStyle = '#cfd1d4';
  ctx.fillRect(0, 0, s, s);

  // Inner black enamel square
  const pad = 16;
  ctx.fillStyle = '#121214';
  ctx.fillRect(pad, pad, s - pad * 2, s - pad * 2);

  // Stylized bold white "N" geometric emblem
  ctx.strokeStyle = '#e8e6e0';
  ctx.lineWidth = 22;
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(48, 206);
  ctx.lineTo(48, 52);
  ctx.lineTo(208, 204);
  ctx.lineTo(208, 50);
  ctx.stroke();

  // Central circle mask & outline
  ctx.fillStyle = '#121214';
  ctx.beginPath();
  ctx.arc(128, 128, 72, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#e8e6e0';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(128, 128, 72, 0, Math.PI * 2);
  ctx.stroke();

  // Tiny lightning bolt accents inside top & bottom of circle
  ctx.fillStyle = '#e8e6e0';
  ctx.beginPath();
  ctx.moveTo(132, 72);
  ctx.lineTo(116, 102);
  ctx.lineTo(127, 102);
  ctx.lineTo(122, 114);
  ctx.lineTo(140, 94);
  ctx.lineTo(129, 94);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(124, 184);
  ctx.lineTo(140, 154);
  ctx.lineTo(129, 154);
  ctx.lineTo(134, 142);
  ctx.lineTo(116, 162);
  ctx.lineTo(127, 162);
  ctx.closePath();
  ctx.fill();

  // "Panasonic" script bar across middle
  ctx.fillStyle = '#121214';
  ctx.fillRect(58, 112, 140, 32);
  ctx.fillStyle = '#f0eee8';
  ctx.font = '700 italic 26px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Panasonic', 128, 128);

  return finalizeTexture(canvas);
}

/**
 * Embossed molded TUNING / VOLUME labels inside the right-side knob recess
 */
export function createSideLabelsTexture() {
  const w = 512;
  const h = 256;
  const { canvas, ctx } = makeCanvas(w, h);

  ctx.fillStyle = '#171719';
  ctx.fillRect(0, 0, w, h);

  // Molded embossed TUNING / VOLUME labels with subtle light-catching edge highlight
  const drawEmbossed = (text, x, y) => {
    ctx.font = '700 38px "Space Grotesk", "Helvetica Neue", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.9)';
    ctx.fillText(text, x + 2, y + 2);
    ctx.fillStyle = 'rgba(235, 228, 214, 0.78)';
    ctx.fillText(text, x, y);
  };

  drawEmbossed('TUNING', w * 0.5, h * 0.24);
  drawEmbossed('VOLUME', w * 0.5, h * 0.78);

  return finalizeTexture(canvas);
}

/**
 * Stepped concentric-ringed end face for the black fluted side knobs
 */
export function createKnobFaceTexture() {
  const s = 256;
  const cx = s / 2;
  const cy = s / 2;
  const { canvas, ctx } = makeCanvas(s, s);

  ctx.fillStyle = '#141416';
  ctx.fillRect(0, 0, s, s);

  // Concentric stepped circular ridges
  for (let r = 124; r > 6; r -= 8) {
    const shade = r % 16 === 0 ? '#2b2b30' : '#0f0f11';
    ctx.strokeStyle = shade;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  return finalizeTexture(canvas);
}

/**
 * Backplate label pocket texture — exact text from the eBay listing photo
 */
export function createBackLabelTexture() {
  const w = 768;
  const h = 512;
  const { canvas, ctx } = makeCanvas(w, h);

  ctx.fillStyle = '#161618';
  ctx.fillRect(0, 0, w, h);

  // Subtle plastic grain
  ctx.fillStyle = 'rgba(255,255,255,0.014)';
  for (let i = 0; i < 1800; i++) {
    ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }

  const cream = '#ded9ca';
  ctx.fillStyle = cream;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Wide-tracked PANASONIC
  ctx.font = '700 58px "Space Grotesk", "Helvetica Neue", Arial, sans-serif';
  const drawTracked = (text, y, spacing, font) => {
    ctx.font = font;
    let total = 0;
    for (let i = 0; i < text.length; i++) {
      total += ctx.measureText(text[i]).width + (i < text.length - 1 ? spacing : 0);
    }
    let x = w / 2 - total / 2;
    for (const ch of text) {
      const cw = ctx.measureText(ch).width;
      ctx.fillText(ch, x + cw / 2, y);
      x += cw + spacing;
    }
  };

  drawTracked('PANASONIC', 112, 12, '700 54px "Space Grotesk", "Helvetica Neue", Arial, sans-serif');

  ctx.font = '600 28px "Space Grotesk", "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('MODEL  RC-1091', w / 2, 174);

  drawTracked('CLOCK RADIO', 222, 7, '600 32px "Space Grotesk", "Helvetica Neue", Arial, sans-serif');

  ctx.fillStyle = 'rgba(222, 217, 202, 0.90)';
  ctx.font = '500 22px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('FREQ. RANGE : AM 525~1605kHz (571~187m)', w / 2, 286);
  ctx.fillText('POWER SOURCE : AC ONLY 60Hz 120V 6W', w / 2, 326);

  ctx.font = '600 23px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('MATSUSHITA ELECTRIC INDUSTRIAL CO.,LTD.', w / 2, 384);

  ctx.font = '600 21px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('MADE IN JAPAN', w / 2, 422);

  return finalizeTexture(canvas);
}

/**
 * Underside bottom plate texture with SERIAL paper tag, gold UL sticker, vents & CAUTION text
 */
export function createBottomPlateTexture() {
  const w = 768;
  const h = 768;
  const { canvas, ctx } = makeCanvas(w, h);

  ctx.fillStyle = '#18181a';
  ctx.fillRect(0, 0, w, h);

  // Torn cream paper SERIAL sticker (upper-left)
  ctx.save();
  ctx.translate(92, 92);
  ctx.fillStyle = '#d7be98';
  ctx.beginPath();
  ctx.moveTo(0, 12);
  ctx.lineTo(212, 0);
  ctx.lineTo(228, 36);
  ctx.lineTo(216, 108);
  ctx.lineTo(14, 118);
  ctx.lineTo(2, 68);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#3b3328';
  ctx.font = '700 26px "Courier New", monospace';
  ctx.fillText('SERIAL 52', 20, 44);
  ctx.font = '700 32px "Courier New", monospace';
  ctx.fillText('No 31417', 20, 88);
  ctx.restore();

  // Round gold UL sticker (upper-right)
  ctx.save();
  ctx.translate(588, 165);
  const ulGrad = ctx.createRadialGradient(-20, -20, 10, 0, 0, 96);
  ulGrad.addColorStop(0, '#e3cb84');
  ulGrad.addColorStop(0.7, '#c2a452');
  ulGrad.addColorStop(1, '#9c823b');
  ctx.fillStyle = ulGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 92, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#2c2516';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#221c10';
  ctx.font = '700 58px "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('UL', 0, 4);

  ctx.font = '700 12px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('LISTED', 0, -70);
  ctx.fillText('UNDERWRITERS LAB.', 0, 72);
  ctx.restore();

  // Two columns of 7 horizontal vent slots in middle
  ctx.fillStyle = '#09090b';
  for (let row = 0; row < 7; row++) {
    const y = 315 + row * 38;
    ctx.fillRect(96, y, 252, 16);
    ctx.fillRect(420, y, 252, 16);
  }

  // Molded subtle CAUTION text block near rear bottom edge
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.font = '700 18px "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('CAUTION: TO PREVENT ELECTRIC SHOCK DO', 96, 618);
  ctx.fillText('NOT REMOVE COVER. NO USER-SERVICEABLE', 96, 646);
  ctx.fillText('PARTS INSIDE. REFER SERVICING TO', 96, 674);
  ctx.fillText('QUALIFIED SERVICE PERSONNEL.', 96, 702);

  return finalizeTexture(canvas);
}

/**
 * Warm natural oak/honey wood tabletop texture (inspired by the eBay photo surface)
 */
export function createWoodTableTextures() {
  const w = 1024;
  const h = 1024;
  const { canvas: cColor, ctx: ctxC } = makeCanvas(w, h);
  const { canvas: cRough, ctx: ctxR } = makeCanvas(w, h);

  ctxC.fillStyle = '#c49b6c';
  ctxC.fillRect(0, 0, w, h);

  ctxR.fillStyle = '#a8a8a8';
  ctxR.fillRect(0, 0, w, h);

  // Subtle wide wood plank seams
  const plankCount = 5;
  const plankH = h / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const py = p * plankH;
    const toneShift = (Math.sin(p * 2.1) * 10);
    ctxC.fillStyle = `rgb(${194 + toneShift}, ${152 + toneShift * 0.78}, ${106 + toneShift * 0.55})`;
    ctxC.fillRect(0, py, w, plankH);

    // Organic longitudinal grain fibers
    for (let i = 0; i < 95; i++) {
      const gy = py + (i / 95) * plankH;
      const alpha = 0.04 + Math.random() * 0.07;
      const dark = Math.random() > 0.35;
      ctxC.strokeStyle = dark
        ? `rgba(110, 74, 38, ${alpha})`
        : `rgba(225, 192, 146, ${alpha * 0.7})`;
      ctxC.lineWidth = 1 + Math.random() * 2.6;
      ctxC.beginPath();
      const freq = 0.004 + Math.random() * 0.005;
      const phase = Math.random() * Math.PI * 2;
      const amp = 1.5 + Math.random() * 5;
      for (let x = 0; x <= w; x += 24) {
        const y = gy + Math.sin(x * freq + phase) * amp;
        if (x === 0) ctxC.moveTo(x, y);
        else ctxC.lineTo(x, y);
      }
      ctxC.stroke();

      const rVal = Math.floor(135 + Math.random() * 55);
      ctxR.strokeStyle = `rgb(${rVal},${rVal},${rVal})`;
      ctxR.lineWidth = 2;
      ctxR.beginPath();
      ctxR.moveTo(0, gy);
      ctxR.lineTo(w, gy);
      ctxR.stroke();
    }

    // Fine seam line between planks
    ctxC.fillStyle = 'rgba(72, 48, 25, 0.22)';
    ctxC.fillRect(0, py, w, 2);
  }

  const map = finalizeTexture(cColor, { color: true });
  const roughnessMap = finalizeTexture(cRough, { color: false });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.5, 2.5);
  roughnessMap.repeat.set(2.5, 2.5);

  return { map, roughnessMap };
}
