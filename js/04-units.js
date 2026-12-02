'use strict';
/* =========================================================================
   4. UNIT TYPES & ENCOUNTERS
   ========================================================================= */

const UNIT_TYPES = {
  // ---- heroes ----
  fighter: {
    name: 'Fighter', team: 'hero', role: 'Tank', hp: 24, move: 3, armor: 1, initiative: 4, color: '#3f8be0',
    attack: { name: 'Strike', damage: 6, minRange: 1, maxRange: 1 },
    skill: 'shieldBash',
    blurb: 'Tough front-liner. Hold chokepoints and bash enemies into pits.',
  },
  rogue: {
    name: 'Rogue', team: 'hero', role: 'Flanker', hp: 16, move: 4, armor: 0, initiative: 6, color: '#b57bff',
    attack: { name: 'Stab', damage: 5, minRange: 1, maxRange: 1 },
    flankMultiplier: 2,
    skill: 'spikeTrap',
    blurb: 'Fast flanker. Flanked targets take double damage.',
  },
  ranger: {
    name: 'Ranger', team: 'hero', role: 'Archer', hp: 16, move: 3, armor: 0, initiative: 5, color: '#4fbf6b',
    attack: { name: 'Shoot', damage: 4, minRange: 2, maxRange: 5, projectile: 'arrow' },
    skill: 'volley',
    blurb: 'Long-range damage. Needs line of sight; weak up close.',
  },
  mage: {
    name: 'Mage', team: 'hero', role: 'Blaster', hp: 12, move: 3, armor: 0, initiative: 3, color: '#ff9a3c',
    attack: { name: 'Magic Bolt', damage: 4, minRange: 1, maxRange: 3, projectile: 'bolt' },
    skill: 'fireball',
    blurb: 'Area damage and fire. Fragile.',
  },
  cleric: {
    name: 'Cleric', team: 'hero', role: 'Healer', hp: 18, move: 3, armor: 1, initiative: 3, color: '#e8c860',
    attack: { name: 'Mace', damage: 4, minRange: 1, maxRange: 1 },
    skill: 'mend',
    blurb: 'Healer. Mends an ally\'s wounds from a distance.',
  },
  paladin: {
    name: 'Paladin', team: 'hero', role: 'Holy tank', hp: 22, move: 3, armor: 2, initiative: 2, color: '#9ab8e8',
    attack: { name: 'Holy Blade', damage: 5, minRange: 1, maxRange: 1 },
    skill: 'smite',
    blurb: 'Heavily armoured. Smites a foe and is healed by the blow.',
  },
  barbarian: {
    name: 'Barbarian', team: 'hero', role: 'Bruiser', hp: 26, move: 4, armor: 0, initiative: 4, color: '#c0603a',
    attack: { name: 'Greataxe', damage: 7, minRange: 1, maxRange: 1 },
    skill: 'whirlwind',
    blurb: 'Hits hardest of all. Whirlwind strikes every adjacent enemy.',
  },
  monk: {
    name: 'Monk', team: 'hero', role: 'Skirmisher', hp: 21, move: 5, armor: 0, initiative: 7, color: '#e09a3a',
    attack: { name: 'Palm Strike', damage: 4, minRange: 1, maxRange: 1 },
    skill: 'flurry',
    blurb: 'Fastest hero. Flurry of Blows lands three quick strikes.',
  },
  bard: {
    name: 'Bard', team: 'hero', role: 'Support', hp: 18, move: 4, armor: 0, initiative: 5, color: '#d86aa8',
    attack: { name: 'Rapier', damage: 4, minRange: 1, maxRange: 1 },
    skill: 'song',
    blurb: 'Rallying Song heals every ally close by.',
  },
  druid: {
    name: 'Druid', team: 'hero', role: 'Controller', hp: 18, move: 3, armor: 1, initiative: 4, color: '#6aa84a',
    attack: { name: 'Thorn Whip', damage: 4, minRange: 1, maxRange: 3, projectile: 'thorn' },
    skill: 'entangle',
    blurb: 'Roots whole groups of enemies in place.',
  },
  necromancer: {
    name: 'Necromancer', team: 'hero', role: 'Drainer', hp: 13, move: 3, armor: 0, initiative: 3, color: '#7a4ab8',
    attack: { name: 'Shadow Bolt', damage: 4, minRange: 1, maxRange: 3, projectile: 'shadow' },
    skill: 'drain',
    blurb: 'Drains life from foes to heal itself.',
  },

  // ---- enemies ----
  goblin: {
    name: 'Goblin', team: 'enemy', size: 0.88, hp: 8, move: 4, armor: 0, initiative: 5, color: '#7bc043', ai: 'melee',
    attack: { name: 'Stab', damage: 3, minRange: 1, maxRange: 1 },
    cowardly: true, trait: 'Goes for weak heroes, and flees when badly hurt.',
  },
  archer: {
    name: 'Skeleton Archer', team: 'enemy', hp: 7, move: 3, armor: 0, initiative: 4, color: '#e8e4d0', ai: 'ranged',
    attack: { name: 'Shoot', damage: 3, minRange: 2, maxRange: 4, projectile: 'arrow' },
    trait: 'Keeps out of sword reach and shoots the weakest hero it can see.',
  },
  orc: {
    name: 'Orc Brute', team: 'enemy', hp: 16, move: 3, armor: 1, initiative: 2, color: '#5f7a3a', ai: 'melee',
    attack: { name: 'Cleave', damage: 5, minRange: 1, maxRange: 1 },
    trait: 'Slow and tough. Hits hard and loves a flank.',
  },
  shaman: {
    name: 'Goblin Shaman', team: 'enemy', size: 0.9, hp: 9, move: 3, armor: 0, initiative: 4, color: '#5aa86a', ai: 'support',
    attack: { name: 'Hex Bolt', damage: 3, minRange: 1, maxRange: 3, projectile: 'shadow' },
    trait: 'Heals wounded allies from a distance, and wards those in the thick of it with a shield. Kill it first.',
  },
  spider: {
    name: 'Cave Spider', team: 'enemy', hp: 10, move: 4, armor: 0, initiative: 6, color: '#8a4aa8', ai: 'spider',
    attack: { name: 'Venom Bite', damage: 3, minRange: 1, maxRange: 1 },
    poison: { damage: 2, turns: 2 },
    trait: 'Webs a hero from range so they can\'t move. Its bite poisons.',
  },
  ghost: {
    name: 'Ghost', team: 'enemy', hp: 11, move: 4, armor: 1, initiative: 5, color: '#a8c8e8', ai: 'melee',
    attack: { name: 'Chill Touch', damage: 4, minRange: 1, maxRange: 1 },
    phasing: true, inflict: { id: 'slow', turns: 1 }, trait: 'Drifts straight through walls and over pits. Its chill touch Slows.',
  },
  bloat: {
    name: 'Plague Bloat', team: 'enemy', size: 1.05, hp: 12, move: 2, armor: 0, initiative: 2, color: '#8aa84a', ai: 'melee',
    attack: { name: 'Slam', damage: 3, minRange: 1, maxRange: 1 },
    explodes: 5, trait: 'Bursts when killed, hurting everyone next to it. Best killed from range.',
  },

  // ---- the locals: one for each part of the dungeon, built around its hazard ----
  rat: {
    name: 'Giant Rat', team: 'enemy', size: 0.72, hp: 6, move: 5, armor: 0, initiative: 7, color: '#8a7a6a', ai: 'melee',
    attack: { name: 'Gnaw', damage: 2, minRange: 1, maxRange: 1 },
    pack: true, trait: 'Fast and feeble alone, but bites 1 harder for every other rat beside its target. Break up the pack.',
  },
  sapper: {
    name: 'Goblin Sapper', team: 'enemy', size: 0.9, hp: 8, move: 3, armor: 0, initiative: 4, color: '#c09a3a', ai: 'bomber',
    attack: { name: 'Pick', damage: 3, minRange: 1, maxRange: 1 },
    bomb: { damage: 4, minRange: 2, maxRange: 4, cooldown: 3 },
    trait: 'Keeps its distance and lobs a bomb at clustered heroes: it hits a hex and all six around it, goblins included.',
  },
  gravehook: {
    name: 'Gravehook', team: 'enemy', hp: 12, move: 3, armor: 1, initiative: 3, color: '#a8a89a', ai: 'hooker',
    attack: { name: 'Rusty Hook', damage: 3, minRange: 1, maxRange: 1 },
    hook: { minRange: 2, maxRange: 4, pull: 2, cooldown: 3 },
    trait: 'Throws a chain hook that drags a hero up to two hexes toward it, out of formation. It never drags anyone into a pit.',
  },
  lurker: {
    name: 'Mire Lurker', team: 'enemy', hp: 14, move: 3, armor: 0, initiative: 4, color: '#4a8a7a', ai: 'melee',
    attack: { name: 'Drag Under', damage: 4, minRange: 1, maxRange: 1 },
    aquatic: true, trait: 'Wades freely, takes half damage and heals 3 HP a turn while standing in water. Fight it on dry ground.',
  },
  imp: {
    name: 'Fire Imp', team: 'enemy', size: 0.74, hp: 7, move: 4, armor: 0, initiative: 6, color: '#ff7a30', ai: 'melee',
    attack: { name: 'Searing Claw', damage: 3, minRange: 1, maxRange: 1 },
    fireproof: true, trail: true, trait: 'Unharmed by fire and lava, and leaves a trail of flames wherever it scurries.',
  },
  bat: {
    name: 'Vampire Bat', team: 'enemy', size: 0.7, hp: 5, move: 6, armor: 0, initiative: 8, color: '#5a3a4a', ai: 'melee',
    attack: { name: 'Blood Drain', damage: 2, minRange: 1, maxRange: 1 },
    drain: 2, trait: 'Very fast and very frail. Every bite heals it by 2. Swat it before it gorges.',
  },
  troll: {
    name: 'Cave Troll', team: 'enemy', size: 1.1, hp: 18, move: 3, armor: 1, initiative: 2, color: '#6a7a5a', ai: 'melee',
    attack: { name: 'Smash', damage: 5, minRange: 1, maxRange: 1 },
    regen: 2, trait: 'Regrows 2 HP every turn, unless it was burned since its last turn. Bring fire.',
  },
  zombie: {
    name: 'Rotting Zombie', team: 'enemy', hp: 16, move: 2, armor: 0, initiative: 1, color: '#7a8a6a', ai: 'melee',
    attack: { name: 'Rotten Grip', damage: 4, minRange: 1, maxRange: 1 },
    inflict: { id: 'weak', turns: 1 }, trait: 'Slow and tireless. Its rotten grip Weakens whoever it catches.',
  },
  siren: {
    name: 'Drowned Siren', team: 'enemy', hp: 9, move: 3, armor: 0, initiative: 5, color: '#5ab8c8', ai: 'ranged',
    attack: { name: 'Luring Song', damage: 2, minRange: 2, maxRange: 4, projectile: 'shadow' },
    aquatic: true, inflict: { id: 'slow', turns: 1 }, trait: 'Sings from afar and Slows whoever hears it. Like the lurkers, it is hard to hurt in water.',
  },
  golem: {
    name: 'Magma Golem', team: 'enemy', size: 1.15, hp: 20, move: 2, armor: 2, initiative: 1, color: '#c0502a', ai: 'melee',
    attack: { name: 'Molten Slam', damage: 5, minRange: 1, maxRange: 1 },
    fireproof: true, deathFire: true, trait: 'Heavily armoured and fireproof. When it breaks, it sets its hex and everything around it on fire.',
  },

  // ---- floor bosses (they rotate with depth) ----
  ogre: {
    name: 'Ogre Warlord', team: 'enemy', hp: 30, move: 2, armor: 1, initiative: 1, color: '#8a5a3a', ai: 'melee',
    attack: { name: 'Club', damage: 6, minRange: 1, maxRange: 1 },
    boss: true, large: true, size: 1.55, bossHpScale: 1,
    bossPower: { name: 'Ground Slam', label: 'SLAM', damage: 7, color: '#ff8a30', verb: 'raises its club', reinforce: 'goblin', status: { id: 'stun', turns: 1 } },
    trait: 'Marks a hero and their neighbours for a Ground Slam next turn; anyone caught is Stunned. Calls goblins when hurt.',
  },
  lich: {
    name: 'Lich', team: 'enemy', hp: 26, move: 2, armor: 1, initiative: 3, color: '#7a5ac8', ai: 'ranged',
    attack: { name: 'Soul Bolt', damage: 5, minRange: 2, maxRange: 5, projectile: 'shadow' },
    boss: true, large: true, size: 1.35, bossHpScale: 0.85,
    bossPower: { name: 'Death Ring', label: 'DOOM', damage: 6, color: '#c08aff', verb: 'begins a death chant', reinforce: 'archer', status: { id: 'weak', turns: 2 } },
    trait: 'Shoots from afar and marks a Death Ring for next turn; anyone caught is Weakened. Raises skeletons when hurt.',
  },
  spiderQueen: {
    name: 'Spider Queen', team: 'enemy', hp: 30, move: 3, armor: 1, initiative: 4, color: '#6a2a8a', ai: 'spider',
    attack: { name: 'Fangs', damage: 5, minRange: 1, maxRange: 1 },
    poison: { damage: 3, turns: 2 },
    boss: true, large: true, size: 1.6, bossHpScale: 0.95,
    bossPower: { name: 'Venom Spray', label: 'VENOM', damage: 4, color: '#9aff5a', poison: { damage: 2, turns: 3 }, verb: 'rears back to spray venom', reinforce: 'spider' },
    trait: 'Webs, poisons, and sprays venom on a marked area. Calls spiders when hurt.',
  },

  // ---- the final boss, alone at the bottom of the dungeon ----
  emberKing: {
    name: 'The Ember King', team: 'enemy', hp: 60, move: 3, armor: 2, initiative: 3, color: '#ff6a20', ai: 'melee',
    attack: { name: 'Molten Fist', damage: 7, minRange: 1, maxRange: 1 },
    boss: true, final: true, large: true, size: 1.75, bossHpScale: 2.4,
    bossPower: { name: 'Meteor Storm', label: 'METEOR', damage: 6, color: '#ff6a20', verb: 'calls down a storm of embers', reinforce: 'imp',
      zones: 2, ignite: true, phases: [0.66, 0.33] },
    fireproof: true, trait: 'The final foe. Marks two blast zones every turn and leaves them burning. Calls Fire Imps twice as it weakens.',
  },
};

