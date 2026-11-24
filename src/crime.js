import * as THREE from 'three';
import { RADIUS } from './geo.js';
import { npcs, headTo, releaseNPC, fillPurse, nearestNode, faceTowards, ALIEN_HEALTH, snapToPlan } from './npcs.js';
import { nav, findPath } from './navigation.js';
import { wallet } from './money.js';
import { announce } from './economy.js';
import { arsenal, hitsSomething, policeShot, sound } from './guns.js';
import { vaultDoors, buildingServices } from './town.js';
import { clock, atHour } from './clock.js';

// Crime and the town police.
// - Aliens carry coins. Point a gun at one for a moment and they hand their coins over.
//   Shopkeepers at their counter also give coins from the till. Bank tellers open the vaults!
// - Lead balls hurt aliens. Hurt aliens run home; if they lose all their health they die and drop their coins.
//   Dead aliens come back the next morning at 6 AM (police officers come back after 90 seconds).
// - Breaking a rule makes you WANTED (1 to 3 stars). Police officers chase you and shoot at you.
//   If no officer sees you for a while, they give up searching.
// - Small robberies (robbing a citizen or a shopkeeper) are only reported if a police officer is close by,
//   or sometimes later, when the victim runs off and tells the police.
// - If your health reaches 0 you wake up in the hospital and lose all the coins you had on you.
//   Coins in the bank are safe.

export const crime = {
  wanted: 0, // 0 = not wanted, up to 3 stars
  searchLeft: 0, // seconds until the police give up (only counts down while no officer can see you)
  seen: false, // can an officer see you right now?
  prompt: '', // shown at the bottom of the screen while you aim at an alien
};

const STARS = { threaten: 1, hurt: 2, kill: 3, police: 3, bank: 3 };
const CHASERS = [0, 4, 7, 12]; // how many officers chase you at each star level
const SEE_RANGE = 40;
const SHOOT_RANGE = 28;
const POLICE_DAMAGE = 8;
const ROB_TIME = 1; // seconds you must keep a gun pointed at an alien
const POLICE_AIM_TIME = 2.5; // pointing a gun at an officer this long counts as threatening them
const ROB_RANGE = 14;
const VAULT_GOLD = [4, 7, 12]; // small, medium, large vault
const WITNESS_RANGE = 30; // a police officer this close notices a small robbery right away
const TELL_CHANCE = 0.35; // otherwise, the chance the victim tells the police later
const TELL_DELAY = 20; // seconds until the victim reaches the police
const searchTime = () => 25 + 15 * crime.wanted;

let scene = null;
let player = null;
let camera = null;
const hudEl = document.createElement('div');
const lastSeen = new THREE.Vector3();
const drops = [];
const tattles = []; // victims on their way to tell the police: { npc, at }
const looted = new Set(); // vaults emptied today
let aimAt = null;
let aimTime = 0;
let sightTimer = 0;
let aimClear = false;

const roundCoins = (silver, gold = 0) => [gold ? `${gold} gold` : '', silver ? `${silver} silver` : ''].filter(Boolean).join(' and ');
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const chest = (npc, out) => out.copy(npc.group.position).addScaledVector(npc.pos, 1.2);
const playerChest = (out) => out.copy(player.position).addScaledVector(_up.copy(player.position).normalize(), 1.3);

// ---------- Setting up ----------

export function initCrime(sceneRef, playerRef, cameraRef) {
  scene = sceneRef;
  player = playerRef;
  camera = cameraRef;
  hudEl.id = 'wanted';
  Object.assign(hudEl.style, {
    position: 'fixed', zIndex: 1, top: '104px', right: '16px', padding: '4px 12px', display: 'none',
    background: 'rgba(90, 10, 10, 0.75)', border: '2px solid #ff6b6b', borderRadius: '8px', color: '#fff',
    fontFamily: "Georgia, 'Times New Roman', serif", fontSize: '16px', pointerEvents: 'none', textAlign: 'right',
  });
  document.body.append(hudEl);

  // Every morning: pockets are refilled, the dead come back, the vaults are locked again.
  atHour(6, () => {
    for (const npc of npcs) {
      if (npc.dead && npc.kind !== 'police') revive(npc, npc.home);
      else fillPurse(npc);
      npc.robbedDay = 0;
    }
    const teller = npcs.find((n) => n.workplace === 'BANK');
    vaultDoors.forEach((v) => v.close(teller));
    looted.clear();
  });
}

