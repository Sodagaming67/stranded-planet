import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RADIUS, colliders } from './geo.js';
import { heightAt } from './world.js';
import { npcs } from './npcs.js';
import { nav, findPath } from './navigation.js';
import { clock, atHour } from './clock.js';
import { announce } from './economy.js';
import { setDoorsLocked, buildingAt } from './town.js';
import { sound, policeShot } from './guns.js';
import { hurtPlayer, clearLine, dropCoins } from './crime.js';
import { sleep } from './sleep.js';
import { barricades, smashBarricade } from './barricades.js';
import { groundFor, undergroundIn } from './mines.js';
import { questStats } from './quests.js';
import { mineAt, MINE_RADIUS, MINE_ROOF } from './world.js';

// Mine zombies (z.mine is set) live in the underground mines day and night, look and fight the same,
// but stay inside their cave: they shuffle around slowly until you come down, then chase you.

// Zombie night: at midnight every door in town slams shut and zombies crawl out of the ground.
// They shuffle toward the player and hit hard when they get close. Lead balls kill them (the police help too).
// At 6 AM the sun comes up, the zombies crumble to dust and the doors open again.

export const zombies = [];
export const zombieNight = { active: false, killed: 0 };

const START = 16; // zombies that rise at midnight
const MAX = 26; // most zombies at once
const SPAWN_EVERY = 6; // seconds between new zombies
const HEALTH = 100;
const DAMAGE = 10;
const HIT_EVERY = 1.2; // seconds between a zombie's hits
const REACH = 1.7;
const SEE_RANGE = 50;
const POLICE_RANGE = 18;
const POLICE_DAMAGE = 34; // police need 3 hits per zombie
const BARRICADE_HIT = 20;
const MINE_NOTICE = 7; // mine zombies start chasing you this close
const MINE_DAMAGE = 8;
const MINE_SPEED = 3.1;
// The giant zombie boss that rises at 2 AM.
const BOSS = { name: 'Big Rotten', size: 2.3, health: 700, speed: 3, damage: 25, gold: 2, silver: 5 };

let scene = null;
let player = null;
let spawnTimer = 0;
let groanTimer = 0;
const hudEl = document.createElement('div');

// ---------- How a zombie looks ----------

const zombieMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
const eyeMat = new THREE.MeshStandardMaterial({ color: '#ff3b3b', emissive: '#ff2020', emissiveIntensity: 2 });

function colored(w, h, d, x, y, z, color) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  const c = new THREE.Color(color);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < g.attributes.position.count; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

const SKINS = ['#7d9a63', '#8fa872', '#6f8a5b', '#9aa87a'];
const RAGS = ['#4f4a3f', '#5b4636', '#3e4a4f', '#5a5048', '#47513a'];

function buildZombie() {
  const skin = SKINS[Math.floor(Math.random() * SKINS.length)];
  const rag = RAGS[Math.floor(Math.random() * RAGS.length)];
  const group = new THREE.Group();
  const body = new THREE.Group(); // leans forward
  body.rotation.x = 0.18;
  group.add(body);
  const torso = new THREE.Mesh(mergeGeometries([
    colored(0.78, 0.8, 0.5, 0, 1.1, 0, rag),
    colored(0.3, 0.25, 0.04, 0.15, 0.9, 0.26, skin), // hole in the shirt
    colored(0.82, 0.7, 0.74, 0, 1.85, 0.04, skin),
    colored(0.5, 0.12, 0.04, 0, 1.62, 0.42, '#2b1f1a'), // mouth
    colored(0.12, 0.12, 0.04, 0.12, 1.6, 0.43, '#d8d2b8'), // tooth
    colored(0.05, 0.3, 0.05, -0.22, 2.32, 0, skin), // one droopy antenna
  ]), zombieMat);
  torso.castShadow = true;
  body.add(torso);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.04), eyeMat);
    eye.position.set(s * 0.18, 1.95, 0.42);
    body.add(eye);
  }
  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.5, 1.4, 0);
    const arm = new THREE.Mesh(mergeGeometries([colored(0.2, 0.62, 0.22, 0, -0.3, 0, rag), colored(0.18, 0.18, 0.2, 0, -0.66, 0, skin)]), zombieMat);
    arm.castShadow = true;
    pivot.add(arm);
    pivot.rotation.x = -1.4; // arms reaching forward
    body.add(pivot);
    return pivot;
  });
  const legs = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.18, 0.7, 0);
    const leg = new THREE.Mesh(colored(0.28, 0.7, 0.3, 0, -0.35, 0, '#3b3530'), zombieMat);
    leg.castShadow = true;
    pivot.add(leg);
    group.add(pivot);
    return pivot;
  });
  group.scale.setScalar(0.95 + Math.random() * 0.2);
  return { group, arms, legs };
}

