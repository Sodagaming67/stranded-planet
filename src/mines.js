import * as THREE from 'three';
import { RADIUS, addBox, addCollider, mat, mesh, box } from './geo.js';
import { MINES, MINE_RADIUS, MINE_ROOF, heightAt, naturalHeight } from './world.js';
import { townLamps } from './town.js';
import { spawnZombie, zombies } from './zombies.js';

// The underground mines: a rocky roof over each pit (you can walk on top of it), a timber entrance
// at the bottom of the ramp, support beams and lanterns that are always lit.
// Mine zombies live down here day and night (see zombies.js). When some are killed, new ones crawl out.

const ZOMBIES_PER_MINE = 4;
const RESPAWN_EVERY = 40; // seconds

const rock = new THREE.MeshStandardMaterial({ color: '#6b5e52', flatShading: true, roughness: 1, side: THREE.DoubleSide });
const timber = mat('#6b4423');
const iron = mat('#4a4a4a', { metalness: 0.5 });
const flame = mat('#ffb347', { emissive: '#ff8c1a', emissiveIntensity: 2.5 });

let player = null;
let respawnIn = RESPAWN_EVERY;

// A spot on the planet `r` steps from the mine's middle, in direction `a` (0 = toward the ramp).
function spotIn(m, r, a) {
  return m.center.clone().multiplyScalar(Math.cos(r / RADIUS))
    .addScaledVector(m.out, Math.cos(a) * Math.sin(r / RADIUS))
    .addScaledVector(m.side, Math.sin(a) * Math.sin(r / RADIUS)).normalize();
}

// How high the roof is (above the planet's middle) at a spot, or null if the spot is not under a roof.
const roofBump = (r) => 0.15 + 1.8 * (1 - (r / MINE_ROOF) ** 2);
export function roofTop(dir) {
  for (const m of MINES) {
    const r = dir.angleTo(m.center) * RADIUS;
    if (r < MINE_ROOF) return RADIUS + naturalHeight(dir) + roofBump(r);
  }
  return null;
}

// The mine the player is down in (under the roof), or null.
export function undergroundIn(position) {
  const dir = position.clone().normalize();
  for (const m of MINES) {
    if (dir.angleTo(m.center) * RADIUS > MINE_ROOF) continue;
    if (position.length() < roofTop(dir) - 1.2) return m;
  }
  return null;
}

// Where a zombie walking here should stand: on the roof if it is up on top, otherwise on the ground.
export function groundFor(dir, height) {
  const top = roofTop(dir);
  if (top !== null && RADIUS + height > top - 2.5) return top - RADIUS;
  return heightAt(dir);
}

function buildRoof(m) {
  const rings = 18;
  const segs = 44;
  const point = (ring, seg) => {
    const r = (ring / rings) * MINE_ROOF;
    const dir = spotIn(m, r, (seg / segs) * Math.PI * 2);
    return dir.multiplyScalar(RADIUS + naturalHeight(dir) + roofBump(r));
  };
  const pos = [];
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = point(i, j);
      const b = point(i + 1, j);
      const c = point(i + 1, j + 1);
      const d = point(i, j + 1);
      pos.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray());
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const roof = new THREE.Mesh(geo, rock);
  roof.castShadow = true;
  roof.receiveShadow = true;

  // Solid tiles so you can walk on the roof and bump your head on it from below.
  for (let x = -MINE_ROOF; x <= MINE_ROOF; x += 2) {
    for (let z = -MINE_ROOF; z <= MINE_ROOF; z += 2) {
      const r = Math.hypot(x, z);
      if (r > MINE_ROOF - 0.3) continue;
      const dir = spotIn(m, r, Math.atan2(z, x));
      const top = roofTop(dir);
      addBox(dir.clone().multiplyScalar(top), m.out, m.side, 1.05, 1.05, top - 0.8, top);
    }
  }
  return roof;
}

// Puts something standing on the ground at `dir`, facing along the ramp.
function stand(obj, dir, m) {
  const up = dir.clone().normalize();
  const forward = m.out.clone().addScaledVector(up, -m.out.dot(up)).normalize();
  obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, forward), up, forward));
  obj.position.copy(up).multiplyScalar(RADIUS + heightAt(up));
  obj.updateMatrixWorld(true);
  return obj;
}

function signTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const g = canvas.getContext('2d');
  g.fillStyle = '#5a3a1e';
  g.fillRect(0, 0, 512, 96);
  g.strokeStyle = '#2b1d0e';
  g.lineWidth = 8;
  g.strokeRect(4, 4, 504, 88);
  g.fillStyle = '#ffd166';
  let size = 50;
  do {
    g.font = `bold ${size}px Georgia, serif`;
    size -= 2;
  } while (g.measureText(text.toUpperCase()).width > 470);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text.toUpperCase(), 256, 50);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 });
}

function buildMine(scene, m) {
  const group = new THREE.Group();
  group.add(buildRoof(m));

  // Entrance: a timber frame where the ramp goes under the roof, with the mine's name on it.
  const doorDir = spotIn(m, MINE_ROOF - 0.2, 0);
  const floor = RADIUS + heightAt(doorDir);
  const lid = roofTop(doorDir) ?? floor + 6;
  const tall = lid - floor;
  const frame = new THREE.Group();
  for (const s of [-1, 1]) frame.add(mesh(box(0.45, tall + 0.6, 0.45), timber, s * 2.7, tall / 2, 0));
  frame.add(mesh(box(6.2, 0.5, 0.5), timber, 0, tall - 0.1, 0));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.86), signTexture(m.name));
  sign.position.set(0, tall + 0.65, 0.3);
  frame.add(sign, mesh(box(4.8, 1, 0.12), timber, 0, tall + 0.65, 0.2));
  group.add(stand(frame, doorDir, m));
  for (const s of [-1, 1]) addCollider(doorDir.clone().multiplyScalar(floor).addScaledVector(m.side, s * 2.7), 0.3, tall);

  // Support beams with lanterns around the cave, and rails down the ramp.
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i / 6) * Math.PI * 2;
    const dir = spotIn(m, MINE_RADIUS - 4.5, a);
    const ground = RADIUS + heightAt(dir);
    const height = (roofTop(dir) ?? ground + 6) - ground - 0.9;
    const post = new THREE.Group();
    post.add(mesh(box(0.4, height, 0.4), timber, 0, height / 2, 0), mesh(box(2.4, 0.35, 0.4), timber, 0, height - 0.2, 0));
    post.add(mesh(box(0.08, 0.5, 0.08), iron, 0.5, height - 0.6, 0.25), mesh(box(0.32, 0.38, 0.32), flame, 0.5, height - 1, 0.25));
    group.add(stand(post, dir, m));
    addCollider(post.position.clone(), 0.3, height);
    townLamps.push({ position: post.localToWorld(new THREE.Vector3(0.5, height - 1.3, 0.25)), indoor: true, always: true });
  }
  for (let r = 1; r < MINE_ROOF + 11; r += 1) {
    const dir = spotIn(m, r, 0);
    for (const s of [-0.55, 0.55]) {
      const rail = mesh(box(0.1, 0.1, 1.05), iron, s, 0.05, 0);
      group.add(stand(rail, dir, m));
    }
    if (r % 2 === 0) group.add(stand(mesh(box(1.5, 0.08, 0.25), timber, 0, 0.02, 0), dir, m));
  }
  scene.add(group);
  group.traverse((o) => o.updateMatrixWorld?.());
}

// A random spot on a mine's cave floor, at least `awayFrom` steps from a position.
function floorSpot(m, position, awayFrom) {
  for (let tries = 0; tries < 30; tries++) {
    const dir = spotIn(m, 1 + Math.random() * (MINE_RADIUS - 4), Math.random() * Math.PI * 2);
    if (!position || dir.clone().multiplyScalar(RADIUS).distanceTo(position) > awayFrom) return dir;
  }
  return spotIn(m, MINE_RADIUS - 4, Math.PI);
}

export function initMines(scene, playerRef) {
  player = playerRef;
  for (const m of MINES) {
    buildMine(scene, m);
    for (let i = 0; i < ZOMBIES_PER_MINE; i++) spawnZombie(false, floorSpot(m), m);
  }
}

export function updateMines(dt) {
  respawnIn -= dt;
  if (respawnIn > 0) return;
  respawnIn = RESPAWN_EVERY;
  // One new zombie crawls out in each mine that is missing some (never right next to you).
  for (const m of MINES) {
    const alive = zombies.filter((z) => z.mine === m && !z.dying).length;
    if (alive < ZOMBIES_PER_MINE) spawnZombie(false, floorSpot(m, player.position, 10), m);
  }
}

export { MINES };