// ---------- Breaking rules ----------

function report(kind, text) {
  const was = crime.wanted;
  crime.wanted = Math.max(crime.wanted, STARS[kind]);
  crime.searchLeft = searchTime();
  lastSeen.copy(player.position).normalize();
  announce(was === 0 ? `${text} The police are after you!` : text);
}

// A small robbery: the police only find out if an officer is nearby, or sometimes later when the victim tells them.
function smallCrime(npc, text) {
  if (crime.wanted > 0) {
    announce(text);
    return;
  }
  const officerNear = npcs.some((n) => n.kind === 'police' && !n.dead && n.group.visible && n.group.position.distanceTo(player.position) < WITNESS_RANGE);
  if (officerNear) {
    report('threaten', `${text} A police officer saw you!`);
    return;
  }
  if (Math.random() < TELL_CHANCE) tattles.push({ npc, at: performance.now() + TELL_DELAY * 1000 });
  announce(`${text} No police saw it... this time.`);
}

function updateTattles() {
  for (let i = tattles.length - 1; i >= 0; i--) {
    const t = tattles[i];
    if (performance.now() < t.at) continue;
    tattles.splice(i, 1);
    if (t.npc.dead || crime.wanted > 0) continue;
    report('threaten', `${t.npc.name} ran to the police and told them you robbed them!`);
  }
}

// An alien runs home, scared, for a little while (police don't run, they fight back).
function scare(npc, seconds = 25) {
  if (npc.kind === 'police' || npc.dead) return;
  npc.controlled = true;
  npc.directTo = null;
  npc.talking = false;
  npc.speed = 7;
  npc.scaredUntil = performance.now() + seconds * 1000;
  headTo(npc, npc.home);
}

function scareNearby(spot, range = 15) {
  for (const npc of npcs) if (!npc.dead && npc.group.visible && npc.group.position.distanceTo(spot) < range) scare(npc, 15);
}

// Called by guns.js when a lead ball hits an alien.
export function hurtAlien(npc, damage) {
  if (npc.dead) return;
  npc.health -= damage;
  const spot = npc.group.position.clone();
  if (npc.health <= 0) {
    kill(npc);
    scareNearby(spot);
    report(npc.kind === 'police' ? 'police' : 'kill', `${npc.name} was killed!`);
    return;
  }
  if (npc.kind === 'police') {
    report('police', `You shot ${npc.name}! Shooting at the police is a big crime.`);
    return;
  }
  const lines = ['Ouch!', 'Aaah! Help!', 'Stop it!', 'Police! Police!'];
  report('hurt', `${npc.name} is hurt! "${lines[Math.floor(Math.random() * lines.length)]}"`);
  scare(npc);
  scareNearby(spot);
}

function kill(npc) {
  npc.dead = true;
  npc.health = 0;
  npc.controlled = false;
  npc.directTo = null;
  npc.path = [];
  npc.talking = false;
  npc.state = 'dead';
  // Their coins fall on the ground (shopkeepers at work also had the day's takings on them).
  const silver = npc.purse;
  const gold = npc.kind === 'worker' && npc.stop?.kind === 'work' ? randInt(0, 1) : 0;
  npc.purse = 0;
  if (silver || gold) dropCoins(npc.pos, silver, gold);
  npc.hideAt = performance.now() + 45000; // the body disappears after 45 seconds
  if (npc.kind === 'police') npc.reviveAt = performance.now() + 90000;
}

function revive(npc, place) {
  const node = nav.key(place) ?? nearestNode(npc.pos);
  npc.dead = false;
  npc.health = ALIEN_HEALTH[npc.kind];
  npc.hideAt = 0;
  npc.reviveAt = 0;
  fillPurse(npc);
  npc.pos.copy(nav.nodes[node].dir);
  npc.height = nav.nodes[node].height;
  npc.group.visible = true;
  releaseNPC(npc);
  npc.node = node;
}

// ---------- Robbing (pointing a gun at an alien) ----------

const _ray = new THREE.Vector3();
const _to = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _up = new THREE.Vector3();