// ---------- Rising and dying ----------

const _up = new THREE.Vector3();
const _off = new THREE.Vector3();

export function spawnZombie(boss = false, at = null, mine = null) {
  // Somewhere 25-50 steps from the player, outside the buildings.
  _up.copy(player.position).normalize();
  for (let tries = 0; tries < 20; tries++) {
    const side = new THREE.Vector3().randomDirection();
    side.addScaledVector(_up, -side.dot(_up)).normalize();
    const angle = (boss ? 40 : 25 + Math.random() * 25) / RADIUS;
    const dir = at ? at.clone() : _up.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle)).normalize();
    if (!at && (buildingAt(dir) || mineAt(dir, 2))) continue;
    const look = buildZombie();
    if (boss) look.group.scale.setScalar(BOSS.size);
    scene.add(look.group);
    const runner = !boss && !mine && Math.random() < 0.2;
    zombies.push({
      ...look,
      boss,
      mine,
      size: boss ? BOSS.size : 1,
      damage: boss ? BOSS.damage : mine ? MINE_DAMAGE : DAMAGE,
      pos: dir,
      height: heightAt(dir),
      rise: 1.5, // seconds left climbing out of the ground
      facing: new THREE.Vector3(),
      health: boss ? BOSS.health : HEALTH,
      maxHealth: boss ? BOSS.health : HEALTH,
      speed: boss ? BOSS.speed : mine ? MINE_SPEED : runner ? 5.2 : 3.6,
      baseSpeed: boss ? BOSS.speed : mine ? MINE_SPEED : runner ? 5.2 : 3.6,
      phase: Math.random() * 6,
      hitIn: 0,
      lookIn: 0,
      sees: false,
      path: [],
      pathIn: 0,
      dying: 0,
    });
    return;
  }
}

export function zombieChest(z, out) {
  return out.copy(z.group.position).addScaledVector(z.pos, 1.3 * z.size);
}

// Called by guns.js when a lead ball hits a zombie. byPlayer: the player fired it (police shots count too, but no coins).
export function hurtZombie(z, damage, byPlayer) {
  if (z.dying) return;
  z.health -= damage;
  z.sees = true;
  if (z.health > 0) return;
  z.dying = 2;
  if (z.boss) questStats.bossKills++;
  else if (byPlayer) questStats[z.mine ? 'mineKills' : 'nightKills']++;
  if (z.boss) {
    dropCoins(z.pos, BOSS.silver, BOSS.gold);
    announce(`${BOSS.name} crashes to the ground! It dropped ${BOSS.gold} gold and ${BOSS.silver} silver.`);
  }
  if (byPlayer && !z.mine) zombieNight.killed++;
  if (byPlayer) {
    if (Math.random() < 0.5) dropCoins(z.pos, 1 + Math.floor(Math.random() * 3), 0);
  }
}

function removeZombie(i) {
  scene.remove(zombies[i].group);
  zombies.splice(i, 1);
}

// ---------- The night ----------

function startNight() {
  zombieNight.active = true;
  zombieNight.killed = 0;
  setDoorsLocked(true);
  if (sleep.active) return; // asleep in your hotel bed: the zombies never find you
  const inside = buildingAt(player.position);
  if (inside) player.teleport(inside.door.outside);
  for (let i = 0; i < START; i++) spawnZombie();
  spawnTimer = SPAWN_EVERY;
  sound('groan', 1);
  announce(`MIDNIGHT! The zombies are rising! Every door in town is locked${inside ? ' and you were pushed out into the street' : ''}. Fight or run until 6 AM!`);
}

function endNight() {
  if (!zombieNight.active) return;
  zombieNight.active = false;
  setDoorsLocked(false);
  for (const z of zombies) if (!z.dying && !z.mine) z.dying = 2;
  if (!sleep.active) announce(`The sun is rising! The zombies crumble to dust. You took down ${zombieNight.killed} zombie${zombieNight.killed === 1 ? '' : 's'}.`);
}

