import { RADIUS } from './geo.js';
import { buildingServices } from './town.js';
import { bookings, announce } from './economy.js';
import { clock } from './clock.js';
import { crime } from './crime.js';
import { snapToPlan } from './npcs.js';

// Sleeping in your hotel room: stand by the bed in the room you rent and press E.
// The screen fades to black and the night flies by in 5 seconds. You wake up at 7 AM with full health.
// You can sleep from 6 PM until 6 AM, and not while the police are after you.

const WAKE_HOUR = 7;
const LENGTH = 5; // seconds

export const sleep = { active: false };
let player = null;
let left = 0;
let minutesLeft = 0;
let woke = false;

const screen = document.createElement('div');
Object.assign(screen.style, {
  position: 'fixed', inset: 0, zIndex: 4, background: '#000', opacity: 0, pointerEvents: 'none', display: 'flex',
  alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '10px', color: '#f1e2bf',
  fontFamily: "Georgia, 'Times New Roman', serif", fontSize: '34px', transition: 'none',
});
const zzz = document.createElement('div');
const time = document.createElement('div');
time.style.fontSize = '20px';
screen.append(zzz, time);
document.body.append(screen);

export function initSleep(playerRef) {
  player = playerRef;
}

// The hotel bed the player is standing next to (if any).
function bedNear(position) {
  const up = position.clone().normalize();
  for (const b of buildingServices) {
    for (const room of b.rooms ?? []) {
      if (room.bed && room.bed.angleTo(up) * RADIUS < 2) return { hotel: b.name, room };
    }
  }
  return null;
}

const mine = (bed) => bookings.some((b) => b.hotel === bed.hotel && b.room.number === bed.room.number);

export function sleepPrompt(position) {
  if (sleep.active) return '';
  const bed = bedNear(position);
  if (!bed) return '';
  return mine(bed) ? `<b>E</b> Sleep until morning (room ${bed.room.number})` : `<b>E</b> Bed in room ${bed.room.number}`;
}

// Press E next to a bed. Returns true if there was a bed.
export function trySleep(position) {
  if (sleep.active) return true;
  const bed = bedNear(position);
  if (!bed) return false;
  if (!mine(bed)) {
    announce(`This isn't your room. Rent a room at the ${bed.hotel.toLowerCase()} front desk to sleep here.`);
    return true;
  }
  if (crime.wanted > 0) {
    announce("You can't sleep while the police are looking for you!");
    return true;
  }
  const hour = clock.hour;
  if (hour >= 6 && hour < 18) {
    announce("You're not tired yet. You can sleep from 6 PM.");
    return true;
  }
  // How many game minutes until 7 AM.
  const target = WAKE_HOUR * 60;
  minutesLeft = (target - clock.minutes + 1440) % 1440;
  sleep.active = true;
  woke = false;
  left = LENGTH;
  zzz.textContent = 'Zzz...';
  return true;
}

export function updateSleep(dt) {
  if (!sleep.active) return;
  left -= dt;
  const t = LENGTH - left; // seconds since falling asleep
  // 0-1 s fade to black, 1-4 s the night passes, 4-5 s fade back in.
  screen.style.opacity = t < 1 ? t : t < 4 ? 1 : Math.max(0, left);
  if (t > 1 && t < 4 && minutesLeft > 0) {
    // Spread the remaining night evenly over the time left before 4 s.
    const step = minutesLeft * Math.min(1, dt / Math.max(0.01, 4 - t));
    clock.advance(step);
    minutesLeft -= step;
  }
  time.textContent = clock.text();
  if (t >= 4 && !woke) {
    woke = true;
    if (minutesLeft > 0) clock.advance(minutesLeft);
    minutesLeft = 0;
    player.health = player.maxHealth;
    player.hunger = Math.max(5, player.hunger - 20); // you wake up hungry
    snapToPlan();
  }
  if (left <= 0) {
    sleep.active = false;
    screen.style.opacity = 0;
    announce(`Good morning! You slept well and feel great. It's ${clock.text()}.`);
  }
}