// The alien under the crosshair, if one is close enough.
function aimedAlien() {
  camera.getWorldDirection(_ray);
  let best = null;
  let bestAlong = Infinity;
  for (const npc of npcs) {
    if (npc.dead || !npc.group.visible) continue;
    if (npc.group.position.distanceTo(player.position) > ROB_RANGE) continue;
    chest(npc, _to).sub(camera.position);
    const along = _to.dot(_ray);
    if (along <= 0) continue;
    const off = _to.addScaledVector(_ray, -along).length();
    if (off < 1 && along < bestAlong) {
      best = npc;
      bestAlong = along;
    }
  }
  return best;
}

// True if nothing (walls, the ground) is in the way between two points.
export function clearLine(a, b) {
  const length = a.distanceTo(b);
  const step = _b.subVectors(b, a).normalize();
  const p = _a.copy(a);
  for (let d = 0.8; d < length - 0.8; d += 1) {
    p.copy(a).addScaledVector(step, d);
    if (hitsSomething(p)) return false;
  }
  return true;
}

function rob(npc) {
  npc.robbedDay = npc.robbedDay || 0;
  if (npc.kind === 'police') {
    faceTowards(npc, player.position);
    report('threaten', `${npc.name}: "That's it, you're coming with me!" Threatening the police is a crime!`);
    return;
  }
  faceTowards(npc, player.position);
  const working = npc.kind === 'worker' && npc.state === 'working';
  if (npc.robbedDay === clock.day) {
    smallCrime(npc, `${npc.name}: "I already gave you everything! Leave me alone!"`);
    scare(npc);
    return;
  }
  npc.robbedDay = clock.day;
  if (working && npc.workplace === 'BANK') {
    const gold = randInt(6, 12);
    wallet.gold += gold;
    vaultDoors.forEach((v) => v.open(npc));
    sound('ding');
    report('bank', `BANK ROBBERY! ${npc.name} hands you ${gold} gold and opens the vaults! Grab the gold inside (press E) and run!`);
    scare(npc, 40);
    return;
  }
  const silver = npc.purse;
  const gold = working ? randInt(1, 3) : 0;
  npc.purse = 0;
  wallet.silver += silver;
  wallet.gold += gold;
  sound('ding');
  const lines = ['Please don\'t shoot!', 'Take it! Take it all!', 'Okay, okay! Here!', 'Don\'t hurt me!'];
  const what = roundCoins(silver, gold) || 'nothing (their pockets are empty)';
  smallCrime(npc, `${npc.name}: "${lines[Math.floor(Math.random() * lines.length)]}" You got ${what}${working ? ' from the till' : ''}.`);
  scare(npc);
}

function updateRobbing(dt) {
  crime.prompt = '';
  const npc = arsenal.equipped ? aimedAlien() : null;
  if (npc !== aimAt) {
    aimAt = npc;
    aimTime = 0;
    sightTimer = 0;
  }
  if (!npc) return;
  sightTimer -= dt;
  if (sightTimer <= 0) {
    sightTimer = 0.25;
    aimClear = clearLine(playerChest(_a).clone(), chest(npc, _b).clone());
  }
  if (!aimClear) return;
  aimTime += dt;
  if (aimTime < 0) return; // just robbed: wait a moment
  if (npc.robbedDay === clock.day && npc.kind !== 'police') {
    crime.prompt = `${npc.name} already gave you everything today`;
    aimTime = 0;
    return;
  }
  const needed = npc.kind === 'police' ? POLICE_AIM_TIME : ROB_TIME;
  const left = Math.max(0, needed - aimTime);
  crime.prompt = npc.kind === 'police'
    ? `${npc.name}: "Lower that weapon!" (${left.toFixed(1)}s)`
    : `Aiming at ${npc.name}... "Hands up! Give me your coins!" ${left > 0 ? `(${left.toFixed(1)}s)` : ''}`;
  if (aimTime >= needed) {
    rob(npc);
    aimTime = -4; // wait a few seconds before the same alien can be threatened again
  }
}

// ---------- Coins on the ground ----------