export function initZombies(sceneRef, playerRef) {
  scene = sceneRef;
  player = playerRef;
  Object.assign(hudEl.style, {
    position: 'fixed', zIndex: 1, left: '16px', bottom: '16px', padding: '6px 12px', display: 'none',
    background: 'rgba(25, 40, 20, 0.8)', border: '2px solid #8fd16a', borderRadius: '8px', color: '#e8ffd8',
    fontFamily: "Georgia, 'Times New Roman', serif", fontSize: '15px', pointerEvents: 'none',
  });
  document.body.append(hudEl);
  atHour(23, () => announce('The shops lock their doors at midnight... and that is when the zombies come out. Get somewhere safe or get ready to fight!'));
  atHour(0, startNight);
  atHour(6, endNight);
  atHour(2, () => {
    if (!zombieNight.active || sleep.active) return;
    spawnZombie(true);
    sound('groan', 1);
    announce(`2 AM: the ground shakes... ${BOSS.name}, a GIANT zombie, has risen! It's slow but it hits HARD. Bring lots of lead balls!`);
  });
  if (clock.hour < 6) startNight(); // the game was started in the middle of the night
}

// ---------- Every frame ----------

const _axis = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _basis = new THREE.Matrix4();
const _side = new THREE.Vector3();
const _lie = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const NEAR = Math.cos(6 / RADIUS);

// Street spots only (not the spots inside buildings), so zombies never try to walk through a wall to reach one.
let streetNodes = null;
function nearestStreet(dir) {
  streetNodes ??= nav.nodes.map((n, i) => i).filter((i) => !nav.nodes[i].key.includes(':') || nav.nodes[i].key.endsWith(':outside'));
  let best = streetNodes[0];
  let bestDot = -2;
  for (const i of streetNodes) {
    const d = nav.nodes[i].dir.dot(dir);
    if (d > bestDot) {
      bestDot = d;
      best = i;
    }
  }
  return best;
}

// Walks the zombie toward a direction on the planet, sliding along walls instead of walking through them.
function shuffleToward(z, to, dt) {
  const left = z.pos.angleTo(to);
  if (left < 1e-4) return false;
  const step = Math.min(left, (z.speed * dt) / RADIUS);
  _axis.crossVectors(z.pos, to).normalize();
  z.pos.applyAxisAngle(_axis, step).normalize();
  z.facing.copy(to).addScaledVector(z.pos, -to.dot(z.pos)).normalize();
  const r = RADIUS + z.height;
  const p = _a.copy(z.pos).multiplyScalar(r);
  for (const c of colliders) {
    if (c.off || c.dir.dot(z.pos) < NEAR || r >= c.top - 0.5 || r + 2 < c.bottom) continue;
    _off.subVectors(p, c.pos);
    _off.addScaledVector(z.pos, -_off.dot(z.pos));
    if (!c.box) {
      const d = _off.length();
      const min = c.r + 0.4;
      if (d < min && d > 1e-4) p.addScaledVector(_off, (min - d) / d);
      continue;
    }
    const lx = _off.dot(c.ax);
    const lz = _off.dot(c.az);
    const ox = c.hx + 0.4 - Math.abs(lx);
    const oz = c.hz + 0.4 - Math.abs(lz);
    if (ox <= 0 || oz <= 0) continue;
    if (ox < oz) p.addScaledVector(c.ax, (lx < 0 ? -1 : 1) * ox);
    else p.addScaledVector(c.az, (lz < 0 ? -1 : 1) * oz);
  }
  z.pos.copy(p).normalize();
  // Mine zombies never leave their cave.
  if (z.mine) {
    const r = z.pos.angleTo(z.mine.center) * RADIUS;
    if (r > MINE_RADIUS - 1.5) {
      _axis.crossVectors(z.pos, z.mine.center).normalize();
      z.pos.applyAxisAngle(_axis, (r - (MINE_RADIUS - 1.5)) / RADIUS).normalize();
    }
  }
  z.height += (groundFor(z.pos, z.height) - z.height) * Math.min(1, dt * 10);
  return true;
}

