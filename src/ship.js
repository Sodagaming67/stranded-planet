import { inventory, resources, announce } from './economy.js';
import { wallet } from './money.js';
import { clock } from './clock.js';
import { sound } from './guns.js';
import { crime } from './crime.js';

// The big goal: fix the crashed ship and fly home (or choose to stay).
// Buy the parts in town, bring them to the ship and press E to put them in.
// The power core needs 20 crystals (mine them with a pickaxe).

export const SHIP_PARTS = {
  'Hull plate': { need: 3, where: 'Blacksmith' },
  'Copper wire': { need: 1, where: 'General Store' },
  'Star map': { need: 1, where: 'Library' },
  'Barrel of rocket fuel': { need: 1, where: 'Gun Shop' },
};
export const CORE_CRYSTALS = 20;

export const shipState = {
  installed: Object.fromEntries(Object.keys(SHIP_PARTS).map((k) => [k, 0])),
  crystals: 0,
  launches: 0,
};

const REACH = 9;
let ship = null; // { obj, setRepaired }
let player = null;
let launch = null; // { t, start }
const overlay = document.createElement('div');

export const isShipPart = (name) => name in SHIP_PARTS;

// How many of this part you still need (counting the ones already in your bag).
export function partStillNeeded(name) {
  const part = SHIP_PARTS[name];
  if (!part) return 0;
  const carried = inventory.filter((i) => i.name === name).length;
  return Math.max(0, part.need - shipState.installed[name] - carried);
}

export const shipFixed = () =>
  Object.entries(SHIP_PARTS).every(([k, p]) => shipState.installed[k] >= p.need) && shipState.crystals >= CORE_CRYSTALS;

// A short checklist, e.g. "Hull plate 1/3 (Blacksmith) · Power core 5/20 crystals".
export function shipChecklist() {
  const parts = Object.entries(SHIP_PARTS).map(([k, p]) => `${shipState.installed[k] >= p.need ? '✔' : '◆'} ${k} ${shipState.installed[k]}/${p.need} (${p.where})`);
  parts.push(`${shipState.crystals >= CORE_CRYSTALS ? '✔' : '◆'} Power core ${shipState.crystals}/${CORE_CRYSTALS} crystals`);
  return parts;
}

export function initShip(shipRef, playerRef) {
  ship = shipRef;
  player = playerRef;
  Object.assign(overlay.style, {
    position: 'fixed', inset: 0, zIndex: 5, display: 'none', alignItems: 'center', justifyContent: 'center', flexDirection: 'column',
    gap: '16px', background: 'rgba(5, 6, 15, 0.85)', color: '#fff', fontFamily: "Georgia, 'Times New Roman', serif", textAlign: 'center', padding: '16px',
  });
  document.body.append(overlay);
  refreshShip();
}

export function refreshShip() {
  ship?.setRepaired(shipFixed());
}

const near = (position) => ship.obj.position.distanceTo(position) < REACH;

export function shipPrompt(position) {
  if (!ship || launch || !near(position)) return '';
  if (shipFixed()) return '<b>E</b> 🚀 The ship is fixed! Get in';
  const done = shipChecklist().filter((l) => l.startsWith('✔')).length;
  return `<b>E</b> Fix the ship (${done}/${shipChecklist().length} done)`;
}