const coinGold = new THREE.MeshStandardMaterial({ color: '#e8c25a', metalness: 0.6, roughness: 0.35, emissive: '#5a4510' });
const coinSilver = new THREE.MeshStandardMaterial({ color: '#d0d5dc', metalness: 0.6, roughness: 0.35, emissive: '#30343a' });

export function dropCoins(dir, silver, gold) {
  const group = new THREE.Group();
  const coin = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 12);
  const n = Math.min(6, 1 + Math.floor((silver + gold * 10) / 4));
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(coin, gold && i % 2 === 0 ? coinGold : coinSilver);
    m.position.set((Math.random() - 0.5) * 0.4, 0.04 + i * 0.07, (Math.random() - 0.5) * 0.4);
    group.add(m);
  }
  const up = dir.clone().normalize();
  group.position.copy(up).multiplyScalar(RADIUS + nav.nodes[nearestNode(up)].height + 0.05);
  group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  scene.add(group);
  drops.push({ group, silver, gold, until: performance.now() + 180000 });
}

function updateDrops() {
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i];
    d.group.rotateY(0.03);
    const near = d.group.position.distanceTo(player.position) < 1.8;
    if (near) {
      wallet.silver += d.silver;
      wallet.gold += d.gold;
      sound('ding');
      announce(`You picked up ${roundCoins(d.silver, d.gold)}.`);
    }
    if (near || performance.now() > d.until) {
      scene.remove(d.group);
      drops.splice(i, 1);
    }
  }
}

// ---------- Bank vaults ----------

function vaultNear(position) {
  return vaultDoors.findIndex((v, i) => v.isOpen && !looted.has(i) && v.position.distanceTo(position) < 6);
}

// Press E: grab gold from an open vault. Returns true if something happened.
export function crimeAction(position) {
  const i = vaultNear(position);
  if (i < 0) return false;
  looted.add(i);
  wallet.gold += VAULT_GOLD[i];
  sound('ding');
  report('bank', `You grabbed ${VAULT_GOLD[i]} gold from the ${vaultDoors[i].name.toLowerCase()}!`);
  return true;
}

export function crimePrompt(position) {
  if (crime.prompt) return crime.prompt;
  const i = vaultNear(position);
  return i >= 0 ? `<b>E</b> Grab the gold in the ${vaultDoors[i].name.toLowerCase()}` : '';
}

// ---------- The police ----------

function chasers() {
  const officers = npcs.filter((n) => n.kind === 'police' && !n.dead);
  officers.sort((a, b) => a.pos.angleTo(lastSeen) - b.pos.angleTo(lastSeen));
  return new Set(officers.slice(0, CHASERS[crime.wanted]));
}

function stopChasing(npc) {
  if (npc.chasing) releaseNPC(npc);
  npc.chasing = false;
}

const _eye = new THREE.Vector3();
const _target = new THREE.Vector3();

function updateOfficer(npc, dt) {
  if (!npc.chasing) {
    npc.chasing = true;
    npc.controlled = true;
    npc.talking = false;
    npc.speed = 6.5;
    npc.path = [];
    npc.goal = -1;
    npc.shootIn = 0.8;
  }
  const distance = npc.group.position.distanceTo(player.position);
  npc.lookTimer = (npc.lookTimer ?? 0) - dt;
  if (npc.lookTimer <= 0) {
    npc.lookTimer = 0.25 + Math.random() * 0.1;
    npc.sees = distance < SEE_RANGE && clearLine(chest(npc, _eye).clone(), playerChest(_target).clone());
  }
  if (npc.sees) {
    crime.seen = true;
    faceTowards(npc, player.position);
    if (distance > 9) npc.directTo = _target.copy(player.position).normalize().clone();
    else npc.directTo = npc.pos.clone(); // close enough: stand still and shoot
    npc.path = [];
    npc.goal = -1;
    npc.shootIn -= dt;
    if (npc.shootIn <= 0 && distance < SHOOT_RANGE) {
      npc.shootIn = 1.6 + Math.random() * 0.9;
      const from = chest(npc, _eye).addScaledVector(npc.facing, 0.6).clone();
      policeShot(from, playerChest(_target), POLICE_DAMAGE, 0.015 + distance * 0.0012);
    }
    return;
  }
  // Can't see you: run along the streets to where you were last seen, then search around there.
  npc.shootIn = Math.max(npc.shootIn, 0.6);
  npc.directTo = null;
  if (!npc.path.length) {
    const goal = nearestNode(lastSeen);
    let next = goal;
    if (npc.goal === goal) {
      // Already searched there: try a nearby spot.
      const links = nav.nodes[goal].links;
      next = links.length ? links[Math.floor(Math.random() * links.length)] : goal;
    }
    npc.node = nearestNode(npc.pos);
    npc.segment = null;
    npc.path = findPath(npc.node, next);
    npc.goal = goal;
  }
}

