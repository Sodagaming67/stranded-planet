import * as THREE from 'three';
import { RADIUS, SHIP_DIR, addCollider, mesh, box, mat, tangentBasis, towards } from './geo.js';
import { heightAt, MINES, MINE_ROOF, mineAt } from './world.js';
import { TOWN_DIR, TOWN_EDGE, townLamps } from './town.js';
import { makeAlienLook } from './npcs.js';
import { inventory, resources, announce } from './economy.js';
import { wallet } from './money.js';
import { sound } from './guns.js';

// Quest givers: 4 strangers who camp out in the wild land, outside the town.
// Each one has 2 quests in a row that pay LOTS of gold. A glowing ❗ floats over them while they have work for you.
// Talk to them with E. Your quests are listed in the box at the bottom left.

// Zombie kills that count for quests (zombies.js adds to these).
export const questStats = { mineKills: 0, nightKills: 0, bossKills: 0, chests: 0 };

const QUESTS = {
  gil: [
    { kind: 'crystals', amount: 25, gold: 15, ask: 'I came out here to get rich on crystals, but those mines are full of zombies! Bring me 25 crystals and I\'ll pay you 15 gold.', task: 'Bring Gil 25 crystals' },
    { kind: 'crystals', amount: 40, gold: 25, ask: 'You\'re braver than me! I have a big order to fill. Bring me 40 more crystals for 25 gold.', task: 'Bring Gil 40 crystals' },
  ],
  nyx: [
    { kind: 'mineKills', amount: 6, gold: 15, ask: 'I hunt the zombies in these mines. There are too many for me alone. Take down 6 mine zombies and I\'ll pay you 15 gold.', task: 'Take down 6 mine zombies' },
    { kind: 'mineKills', amount: 12, gold: 30, ask: 'Great shooting! They keep crawling out of the ground though. Take down 12 more mine zombies for 30 gold.', task: 'Take down 12 mine zombies' },
  ],
  moss: [
    { kind: 'food', items: ['Moonberry pie', 'Roast ham', 'Whole cheese wheel'], gold: 12, ask: 'I\'ve lived out here for 40 years and I am SO hungry. Bring me a Moonberry pie, a Roast ham and a Whole cheese wheel from town. 12 gold!', task: 'Bring Moss a Moonberry pie, Roast ham and Whole cheese wheel' },
    { kind: 'bossKills', amount: 1, gold: 40, ask: 'Every night at 2 AM a GIANT zombie called Big Rotten crawls out of the ground. It stomped on my garden! Defeat it and I\'ll give you 40 gold.', task: 'Defeat Big Rotten (2 AM on zombie night)' },
  ],
  zara: [
    { kind: 'chests', amount: 3, gold: 25, ask: 'Ahoy! I buried 3 treasure chests out here years ago and forgot where. Look for the golden glow, they\'re out in the wild land. Find all 3 and I\'ll give you 25 gold, and you keep what\'s inside!', task: 'Find 3 treasure chests (look for a golden glow)' },
    { kind: 'nightKills', amount: 10, gold: 25, ask: 'You\'re a real adventurer! Here\'s a tough one: take down 10 zombies on zombie night (after midnight). 25 gold!', task: 'Take down 10 zombies on zombie night' },
  ],
};

const GIVERS = [
  { id: 'gil', name: 'Prospector Gil', role: 'Prospector', seed: 11, mine: 0, hello: 'Howdy, stranger!' },
  { id: 'nyx', name: 'Ranger Nyx', role: 'Ranger', seed: 22, mine: 1, hello: 'Shh! Zombies down there. Oh, it\'s you.' },
  { id: 'moss', name: 'Old Moss', role: 'Hermit', seed: 33, mine: 2, hello: 'A visitor! Nobody visits old Moss.' },
  { id: 'zara', name: 'Captain Zara', role: 'Treasure hunter', seed: 44, mine: null, hello: 'Ahoy there, space traveler!' },
];

// Saved progress: which quest each giver is on, and the one you are doing (with where its counter started).
export const questState = { step: { gil: 0, nyx: 0, moss: 0, zara: 0 }, active: {}, chests: [] };

let scene = null;
let player = null;
const chestMeshes = [];
const trackerEl = document.createElement('div');

const wood = mat('#7a4e2d');
const canvas = mat('#d8c9a3');
const goldTrim = mat('#e8c25a', { emissive: '#5a4510', metalness: 0.5 });
const fire = mat('#ffb347', { emissive: '#ff6b00', emissiveIntensity: 2.5 });
const mark = new THREE.MeshBasicMaterial({ color: '#ffd23f' });
const glow = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.25, depthWrite: false });

function along(dir, toward, side, distance) {
  return dir.clone().multiplyScalar(Math.cos(distance / RADIUS)).addScaledVector(toward.clone().normalize(), Math.sin(distance / RADIUS) * side).normalize();
}

