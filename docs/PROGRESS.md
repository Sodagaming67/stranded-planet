# Progress

**FINISHED — no more updates (2026-12-01).** Philip decided to stop working on this game.

## Done
- Project set up (Three.js + Vite).
- **Stage 1 â€” world + character (2026-11-23)**
  - Tiny round planet (radius 40) with rolling hills; gravity pulls toward the center, so you can walk all the way around.
  - Crashed ship with smoke, broken wing, scorched crater. You start next to it.
  - Dirt path from the ship to a small town: 5 colorful houses + crystal fountain (placeholder until the town vibe is decided).
  - 70 alien trees, 45 rocks, 18 glowing crystal clusters. You bump into them instead of walking through.
  - Space sky: stars, a ringed planet, a moon.
  - Blocky astronaut: walk/run animation, arms up when jumping, oxygen backpack with green light.
  - Controls: WASD move, mouse look (click to lock), Space jump, Shift run, scroll zoom, Esc pause.

- **Update (2026-11-23)**
  - Arrow keys shown on the controls screen (they already moved the player).
  - Ship glitch fixed: obstacles now have a height. You can land and stand on the ship, rocks, trees, houses, the fountain, and the broken wing, and walk up small steps (like along the tilted ship).
  - Health bar (top-left). Nothing hurts you yet.
  - Low gravity: jumps are about 4x higher (~6.5 units, ~1.6 s in the air), with more air control.

