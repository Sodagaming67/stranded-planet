import { hurtPlayer } from './crime.js';
import { announce } from './economy.js';

// Hunger: the hunger bar slowly empties (full to empty in about 16 real minutes, two-thirds of a game day).
// Food fills it up again. When it is empty you lose 1 health every 2 seconds until you eat.

const EMPTY_AFTER = 16 * 60; // seconds from full to empty
let player = null;
let starveIn = 0;
let warned = 100;

const fill = document.getElementById('hunger-fill');
const text = document.getElementById('hunger-text');
let shown = -1;

export function initHunger(playerRef) {
  player = playerRef;
}

// Eating or drinking: fills the hunger bar.
export function feed(amount) {
  if (!player) return;
  player.hunger = Math.min(player.maxHunger, player.hunger + amount);
  warned = player.hunger;
}

export function updateHunger(dt) {
  player.hunger = Math.max(0, player.hunger - (player.maxHunger / EMPTY_AFTER) * dt);
  if (player.hunger <= 30 && warned > 30) announce("You're getting hungry. Eat something soon! (Bakery, Grocer, Tavern...)");
  if (player.hunger <= 10 && warned > 10) announce("You're VERY hungry! Eat something now or you'll start losing health.");
  if (player.hunger <= 0 && warned > 0) announce("You're starving! You are losing health. Eat something!");
  warned = player.hunger;
  if (player.hunger <= 0) {
    starveIn -= dt;
    if (starveIn <= 0) {
      starveIn = 2;
      hurtPlayer(1, 'hunger');
    }
  }
  const value = Math.ceil(player.hunger);
  if (value !== shown) {
    shown = value;
    fill.style.width = `${(100 * player.hunger) / player.maxHunger}%`;
    text.textContent = value;
  }
}