// Press E next to the ship: put in every part you carry, then show what is still missing.
export function useShip(position, openChoice) {
  if (!ship || launch || !near(position)) return false;
  if (shipFixed()) {
    openChoice();
    return true;
  }
  const added = [];
  for (const name of Object.keys(SHIP_PARTS)) {
    while (shipState.installed[name] < SHIP_PARTS[name].need) {
      const i = inventory.findIndex((it) => it.name === name);
      if (i < 0) break;
      inventory.splice(i, 1);
      shipState.installed[name]++;
      added.push(name.toLowerCase());
    }
  }
  const crystals = Math.min(resources.crystals, CORE_CRYSTALS - shipState.crystals);
  if (crystals > 0) {
    resources.crystals -= crystals;
    shipState.crystals += crystals;
    added.push(`${crystals} crystals`);
  }
  refreshShip();
  if (added.length) sound('clank');
  if (shipFixed()) {
    sound('ding');
    announce('THE SHIP IS FIXED! The engines are glowing. Press E at the ship when you are ready to decide: fly home, or stay?');
    return true;
  }
  const missing = shipChecklist().filter((l) => l.startsWith('◆')).map((l) => l.slice(2));
  announce(`${added.length ? `You put in: ${added.join(', ')}. ` : ''}Still needed: ${missing.join(' · ')}`);
  return true;
}

// ---------- The ending ----------

function showOverlay(html, buttons) {
  overlay.innerHTML = html;
  const row = document.createElement('div');
  row.style.display = 'flex';
  row.style.gap = '12px';
  row.style.flexWrap = 'wrap';
  row.style.justifyContent = 'center';
  for (const [label, run] of buttons) {
    const b = document.createElement('button');
    b.textContent = label;
    Object.assign(b.style, { font: 'inherit', fontSize: '20px', padding: '10px 22px', borderRadius: '10px', cursor: 'pointer', border: '2px solid #e8c25a', background: '#4a3222', color: '#fff' });
    b.addEventListener('click', run);
    row.append(b);
  }
  overlay.append(row);
  overlay.style.display = 'flex';
  document.exitPointerLock?.();
}

const hideOverlay = () => (overlay.style.display = 'none');

// Asks: fly home or stay? Calls done() when the player goes back to playing.
export function launchChoice(done) {
  if (crime.wanted > 0) {
    announce('The police are after you! Lose them before you take off.');
    done(true);
    return;
  }
  showOverlay(
    '<h1 style="font-size:42px;color:#ffd166">🚀 The ship is ready!</h1><p style="font-size:20px;max-width:560px">You can fly home now and win the game... or stay on the planet a little longer.</p>',
    [
      ['Fly home!', () => {
        hideOverlay();
        launch = { t: 0, start: ship.obj.position.clone(), quaternion: ship.obj.quaternion.clone() };
        player.model.visible = false;
        sound('bang', 1);
      }],
      ['Stay a bit longer', () => {
        hideOverlay();
        announce('You decided to stay for now. The ship will be waiting for you.');
        done(true);
      }],
    ],
  );
  launchDone = done;
}
let launchDone = null;

export const launching = () => !!launch;

// While the ship takes off, the camera looks at it.
export function cinematicTarget() {
  return launch ? ship.obj.position : null;
}

export function updateShip(dt) {
  if (!launch || launch.finished) return;
  launch.t += dt;
  const up = launch.start.clone().normalize();
  const height = launch.t < 1 ? launch.t * 0.5 : 0.5 + (launch.t - 1) ** 2 * 6;
  ship.obj.position.copy(launch.start).addScaledVector(up, height);
  ship.obj.updateMatrixWorld();
  if (launch.t > 6) {
    shipState.launches++;
    const coins = `${wallet.gold} gold and ${wallet.silver} silver`;
    showOverlay(
      `<h1 style="font-size:46px;color:#7ff9ff">YOU ESCAPED STRANDED PLANET!</h1><p style="font-size:20px;max-width:600px">You fixed your ship and flew home after ${clock.day} day${clock.day === 1 ? '' : 's'} on the planet, with ${coins} in your pocket. The aliens will miss you!</p>`,
      [['Keep playing on the planet', () => {
        hideOverlay();
        ship.obj.position.copy(launch.start);
        ship.obj.quaternion.copy(launch.quaternion);
        ship.obj.updateMatrixWorld();
        launch = null;
        player.model.visible = true;
        announce('You came back to visit! The ship is still fixed, so you can fly home again any time.');
        launchDone?.(true);
      }]],
    );
    launch.finished = true; // stop moving while the win screen shows
  }
}