// Mine zombies: chase you while you are down in their mine (or on its ramp), otherwise wander slowly.
function updateMineZombie(z, dt) {
  const m = z.mine;
  const distance = z.group.position.distanceTo(player.position);
  // They only notice you when you come close (or after you shoot them).
  if (mineAt(_b.copy(player.position).normalize()) === m && (distance < MINE_NOTICE || z.health < z.maxHealth)) z.angry = true;
  if (mineAt(_b.copy(player.position).normalize()) !== m) z.angry = false;
  const here = z.angry;
  let moving = false;
  if (here && distance > REACH * 0.8) {
    z.speed = z.baseSpeed;
    moving = shuffleToward(z, _b.copy(player.position).normalize(), dt);
  } else if (!here) {
    z.wanderIn = (z.wanderIn ?? 0) - dt;
    if (z.wanderIn <= 0 || !z.wanderTo) {
      z.wanderIn = 4 + Math.random() * 4;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * (MINE_RADIUS - 3) / RADIUS;
      z.wanderTo = m.center.clone().multiplyScalar(Math.cos(r)).addScaledVector(m.out, Math.cos(a) * Math.sin(r)).addScaledVector(m.side, Math.sin(a) * Math.sin(r)).normalize();
    }
    z.speed = 1.2;
    moving = z.pos.angleTo(z.wanderTo) * RADIUS > 0.5 && shuffleToward(z, z.wanderTo, dt);
  } else {
    z.facing.copy(player.position).normalize().addScaledVector(z.pos, -player.position.clone().normalize().dot(z.pos)).normalize();
  }
  z.hitIn -= dt;
  if (here && distance < REACH && z.hitIn <= 0 && !sleep.active) {
    z.hitIn = HIT_EVERY;
    z.arms.forEach((a) => (a.rotation.x = -2.2));
    hurtPlayer(z.damage, 'zombie');
  }
  z.phase += dt * (moving ? 6 * (z.speed / 3.6) : 0);
  const swing = moving ? Math.sin(z.phase) * 0.5 : 0;
  z.legs[0].rotation.x = swing;
  z.legs[1].rotation.x = -swing;
  z.arms.forEach((a, i) => (a.rotation.x += (-1.4 + (i ? swing : -swing) * 0.2 - a.rotation.x) * Math.min(1, dt * 6)));
}

function updateZombie(z, dt) {
  if (z.mine) return updateMineZombie(z, dt);
  // You're down in a mine: night zombies head for the top of its ramp first, then come down after you.
  const below = undergroundIn(player.position);
  const target = below && mineAt(z.pos) !== below
    ? _b.copy(below.center).multiplyScalar(Math.cos((MINE_ROOF + 12) / RADIUS)).addScaledVector(below.out, Math.sin((MINE_ROOF + 12) / RADIUS)).normalize()
    : _b.copy(player.position).normalize();
  const distance = z.group.position.distanceTo(player.position);
  z.lookIn -= dt;
  if (z.lookIn <= 0) {
    z.lookIn = 0.3 + Math.random() * 0.2;
    z.sees = distance < SEE_RANGE && clearLine(zombieChest(z, new THREE.Vector3()), player.position.clone().addScaledVector(target, 1.3));
  }
  let moving = false;
  const reach = REACH * (z.boss ? 1.8 : 1);
  // A barricade right in front of a zombie: smash it instead of walking.
  const wall = barricades.find((b) => b.group.position.distanceTo(z.group.position) < 1.7 * z.size);
  if (wall && distance > reach) {
    z.facing.copy(wall.dir).addScaledVector(z.pos, -wall.dir.dot(z.pos)).normalize();
    z.hitIn -= dt;
    if (z.hitIn <= 0) {
      z.hitIn = HIT_EVERY;
      z.arms.forEach((a) => (a.rotation.x = -2.2));
      smashBarricade(wall, BARRICADE_HIT * (z.boss ? 3 : 1));
    }
    z.legs[0].rotation.x = 0;
    z.legs[1].rotation.x = 0;
    return;
  }
  if (distance > reach * 0.8) {
    // Far from the streets, or can see you: go straight for you. Otherwise follow the streets.
    const offStreet = nav.nodes[nearestStreet(z.pos)].dir.angleTo(z.pos) * RADIUS > 10;
    // Stuck against something for a while? Walk the streets instead of going straight.
    z.stuckCheck = (z.stuckCheck ?? 1) - dt;
    if (z.stuckCheck <= 0) {
      z.stuckCheck = 1;
      z.stuck = z.lastSpot && z.lastSpot.angleTo(z.pos) * RADIUS < z.speed * 0.25 ? 3 : Math.max(0, (z.stuck ?? 0) - 1);
      z.lastSpot = z.pos.clone();
    }
    if ((z.sees || offStreet) && !z.stuck) {
      z.path = [];
      moving = shuffleToward(z, target, dt);
    } else {
      z.pathIn -= dt;
      if (z.pathIn <= 0 || !z.path.length) {
        z.pathIn = 2;
        z.path = findPath(nearestStreet(z.pos), nearestStreet(target));
      }
      const next = z.path[0] !== undefined ? nav.nodes[z.path[0]].dir : target;
      if (z.path.length && z.pos.angleTo(next) * RADIUS < 0.6) z.path.shift();
      moving = shuffleToward(z, next, dt);
    }
  } else {
    z.facing.copy(target).addScaledVector(z.pos, -target.dot(z.pos)).normalize();
  }
  // Zombies shove each other aside instead of standing inside one another.
  for (const other of zombies) {
    if (other === z || other.dying || other.rise > 0) continue;
    const gap = z.pos.angleTo(other.pos) * RADIUS;
    const room = (z.size + other.size) / 2;
    if (gap > 0.01 && gap < room) {
      _axis.crossVectors(other.pos, z.pos).normalize();
      z.pos.applyAxisAngle(_axis, ((room - gap) * 0.5) / RADIUS).normalize();
    }
  }
  z.hitIn -= dt;
  if (distance < reach && z.hitIn <= 0 && !sleep.active) {
    z.hitIn = HIT_EVERY * (z.boss ? 1.5 : 1);
    z.arms.forEach((a) => (a.rotation.x = -2.2));
    hurtPlayer(z.damage, 'zombie');
  }
  z.phase += dt * (moving ? 6 * (z.speed / 3.6) : 0);
  const swing = moving ? Math.sin(z.phase) * 0.5 : 0;
  z.legs[0].rotation.x = swing;
  z.legs[1].rotation.x = -swing;
  z.arms.forEach((a, i) => (a.rotation.x += (-1.4 + (i ? swing : -swing) * 0.2 - a.rotation.x) * Math.min(1, dt * 6)));
}

