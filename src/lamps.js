import * as THREE from 'three';
import { townLamps } from './town.js';

// Street lanterns and shop lanterns really light things up at night.
// The town has about 80 lanterns, and that many real lights would make the game lag,
// so a small set of lights jumps to whichever lanterns are closest to the player.

const POOL = 10;
const STREET = { color: '#ffb35c', intensity: 160, distance: 30, decay: 1.2 };
const INDOOR = { color: '#ffc477', intensity: 35, distance: 13, decay: 1.2 };

const pool = [];
let timer = 0;

export function initLamps(scene) {
  for (let i = 0; i < POOL; i++) {
    const light = new THREE.PointLight(STREET.color, 0, STREET.distance, STREET.decay);
    scene.add(light);
    pool.push(light);
  }
}

// night: 0 = day, 1 = full night.
export function updateLamps(dt, playerPosition, night) {
  timer -= dt;
  if (timer <= 0) {
    timer = 0.4;
    const nearest = townLamps
      .map((lamp) => ({ lamp, d: lamp.position.distanceToSquared(playerPosition) }))
      .filter((e) => e.d < 45 * 45)
      .sort((a, b) => a.d - b.d)
      .slice(0, POOL);
    pool.forEach((light, i) => {
      const lamp = nearest[i]?.lamp;
      light.userData.lamp = lamp ?? null;
      if (!lamp) return;
      const look = lamp.indoor ? INDOOR : STREET;
      light.position.copy(lamp.position);
      light.color.set(look.color);
      light.distance = look.distance;
      light.userData.full = look.intensity;
    });
  }
  // Mine lanterns (always) burn day and night; the others only light up as it gets dark.
  for (const light of pool) light.intensity = light.userData.lamp ? light.userData.full * (light.userData.lamp.always ? 1 : night) : 0;
}