function placeOnGround(obj, dir, facing) {
  const up = dir.clone().normalize();
  const forward = facing.clone().addScaledVector(up, -facing.dot(up)).normalize();
  obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, forward), up, forward));
  obj.position.copy(up).multiplyScalar(RADIUS + heightAt(up));
  obj.updateMatrixWorld(true);
  scene.add(obj);
  return obj;
}

// A tent and a campfire next to where a giver stands.
function buildCamp(dir, facing) {
  const [t1] = tangentBasis(dir);
  const tentDir = along(dir, t1, 1, 3.2);
  const tent = new THREE.Group();
  const cone = mesh(new THREE.ConeGeometry(1.6, 2, 4), canvas, 0, 1, 0);
  cone.rotation.y = Math.PI / 4;
  tent.add(cone, mesh(box(0.5, 1, 0.05), mat('#3b2a1d'), 0, 0.5, 1.1));
  placeOnGround(tent, tentDir, towards(tentDir, dir));
  addCollider(tent.position.clone(), 1.2, 2);
  const fireDir = along(dir, t1, -1, 2);
  const campfire = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const log = mesh(box(0.15, 0.15, 1), wood, 0, 0.1, 0);
    log.rotation.y = (i * Math.PI) / 4;
    campfire.add(log);
  }
  campfire.add(mesh(new THREE.ConeGeometry(0.3, 0.7, 5), fire, 0, 0.45, 0));
  placeOnGround(campfire, fireDir, facing);
  addCollider(campfire.position.clone(), 0.5, 0.6);
  townLamps.push({ position: campfire.localToWorld(new THREE.Vector3(0, 1, 0)), indoor: false });
}

function buildChest() {
  const g = new THREE.Group();
  g.add(mesh(box(1, 0.6, 0.7), wood, 0, 0.3, 0), mesh(box(1.04, 0.25, 0.74), wood, 0, 0.72, 0));
  g.add(mesh(box(1.06, 0.1, 0.1), goldTrim, 0, 0.6, 0.33), mesh(box(0.18, 0.22, 0.06), goldTrim, 0, 0.5, 0.37));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 14, 10, 1, true), glow);
  beam.position.y = 7;
  g.add(beam);
  return g;
}

// 3 chests in the wild land, away from the town, the ship, the mines and each other.
function hideChests() {
  const spots = [];
  for (let tries = 0; spots.length < 3 && tries < 2000; tries++) {
    const dir = new THREE.Vector3().randomDirection();
    if (dir.angleTo(TOWN_DIR) * RADIUS < TOWN_EDGE + 6 || dir.angleTo(SHIP_DIR) * RADIUS < 20 || mineAt(dir, 4)) continue;
    if (spots.some((s) => s.angleTo(dir) * RADIUS < 30)) continue;
    spots.push(dir);
  }
  questState.chests = spots.map((d) => ({ dir: d.toArray(), opened: false }));
  showChests();
}

function showChests() {
  chestMeshes.forEach((c) => scene.remove(c));
  chestMeshes.length = 0;
  for (const c of questState.chests) {
    if (c.opened) continue;
    const dir = new THREE.Vector3().fromArray(c.dir);
    const chest = placeOnGround(buildChest(), dir, tangentBasis(dir)[0]);
    chest.userData.save = c;
    chestMeshes.push(chest);
  }
}

export function initQuests(sceneRef, playerRef) {
  scene = sceneRef;
  player = playerRef;
  for (const g of GIVERS) {
    let dir;
    if (g.mine !== null && MINES[g.mine]) {
      const m = MINES[g.mine];
      dir = along(m.center, m.out, 1, MINE_ROOF + 13);
      dir = along(dir, m.side, 1, 4.5);
    } else {
      const toTown = towards(SHIP_DIR, TOWN_DIR);
      dir = along(SHIP_DIR, new THREE.Vector3().crossVectors(SHIP_DIR, toTown), 1, 12);
    }
    g.dir = dir;
    const look = makeAlienLook(g.seed, g.role);
    placeOnGround(look.group, dir, towards(dir, SHIP_DIR));
    addCollider(look.group.position.clone(), 0.5, 2.4);
    const sign = new THREE.Group();
    sign.add(mesh(box(0.22, 0.7, 0.22), mark, 0, 0.45, 0), mesh(box(0.22, 0.22, 0.22), mark, 0, -0.1, 0));
    sign.position.y = 3.4;
    look.group.add(sign);
    g.sign = sign;
    g.body = look.group;
    buildCamp(dir, towards(dir, SHIP_DIR));
  }
  Object.assign(trackerEl.style, {
    position: 'fixed', zIndex: 1, left: '16px', bottom: '60px', width: '290px', display: 'none', padding: '8px 12px',
    background: 'rgba(20, 14, 8, 0.7)', border: '2px solid rgba(255, 210, 63, 0.8)', borderRadius: '10px', color: '#f6ecd6',
    fontFamily: 'Georgia, serif', fontSize: '14px', pointerEvents: 'none',
  });
  document.body.append(trackerEl);
}

