import * as THREE from 'three';
import { wallet } from './money.js';
import { inventory, bankAccount, ammo, resources, bookings, announce } from './economy.js';
import { clock } from './clock.js';
import { buildingServices } from './town.js';
import { crystalClusters } from './world.js';
import { shipState, refreshShip } from './ship.js';
import { barricades, addBarricade } from './barricades.js';
import { arsenal, equip } from './guns.js';
import { questSave, loadQuests } from './quests.js';

// Saving: the game saves itself every 15 seconds and when you close the tab, in this browser (localStorage).
// Next time you open the game, you carry on where you left off. "Start a new game" on the start screen wipes it.
// Saved: coins, bank, bag, lead balls, crystals, hotel rooms, the time, where you are, health, hunger,
// gold paid for ship repairs, quests, barricades and which crystals are mined. Not saved: a job you are halfway through, police chases.

const KEY = 'stranded-planet-save-v1';
const EVERY = 15;
let timer = EVERY;
let player = null;
let enabled = true;

export function readSave() {
  try {
    const text = localStorage.getItem(KEY);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

export function hasSave() {
  return !!readSave();
}

export function deleteSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to delete
  }
}

// The clock has to be set before the aliens are placed, so it is loaded first.
export function loadClock(save) {
  if (!save?.clock) return;
  clock.day = save.clock.day;
  clock.minutes = save.clock.minutes;
}

const fill = (target, source) => Object.assign(target, source ?? {});

export function loadRest(save, playerRef) {
  player = playerRef;
  if (!save) return;
  fill(wallet, save.wallet);
  fill(bankAccount, save.bank);
  inventory.length = 0;
  inventory.push(...(save.inventory ?? []));
  ammo.balls = save.ammo ?? 0;
  resources.crystals = save.crystals ?? 0;
  bookings.length = 0;
  for (const b of save.bookings ?? []) {
    const room = buildingServices.find((s) => s.name === b.hotel)?.rooms.find((r) => r.number === b.room);
    if (room) bookings.push({ hotel: b.hotel, room, price: b.price, nights: b.nights, paidThroughDay: b.paidThroughDay });
  }
  if (save.player) {
    player.teleport(new THREE.Vector3().fromArray(save.player.pos), save.player.radius ? save.player.radius + 0.3 : null);
    player.health = save.player.health;
    player.hunger = save.player.hunger;
  }
  shipState.paid = save.ship?.paid ?? 0;
  shipState.launches = save.ship?.launches ?? 0;
  refreshShip();
  for (const b of save.barricades ?? []) addBarricade(new THREE.Vector3().fromArray(b.dir), new THREE.Vector3().fromArray(b.facing), b.health);
  (save.mined ?? []).forEach((mined, i) => {
    const c = crystalClusters[i];
    if (!c || !mined) return;
    c.obj.visible = false;
    c.collider.off = true;
  });
  loadQuests(save.quests);
  if (save.equipped && inventory.some((i) => i.name === save.equipped)) equip(save.equipped);
  announce(`Welcome back! Your game was loaded (${clock.text()}).`);
}

export function saveGame() {
  if (!enabled || !player) return;
  const data = {
    version: 1,
    savedAt: Date.now(),
    wallet: { ...wallet },
    bank: { ...bankAccount },
    inventory,
    ammo: ammo.balls,
    crystals: resources.crystals,
    bookings: bookings.map((b) => ({ hotel: b.hotel, room: b.room.number, price: b.price, nights: b.nights, paidThroughDay: b.paidThroughDay })),
    clock: { day: clock.day, minutes: clock.minutes },
    player: { pos: player.position.clone().normalize().toArray(), radius: player.position.length(), health: player.health, hunger: player.hunger },
    ship: shipState,
    barricades: barricades.map((b) => ({ dir: b.dir.toArray(), facing: b.facing.toArray(), health: b.health })),
    mined: crystalClusters.map((c) => !c.obj.visible),
    equipped: arsenal.equipped,
    quests: questSave(),
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // storage full or blocked: the game still works, it just won't remember
  }
}

// Called every frame.
export function updateSave(dt) {
  timer -= dt;
  if (timer > 0) return;
  timer = EVERY;
  saveGame();
}

// Tests and "Start a new game" turn saving off so they don't overwrite anything.
export function stopSaving() {
  enabled = false;
}

export function initSave(playerRef) {
  player = playerRef;
  addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && saveGame());
  addEventListener('beforeunload', saveGame);
}
