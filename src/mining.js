import { crystalClusters } from './world.js';
import { inventory, resources, announce } from './economy.js';
import { atHour } from './clock.js';
import { sound } from './guns.js';

// Mining: stand next to a glowing crystal cluster with a pickaxe in your bag and press E.
// Mining takes a few seconds (faster with the better pickaxe). The cluster disappears and grows back at 6 AM.
// Sell crystals at the General Store or the Blacksmith, or use 20 of them to power your ship.

const REACH = 2.6;
const TOOLS = {
  'Better pickaxe': { time: 1.5, min: 3, max: 6 },
  Pickaxe: { time: 3, min: 2, max: 4 },
};

let mining = null; // { cluster, left, total, tool }
let clankIn = 0;

export function initMining() {
  atHour(6, () => {
    for (const c of crystalClusters) {
      c.obj.visible = true;
      c.collider.off = false;
    }
  });
}

const bestTool = () => Object.keys(TOOLS).find((name) => inventory.some((i) => i.name === name));

function clusterNear(position) {
  let best = null;
  let bestD = REACH;
  for (const c of crystalClusters) {
    if (!c.obj.visible) continue;
    const d = c.obj.position.distanceTo(position);
    if (d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

export function miningPrompt(position) {
  if (mining) return `⛏ Mining... ${Math.round((1 - mining.left / mining.total) * 100)}%`;
  if (!clusterNear(position)) return '';
  return bestTool() ? '<b>E</b> Mine the crystals' : 'Crystals! You need a pickaxe (General Store or Blacksmith) to mine them.';
}

// Press E next to crystals. Returns true if there were crystals here.
export function startMining(position) {
  if (mining) return true;
  const cluster = clusterNear(position);
  if (!cluster) return false;
  const tool = bestTool();
  if (!tool) {
    announce('You need a pickaxe to mine crystals. The General Store and the Blacksmith sell them.');
    return true;
  }
  mining = { cluster, left: TOOLS[tool].time, total: TOOLS[tool].time, tool };
  return true;
}

export function updateMining(dt, position) {
  if (!mining) return;
  if (mining.cluster.obj.position.distanceTo(position) > REACH + 0.5) {
    mining = null;
    announce('You stopped mining. Stand still next to the crystals until it is done.');
    return;
  }
  clankIn -= dt;
  if (clankIn <= 0) {
    clankIn = 0.45;
    sound('clank');
  }
  mining.left -= dt;
  if (mining.left > 0) return;
  const { min, max } = TOOLS[mining.tool];
  const got = min + Math.floor(Math.random() * (max - min + 1));
  resources.crystals += got;
  mining.cluster.obj.visible = false;
  mining.cluster.collider.off = true;
  mining = null;
  sound('ding');
  announce(`You mined ${got} crystals! You have ${resources.crystals}. Sell them at the General Store or Blacksmith (2 silver each), or use 20 to power your ship.`);
}

export const isMining = () => !!mining;
