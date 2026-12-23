import * as THREE from 'three';
import {
  createBackLabelTexture,
  createBottomPlateTexture,
  createClockDialTexture,
  createKnobFaceTexture,
  createPanasonicEmblemTexture,
  createSideLabelsTexture,
  createTuningDrumTexture,
} from './textures.js';

/**
 * Symmetric smoothly-rounded triangle profile (1 unit = 1 cm)
 * Matched closely to the Panasonic RC-1091 "Spencer" front photo:
 * Width ~15.5 cm, Height ~13.45 cm (ratio ~1.15 : 1)
 */
function buildTriangleCurve(scaleX = 1, scaleY = 1) {
  const halfPts = [
    [0.0, -6.72],
    [3.85, -6.54],
    [6.48, -5.12],
    [7.72, -2.62],
    [7.32, 0.25],
    [5.85, 3.22],
    [3.78, 5.52],
    [0.0, 6.72],
  ];

  const fullPts = [];
  for (let i = 0; i < halfPts.length; i++) {
    fullPts.push(new THREE.Vector3(halfPts[i][0] * scaleX, halfPts[i][1] * scaleY, 0));
  }
  for (let i = halfPts.length - 2; i >= 1; i--) {
    fullPts.push(new THREE.Vector3(-halfPts[i][0] * scaleX, halfPts[i][1] * scaleY, 0));
  }

  return new THREE.CatmullRomCurve3(fullPts, true, 'centripetal', 0.5);
}

function createProfileShape(scaleX = 1, scaleY = 1, samples = 128) {
  const curve = buildTriangleCurve(scaleX, scaleY);
  const pts = curve.getPoints(samples);
  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x, pts[i].y);
  }
  shape.closePath();
  return shape;
}

/**
 * Loft a closed rounded-triangle shell from a list of cross-section rings.
 * Each ring specifies: { z, sx, sy, yShift }.
 */
function createLoftedShellGeometry(rings, radialSamples = 128) {
  const baseCurve = buildTriangleCurve(1, 1);
  const basePts = baseCurve.getSpacedPoints(radialSamples);
  // getSpacedPoints repeats the first point at the end for a closed curve
  const stride = radialSamples + 1;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const { z, sx, sy, yShift = 0 } = rings[r];
    const v = r / (rings.length - 1);
    for (let i = 0; i < stride; i++) {
      const p = basePts[i];
      positions.push(p.x * sx, p.y * sy + yShift, z);
      uvs.push(i / radialSamples, v);
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < radialSamples; i++) {
      const a = r * stride + i;
      const b = a + 1;
      const c = (r + 1) * stride + i;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld seam vertex normals where i=0 meets i=radialSamples so the front lip shines seamlessly
  const normals = geo.attributes.normal;
  for (let r = 0; r < rings.length; r++) {
    const a = r * stride;
    const b = r * stride + radialSamples;
    const nx = normals.getX(a) + normals.getX(b);
    const ny = normals.getY(a) + normals.getY(b);
    const nz = normals.getZ(a) + normals.getZ(b);
    const len = Math.hypot(nx, ny, nz) || 1;
    normals.setXYZ(a, nx / len, ny / len, nz / len);
    normals.setXYZ(b, nx / len, ny / len, nz / len);
  }
  normals.needsUpdate = true;
  return geo;
}

/**
 * Build a fluted/knurled cylindrical knob aligned along its local +Z axis
 */
function createFlutedKnob({
  radius = 0.88,
  depth = 1.15,
  flutes = 30,
  fluteDepth = 0.055,
  bodyMat,
  faceMat,
  pinhole = false,
}) {
  const group = new THREE.Group();

  // Fluted side barrel via custom radial star profile extruded along Z
  const shape = new THREE.Shape();
  const segs = flutes * 2;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const rad = i % 2 === 0 ? radius : radius - fluteDepth;
    const x = Math.cos(a) * rad;
    const y = Math.sin(a) * rad;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const barrelGeo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.045,
    bevelSegments: 2,
    curveSegments: 1,
  });
  const barrel = new THREE.Mesh(barrelGeo, bodyMat);
  barrel.castShadow = true;
  barrel.receiveShadow = true;
  group.add(barrel);

  // Tapered smooth front lip ring
  const lipGeo = new THREE.CylinderGeometry(radius * 0.91, radius * 0.98, 0.16, 36);
  lipGeo.rotateX(Math.PI / 2);
  const lip = new THREE.Mesh(lipGeo, bodyMat);
  lip.position.z = depth + 0.06;
  lip.castShadow = true;
  group.add(lip);

  // Stepped circular end face
  const capGeo = new THREE.CircleGeometry(radius * 0.88, 36);
  const cap = new THREE.Mesh(capGeo, faceMat || bodyMat);
  cap.position.z = depth + 0.145;
  group.add(cap);

  // Optional central pinhole (for the rear white time/alarm knob)
  if (pinhole) {
    const holeGeo = new THREE.CircleGeometry(radius * 0.25, 24);
    const holeMat = new THREE.MeshStandardMaterial({ color: 0x201f1d, roughness: 0.9 });
    const hole = new THREE.Mesh(holeGeo, holeMat);
    hole.position.z = depth + 0.148;
    group.add(hole);
  }

  return group;
}

