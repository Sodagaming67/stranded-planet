import { announce } from './economy.js';
import { wallet } from './money.js';
import { clock } from './clock.js';
import { sound } from './guns.js';
import { crime } from './crime.js';

// The big goal: fix the crashed ship and fly home (or choose to stay).
// Fixing it costs a LOT of gold. Walk up to the ship and press E to put in the coins you carry
// (gold, plus silver: 10 silver = 1 gold). Pay a bit at a time if you like.

export const REPAIR_GOLD = 150;

export const shipState = { paid: 0, launches: 0 };

const REACH = 9;
let ship = null; // { obj, setRepaired }
let player = null;
let launch = null; // { t, start }
const overlay = document.createElement('div');

export const shipFixed = () => shipState.paid >= REPAIR_GOLD;

// For the bag: how far along the repairs are.
export function shipChecklist() {
  return [`${shipFixed() ? '✔' : '◆'} Repairs paid: ${shipState.paid}/${REPAIR_GOLD} gold`];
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
  return `<b>E</b> Pay gold to fix the ship (${shipState.paid}/${REPAIR_GOLD} gold)`;
}

// Press E next to the ship: pay in the coins you carry.
export function useShip(position, openChoice) {
  if (!ship || launch || !near(position)) return false;
  if (shipFixed()) {
    openChoice();
    return true;
  }
  const left = REPAIR_GOLD - shipState.paid;
  const gold = Math.min(left, wallet.gold);
  const fromSilver = Math.min(left - gold, Math.floor(wallet.silver / 10));
  if (gold + fromSilver === 0) {
    announce(`Fixing the ship costs ${REPAIR_GOLD} gold (${left} still to pay). Mine crystals in the mines and sell them, do jobs in town... and bring gold here!`);
    return true;
  }
  wallet.gold -= gold;
  wallet.silver -= fromSilver * 10;
  shipState.paid += gold + fromSilver;
  refreshShip();
  sound('clank');
  if (shipFixed()) {
    sound('ding');
    announce('THE SHIP IS FIXED! The engines are glowing. Press E at the ship when you are ready to decide: fly home, or stay?');
    return true;
  }
  announce(`You paid ${gold + fromSilver} gold for repairs${fromSilver ? ` (${fromSilver * 10} silver of it)` : ''}. ${shipState.paid}/${REPAIR_GOLD} gold paid, ${REPAIR_GOLD - shipState.paid} to go.`);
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
