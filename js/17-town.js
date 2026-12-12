'use strict';
/* =========================================================================
   17. TOWN: EMBERFALL
   ========================================================================= */

const FACILITIES = [
  { id: 'temple', name: 'Temple of the Dawn', tagline: 'Blessings and resurrection', keeper: 'priestess', keeperName: 'Sister Maelis', keeperRole: 'High Priestess',
    rect: { x: 30, y: 120, w: 175, h: 262 }, interior: ['#3a3450', '#1d1828'] },
  { id: 'guild', name: "Adventurers' Guild", tagline: 'Bounties for brave souls', keeper: 'guildmaster', keeperName: 'Captain Harrow', keeperRole: 'Guildmaster',
    rect: { x: 213, y: 232, w: 160, h: 150 }, interior: ['#3a3226', '#1c1712'] },
  { id: 'inn', name: 'The Rusty Flagon', tagline: 'Rest, food and rumours', keeper: 'innkeeper', keeperName: 'Old Bess', keeperRole: 'Innkeeper',
    rect: { x: 383, y: 192, w: 236, h: 190 }, interior: ['#4a2e1e', '#20140c'] },
  { id: 'training', name: 'Hall of Valor', tagline: 'Turn experience into levels', keeper: 'trainer', keeperName: 'Sergeant Kord', keeperRole: 'Weapons Master',
    rect: { x: 628, y: 248, w: 166, h: 134 }, interior: ['#3a2a2a', '#1a1212'] },
  { id: 'emporium', name: 'Moonlit Emporium', tagline: 'Charms, potions and scrolls', keeper: 'enchantress', keeperName: 'Ysolde', keeperRole: 'Enchantress',
    rect: { x: 803, y: 176, w: 172, h: 206 }, interior: ['#2a2450', '#120f24'] },
  { id: 'forge', name: 'Ironhand Forge', tagline: 'Weapons for every hero', keeper: 'smith', keeperName: 'Durga Ironhand', keeperRole: 'Blacksmith',
    rect: { x: 16, y: 400, w: 224, h: 162 }, interior: ['#4a2a18', '#1c0f08'] },
  { id: 'armory', name: 'Stoutshield Armory', tagline: 'Armour of every weight', keeper: 'armorer', keeperName: 'Tobin Stoutshield', keeperRole: 'Armorer',
    rect: { x: 248, y: 428, w: 182, h: 134 }, interior: ['#33363e', '#16171c'] },
  { id: 'gate', name: 'Dungeon Gate', tagline: 'The way down', keeper: 'guard', keeperName: 'Warden Osk', keeperRole: 'Gatekeeper',
    rect: { x: 760, y: 392, w: 224, h: 170 }, interior: ['#2a2630', '#0e0c12'] },
];
const facilityById = id => FACILITIES.find(f => f.id === id);

const KEEPER_LINES = {
  temple: ['The Dawn watches over all who descend.', 'Light keeps the dark at bay. A blessing, child?', 'No soul is beyond the Dawn\'s reach, for a modest offering.'],
  guild: ['Bounties on the board. Coin for the brave.', 'Bring me proof of the deed and the gold is yours.', 'Three contracts at a time. I don\'t want you overreaching.'],
  inn: ['Sit, sit! You look half-dead, love.', 'Stew\'s hot, beds are warm, rumours are cheap.', 'Another round? The regulars do love to talk.'],
  training: ['Experience means nothing until you drill it into your bones.', 'Show me what the dungeon taught you.', 'Sloppy footwork gets heroes killed. Train.'],
  emporium: ['Trinkets that hum, potions that glow. Look, but mind the cat.', 'A ring for the brave, a scroll for the wise.', 'Everything here is very slightly enchanted.'],
  forge: ['Steel\'s honest. Unlike goblins.', 'A sharper edge, a longer life. Simple sums.', 'Bring me your old blade; I\'ll give you something for it.'],
  armory: ['A good coat of mail is cheaper than a funeral.', 'I\'ll fit anyone, but your mage won\'t move in plate.', 'Trade in the old kit, I\'ll knock it off the price.'],
  gate: ['The gate\'s open. Coming back is your business.', 'Keep the torches lit and your blades sharp.', 'Every floor has stairs up where you arrive. Remember where they are.'],
};

const RUMOURS = [
  'Shield Bash a monster into a pit and it\'s gone for good.',
  'Ogre Warlords mark where they\'ll slam a turn ahead. Step out of the red!',
  'Goblin packs smell you coming. Keep moving or they\'ll catch you in a corridor.',
  'Strike from the opposite side of an ally and you flank: Rogues do double damage.',
  'Fire lingers on the ground. Don\'t let your Mage roast your Fighter.',
  'There\'s a stairway up at the start of every floor.',
  'A Scroll of Recall pulls you out of the dungeon from anywhere.',
  'The deeper you go, the meaner they get, and the richer.',
  'Healing fountains run dry after one drink. Use them wisely.',
  'Kord\'s training isn\'t cheap, but a level is worth every coin.',
];

const town = { open: null, tab: 0, toast: null, line: '', folk: [], layers: null, menuConfirm: 0, heroSel: null, confirmDismiss: null, perkFor: null };

function goToTown(message) {
  screen = 'town';
  town.open = null;
  refillOffers();
  if (!party.recruits.length) refreshRecruits();
  if (!town.folk.length) spawnFolk();
  if (message) townToast(message);
  Save.request();
  Tutorial.trigger('town');
  if (activeHeroes().some(canTrain)) Tutorial.trigger('train');
}