/**
 * Tiny countersunk Phillips-head screw
 */
function createPhillipsScrew(mat) {
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.08, 20), mat);
  head.rotation.x = Math.PI / 2;
  g.add(head);

  const slotMat = new THREE.MeshStandardMaterial({ color: 0x1e1d1b, roughness: 0.9 });
  const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 0.04), slotMat);
  s1.position.z = 0.032;
  const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.36, 0.04), slotMat);
  s2.position.z = 0.032;
  g.add(s1, s2);
  return g;
}

export function createRC1091Model() {
  const root = new THREE.Group();
  root.name = 'Panasonic_RC1091';

  const BODY_CENTER_Y = 7.36; // sits cleanly on inset plinth rim from y=0..0.72
  const CLOCK_Y = 0.80;       // slightly above triangle center -> thin top, wide chin

  const body = new THREE.Group();
  body.position.y = BODY_CENTER_Y;
  root.add(body);

  // -------- Materials --------
  const glossBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x161618,
    roughness: 0.24,
    metalness: 0.05,
    clearcoat: 0.65,
    clearcoatRoughness: 0.22,
  });

  const satinBlackMat = new THREE.MeshStandardMaterial({
    color: 0x202024,
    roughness: 0.58,
    metalness: 0.04,
  });

  const screwSteelMat = new THREE.MeshStandardMaterial({
    color: 0x7d8086,
    roughness: 0.38,
    metalness: 0.78,
  });

  const darkRecessMat = new THREE.MeshStandardMaterial({
    color: 0x0b0b0d,
    roughness: 0.85,
    metalness: 0.02,
  });

  const creamBezelMat = new THREE.MeshStandardMaterial({
    color: 0xe6dfd0,
    roughness: 0.72,
    metalness: 0.0,
  });

  const innerRingMat = new THREE.MeshStandardMaterial({
    color: 0xc9c3b6,
    roughness: 0.52,
    metalness: 0.06,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd8dadf,
    roughness: 0.22,
    metalness: 0.92,
  });

  const creamKnobMat = new THREE.MeshStandardMaterial({
    color: 0xe3dccb,
    roughness: 0.45,
    metalness: 0.02,
  });

  // -------- Textures --------
  const dialTex = createClockDialTexture();
  const drumTex = createTuningDrumTexture();
  const emblemTex = createPanasonicEmblemTexture();
  const sideLabelsTex = createSideLabelsTexture();
  const knobFaceTex = createKnobFaceTexture();
  const backLabelTex = createBackLabelTexture();
  const bottomTex = createBottomPlateTexture();

  // -------- 1. Outer Glossy Black Cabinet Shell (lofted with rounded front lip & slight taper) --------
  const shellRings = [
    // Inner lip tucking around the recessed cream bezel
    { z: 5.20, sx: 0.905, sy: 0.905, yShift: 0.0 },
    { z: 5.82, sx: 0.916, sy: 0.916, yShift: 0.0 },
    { z: 6.10, sx: 0.935, sy: 0.935, yShift: 0.0 },
    { z: 6.22, sx: 0.962, sy: 0.962, yShift: 0.0 },
    // Rounded front lip turning outward
    { z: 6.18, sx: 0.988, sy: 0.988, yShift: 0.0 },
    { z: 6.00, sx: 1.000, sy: 1.000, yShift: 0.0 },
    // Main curved body with subtle backward taper (keeping bottom flat near plinth)
    { z: 4.00, sx: 0.996, sy: 0.994, yShift: -0.04 },
    { z: 1.50, sx: 0.988, sy: 0.984, yShift: -0.10 },
    { z: -1.50, sx: 0.976, sy: 0.970, yShift: -0.17 },
    { z: -4.20, sx: 0.962, sy: 0.955, yShift: -0.23 },
    { z: -5.55, sx: 0.954, sy: 0.946, yShift: -0.26 },
    // Crisp seam step into rear edge
    { z: -5.66, sx: 0.932, sy: 0.924, yShift: -0.26 },
    { z: -5.92, sx: 0.924, sy: 0.916, yShift: -0.26 },
  ];
  const shellGeo = createLoftedShellGeometry(shellRings, 128);
  const shellMesh = new THREE.Mesh(shellGeo, glossBlackMat);
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  body.add(shellMesh);

  // -------- 2. Recessed Cream / Ivory Front Bezel --------
  const bezelShape = createProfileShape(0.920, 0.920, 128);
  const bezelHole = new THREE.Path();
  bezelHole.absarc(0, CLOCK_Y, 4.62, 0, Math.PI * 2, true);
  bezelShape.holes.push(bezelHole);

  const bezelGeo = new THREE.ExtrudeGeometry(bezelShape, {
    depth: 0.60,
    bevelEnabled: true,
    bevelThickness: 0.10,
    bevelSize: 0.08,
    bevelSegments: 3,
    curveSegments: 96,
  });
  const bezelMesh = new THREE.Mesh(bezelGeo, creamBezelMat);
  bezelMesh.position.z = 5.12;
  bezelMesh.castShadow = true;
  bezelMesh.receiveShadow = true;
  body.add(bezelMesh);

  // Stepped inner gray-cream bezel collar framing the crystal lens
  const collarGeo = new THREE.TorusGeometry(4.66, 0.16, 16, 96);
  const collarMesh = new THREE.Mesh(collarGeo, innerRingMat);
  collarMesh.position.set(0, CLOCK_Y, 5.75);
  collarMesh.scale.z = 0.7;
  body.add(collarMesh);

  // Small rectangular alignment notch at 6 o'clock on the lens rim
  const notchMesh = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.18), darkRecessMat);
  notchMesh.position.set(0, CLOCK_Y - 4.58, 5.74);
  body.add(notchMesh);

  // Bottom square Panasonic "N" emblem on the cream chin
  const emblemGroup = new THREE.Group();
  emblemGroup.position.set(0, -4.92, 5.83);
  const emblemPlate = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 1.06, 0.12),
    chromeMat
  );
  emblemPlate.castShadow = true;
  emblemGroup.add(emblemPlate);

  const emblemFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.98, 0.98),
    new THREE.MeshStandardMaterial({
      map: emblemTex,
      roughness: 0.35,
      metalness: 0.25,
    })
  );
  emblemFace.position.z = 0.065;
  emblemGroup.add(emblemFace);
  body.add(emblemGroup);

  // -------- 3. Black Clock Dial Face (with real cutout at 3 o'clock for AM drum!) --------
  const dialGroup = new THREE.Group();
  dialGroup.position.set(0, CLOCK_Y, 0);
  body.add(dialGroup);

  const dialRadius = 4.56;
  const dialShape = new THREE.Shape();
  dialShape.absarc(0, 0, dialRadius, 0, Math.PI * 2, false);

  // Cutout rectangular window at 3 o'clock
  const winLeft = 2.52;
  const winRight = 3.92;
  const winHalfH = 0.96;
  const winHole = new THREE.Path();
  winHole.moveTo(winLeft, -winHalfH);
  winHole.lineTo(winRight, -winHalfH);
  winHole.lineTo(winRight, winHalfH);
  winHole.lineTo(winLeft, winHalfH);
  winHole.closePath();
  dialShape.holes.push(winHole);

  const dialGeo = new THREE.ShapeGeometry(dialShape, 96);
  // Normalize planar UVs across full [-dialRadius, +dialRadius] square
  const uvAttr = dialGeo.attributes.uv;
  const posAttr = dialGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    uvAttr.setXY(i, (x / (dialRadius * 2)) + 0.5, (y / (dialRadius * 2)) + 0.5);
  }
  uvAttr.needsUpdate = true;

  const dialMesh = new THREE.Mesh(
    dialGeo,
    new THREE.MeshStandardMaterial({
      map: dialTex,
      emissive: 0xffc98a,
      emissiveMap: dialTex,
      emissiveIntensity: 0,
      roughness: 0.78,
      metalness: 0.05,
    })
  );
  dialMesh.position.z = 5.18;
  dialMesh.receiveShadow = true;
  dialGroup.add(dialMesh);

  // Dark backing chamber behind the clock face so no light leaks through
  const backingDisc = new THREE.Mesh(
    new THREE.CircleGeometry(4.65, 64),
    darkRecessMat
  );
  backingDisc.position.z = 3.10;
  dialGroup.add(backingDisc);

  // Beveled cream rectangular window frame at 3 o'clock
  const frameOuter = new THREE.Shape();
  const fw = 1.66, fh = 2.24;
  const fr = 0.14;
  frameOuter.moveTo(-fw / 2 + fr, -fh / 2);
  frameOuter.lineTo(fw / 2 - fr, -fh / 2);
  frameOuter.quadraticCurveTo(fw / 2, -fh / 2, fw / 2, -fh / 2 + fr);
  frameOuter.lineTo(fw / 2, fh / 2 - fr);
  frameOuter.quadraticCurveTo(fw / 2, fh / 2, fw / 2 - fr, fh / 2);
  frameOuter.lineTo(-fw / 2 + fr, fh / 2);
  frameOuter.quadraticCurveTo(-fw / 2, fh / 2, -fw / 2, fh / 2 - fr);
  frameOuter.lineTo(-fw / 2, -fh / 2 + fr);
  frameOuter.quadraticCurveTo(-fw / 2, -fh / 2, -fw / 2 + fr, -fh / 2);

  const frameInner = new THREE.Path();
  const iw = 1.24, ih = 1.78;
  frameInner.moveTo(-iw / 2, -ih / 2);
  frameInner.lineTo(-iw / 2, ih / 2);
  frameInner.lineTo(iw / 2, ih / 2);
  frameInner.lineTo(iw / 2, -ih / 2);
  frameInner.closePath();
  frameOuter.holes.push(frameInner);

  const frameGeo = new THREE.ExtrudeGeometry(frameOuter, {
    depth: 0.42,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.045,
    bevelSegments: 2,
  });
  const frameMesh = new THREE.Mesh(frameGeo, creamBezelMat);
  frameMesh.position.set((winLeft + winRight) / 2, 0, 4.92);
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;
  dialGroup.add(frameMesh);

  // Inner curved AM rotating drum cylinder
  const drumRadius = 1.38;
  const drumGeo = new THREE.CylinderGeometry(drumRadius, drumRadius, 1.34, 64, 1, false);
  drumGeo.rotateZ(Math.PI / 2); // cylinder axis now runs along X
  const drumMesh = new THREE.Mesh(
    drumGeo,
    new THREE.MeshStandardMaterial({
      map: drumTex,
      emissive: 0xffc98a,
      emissiveMap: drumTex,
      emissiveIntensity: 0,
      roughness: 0.58,
      metalness: 0.08,
    })
  );
  drumMesh.position.set((winLeft + winRight) / 2, 0, 5.05 - drumRadius + 0.06);
  dialGroup.add(drumMesh);

  // -------- 4. Clock Hands (independently rotating pivots!) --------
  const coralMat = new THREE.MeshStandardMaterial({ color: 0xe04a3a, roughness: 0.42 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x6ea6cc, roughness: 0.36 });
  const handCreamMat = new THREE.MeshStandardMaterial({ color: 0xe7e2d4, roughness: 0.48 });

  // Alarm hand (thin coral-red needle, furthest back)
  const alarmPivot = new THREE.Group();
  alarmPivot.position.z = 5.29;
  const alarmNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.085, 3.05, 0.04), coralMat);
  alarmNeedle.position.y = 1.25;
  alarmPivot.add(alarmNeedle);
  dialGroup.add(alarmPivot);

  // Hour hand (wider cream baton with stepped narrower outer tab — exact match to close-up photo!)
  const hourPivot = new THREE.Group();
  hourPivot.position.z = 5.38;
  const hourBase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.38, 0.06), handCreamMat);
  hourBase.position.y = 1.05;
  const hourTip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.55, 0.06), handCreamMat);
  hourTip.position.y = 2.48;
  hourBase.castShadow = true;
  hourTip.castShadow = true;
  hourPivot.add(hourBase, hourTip);
  dialGroup.add(hourPivot);

  // Minute hand (straight cream baton, sized to sweep cleanly below the 12 o'clock mode knob)
  const minutePivot = new THREE.Group();
  minutePivot.position.z = 5.47;
  const minuteBar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.04, 0.055), handCreamMat);
  minuteBar.position.y = 1.28;
  minuteBar.castShadow = true;
  minutePivot.add(minuteBar);
  dialGroup.add(minutePivot);

  // Sweep second hand (sky/powder blue needle + round counterweight ball!)
  const secondPivot = new THREE.Group();
  secondPivot.position.z = 5.56;
  const secNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.075, 4.18, 0.045), blueMat);
  secNeedle.position.y = 0.84;
  const secBall = new THREE.Mesh(new THREE.SphereGeometry(0.23, 20, 16), blueMat);
  secBall.scale.z = 0.45;
  secBall.position.set(0, -1.25, 0.01);
  secondPivot.add(secNeedle, secBall);
  dialGroup.add(secondPivot);

  // Center hub: cream circular collar + sky/powder-blue center cap
  const hubCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.56, 0.14, 32), handCreamMat);
  hubCollar.rotation.x = Math.PI / 2;
  hubCollar.position.z = 5.49;
  dialGroup.add(hubCollar);

  const hubBlue = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.31, 0.12, 32), blueMat);
  hubBlue.rotation.x = Math.PI / 2;
  hubBlue.position.z = 5.59;
  dialGroup.add(hubBlue);

  const hubPin = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.15, 16), chromeMat);
  hubPin.rotation.x = Math.PI / 2;
  hubPin.position.z = 5.60;
  dialGroup.add(hubPin);

  // -------- 5. Clear Acrylic Lens (with REAL circular cutout at 12 o'clock for selector knob!) --------
  const lensShape = new THREE.Shape();
  lensShape.absarc(0, 0, 4.62, 0, Math.PI * 2, false);
  const knobHole = new THREE.Path();
  knobHole.absarc(0, 3.55, 0.46, 0, Math.PI * 2, true);
  lensShape.holes.push(knobHole);

  const lensGeo = new THREE.ShapeGeometry(lensShape, 96);
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.12,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 0.9,
    depthWrite: false,
  });
  const lensMesh = new THREE.Mesh(lensGeo, lensMat);
  lensMesh.position.z = 5.74;
  dialGroup.add(lensMesh);

  // -------- 6. 12 o'clock Mode Selector Knob (AUTO | OFF | ON) --------
  const modeKnobGroup = new THREE.Group();
  modeKnobGroup.position.set(0, 3.55, 5.70);
  modeKnobGroup.userData.controlId = 'mode';

  const modeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.24, 32), glossBlackMat);
  modeBase.rotation.x = Math.PI / 2;
  modeBase.position.z = 0.08;
  modeBase.castShadow = true;
  modeBase.userData.controlId = 'mode';
  modeKnobGroup.add(modeBase);

  // Raised pointed pointer fin across the top of the mode knob
  const finShape = new THREE.Shape();
  finShape.moveTo(-0.10, -0.44);
  finShape.lineTo(0.10, -0.44);
  finShape.lineTo(0.11, 0.34);
  finShape.lineTo(0.0, 0.56);
  finShape.lineTo(-0.11, 0.34);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  const modeFin = new THREE.Mesh(finGeo, glossBlackMat);
  modeFin.position.z = 0.08;
  modeFin.castShadow = true;
  modeFin.userData.controlId = 'mode';
  modeKnobGroup.add(modeFin);

  // Larger invisible hit cylinder for comfortable clicking
  const modeHit = new THREE.Mesh(
    new THREE.CylinderGeometry(0.82, 0.82, 0.65, 20),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  modeHit.rotation.x = Math.PI / 2;
  modeHit.position.z = 0.22;
  modeHit.userData.controlId = 'mode';
  modeKnobGroup.add(modeHit);

  dialGroup.add(modeKnobGroup);

  // -------- 7. Right-Side Molded Recess + TUNING & VOLUME Fluted Knobs (3 o'clock position) --------
  const rightCurve = buildTriangleCurve(0.982, 0.977);
  const sampleT = 0.300; // right sloping flank aligned with 3 o'clock / AM drum window
  const flankPt = rightCurve.getPoint(sampleT);
  const flankTan = rightCurve.getTangent(sampleT).normalize();
  // Outward normal for CCW curve around XY
  const flankNorm = new THREE.Vector3(flankTan.y, -flankTan.x, 0).normalize();
  const sideTiltZ = Math.atan2(flankNorm.y, flankNorm.x);

  const sidePanelGroup = new THREE.Group();
  // Offset slightly inward along flankNorm so the pill recess hugs the curved side wall seamlessly
  sidePanelGroup.position.set(
    flankPt.x - flankNorm.x * 0.06,
    flankPt.y - 0.13 - flankNorm.y * 0.06,
    0.05
  );
  sidePanelGroup.rotation.z = sideTiltZ;
  body.add(sidePanelGroup);

  // Wait: local +X of sidePanelGroup points straight outward from the right flank!
  // Let's orient a child group so local +Z points outward along the flank normal,
  // local X runs along the cabinet depth (front->back), and local Y runs up the flank.
  const sideFace = new THREE.Group();
  sideFace.rotation.y = Math.PI / 2;
  sidePanelGroup.add(sideFace);

  // Molded stadium/pill recess housing plate
  const pillW = 5.45;
  const pillH = 2.68;
  const pillR = pillH / 2;
  const pillShape = new THREE.Shape();
  pillShape.moveTo(-pillW / 2 + pillR, -pillH / 2);
  pillShape.lineTo(pillW / 2 - pillR, -pillH / 2);
  pillShape.absarc(pillW / 2 - pillR, 0, pillR, -Math.PI / 2, Math.PI / 2, false);
  pillShape.lineTo(-pillW / 2 + pillR, pillH / 2);
  pillShape.absarc(-pillW / 2 + pillR, 0, pillR, Math.PI / 2, Math.PI * 1.5, false);

  const pillBezelGeo = new THREE.ExtrudeGeometry(pillShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.10,
    bevelSize: 0.12,
    bevelSegments: 3,
  });
  const pillBezel = new THREE.Mesh(pillBezelGeo, darkRecessMat);
  pillBezel.position.z = -0.05;
  sideFace.add(pillBezel);

  // Molded embossed TUNING / VOLUME label plate between the two knobs
  const sideLabelMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.15, 1.05),
    new THREE.MeshStandardMaterial({
      map: sideLabelsTex,
      roughness: 0.65,
      metalness: 0.08,
    })
  );
  sideLabelMesh.position.set(0, 0, 0.295);
  sideFace.add(sideLabelMesh);

  const knobFaceMat = new THREE.MeshStandardMaterial({
    map: knobFaceTex,
    roughness: 0.42,
    metalness: 0.12,
  });

  // Note: sideFace local +X points toward cabinet -Z (rear), -X points toward +Z (front)!
  // Reference photo: TUNING is toward front (-X), VOLUME is toward rear (+X).
  const tuningKnob = createFlutedKnob({
    radius: 0.88,
    depth: 1.06,
    flutes: 30,
    fluteDepth: 0.055,
    bodyMat: glossBlackMat,
    faceMat: knobFaceMat,
  });
  tuningKnob.position.set(-1.38, 0, 0.12);
  tuningKnob.traverse((obj) => { if (obj.isMesh) obj.userData.controlId = 'tuning'; });
  const tuningHit = new THREE.Mesh(
    new THREE.CylinderGeometry(1.12, 1.12, 1.65, 20),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  tuningHit.rotation.x = Math.PI / 2;
  tuningHit.position.z = 0.72;
  tuningHit.userData.controlId = 'tuning';
  tuningKnob.add(tuningHit);
  sideFace.add(tuningKnob);

  const volumeKnob = createFlutedKnob({
    radius: 0.88,
    depth: 1.06,
    flutes: 30,
    fluteDepth: 0.055,
    bodyMat: glossBlackMat,
    faceMat: knobFaceMat,
  });
  volumeKnob.position.set(1.38, 0, 0.12);
  volumeKnob.traverse((obj) => { if (obj.isMesh) obj.userData.controlId = 'volume'; });
  const volumeHit = new THREE.Mesh(
    new THREE.CylinderGeometry(1.12, 1.12, 1.65, 20),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  volumeHit.rotation.x = Math.PI / 2;
  volumeHit.position.z = 0.72;
  volumeHit.userData.controlId = 'volume';
  volumeKnob.add(volumeHit);
  sideFace.add(volumeKnob);

  // -------- 8. Back Plate, Speaker Grille, Rear Label, Chrome Wire Hanger, Rear White Set Knob --------
  const backGroup = new THREE.Group();
  backGroup.position.set(0, -0.26, -5.92);
  body.add(backGroup);

  const backShape = createProfileShape(0.925, 0.916, 128);
  const backGeo = new THREE.ExtrudeGeometry(backShape, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
    curveSegments: 96,
  });
  const backMesh = new THREE.Mesh(backGeo, satinBlackMat);
  backMesh.position.z = -0.24;
  backMesh.castShadow = true;
  backMesh.receiveShadow = true;
  backGroup.add(backMesh);

  // Orient rear detail group facing -Z (rotate Y by Math.PI so local +Z faces outward backward!)
  const rear = new THREE.Group();
  rear.position.z = -0.32;
  rear.rotation.y = Math.PI;
  backGroup.add(rear);

  // Recessed rectangular upper pocket containing the printed Panasonic specs label
  const pocketW = 5.45;
  const pocketH = 3.70;
  const pocketY = 1.95;
  const pocketBorder = new THREE.Mesh(new THREE.BoxGeometry(pocketW + 0.35, pocketH + 0.35, 0.14), darkRecessMat);
  pocketBorder.position.set(0, pocketY, -0.02);
  rear.add(pocketBorder);

  const labelPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(pocketW, pocketH),
    new THREE.MeshStandardMaterial({
      map: backLabelTex,
      roughness: 0.62,
      metalness: 0.05,
    })
  );
  labelPlate.position.set(0, pocketY, 0.06);
  rear.add(labelPlate);

  // Hinged chrome U-shaped wire hanger / stand with little central U-notch
  const hangerPivot = new THREE.Group();
  hangerPivot.position.set(0, pocketY + pocketH / 2 - 0.08, 0.16);
  const hW = 3.05;
  const hDrop = 3.78;
  const wireCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-hW, 0, -0.14),
    new THREE.Vector3(-hW, 0, 0.10),
    new THREE.Vector3(-hW, -hDrop * 0.62, 0.10),
    new THREE.Vector3(-hW * 0.96, -hDrop * 0.94, 0.10),
    new THREE.Vector3(-hW * 0.72, -hDrop, 0.10),
    new THREE.Vector3(-0.55, -hDrop, 0.10),
    new THREE.Vector3(-0.34, -hDrop + 0.24, 0.10),
    new THREE.Vector3(0.0, -hDrop + 0.32, 0.10),
    new THREE.Vector3(0.34, -hDrop + 0.24, 0.10),
    new THREE.Vector3(0.55, -hDrop, 0.10),
    new THREE.Vector3(hW * 0.72, -hDrop, 0.10),
    new THREE.Vector3(hW * 0.96, -hDrop * 0.94, 0.10),
    new THREE.Vector3(hW, -hDrop * 0.62, 0.10),
    new THREE.Vector3(hW, 0, 0.10),
    new THREE.Vector3(hW, 0, -0.14),
  ]);
  const wireGeo = new THREE.TubeGeometry(wireCurve, 96, 0.125, 16, false);
  const wireMesh = new THREE.Mesh(wireGeo, chromeMat);
  wireMesh.castShadow = true;
  hangerPivot.add(wireMesh);
  rear.add(hangerPivot);

  // Two flanking Phillips screws on backplate (dark brushed steel)
  const screwL = createPhillipsScrew(screwSteelMat);
  screwL.position.set(-4.30, 1.92, 0.04);
  const screwR = createPhillipsScrew(screwSteelMat);
  screwR.position.set(4.30, 1.92, 0.04);
  rear.add(screwL, screwR);

  // Louvered horizontal speaker grille slots on the lower half
  const slotMat = new THREE.MeshStandardMaterial({ color: 0x070709, roughness: 0.95 });
  for (let row = 0; row < 6; row++) {
    const sy = -0.85 - row * 0.56;
    if (row < 2) {
      // Top 2 rows span across in 5 columns
      for (let col = 0; col < 5; col++) {
        const sx = -4.25 + col * 2.125;
        const slotW = col === 0 || col === 4 ? 1.80 : 1.92;
        const slot = new THREE.Mesh(new THREE.BoxGeometry(slotW, 0.24, 0.08), slotMat);
        slot.position.set(sx, sy, 0.03);
        rear.add(slot);
      }
    } else {
      // Lower 4 rows flank central conical bowl (2 cols left, 2 cols right)
      const cols = [-4.25, -2.25, 2.25, 4.25];
      cols.forEach((sx, idx) => {
        const shrink = row === 5 && (idx === 0 || idx === 3) ? 0.72 : 1.0;
        const slot = new THREE.Mesh(new THREE.BoxGeometry(1.74 * shrink, 0.24, 0.08), slotMat);
        slot.position.set(sx, sy, 0.03);
        rear.add(slot);
      });
    }
  }

  // Deep conical bowl recess for the white TIME / ALARM SET knob
  const bowlOuter = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 1.62, 48),
    new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.8 })
  );
  bowlOuter.position.set(0, -3.12, 0.045);
  rear.add(bowlOuter);

  const bowlWall = new THREE.Mesh(
    new THREE.CylinderGeometry(1.56, 0.62, 0.72, 48, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.7, side: THREE.BackSide })
  );
  bowlWall.rotation.x = Math.PI / 2;
  bowlWall.position.set(0, -3.12, -0.32);
  rear.add(bowlWall);

  // White/cream fluted cylindrical rear TIME / ALARM SET knob
  const setKnob = createFlutedKnob({
    radius: 0.56,
    depth: 1.15,
    flutes: 24,
    fluteDepth: 0.04,
    bodyMat: creamKnobMat,
    faceMat: creamKnobMat,
    pinhole: true,
  });
  setKnob.position.set(0, -3.12, -0.45);
  setKnob.traverse((obj) => { if (obj.isMesh) obj.userData.controlId = 'set'; });
  const setHit = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.05, 1.8, 20),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  setHit.rotation.x = Math.PI / 2;
  setHit.position.z = 0.75;
  setHit.userData.controlId = 'set';
  setKnob.add(setHit);
  rear.add(setKnob);

  // Two molded black conical pin bumpers flanking the bottom backplate
  for (const bx of [-3.45, 3.45]) {
    const bumper = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 0.52, 20), glossBlackMat);
    bumper.rotation.x = Math.PI / 2;
    bumper.position.set(bx, -4.45, 0.24);
    bumper.castShadow = true;
    rear.add(bumper);
  }

  // Power cord exiting lower-right side of backplate (seen from rear)
  const cordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(4.10, 0.80, -0.05),
    new THREE.Vector3(4.45, 0.72, 0.55),
    new THREE.Vector3(5.65, -0.80, 1.85),
    new THREE.Vector3(6.65, -4.25, 3.60),
    new THREE.Vector3(8.50, -6.70, 5.20),
    new THREE.Vector3(12.20, -6.82, 6.40),
  ]);
  const cordGeo = new THREE.TubeGeometry(cordCurve, 48, 0.19, 12, false);
  const cordMat = new THREE.MeshStandardMaterial({ color: 0x161618, roughness: 0.58 });
  const cordMesh = new THREE.Mesh(cordGeo, cordMat);
  cordMesh.castShadow = true;
  rear.add(cordMesh);

  // -------- 9. Bottom Inset Plinth Rim & Underside Labels --------
  const plinthGroup = new THREE.Group();
  root.add(plinthGroup);

  const plinthW = 10.6;
  const plinthD = 10.0;
  const plinthH = 0.88;
  const plinthShape = new THREE.Shape();
  const pr = 0.36;
  plinthShape.moveTo(-plinthW / 2 + pr, -plinthD / 2);
  plinthShape.lineTo(plinthW / 2 - pr, -plinthD / 2);
  plinthShape.quadraticCurveTo(plinthW / 2, -plinthD / 2, plinthW / 2, -plinthD / 2 + pr);
  plinthShape.lineTo(plinthW / 2, plinthD / 2 - pr);
  plinthShape.quadraticCurveTo(plinthW / 2, plinthD / 2, plinthW / 2 - pr, plinthD / 2);
  plinthShape.lineTo(-plinthW / 2 + pr, plinthD / 2);
  plinthShape.quadraticCurveTo(-plinthW / 2, plinthD / 2, -plinthW / 2, plinthD / 2 - pr);
  plinthShape.lineTo(-plinthW / 2, -plinthD / 2 + pr);
  plinthShape.quadraticCurveTo(-plinthW / 2, -plinthD / 2, -plinthW / 2 + pr, -plinthD / 2);

  const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, {
    depth: plinthH,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  plinthGeo.rotateX(-Math.PI / 2);
  const plinthOuter = new THREE.Mesh(plinthGeo, satinBlackMat);
  plinthOuter.position.set(0, 0.06, 0.14);
  plinthOuter.castShadow = true;
  plinthOuter.receiveShadow = true;
  plinthGroup.add(plinthOuter);

  // Place underside plate slightly below y=0 (facing -Y) so it's never occluded by the plinth!
  const bottomPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(plinthW - 0.9, plinthD - 0.9),
    new THREE.MeshStandardMaterial({
      map: bottomTex,
      roughness: 0.78,
      metalness: 0.04,
    })
  );
  bottomPlate.rotation.x = Math.PI / 2;
  bottomPlate.position.set(0, -0.008, 0.14);
  plinthGroup.add(bottomPlate);

  const bottomScrew = createPhillipsScrew(screwSteelMat);
  bottomScrew.rotation.x = Math.PI / 2;
  bottomScrew.position.set(-0.35, -0.015, 2.55);
  plinthGroup.add(bottomScrew);

  // -------- Interactive State Updaters --------
  const setClockHands = (totalMinutes, seconds) => {
    const mins = ((totalMinutes % 720) + 720) % 720;
    const hourAngle = -(mins / 720) * Math.PI * 2;
    const minAngle = -((mins % 60) / 60) * Math.PI * 2;
    const secAngle = -(seconds / 60) * Math.PI * 2;
    hourPivot.rotation.z = hourAngle;
    minutePivot.rotation.z = minAngle;
    secondPivot.rotation.z = secAngle;
  };

  const setAlarmHand = (alarmMinutes) => {
    const mins = ((alarmMinutes % 720) + 720) % 720;
    alarmPivot.rotation.z = -(mins / 720) * Math.PI * 2;
  };

  const setFrequency = (freq) => {
    const clamped = Math.max(530, Math.min(1600, freq));
    const t = (clamped - 530) / (1600 - 530);
    // Match decreasing-u texture mapping so u sits dead-center facing +Z inside the window,
    // with lower numbers (6, 7, 8) above 10 and higher numbers (12, 14, 16) below 10!
    const u = 0.86 - t * 0.72;
    drumMesh.rotation.x = u * Math.PI * 2;
    tuningKnob.rotation.z = -t * Math.PI * 3.5;
  };

  const setVolumeKnob = (vol) => {
    const clamped = Math.max(0, Math.min(1, vol));
    volumeKnob.rotation.z = -clamped * Math.PI * 1.65;
  };

  const setModeKnob = (mode) => {
    if (mode === 'AUTO') modeKnobGroup.rotation.z = 0.56;
    else if (mode === 'ON') modeKnobGroup.rotation.z = -0.56;
    else modeKnobGroup.rotation.z = 0.0;
  };

  const setRearKnobPulled = (pulled) => {
    // Smoothly slide rear white knob outward (alarm set) or inward (time set)
    setKnob.position.z = pulled ? 0.05 : -0.45;
  };

  const setRearKnobAngle = (angle) => {
    setKnob.rotation.z = angle;
  };

  const setHangerAngle = (angleRad) => {
    hangerPivot.rotation.x = -angleRad;
  };

  // Backlight for Nite mode: 0 = off, 1 = fully lit
  const setDialGlow = (amount) => {
    dialMesh.material.emissiveIntensity = amount * 1.1;
    drumMesh.material.emissiveIntensity = amount * 1.3;
    handCreamMat.emissive.setHex(0xffc98a).multiplyScalar(amount * 0.75);
    coralMat.emissive.setHex(0xe04a3a).multiplyScalar(amount * 0.6);
    blueMat.emissive.setHex(0x6ea6cc).multiplyScalar(amount * 0.45);
  };

  // Initial iconic pose matching the reference eBay photo:
  // ~9:47 AM, alarm around 7:30, tuned to 1000 kHz ("10" centered in window!), mode OFF
  setClockHands(9 * 60 + 47, 22);
  setAlarmHand(7 * 60 + 30);
  setFrequency(1000);
  setVolumeKnob(0.55);
  setModeKnob('OFF');

  return {
    root,
    interactiveMeshes: [modeKnobGroup, tuningKnob, volumeKnob, setKnob],
    controls: {
      setClockHands,
      setAlarmHand,
      setFrequency,
      setVolumeKnob,
      setModeKnob,
      setRearKnobPulled,
      setRearKnobAngle,
      setHangerAngle,
      setDialGlow,
    },
  };
}