function placeZombie(z) {
  const up = z.pos;
  if (z.facing.lengthSq() < 0.5) z.facing.set(1, 0, 0);
  z.facing.addScaledVector(up, -z.facing.dot(up)).normalize();
  _side.crossVectors(up, z.facing);
  _basis.makeBasis(_side, up, z.facing);
  z.group.quaternion.setFromRotationMatrix(_basis);
  let sink = 0;
  if (z.rise > 0) sink = -2.4 * (z.rise / 1.5);
  if (z.dying) {
    const t = 1 - z.dying / 2; // 0 -> 1 while dying
    z.group.quaternion.slerp(z.group.quaternion.clone().multiply(_lie), Math.min(1, t * 3));
    sink = t > 0.5 ? -(t - 0.5) * 2 : 0.3 * Math.min(1, t * 3);
  }
  z.group.position.copy(up).multiplyScalar(RADIUS + z.height + sink);
}

// Police officers who aren't busy chasing the player shoot zombies near them.
function policeHelp(dt) {
  for (const officer of npcs) {
    if (officer.kind !== 'police' || officer.dead || officer.chasing || !officer.group.visible) continue;
    officer.zombieShotIn = (officer.zombieShotIn ?? Math.random() * 2) - dt;
    if (officer.zombieShotIn > 0) continue;
    officer.zombieShotIn = 3 + Math.random() * 1.5;
    const eye = officer.group.position.clone().addScaledVector(officer.pos, 1.3);
    const target = zombies.find((z) => !z.dying && z.rise <= 0 && z.group.position.distanceTo(officer.group.position) < POLICE_RANGE && clearLine(eye, zombieChest(z, new THREE.Vector3())));
    if (!target) continue;
    const at = zombieChest(target, new THREE.Vector3());
    officer.facing.copy(at).normalize().addScaledVector(officer.pos, -at.clone().normalize().dot(officer.pos)).normalize();
    policeShot(eye.addScaledVector(officer.facing, 0.6), at, POLICE_DAMAGE, 0.03, true);
  }
}

let shownHud = '';
export function updateZombies(dt) {
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];
    if (z.dying) {
      z.dying -= dt;
      placeZombie(z);
      if (z.dying <= 0) removeZombie(i);
      continue;
    }
    if (z.rise > 0) z.rise -= dt;
    else updateZombie(z, dt);
    placeZombie(z);
  }
  if (zombieNight.active && !sleep.active) {
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnTimer = SPAWN_EVERY;
      if (zombies.filter((z) => !z.dying && !z.mine).length < MAX) spawnZombie();
    }
    policeHelp(dt);
  }
  groanTimer -= dt;
  const near = zombies.find((z) => !z.dying && z.rise <= 0 && z.group.position.distanceTo(player.position) < 18);
  if (near && groanTimer <= 0 && !sleep.active) {
    groanTimer = 2 + Math.random() * 3;
    sound('groan', 1 - near.group.position.distanceTo(player.position) / 20);
  }
  const alive = zombies.filter((z) => !z.dying && !z.mine).length;
  const boss = zombies.find((z) => z.boss && !z.dying);
  const bossText = boss ? ` · ${BOSS.name}: ${Math.ceil((100 * boss.health) / boss.maxHealth)}%` : '';
  const text = zombieNight.active ? `🧟 Zombie night until 6 AM · ${alive} zombie${alive === 1 ? '' : 's'} · you took down ${zombieNight.killed}${bossText}` : '';
  if (text !== shownHud) {
    shownHud = text;
    hudEl.textContent = text;
    hudEl.style.display = text ? 'block' : 'none';
  }
}