/** Back from the dungeon: town buffs end with the expedition. */
function returnToTown(message) {
  Sound.play('whoosh');
  party.buffs = {};
  refreshAllHeroes();
  refreshRecruits();                                       // new faces at the Guild after every trip
  tidyFloor();                                             // a kept floor waits as the party left it
  dungeon = null;
  goToTown(message);
}

/** Carry on where the party was: mid-expedition in the dungeon (on the same floor, cell and facing) or in town. */
function continueGame() {
  if (!party && Save.data) { party = restoreParty(Save.data); refillOffers(); }
  if (!party) return;
  if (dungeon && explorer) { screen = 'explore'; return; }                                // back from the menu, still down there
  const at = party.location;
  party.location = null;
  if (at && at.place === 'dungeon' && activeHeroes().some(h => h.hp > 0)) {
    let floor = null;
    try { floor = at.floor ? unpackFloor(at.depth, at.floor) : null; } catch (e) { /* made anew */ }
    enterFloor(at.depth, at, false, { floor, resumed: true });
    return;
  }
  if (party.buffs.shrine) { delete party.buffs.shrine; refreshAllHeroes(); }              // shrine blessings end with the expedition
  goToTown('Welcome back to Emberfall.');
}

/**
 * Down the dungeon: 'recall' goes back to where the last Scroll of Recall was read (the point is used up).
 * A number enters that floor's start; the gate only offers depth 1, the balance sims use others.
 */
function enterDungeon(where = 1) {
  if (!activeHeroes().some(h => h.hp > 0)) return;
  town.open = null;
  const point = where === 'recall' ? party.recallPoint : null;
  if (point) { party.recallPoint = null; enterFloor(point.depth, point); }
  else enterFloor(where === 'recall' ? 1 : where);
}

function openFacility(id) {
  town.open = id;
  town.perkFor = null;
  town.toast = null;
  town.tab = 0;
  town.line = pick(KEEPER_LINES[id]);
}

function townToast(text) {
  town.toast = { text, until: performance.now() + 3200 };
}

/** The keeper reacts in the speech bubble; a toast confirms the deal. */
function shopSay(line, toast) {
  town.line = line;
  if (toast) Sound.play('coins');
  if (toast) townToast(toast);
}

const innCost = () => Math.max(8, rosterHeroes().reduce((s, h) => s + (h.hp > 0 ? 4 * h.level : 0), 0));
const resurrectCost = hero => 40 * hero.level;

/* ---- townsfolk ---- */

const FOLK_LOOKS = {
  villager: { skin: '#e8bf98', tunic: '#8a6a3a', sleeve: '#7a5a30', legs: '#4a3a2a', boots: '#2a2018', top: -46,
    hat(g) { g.fillStyle = '#d8c070'; g.beginPath(); g.ellipse(1, -43, 11, 3, 0, 0, TAU); g.fill(); g.beginPath(); g.arc(1, -43, 6.5, Math.PI, 0); g.fill(); } },
  merchant: { skin: '#f0c8a8', tunic: '#3e7a5a', sleeve: '#336a4c', robe: true, top: -46,
    hat(g) { g.fillStyle = '#a83a3a'; g.beginPath(); g.arc(1, -40, 8.6, Math.PI * 0.9, Math.PI * 2.1); g.fill(); } },
  townguard: { skin: '#e0b896', tunic: '#3a4a6a', sleeve: '#8c9bb0', legs: '#2a2a3a', boots: '#2a1e14', top: -52,
    hat(g) { g.fillStyle = '#9aa6b6'; g.beginPath(); g.arc(1, -39, 9, Math.PI, 0); g.fill(); polygon(g, [[-9, -39], [11, -39], [1, -36]], '#8c96a6'); },
    weapon(g) { limb(g, 0, 10, 1, -30, 2, '#6b4a2a'); polygon(g, [[-1.5, -30], [3.5, -30], [1, -38]], '#cfd6db'); } },
  child: { skin: '#f0c8a8', tunic: '#c06a3a', sleeve: '#a85a30', legs: '#5a4a3a', boots: '#3a2a1e', top: -46 },
};

function spawnFolk() {
  const lanes = [
    { look: 'villager', y: 404, min: 250, max: 760 },
    { look: 'merchant', y: 426, min: 440, max: 740 },
    { look: 'townguard', y: 448, min: 450, max: 750 },
    { look: 'child', y: 418, min: 300, max: 700, size: 0.72, speed: 46 },
    { look: 'villager', y: 466, min: 450, max: 740 },
  ];
  town.folk = lanes.map(l => ({ ...l, x: rand(l.min, l.max), dir: Math.random() < 0.5 ? -1 : 1, speed: l.speed || rand(16, 26), pause: rand(0, 2), size: l.size || 0.9 }));
}

function updateTown(dt) {
  for (const f of town.folk) {
    if (f.pause > 0) { f.pause -= dt; continue; }
    f.x += f.dir * f.speed * dt;
    if (f.x < f.min || f.x > f.max) { f.dir *= -1; f.x = clamp(f.x, f.min, f.max); }
    else if (Math.random() < dt * 0.12) f.pause = rand(1, 3.5);
    else if (Math.random() < dt * 0.05) f.dir *= -1;
  }
}