const BOSS_ROTATION = ['ogre', 'lich', 'spiderQueen'];

/** Where the party starts a battle, in party order (front line first). */
const HERO_SLOTS = [{ c: 1, r: 3 }, { c: 1, r: 1 }, { c: 0, r: 4 }, { c: 0, r: 2 }];
/** Where a boss stands at the start of a fight. */
const BOSS_CELL = Object.freeze({ c: 7, r: 2 });
const CLASSIC_LINEUP = ['fighter', 'rogue', 'ranger', 'mage'];

const ENCOUNTERS = {
  skirmish: {
    label: 'Skirmish',
    subtitle: 'A random warband from the dungeon',
    enemies: ['goblin', 'goblin', 'goblin', 'archer', 'orc'],
    roll: () => ({ enemies: Array.from({ length: 5 }, () => pick(['goblin', 'goblin', 'archer', 'orc', 'shaman', 'spider', 'ghost', 'bloat', 'bat', 'zombie', 'troll'])) }),
  },
  boss: {
    label: 'Boss Fight',
    subtitle: 'A random floor boss: Ogre Warlord, Lich or Spider Queen',
    boss: { type: 'ogre', cell: BOSS_CELL },
    enemies: ['archer', 'goblin'],
    roll: () => { const type = pick(BOSS_ROTATION); return { boss: { type, cell: BOSS_CELL }, enemies: bossEscort(1, type) }; },
  },
};

const ENEMY_ZONE = { minC: 7, maxC: 9 };         // enemies spawn here
const OBSTACLE_ZONE = { minC: 2, maxC: 6 };     // walls and pits only appear here