// After loading a saved game.
export function loadQuests(saved) {
  if (!saved) return;
  Object.assign(questState.step, saved.step ?? {});
  questState.active = saved.active ?? {};
  questState.chests = saved.chests ?? [];
  Object.assign(questStats, saved.stats ?? {});
  showChests();
}

export function questSave() {
  return { step: questState.step, active: questState.active, chests: questState.chests, stats: questStats };
}

const quest = (g) => QUESTS[g.id][questState.step[g.id]];

// How far along a quest is: { have, need }.
function progress(g) {
  const q = quest(g);
  if (q.kind === 'crystals') return { have: Math.min(resources.crystals, q.amount), need: q.amount };
  if (q.kind === 'food') return { have: q.items.filter((name) => inventory.some((i) => i.name === name)).length, need: q.items.length };
  return { have: Math.min(q.amount, questStats[q.kind] - questState.active[g.id]), need: q.amount };
}

function accept(g) {
  const q = quest(g);
  questState.active[g.id] = questStats[q.kind] ?? 0;
  if (q.kind === 'chests') hideChests();
  sound('ding');
  return `Thank you! ${q.task}, then come back to me. (It's in the quest box at the bottom left.)`;
}

function handIn(g) {
  const q = quest(g);
  const { have, need } = progress(g);
  if (have < need) return `Not yet! ${q.task}. You have ${have} of ${need}.`;
  if (q.kind === 'crystals') resources.crystals -= q.amount;
  if (q.kind === 'food') for (const name of q.items) inventory.splice(inventory.findIndex((i) => i.name === name), 1);
  delete questState.active[g.id];
  questState.step[g.id]++;
  wallet.gold += q.gold;
  sound('ding');
  const more = quest(g) ? ' Talk to me again, I have another job for you!' : ' That\'s all I needed. You\'re a hero!';
  return `You did it! Here are ${q.gold} gold.${more}`;
}

function options(g) {
  const q = quest(g);
  if (!q) return [];
  if (questState.active[g.id] === undefined) return [{ label: `Yes, I'll do it! (${q.gold} gold)`, run: () => accept(g) }];
  return [
    { label: "I'm done! Here you go", run: () => handIn(g) },
    { label: 'What did you need again?', run: () => `${q.task}. You have ${progress(g).have} of ${progress(g).need}.` },
  ];
}

function greeting(g) {
  const q = quest(g);
  if (!q) return `${g.hello} Thanks again for all your help, friend.`;
  if (questState.active[g.id] === undefined) return `${g.hello} ${q.ask}`;
  return `${g.hello} How is it going? ${q.task}. You have ${progress(g).have} of ${progress(g).need}.`;
}

const giverNear = (position) => GIVERS.find((g) => g.body && g.body.position.distanceTo(position) < 3.2) ?? null;
const chestNear = (position) => chestMeshes.find((c) => c.position.distanceTo(position) < 2.2) ?? null;

export function questPrompt(position) {
  if (chestNear(position)) return '<b>E</b> Open the treasure chest';
  const g = giverNear(position);
  if (!g) return '';
  return `<b>E</b> Talk to ${g.name}${quest(g) && questState.active[g.id] === undefined ? ' (has a quest!)' : ''}`;
}

// Press E: open a chest or talk to a giver. openDialog(title, who, said, getOptions) shows the talk window.
export function questAction(position, openDialog) {
  const chest = chestNear(position);
  if (chest) {
    chest.userData.save.opened = true;
    scene.remove(chest);
    chestMeshes.splice(chestMeshes.indexOf(chest), 1);
    questStats.chests++;
    const silver = 3 + Math.floor(Math.random() * 6);
    wallet.silver += silver;
    sound('ding');
    const left = questState.chests.filter((c) => !c.opened).length;
    announce(`You opened a treasure chest! Inside: ${silver} silver. ${left ? `${left} more to find.` : 'That was the last one! Go back to Captain Zara.'}`);
    return true;
  }
  const g = giverNear(position);
  if (!g) return false;
  openDialog(g.name, `${g.role} · lives out in the wild land`, greeting(g), () => options(g));
  return true;
}

let shown = '';
export function updateQuests(time) {
  for (const g of GIVERS) {
    if (!g.sign) continue;
    g.sign.visible = !!quest(g) && questState.active[g.id] === undefined;
    g.sign.position.y = 3.4 + Math.sin(time * 3) * 0.15;
    g.sign.rotation.y = time * 1.5;
  }
  const lines = GIVERS.filter((g) => questState.active[g.id] !== undefined && quest(g)).map((g) => {
    const { have, need } = progress(g);
    return `${have >= need ? '✔' : '◆'} ${quest(g).task} (${have}/${need})${have >= need ? ` → back to ${g.name}` : ''}`;
  });
  const text = lines.length ? `<b style="color:#ffd166">Quests</b><br>${lines.join('<br>')}` : '';
  if (text === shown) return;
  shown = text;
  trackerEl.innerHTML = text;
  trackerEl.style.display = text ? 'block' : 'none';
}
