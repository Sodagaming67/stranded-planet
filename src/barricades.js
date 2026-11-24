import * as THREE from 'three';
import { RADIUS, addBox, placeAt, mesh, box, mat } from './geo.js';
import { heightAt } from './world.js';
import { inventory, announce } from './economy.js';
import { sound } from './guns.js';

// Wooden barricades (General Store, 6 silver): place one from your bag and it appears in front of you.
// They block zombies (zombies can't jump, but you can). Zombies smash them: each one takes a few hits.
// Walk up to one and press E to pick it back up.

export const BARRICADE_HEALTH = 200;
export const barricades = []; // { group, collider, health, dir, facing }

const wood = mat('#8b5a2b');
const dark = mat('#5e3b1c');
let scene = null;
let player = null;

export function initBarricades(sceneRef, playerRef) {
  scene = sceneRef;
  player = playerRef;
}

function build() {
  const g = new THREE.Group();
  for (const x of [-1.2, 1.2]) g.add(mesh(box(0.25, 1.6, 0.25), dark, x, 0.8, 0));
  for (const y of [0.35, 0.8, 1.25]) g.add(mesh(box(2.7, 0.3, 0.12), wood, 0, y, 0.12));
  const brace = mesh(box(2.9, 0.22, 0.1), dark, 0, 0.8, 0.2);
  brace.rotation.z = 0.45;
  g.add(brace);
  g.traverse((m) => (m.castShadow = true));
  return g;
}

// Puts a barricade at `dir`, facing along `facing`.
export function addBarricade(dir, facing, health = BARRICADE_HEALTH) {
  const group = build();
  const up = dir.clone().normalize();
  const ground = RADIUS + heightAt(up);
  placeAt(group, up, facing, ground);
  scene.add(group);
  const side = new THREE.Vector3().crossVectors(up, facing).normalize();
  const forward = facing.clone().addScaledVector(up, -facing.dot(up)).normalize();
  const collider = addBox(group.position.clone(), side, forward, 1.35, 0.25, ground - 1, ground + 1.6);
  barricades.push({ group, collider, health, dir: up, facing: forward.clone() });
}

function removeBarricade(b) {
  scene.remove(b.group);
  b.collider.off = true;
  barricades.splice(barricades.indexOf(b), 1);
}

// From the bag: place one in front of the astronaut.
export function placeBarricade() {
  const i = inventory.findIndex((it) => it.name === 'Wooden barricade');
  if (i < 0) return "You don't have a barricade.";
  const up = player.position.clone().normalize();
  const forward = player.model.getWorldDirection(new THREE.Vector3());
  forward.addScaledVector(up, -forward.dot(up)).normalize();
  const spot = player.position.clone().addScaledVector(forward, 2.2).normalize();
  inventory.splice(i, 1);
  addBarricade(spot, forward);
  sound('clank');
  return 'You set up a wooden barricade in front of you. Zombies have to smash through it!';
}

export function barricadeNear(position, range = 2.4) {
  return barricades.find((b) => b.group.position.distanceTo(position) < range) ?? null;
}

export function barricadePrompt(position) {
  const b = barricadeNear(position);
  return b ? `<b>E</b> Pick up the barricade (${Math.ceil((100 * b.health) / BARRICADE_HEALTH)}% strong)` : '';
}

export function pickUpBarricade(position) {
  const b = barricadeNear(position);
  if (!b) return false;
  removeBarricade(b);
  inventory.push({ name: 'Wooden barricade', from: 'GENERAL STORE', kind: 'barricade' });
  announce('You picked up the barricade. Place it again from your bag (B).');
  return true;
}

// A zombie hits a barricade.
export function smashBarricade(b, damage) {
  b.health -= damage;
  sound('clank', 0.6);
  if (b.health > 0) return;
  removeBarricade(b);
  if (b.group.position.distanceTo(player.position) < 30) announce('CRASH! The zombies smashed through a barricade!');
}