- **Update 2 (2026-11-23)**
  - Start screen is now a solid space screen (game hidden). You can't move until you click in. Esc shows the same screen as "Paused".
  - Planet doubled in size (radius 80, about 4x the ground). Town and dirt path removed (Philip's choice).
  - 280 trees, 180 rocks, 70 crystal clusters, merged into a few big shapes so it doesn't lag.
  - Test hook: open the game at `localhost:5180/#test` to skip the start screen (used for screenshots).

- **Town (2026-11-23)** — `src/town.js`
  - Huge rustic hillside town (~130 units across), ~92 units from the ship, linked by a dirt road.
  - 3 levels: lower town, raised middle level (stone cliffs + wooden fences), hilltop plaza (cobbles, stone well, 4 market stalls, big hall).
  - 7 stone staircases (4 up to the middle, 3 up to the plaza). Cliffs block walking; you can still jump up them.
  - Dirt roads: inner ring, outer ring, middle-level ring, a lane around the plaza cliff, streets out of town.
  - 67 hollow houses (empty inside): plaster + timber frame, plank, or stone walls; stone foundations, plank floors, doorways, shuttered windows, pitched roofs, some chimneys. You can walk in; roofs stop your jumps inside; you can stand on roofs.
  - Props: barrels, crates, hay bales, carts, lantern posts (flame lanterns). Nothing modern.
  - For NPCs later: `townWalkways` in `src/town.js` lists every road, staircase and the plaza (flat town map coordinates; `toDir` turns them into planet positions).
  - New collision system (`src/geo.js` + `src/player.js`): thin walls, ceilings, floors, step-up stairs, steep cliffs.
  - Test hooks: `localhost:5180/#test` (skip start screen) and `#test-town` (start at the town gate).

- **Shops + bank (2026-11-23)**
  - Shop district: about 40% of the lower town (centered on the main street from the ship) is now 24 shops and public buildings, each with a carved wooden name sign: Inn & Hotel, Hospital, General Store, Tavern, Blacksmith, Bakery, Post Office, Tailor, Library, plus extras (Grocer, Clinic, Potion Shop, Carpenter, Butcher, Toy Shop, Book Shop, Farm Supply, Boarding House).
  - Insides match the building: counters + shelves (shops), beds (hotel, hospital, clinic), bar + tables (tavern), glowing forge + anvil (blacksmith), bookshelves (library). Hotels are 2 stories with a balcony.
  - Giant stone BANK in the middle of the hilltop plaza: columns, front steps, gold sign + coin, teller counter, round vault door. Plaza made bigger; well + 2 market stalls moved behind the bank.
  - Town is a bit bigger (outer ring road moved out) so the bigger buildings fit.

- **Money + bank vaults (2026-11-23)**
  - Currency is silver and gold coins (10 silver = 1 gold), in `src/money.js` (`wallet`). You start with 0 gold, 10 silver.
  - Money counter in the top-right corner (gold coin + silver coin).
  - Bank made bigger (13 x 9) with 3 walk-in vaults of different sizes behind the teller counter (small 2.6 x 2.2, medium 3.9 x 2.9, large 5.5 x 3.6). Iron walls, open round vault doors, piles of coins: silver/gold stacks, heaps, gold bars, treasure chests, coin sacks. The coins are decoration only (can't be picked up yet).
  - Two candle chandeliers inside the bank give real light. Lanterns and props no longer block doorways.

- **Giant packed town (2026-11-23)** - replaces the earlier town
  - Every building has 10x the floor space (about 3x wider, deeper and taller). Normal houses removed for now.
  - Town moved to the far side of the planet (about 110 steps from the ship along the dirt road). Planet size unchanged.
  - Layout: a raised square plaza in the middle with the giant bank (41 x 28, 22 tall), 4 stone staircases, a street around the plaza, then rows of buildings standing wall to wall on all 4 sides, a back street behind them, and 4 cross streets (the main one leads to the ship).
  - Buildings: Inn & Hotel, Hospital, General Store, Tavern, Blacksmith, Bakery, Post Office, Tailor, Library + narrower fillers (Herbalist, Shoemaker...). Insides scaled up too (rows of beds, shelves, tables, forges, bookshelf aisles). Bank vaults are now 8 x 7, 13 x 9 and 18 x 11 with hundreds of coin stacks.
  - Buildings are gently bent to follow the planet's curve (`curveGeometry` / `warpPoint` in `src/geo.js`) so they sit flat on the ground and touch their neighbors. Every placement is checked so buildings never overlap each other or the streets.
  - `townWalkways` now also lists every building's door (`doors`: a spot outside and inside), for NPCs later.

- **Furnished insides, hotel rooms, vault doors, shops ready for workers (2026-11-23)**
  - Every building (except the bank's grand hall) has a wooden beamed ceiling at room height. Furniture kit + room layouts live in `src/interiors.js`: rugs, hanging lanterns, plants, paintings, candles, chairs, benches, fireplace, weapon rack, globe, and more.
  - Hotels / boarding house: lobby with reception desk, a hallway, and separate numbered bedrooms (bed, nightstand, wardrobe, table, chair, rug, painting). The Inn & Hotel has 10 rooms.
  - Hospital / clinic: beds with curtains, nightstands, doctor desks, medicine shelves, washbasins.
  - Every shop is stocked with its own goods (bread and pies, potions, cloth rolls, vegetables, meat, cheese, candles, pots, books, toys, shoes, tools, parcels, herbs, planks).
  - `src/services.js`: what every building offers and sells (prices in silver/gold). `buildingServices` in `src/town.js` gives each building its worker spots, customer spots, door, and hotel room spots, ready for alien workers.
  - Bank vault doors are real swinging doors, closed by default. Only aliens can open/close them: `vault.open(alien)` / `vault.close(alien)` work only if `alien.isAlien` is true. Walking up to a closed vault shows a "locked" message.
  - Test shortcut: `localhost:5180/#test-in=bakery` (any part of a building's name) starts you inside that building.

- **Ready for aliens (2026-11-23)** - see `docs/aliens-setup.md`
  - Game clock (`src/clock.js`) shown under the money: 1 real minute = 1 game hour.
  - Opening hours and alien job titles for every building; 18 jobs waiting for aliens.
  - Rules in `src/economy.js`: aliens sell items, heal, rent hotel rooms, run the bank. Hotels charge every night at 9 PM; no coins = you lose the room. Only an alien who works there can serve, only while open. Messages pop up on screen.
  - Tested with pretend aliens (scratch test): renting, nightly charges, eviction, shopping, healing, bank swap/deposit, closed shop.

- **Aliens, jobs, talking, bag, day/night (2026-11-23)** - see `docs/aliens-setup.md`
  - 37 aliens with daily plans; press E to talk and click options; 5 jobs the player can do for pay from alien managers; bag (B) with eating, drinking and reading; library cards and borrowed books; day/night sky with glowing windows.

- **Smaller planet (2026-11-23)**
  - Planet radius 80 -> 60 (`RADIUS` in `src/geo.js`); the town keeps its size, so the wild land outside town is about 2.5x smaller. Town moved to sit opposite the ship (`TOWN_DIR` in `src/town.js`); about 50 steps of wild land between the ship and town.
  - Smaller than 60 the Bakery stops fitting, so 60 is the smallest size that keeps every must-have building at full (10x) size. Gap-filler shops (Herbalist, Shoemaker) no longer fit.
  - Building spots are now planned widest-first into the snuggest gap; streets around the plaza stop exactly at their corners. 85 trees, 55 rocks, 24 crystal clusters outside town.

- **Gun shop + more citizens (2026-11-23)**
  - The Tailor (least useful) is now a GUN SHOP run by a gunsmith (manager). Sells old-time guns: flintlock pistol (2 gold), blunderbuss (3 gold, 6-ball spread), long musket (4 gold, long range), lead balls x10 (3 silver).
  - Guns (`src/guns.js`): equip from the bag (B), crosshair, click to fire; muzzle flash, smoke, bang sound (made in code), lead balls fly and drop, reload time per gun. Shots go exactly to the spot under the crosshair.
  - Shooting range with 5 flip-down targets next to the crashed ship ("Hit!" / "Bullseye!").
  - Guns never hurt aliens: they duck and tell you off.
  - 34 citizens now (was 14), who spend more time walking the streets and plaza; 55 aliens total; more homes at the edge of town.
  - Test shortcut: `&gun` starts you holding a musket with 10 lead balls.

- **Crime and police (2026-11-23)** - `src/crime.js`
  - Every alien carries some silver in their pocket (refilled at 6 AM).
  - Rob: point a gun at an alien for 1 second and they hand over their coins. Shopkeepers at their counter also give 1-3 gold from the till. Each alien can be robbed once a day.
  - Bank robbery: aim at a bank teller at work and they give 6-12 gold and open all 3 vaults. Press E at each open vault to grab 4 / 7 / 12 gold. Vaults lock again at 6 AM.
  - Lead balls hurt aliens (pistol 45, blunderbuss 22 per ball, musket 80; aliens have 100 health, police 160). Hurt aliens run home scared; nearby aliens run too. At 0 health they die, fall over and drop their coins (walk over them to pick up). Bodies vanish after 45 seconds; aliens come back the next morning, police officers after 90 seconds.
  - 8 police officers (blue uniform, cap, gold badge, pistol) patrol the streets and plaza day and night.
  - WANTED stars (top right): threaten/rob = 1 star (3 officers chase you), hurt = 2 stars (5 officers), kill / shoot police / rob the bank = 3 stars (all 8).
  - Police run after you and shoot when they can see you (8 damage per hit, they can miss). If no officer sees you for 40 / 55 / 70 seconds (1 / 2 / 3 stars), they give up.
  - Health 0: you wake up in the hospital and the police take half your coins as a fine. Wanted is cleared.
  - Scared aliens and chasing police won't talk to you.

- **Night lights, sleeping, smarter police (2026-11-23)**
  - Brighter nights: windows glow twice as bright, lantern flames burn brighter, and street lanterns and shop lanterns now really light up the ground and rooms. `src/lamps.js` moves 10 real lights to the lanterns closest to you, so it doesn't lag.
  - Sleeping (`src/sleep.js`): rent a hotel room, stand next to the bed in your room and press E. The screen fades out, the night passes in 5 seconds, and you wake up at 7 AM with full health. Only from 6 PM to 6 AM, and not while you're wanted. Hotels still charge at 9 PM if you sleep through it. Aliens jump to wherever they should be in the morning.
  - Police are spread out: 2 officers look after each of the 4 sides of town (one on the inner street + plaza, one on the back street).
  - Small robberies (citizens, shopkeepers) are only reported if a police officer is within 30 steps. If not, there's a 35% chance the victim tells the police 20 seconds later. Hurting, killing and bank robbery are still always reported.
  - When your health hits 0 you lose all the coins you have on you; coins in the bank are safe.

- **Zombie night + more police (2026-11-24)** - `src/zombies.js`
  - 16 police officers now (4 on each side of town). Chasers per wanted level: 4 / 7 / 12.
  - Pointing a gun at an officer now takes 2.5 seconds (they warn "Lower that weapon!" first) and gives 1 star, not 3, so a cop walking past your crosshair is less of a disaster.
  - 11 PM: warning message. MIDNIGHT: every building's front door slams shut (real wooden doors appear and block the doorway). If you're inside, you get pushed out into the street.
  - 16 zombies crawl out of the ground 25-50 steps away, and a new one every 6 seconds (26 at most). Rotten green skin, rags, red glowing eyes, arms reaching forward, moaning sounds. 1 in 5 is a fast one.
  - Zombies walk straight at you when they can see you, otherwise along the streets. They slide along walls and shove each other aside. Each hit takes 10 health.
  - Shoot them: 100 health each (musket 2 shots, pistol 3). Half of the zombies you kill drop 1-3 silver. Police officers who aren't chasing you shoot zombies near them too.
  - Bottom-left box: zombies left and how many you took down.
  - 6 AM: the zombies crumble and the doors open again.
  - Knocked out at night (by zombies or police): you wake up in the hospital the next morning and lose the coins on you.
  - Sleeping in your hotel bed before midnight skips zombie night safely.

- **Crystal mining (2026-11-24)** - `src/mining.js`
  - 30 glowing crystal clusters in the wild land. Buy a Pickaxe (2 gold, General Store or Blacksmith) or a Better pickaxe (4 gold, Blacksmith).
  - Stand next to a cluster and press E: the astronaut swings for 3 seconds (1.5 with the better pickaxe) with clanking sounds and gets 2-4 crystals (3-6 with the better one). The cluster disappears and grows back at 6 AM.
  - Sell crystals to the General Store or Blacksmith workers (2 silver each). Your crystal count is in the bag (B).

- **Hunger (2026-11-24)** - `src/hunger.js`
  - Orange 🍗 hunger bar under the health bar. It goes from full to empty in about 16 real minutes.
  - Food from your bag fills it (bigger food fills more: bread +40, pie +70, roast ham +85, cheese wheel +130...). Drinks +5. Tavern meals and hotel breakfast +45.
  - Warnings at 30 and 10. At 0 you lose 1 health every 2 seconds. If you faint from hunger you wake up in the hospital (they feed you up to 50).
  - Sleeping in your hotel bed costs 20 hunger (you wake up hungry).

- **Fix the ship and fly home (2026-11-24)** - `src/ship.js`
  - The big goal. Parts: 3 Hull plates (Blacksmith, 2 gold each), Copper wire (General Store, 1 gold), Star map (Library, 3 gold), Barrel of rocket fuel (Gun Shop, 3 gold), and a Power core that needs 20 crystals. Total: 13 gold + 20 crystals.
  - Shops won't sell you more parts than the ship still needs. The checklist is in your bag (B).
  - Walk up to the ship and press E: every part you carry (and up to 20 crystals) goes in, and it tells you what's still missing.
  - When it's all in, the smoke stops and the engines glow blue. Press E at the ship: "Fly home!" or "Stay a bit longer". You can't take off while the police are after you.
  - Flying home: the ship blasts off while the camera watches, then the win screen "YOU ESCAPED STRANDED PLANET!" (days and coins). "Keep playing on the planet" puts you back next to the ship, which stays fixed.

- **Better zombie nights (2026-11-24)** - `src/barricades.js`, `src/zombies.js`
  - BOSS: at 2 AM "Big Rotten", a giant zombie (2.3x bigger, 700 health, slow, hits for 25 and reaches further) rises 40 steps away. Its health shows in the zombie box (bottom-left). It drops 2 gold and 5 silver when it dies.
  - BARRICADES: buy a Wooden barricade at the General Store (6 silver). In your bag press "Place" and it appears in front of you. Zombies can't get past (you can jump over). They smash it instead: 10 normal zombie hits or about 3 boss hits. Press E next to one to pick it back up.

- **Saving (2026-11-24)** - `src/save.js`
  - The game saves itself every 15 seconds and when you close or switch away from the tab (in this browser only).
  - Opening the game again carries on: coins, bank, bag, lead balls, crystals, hotel room, time of day, where you are, health, hunger, ship repairs, barricades, mined crystals, the gun you were holding.
  - Not saved: a job you're halfway through, a police chase, dead aliens and zombies (they reset).
  - "Start a new game" button on the start screen (only shows when there is a save) wipes the save after asking.
  - Test links (`#test...`) never load or save, so testing doesn't mess up your real game.

- **Underground mines + gold ship repair (2026-11-24)** - `src/mines.js`
  - 3 mines in the wild land: Glowstone Mine, Deep Hollow Mine, Old Shaft Mine. Each is a pit 7 steps deep under a rocky roof (you can walk on top of the roof). A ramp with mine-cart rails leads down to a timber entrance with the mine's name on it.
  - Inside: dark (daylight fades as you go under the roof), 6 support beams with lanterns that are always lit, and 10 crystal clusters. ALL crystals are in the mines now (none on the surface).
  - Mine zombies: 4 per mine, same look and fighting as zombie night, there day and night. They wander slowly until you come within 7 steps (or shoot them), then chase you. They hit for 8. They never leave their cave. When killed, a new one crawls out every 40 seconds (never right next to you). Half drop 1-3 silver.
  - At night, if you're down in a mine, the night zombies come to the top of its ramp and then down after you. They walk over the roofs, not through them.
  - The camera stays under the roof while you're in a mine.
  - Ship repair is now 150 gold (no more parts). Press E at the ship to pay with the coins you carry (silver counts: 10 silver = 1 gold). You can pay a bit at a time.
  - Crystals sell for 5 silver each (paid in gold + silver).

- **Quest givers in the wild land (2026-11-24)** - `src/quests.js`
  - 4 strangers camp outside town (tent + campfire that glows at night). A spinning yellow ❗ floats over them when they have a quest. Press E to talk.
  - Prospector Gil (by Glowstone Mine): bring 25 crystals (15 gold), then 40 crystals (25 gold).
  - Ranger Nyx (by Deep Hollow Mine): take down 6 mine zombies (15 gold), then 12 (30 gold).
  - Old Moss (by Old Shaft Mine): bring a Moonberry pie, Roast ham and Whole cheese wheel (12 gold), then defeat Big Rotten (40 gold).
  - Captain Zara (next to your ship): find 3 treasure chests with a golden glow beam in the wild land (25 gold, plus 3-8 silver in each chest), then take down 10 zombies on zombie night (25 gold).
  - 212 gold in total. Your active quests show in a box at the bottom left with progress. Quest progress is saved.

## Untested by a human
- How the controls *feel* (speed, jump height, mouse sensitivity).
- Camera can go inside trees or through house walls when it is right behind one.
- How walking around inside houses feels.
- Whether the bigger town lags on Philip's computer (about 630,000 triangles in the scene now).
- Crime and police: is it too hard or too easy? Things to try: rob a citizen, rob a shopkeeper, rob the bank and grab the vault gold, shoot an alien, then run and hide. Numbers are easy to change at the top of `src/crime.js`.
- Is the night bright enough now? Light strength is at the top of `src/lamps.js`.
- Small robbery with no police nearby (the "someone told the police later" part was not tested automatically).
- Saving: close the game in the middle of something and open it again. Does everything come back?
- Is 150 gold for the ship too much or too little? (`REPAIR_GOLD` in `src/ship.js`)
- Quests: are the rewards right? Can you find all 4 strangers and the 3 chests?
- Mines: how do the mine zombies feel? Too many, too few? (`ZOMBIES_PER_MINE` in `src/mines.js`, `MINE_NOTICE` in `src/zombies.js`)
- Barricades: does placing them in front of you feel right? Can you trap zombies behind them?
- Zombie night: too hard or too easy? Numbers are at the top of `src/zombies.js` (how many, how fast, damage).
- Police run straight at you when they can see you, so they might sometimes clip through a corner of a building.

## Ideas that were never built (project is finished)
- Health and oxygen