function updatePolice(dt) {
  crime.seen = false;
  const team = crime.wanted > 0 ? chasers() : new Set();
  for (const npc of npcs) {
    if (npc.kind !== 'police') continue;
    if (npc.dead) {
      stopChasing(npc);
      continue;
    }
    if (team.has(npc)) updateOfficer(npc, dt);
    else stopChasing(npc);
  }
  if (crime.wanted === 0) return;
  if (crime.seen) {
    crime.searchLeft = searchTime();
    lastSeen.copy(player.position).normalize();
  } else {
    crime.searchLeft -= dt;
    if (crime.searchLeft <= 0) {
      clearWanted();
      announce('The police gave up searching for you. Phew!');
    }
  }
}

function clearWanted() {
  crime.wanted = 0;
  crime.searchLeft = 0;
  for (const npc of npcs) if (npc.kind === 'police') stopChasing(npc);
}

// ---------- Getting shot ----------

// Called by guns.js when a police lead ball hits the player.
export function playerShot(damage) {
  hurtPlayer(damage, 'police');
}

// Anything that hurts the player (police lead balls, zombies...).
export function hurtPlayer(damage, cause) {
  if (player.health <= 0) return;
  player.health = Math.max(0, player.health - damage);
  if (player.health > 0) return;
  // Knocked out during the night: you sleep through the rest of it in the hospital.
  const night = clock.hour < 6;
  if (night) {
    clock.advance(7 * 60 - clock.minutes);
    snapToPlan();
  }
  // Knocked out: wake up in the hospital and lose every coin you had on you (coins in the bank are safe).
  const takenGold = wallet.gold;
  const takenSilver = wallet.silver;
  wallet.gold = 0;
  wallet.silver = 0;
  const hospital = buildingServices.find((b) => b.name === 'HOSPITAL');
  if (hospital) player.teleport(hospital.door.inside);
  player.health = player.maxHealth;
  clearWanted();
  const taken = roundCoins(takenSilver, takenGold);
  tattles.length = 0;
  const how = cause === 'zombie' ? 'A zombie knocked you out! Someone dragged you to the hospital.'
    : cause === 'hunger' ? 'You fainted from hunger! The doctors fed you some soup.' : 'You were knocked out!';
  player.hunger = Math.max(player.hunger, 50);
  announce(`${how} You wake up in the hospital${night ? ' the next morning' : ''}.${taken ? ` You lost the ${taken} you had on you. Coins in the bank are safe.` : ''}`);
}

// ---------- Every frame ----------

let shownHud = '';
export function updateCrime(dt, uiOpen) {
  if (!uiOpen) updateRobbing(dt);
  else crime.prompt = '';
  updatePolice(dt);
  updateDrops();
  updateTattles();
  const now = performance.now();
  for (const npc of npcs) {
    if (npc.dead) {
      if (npc.hideAt && now > npc.hideAt) {
        npc.group.visible = false;
        npc.hideAt = 0;
      }
      if (npc.reviveAt && now > npc.reviveAt) revive(npc, npc.area[Math.floor(Math.random() * npc.area.length)]);
    } else if (npc.scaredUntil && now > npc.scaredUntil) {
      npc.scaredUntil = 0;
      releaseNPC(npc);
    }
  }
  const text = crime.wanted
    ? `WANTED ${'★'.repeat(crime.wanted)}${'☆'.repeat(3 - crime.wanted)}<br><small>${crime.seen ? 'The police can see you!' : `Hide! They give up in ${Math.ceil(crime.searchLeft)}s`}</small>`
    : '';
  if (text !== shownHud) {
    shownHud = text;
    hudEl.innerHTML = text;
    hudEl.style.display = text ? 'block' : 'none';
  }
}
