'use strict';
/* =========================================================================
   16. PROGRESSION: HEROES, GEAR, QUESTS & SAVING
   Everything that survives between expeditions lives in `party`, a plain
   JSON object, so it can be saved as-is. Heroes are individuals (an id and
   a class), so a party can hold any mix of classes, duplicates included.
   ========================================================================= */

/** Class rules outside combat: weapon family, heaviest armour, HP per level, and names for recruits. */
const CLASSES = {
  fighter:     { weapon: 'sword', alt: 'axe',  armor: 'heavy',  hpGrowth: 5, names: ['Brann', 'Hilde', 'Corwin', 'Tamsin', 'Garrick'] },
  paladin:     { weapon: 'sword', alt: 'mace',  armor: 'heavy',  hpGrowth: 5, names: ['Aldric', 'Seraphine', 'Tobias', 'Elowen', 'Cassian'] },
  barbarian:   { weapon: 'axe', alt: 'sword',    armor: 'medium', hpGrowth: 6, names: ['Ragna', 'Thorg', 'Ulfa', 'Krag', 'Brynja'] },
  cleric:      { weapon: 'mace', alt: 'staff',   armor: 'heavy',  hpGrowth: 3, names: ['Maren', 'Benedict', 'Ilse', 'Osric', 'Celestine'] },
  monk:        { weapon: 'wraps', alt: 'staff',  armor: 'light',  hpGrowth: 3, names: ['Lin', 'Tashi', 'Kesh', 'Mei', 'Oren'] },
  rogue:       { weapon: 'dagger', alt: 'bow', armor: 'medium', hpGrowth: 3, names: ['Vex', 'Nyx', 'Silas', 'Wren', 'Kestrel'] },
  bard:        { weapon: 'dagger', alt: 'sword', armor: 'light',  hpGrowth: 3, names: ['Pip', 'Lyra', 'Jasper', 'Fenna', 'Rook'] },
  ranger:      { weapon: 'bow', alt: 'dagger',    armor: 'medium', hpGrowth: 3, names: ['Lira', 'Hawke', 'Sorrel', 'Ash', 'Briar'] },
  druid:       { weapon: 'staff', alt: 'mace',  armor: 'medium', hpGrowth: 3, names: ['Fern', 'Oakley', 'Moss', 'Thalia', 'Bramble'] },
  mage:        { weapon: 'staff', alt: 'dagger',  armor: 'light',  hpGrowth: 2, names: ['Oswin', 'Isolde', 'Quill', 'Mirela', 'Alaric'] },
  necromancer: { weapon: 'staff', alt: 'dagger',  armor: 'light',  hpGrowth: 2, names: ['Morwen', 'Vane', 'Corvus', 'Hesk', 'Grimm'] },
};
const CLASS_ORDER = Object.keys(CLASSES);
const PARTY_SIZE = 4;          // heroes who go into the dungeon
const ROSTER_LIMIT = 8;        // heroes on the books, party plus reserve
const WEAPON_FAMILY_NAMES = { sword: 'swords', axe: 'axes', mace: 'maces', wraps: 'fist wraps', dagger: 'daggers', bow: 'bows', staff: 'staves' };
const BASE_WEAPON = { sword: 'longsword', axe: 'battleaxe', mace: 'ironMace', wraps: 'clothWraps', dagger: 'twinDaggers', bow: 'huntingBow', staff: 'oakStaff' };

const MAX_LEVEL = 10;
const xpToNext = level => 60 + level * 40;                         // XP needed to train from `level`
const trainingCost = level => 30 * level;
const recruitPrice = hero => 40 + 45 * (hero.level - 1);
const MAX_CARRY = 9;                                               // per consumable

const ENEMY_REWARDS = {
  goblin: { gold: 6, xp: 10 },
  archer: { gold: 8, xp: 12 },
  orc: { gold: 14, xp: 22 },
  shaman: { gold: 11, xp: 16 },
  spider: { gold: 9, xp: 14 },
  ghost: { gold: 12, xp: 18 },
  bloat: { gold: 10, xp: 15 },
  rat: { gold: 4, xp: 6 },
  sapper: { gold: 10, xp: 14 },
  gravehook: { gold: 12, xp: 17 },
  lurker: { gold: 12, xp: 18 },
  imp: { gold: 9, xp: 13 },
  bat: { gold: 4, xp: 7 },
  troll: { gold: 16, xp: 24 },
  zombie: { gold: 11, xp: 16 },
  siren: { gold: 11, xp: 16 },
  golem: { gold: 16, xp: 25 },
  ogre: { gold: 60, xp: 90 },
  lich: { gold: 70, xp: 100 },
  spiderQueen: { gold: 65, xp: 95 },
};

const WEIGHT_RANK = { light: 0, medium: 1, heavy: 2 };

/**
 * Equipment. Stat keys: dmg (attack damage), power (skill power), range (attack range),
 * hp (max HP), armor, move, init (initiative). Weapons belong to a family that some
 * classes can use (see CLASSES); armour has a weight, limited by class.
 */
const ITEMS = {
  // ---- swords: Fighter, Paladin ----
  longsword:      { name: 'Longsword', slot: 'weapon', family: 'sword', icon: 'sword', price: 0 },
  broadsword:     { name: 'Steel Broadsword', slot: 'weapon', family: 'sword', icon: 'sword', price: 70, dmg: 2 },
  greatsword:     { name: 'Runed Greatsword', slot: 'weapon', family: 'sword', icon: 'sword', price: 240, dmg: 4, power: 1 },
  dragonblade:    { name: 'Dragonbone Blade', slot: 'weapon', family: 'sword', icon: 'sword', price: 620, dmg: 6, power: 2, armor: 1 },
  // ---- axes: Barbarian ----
  battleaxe:      { name: 'Battleaxe', slot: 'weapon', family: 'axe', icon: 'axe', price: 0 },
  beardedAxe:     { name: 'Bearded Axe', slot: 'weapon', family: 'axe', icon: 'axe', price: 70, dmg: 2 },
  ravager:        { name: 'Ravager', slot: 'weapon', family: 'axe', icon: 'axe', price: 240, dmg: 4, power: 1 },
  worldsplitter:  { name: 'Worldsplitter', slot: 'weapon', family: 'axe', icon: 'axe', price: 620, dmg: 6, power: 2, hp: 4 },
  // ---- maces: Cleric ----
  ironMace:       { name: 'Iron Mace', slot: 'weapon', family: 'mace', icon: 'mace', price: 0 },
  flangedMace:    { name: 'Flanged Mace', slot: 'weapon', family: 'mace', icon: 'mace', price: 70, dmg: 1, power: 1 },
  sunforgedMace:  { name: 'Sunforged Mace', slot: 'weapon', family: 'mace', icon: 'mace', price: 240, dmg: 2, power: 2, armor: 1 },
  dawnbringer:    { name: 'Dawnbringer', slot: 'weapon', family: 'mace', icon: 'mace', price: 620, dmg: 3, power: 3, hp: 5 },
  // ---- fist wraps: Monk ----
  clothWraps:     { name: 'Cloth Wraps', slot: 'weapon', family: 'wraps', icon: 'fist', price: 0 },
  ironKnuckles:   { name: 'Iron Knuckles', slot: 'weapon', family: 'wraps', icon: 'fist', price: 65, dmg: 2 },
  tigerClaws:     { name: 'Tiger Claws', slot: 'weapon', family: 'wraps', icon: 'fist', price: 230, dmg: 3, init: 2, power: 1 },
  dragonFists:    { name: 'Dragon Fists', slot: 'weapon', family: 'wraps', icon: 'fist', price: 600, dmg: 5, power: 2, move: 1 },
  // ---- daggers: Rogue, Bard ----
  twinDaggers:    { name: 'Twin Daggers', slot: 'weapon', family: 'dagger', icon: 'dagger', price: 0 },
  serratedKnives: { name: 'Serrated Knives', slot: 'weapon', family: 'dagger', icon: 'dagger', price: 65, dmg: 2 },
  shadowFangs:    { name: 'Shadow Fangs', slot: 'weapon', family: 'dagger', icon: 'dagger', price: 230, dmg: 3, init: 3 },
  venomkiss:      { name: 'Venomkiss Blades', slot: 'weapon', family: 'dagger', icon: 'dagger', price: 600, dmg: 5, power: 2 },
  // ---- bows: Ranger ----
  huntingBow:     { name: 'Hunting Bow', slot: 'weapon', family: 'bow', icon: 'bow', price: 0 },
  yewLongbow:     { name: 'Yew Longbow', slot: 'weapon', family: 'bow', icon: 'bow', price: 75, dmg: 1, range: 1 },
  elvenBow:       { name: 'Elven Recurve', slot: 'weapon', family: 'bow', icon: 'bow', price: 250, dmg: 3, range: 1 },
  stormstring:    { name: 'Stormstring', slot: 'weapon', family: 'bow', icon: 'bow', price: 640, dmg: 5, range: 1, power: 1 },
  // ---- staves: Mage, Druid, Necromancer ----
  oakStaff:       { name: 'Oak Staff', slot: 'weapon', family: 'staff', icon: 'staff', price: 0 },
  emberStaff:     { name: 'Ember Staff', slot: 'weapon', family: 'staff', icon: 'staff', price: 70, dmg: 1, power: 1 },
  cinderStaff:    { name: 'Staff of Cinders', slot: 'weapon', family: 'staff', icon: 'staff', price: 250, dmg: 2, power: 2 },
  archmageRod:    { name: "Archmage's Rod", slot: 'weapon', family: 'staff', icon: 'staff', price: 650, dmg: 3, power: 3, range: 1 },
  // ---- armour ----
  travelerClothes:{ name: "Traveler's Clothes", slot: 'armor', weight: 'light', icon: 'tunic', price: 0 },
  paddedJerkin:   { name: 'Padded Jerkin', slot: 'armor', weight: 'light', icon: 'tunic', price: 35, hp: 3 },
  wardedRobes:    { name: 'Warded Robes', slot: 'armor', weight: 'light', icon: 'robe', price: 180, armor: 1, hp: 3 },
  leatherArmor:   { name: 'Leather Armor', slot: 'armor', weight: 'medium', icon: 'armor', price: 70, armor: 1 },
  studdedLeather: { name: 'Studded Leather', slot: 'armor', weight: 'medium', icon: 'armor', price: 150, armor: 1, hp: 5 },
  elvenMail:      { name: 'Elven Mail', slot: 'armor', weight: 'medium', icon: 'armor', price: 430, armor: 2, hp: 3 },
  chainmail:      { name: 'Chainmail', slot: 'armor', weight: 'heavy', icon: 'armor', price: 170, armor: 2 },
  plateArmor:     { name: 'Plate Armor', slot: 'armor', weight: 'heavy', icon: 'armor', price: 460, armor: 3, hp: 6 },
  // ---- trinkets (anyone) ----
  ringOfVigor:    { name: 'Ring of Vigor', slot: 'trinket', icon: 'ring', color: '#e0414a', price: 90, hp: 5 },
  quickfeather:   { name: 'Quickfeather Charm', slot: 'trinket', icon: 'feather', color: '#9ad8ff', price: 80, init: 2 },
  amuletOfWarding:{ name: 'Amulet of Warding', slot: 'trinket', icon: 'amulet', color: '#5ac8ff', price: 160, armor: 1 },
  bootsOfStriding:{ name: 'Boots of Striding', slot: 'trinket', icon: 'boots', price: 190, move: 1 },
  ringOfMight:    { name: 'Ring of Might', slot: 'trinket', icon: 'ring', color: '#ffd35a', price: 220, dmg: 1, power: 1 },
  heartstone:     { name: 'Heartstone Pendant', slot: 'trinket', icon: 'amulet', color: '#ff6a8a', price: 520, hp: 10, armor: 1 },
};

const CONSUMABLES = {
  potion:  { name: 'Healing Potion', price: 25, heal: 12, icon: 'potion', color: '#e0414a', text: 'Heals 12 HP. In battle use the Potion command; between fights, Use it on the Heroes screen (C).' },
  greater: { name: 'Greater Healing Potion', price: 60, heal: 30, icon: 'potion', color: '#b04ad8', text: 'Heals 30 HP. Picked in battle for badly hurt heroes; between fights, Use it on the Heroes screen (C).' },
  recall:  { name: 'Scroll of Recall', price: 45, icon: 'scroll', color: '#e8d9a8', text: 'Read it anywhere in the dungeon to return to town.' },
};

/**
 * Drink a healing potion outside battle (from the Heroes screen). Fallen heroes can't drink: they get up
 * after the next victory or a rest in town. Returns the HP healed, or a reason it can't be used.
 */
function drinkPotion(hero, kind) {
  const potion = CONSUMABLES[kind];
  if (!potion || !potion.heal) return 'That isn\'t a healing potion.';
  if (!(party.items[kind] > 0)) return `No ${potion.name}s left.`;
  if (hero.hp <= 0) return `${hero.name} has fallen: a potion won't wake them. They get up after the next victory, or a rest in town.`;
  if (hero.hp >= hero.maxHp) return `${hero.name} is already at full health.`;
  const healed = Math.min(potion.heal, hero.maxHp - hero.hp);
  party.items[kind]--;
  hero.hp += healed;
  Save.request();
  return healed;
}

const STAT_LABELS = [['dmg', 'dmg'], ['power', 'power'], ['range', 'range'], ['hp', 'HP'], ['armor', 'armor'], ['move', 'move'], ['init', 'initiative'],
  ['leech', 'life per hit'], ['thorns', 'thorns'], ['blazing', 'fire damage']];

function itemStatText(item) {
  const parts = STAT_LABELS.filter(([k]) => item[k]).map(([k, label]) => `+${item[k]} ${label}`);
  if (item.slot === 'armor' && item.weight) parts.push(`${item.weight} armour`);
  return parts.join(' · ');
}

/** Which classes can use a weapon family, e.g. "Fighter, Paladin". */
const weaponFamilies = cls => [CLASSES[cls].weapon, CLASSES[cls].alt].filter(Boolean);
const familyUsers = family => CLASS_ORDER.filter(c => weaponFamilies(c).includes(family)).map(c => UNIT_TYPES[c].name).join(', ');
const familiesText = cls => weaponFamilies(cls).map(f => WEAPON_FAMILY_NAMES[f]).join(' or ');

/**
 * The attack each kind of weapon gives its wielder. Damage starts from the hero's class strength;
 * a weapon from the class's second family is a little less familiar (-1 damage).
 */
const WEAPON_ATTACKS = {
  sword:  { name: 'Slash', min: 1, max: 1, flank: 0.5, about: 'A clean cut. Flanking bonus is bigger with a sword (+100% instead of +50%).' },
  axe:    { name: 'Cleave', min: 1, max: 1, cleave: true, about: 'A heavy swing that also hits one more enemy standing next to both you and your target, for half damage.' },
  mace:   { name: 'Crush', min: 1, max: 1, pierce: 1, about: 'A crushing blow that ignores 1 point of armour. Good against skeletons and armoured brutes.' },
  dagger: { name: 'Twin Strike', min: 1, max: 1, twin: true, about: 'Two quick stabs, each for 60% damage. Best against lightly armoured foes.' },
  wraps:  { name: 'Flurry Jab', min: 1, max: 1, knock: 0.4, about: 'A fast strike with a 40% chance to knock the target back a hex (or crush it against whatever is behind).' },
  bow:    { name: 'Shoot', min: 2, max: 5, projectile: 'arrow', about: 'Long-range arrow. Needs a clear line of sight, and can\'t hit anyone standing right next to you.' },
  staff:  { name: 'Arcane Bolt', min: 1, max: 3, projectile: 'class', ignoreArmor: true, about: 'A short-range magic bolt that ignores armour. Needs a clear line of sight.' },
};

/** The weapon family a hero is holding. */
const heroWeaponFamily = hero => { const w = itemOf(hero.equipment.weapon); return w && w.family ? w.family : CLASSES[hero.cls].weapon; };

/* ---- heroes and the party ---- */

function freshName(p, cls) {
  const taken = new Set([...Object.values(p.heroes), ...(p.recruits || [])].map(h => h.name));
  const free = CLASSES[cls].names.filter(n => !taken.has(n));
  return free.length ? pick(free) : `${pick(CLASSES[cls].names)} ${pick(['the Younger', 'II', 'of Emberfall'])}`;
}

function makeHero(p, cls, level = 1, name = null) {
  const hero = {
    id: `h${p.nextId++}`, cls, name: name || freshName(p, cls), level, xp: 0, hp: 0, maxHp: 0, perks: {},
    equipment: { weapon: BASE_WEAPON[CLASSES[cls].weapon], armor: 'travelerClothes', trinket: null },
  };
  refreshHero(hero, p);
  hero.hp = hero.maxHp;
  return hero;
}

/** A new party from a list of classes (and optional names), in formation order. */
function createParty(lineup = CLASSIC_LINEUP, names = [], mapSize = 'small') {
  const fresh = {
    version: 2, mapSize: applyMapSize(mapSize), heroes: {}, active: [], recruits: [], nextId: 1, gold: 60, stash: [],
    items: { potion: 2, greater: 0, recall: 1 },
    deepest: 0, buffs: {}, quests: [], offers: [], floors: {}, recallPoint: null, location: null,
    ascension: 0, victories: 0, lastVictory: null,
    stats: { kills: {}, bosses: 0, chests: 0, battles: 0, wipes: 0, depthKills: {}, bossesAt: {}, hunts: [] }, nextQuestId: 1,
  };
  lineup.forEach((cls, i) => {
    const hero = makeHero(fresh, cls, 1, names[i]);
    fresh.heroes[hero.id] = hero;
    fresh.active.push(hero.id);
  });
  return fresh;
}

/** Rebuild a saved party, upgrading old saves (one hero per class) and filling in anything newer. */
function restoreParty(saved) {
  if (!Array.isArray(saved.active)) {
    const heroes = {}, active = [];
    for (const [cls, h] of Object.entries(saved.heroes || {})) {
      if (!CLASSES[cls]) continue;
      heroes[`h_${cls}`] = { ...h, id: `h_${cls}`, cls };
      active.push(`h_${cls}`);
    }
    saved = { ...saved, heroes, active };
  }
  const fresh = createParty([]);
  const merged = { ...fresh, ...saved, items: { ...fresh.items, ...saved.items }, stats: { ...fresh.stats, ...saved.stats }, buffs: { ...saved.buffs } };
  merged.stash = (saved.stash || []).filter(e => validEntry(e) && itemOf(e).price > 0).slice(0, STASH_LIMIT);
  merged.mapSize = applyMapSize(saved.mapSize);                                // before the floors, which must fit it
  merged.floors = unpackFloors(saved.floors);                                  // kept floors, as the party left them
  merged.deepest = clamp(Number(saved.deepest) || 0, 0, FINAL_DEPTH);           // older saves could go deeper than the bottom
  const rp = saved.recallPoint;                                                // where the last Scroll of Recall was read
  merged.recallPoint = rp && typeof rp === 'object' && Number.isInteger(rp.depth) && rp.depth >= 1 && rp.depth <= FINAL_DEPTH
    && Number.isInteger(rp.x) && Number.isInteger(rp.y) ? { depth: rp.depth, x: rp.x, y: rp.y, dir: Number.isInteger(rp.dir) ? rp.dir : 0 } : null;
  merged.location = validLocation(saved.location);                             // where the party was when the game closed
  merged.ascension = Math.max(0, Math.floor(Number(saved.ascension) || 0));
  merged.victories = Math.max(0, Math.floor(Number(saved.victories) || 0));
  // bounties: keep only well-formed ones, at most three taken and three posted
  const atDepth = d => Number.isInteger(d) && d >= 1 && d <= FINAL_DEPTH;
  const validQuest = q => q && typeof q === 'object' && ['kill', 'boss', 'chests', 'depth', 'clear', 'hunt'].includes(q.kind)
    && Number.isFinite(q.count) && q.count > 0 && (q.kind !== 'kill' || !!UNIT_TYPES[q.target])
    && (q.kind !== 'clear' || atDepth(q.depth))
    && (q.kind !== 'boss' || q.depth === undefined || (atDepth(q.depth) && !!UNIT_TYPES[q.target]))
    && (q.kind !== 'hunt' || (atDepth(q.depth) && !!UNIT_TYPES[q.target] && typeof q.name === 'string' && Number.isFinite(q.id)
      && Array.isArray(q.escort) && q.escort.every(t => UNIT_TYPES[t])));
  merged.quests = (Array.isArray(saved.quests) ? saved.quests : []).filter(validQuest).slice(0, 3);
  merged.offers = (Array.isArray(saved.offers) ? saved.offers : []).filter(validQuest).slice(0, 3);
  for (const key of ['depthKills', 'bossesAt']) if (!merged.stats[key] || typeof merged.stats[key] !== 'object') merged.stats[key] = {};
  if (!Array.isArray(merged.stats.hunts)) merged.stats.hunts = [];
  merged.nextQuestId = Math.max(1, Math.floor(Number(saved.nextQuestId) || 1), ...[...merged.quests, ...merged.offers].map(q => q.id || 0));
  const repair = h => {
    const base = makeHero(fresh, h.cls);
    const hero = { ...base, ...h, equipment: { ...base.equipment, ...h.equipment } };
    hero.perks = {};
    for (const [level, id] of Object.entries(h.perks || {})) {
      if (perkOptions(hero, Number(level)).includes(id) && Number(level) <= hero.level) hero.perks[level] = id;
    }
    for (const [slot, id] of Object.entries(hero.equipment)) {
      if (id && (!validEntry(id) || itemOf(id).slot !== slot || !canEquip(hero, id))) hero.equipment[slot] = base.equipment[slot];
    }
    return hero;
  };
  merged.heroes = {};
  for (const [id, h] of Object.entries(saved.heroes || {})) if (CLASSES[h.cls]) merged.heroes[id] = repair({ ...h, id });
  merged.recruits = (saved.recruits || []).filter(h => CLASSES[h.cls]).map(repair);
  merged.active = (saved.active || []).filter(id => merged.heroes[id]).slice(0, PARTY_SIZE);
  if (!merged.active.length) merged.active = Object.keys(merged.heroes).slice(0, PARTY_SIZE);
  const numbers = [...Object.keys(merged.heroes), ...merged.recruits.map(h => h.id)].map(id => parseInt(id.slice(1), 10)).filter(n => !isNaN(n));
  merged.nextId = Math.max(saved.nextId || 1, ...numbers.map(n => n + 1), 1);
  for (const hero of [...Object.values(merged.heroes), ...merged.recruits]) refreshHero(hero, merged);
  for (const q of merged.quests) if (!Number.isFinite(q.base)) q.base = questStat(q, merged);
  return merged;
}

const activeHeroes = (p = party) => p.active.map(id => p.heroes[id]).filter(Boolean);
const reserveHeroes = (p = party) => Object.values(p.heroes).filter(h => !p.active.includes(h.id));
const rosterHeroes = (p = party) => [...activeHeroes(p), ...reserveHeroes(p)];
const className = hero => UNIT_TYPES[hero.cls].name;

/** The basic attack a hero makes with the weapon in hand. */
function weaponAttack(hero, def, extraDamage, extraRange) {
  const family = heroWeaponFamily(hero), wa = WEAPON_ATTACKS[family], weapon = itemOf(hero.equipment.weapon);
  const familiar = family === CLASSES[hero.cls].weapon;
  const ranged = wa.max > 1;
  return {
    name: wa.name, family, weaponName: weapon ? weapon.name : '', familiar,
    damage: Math.max(1, def.attack.damage + extraDamage - (familiar ? 0 : 1)),
    minRange: wa.min, maxRange: wa.max + (ranged ? extraRange : 0),
    projectile: wa.projectile === 'class' ? (def.attack.projectile || 'bolt') : wa.projectile,
  };
}

/** A hero's battle stats from class, level, gear and town buffs. */
function heroStats(hero, p = party) {
  const def = UNIT_TYPES[hero.cls];
  const gear = Object.values(hero.equipment).filter(Boolean).map(id => itemOf(id)).filter(Boolean);
  const bonus = key => gear.reduce((sum, item) => sum + (item[key] || 0), 0);
  const growth = hero.level - 1;
  const perks = Object.values(hero.perks || {}).map(id => PERKS[id]).filter(Boolean);
  const perk = key => perks.reduce((sum, p) => sum + (p[key] || 0), 0);
  const talentPerk = perks.find(p => p.talent);
  const shrine = SHRINE_BLESSINGS[p.buffs.shrine] || {};
  return {
    maxHp: def.hp + growth * CLASSES[hero.cls].hpGrowth + bonus('hp') + perk('hp') + (p.buffs.wellFed ? 4 : 0) + (shrine.hp || 0),
    move: def.move + bonus('move') + perk('move') + (shrine.move || 0),
    armor: def.armor + bonus('armor') + perk('armor') + (p.buffs.blessed ? 1 : 0) + (shrine.armor || 0),
    initiative: def.initiative + bonus('init') + perk('init'),
    power: Math.floor(growth / 2) + bonus('power') + perk('power') + (shrine.power || 0),
    skillCooldown: Math.max(1, SKILLS[def.skill].cooldown + perk('cooldown')),
    talent: talentPerk ? talentPerk.talent : null,
    ultimate: hero.level >= ULTIMATE_LEVEL ? CLASS_ULTIMATES[hero.cls] || null : null,
    attack: weaponAttack(hero, def, growth + bonus('dmg') + (shrine.dmg || 0), bonus('range')),
    leech: bonus('leech'), thorns: bonus('thorns'), blazing: bonus('blazing'),
  };
}

/** Recompute max HP after gear, level or buffs change; living heroes gain or lose the difference. */
function refreshHero(hero, p = party) {
  const before = hero.maxHp;
  hero.maxHp = heroStats(hero, p).maxHp;
  if (before && hero.hp > 0) hero.hp = clamp(hero.hp + hero.maxHp - before, 1, hero.maxHp);
}
const refreshAllHeroes = () => [...Object.values(party.heroes), ...party.recruits].forEach(h => refreshHero(h));

function canEquip(hero, id) {
  const item = itemOf(id), rules = CLASSES[hero.cls];
  if (item.slot === 'weapon') return weaponFamilies(hero.cls).includes(item.family);
  if (item.slot === 'armor') return WEIGHT_RANK[item.weight] <= WEIGHT_RANK[rules.armor];
  return true;
}

/* ---- the shared party inventory ("stash") ---- */

const STASH_LIMIT = 25;
const sellValue = id => Math.floor(itemOf(id).price / 2);
const netPrice = (hero, id) => itemOf(id).price;
/** What a hero falls back to when a slot is emptied. Basic gear is never kept in the inventory. */
const fallbackGear = (hero, slot) => (slot === 'weapon' ? BASE_WEAPON[CLASSES[hero.cls].weapon] : slot === 'armor' ? 'travelerClothes' : null);
const isBasic = id => !id || (typeof id === 'string' && itemOf(id).price === 0);

/** Put replaced gear in the inventory; if it's full, sell it on the spot. Returns a note for the player. */
function storeReplaced(id) {
  if (isBasic(id)) return '';
  if (party.stash.length < STASH_LIMIT) { party.stash.push(id); return ` ${itemOf(id).name} went to the party inventory.`; }
  party.gold += sellValue(id);
  return ` Inventory full: ${itemOf(id).name} sold for ${sellValue(id)}g.`;
}

function buyEquipment(hero, id) {
  const item = itemOf(id);
  if (!canEquip(hero, id) || hero.equipment[item.slot] === id || party.gold < item.price) return false;
  party.gold -= item.price;
  const old = hero.equipment[item.slot];
  hero.equipment[item.slot] = id;
  const note = storeReplaced(old);
  refreshHero(hero);
  Save.request();
  return note || true;
}

function equipFromStash(hero, index) {
  const id = party.stash[index];
  if (!id || !canEquip(hero, id)) return false;
  const slot = itemOf(id).slot, old = hero.equipment[slot];
  party.stash.splice(index, 1);
  hero.equipment[slot] = id;
  storeReplaced(old);
  refreshHero(hero);
  Save.request();
  return true;
}

function unequipSlot(hero, slot) {
  const old = hero.equipment[slot];
  if (isBasic(old) || party.stash.length >= STASH_LIMIT) return false;
  hero.equipment[slot] = fallbackGear(hero, slot);
  party.stash.push(old);
  refreshHero(hero);
  Save.request();
  return true;
}

function sellFromStash(index) {
  const id = party.stash[index];
  if (!id) return 0;
  party.stash.splice(index, 1);
  party.gold += sellValue(id);
  Save.request();
  return sellValue(id);
}

/** A random piece of gear for a chest, better the deeper you are; often magical. */
function rollChestGear(depth) {
  if (Math.random() < 0.55) return rollMagicItem(depth);
  const pool = Object.entries(ITEMS).filter(([, it]) => it.price > 0 && it.price <= 120 + depth * 90);
  return pick(pool)[0];
}

/* ---- magic loot: Magic, Rare and Epic items with random bonuses ----
   A magic item is a self-contained object (base item fields plus boosted stats,
   a generated name and a rarity), stored in equipment slots and the inventory
   just like a plain item id. itemOf() resolves either form. */

const itemOf = entry => (typeof entry === 'string' ? ITEMS[entry] : entry || null);

const RARITIES = {
  magic: { label: 'Magic', color: '#5aa8ff', affixes: 1, priceMul: 1.6 },
  rare:  { label: 'Rare',  color: '#ffd35a', affixes: 2, priceMul: 2.4 },
  epic:  { label: 'Epic',  color: '#c08aff', affixes: 3, priceMul: 3.6 },
};
const RARITY_ORDER = ['magic', 'rare', 'epic'];

/** Each affix adds a stat; `t` is the loot tier (deeper floors roll bigger numbers). */
const AFFIXES = [
  { stat: 'dmg',     prefix: 'Keen',      suffix: 'of Slaying',   amount: t => 1 + Math.floor(t * 0.8), slots: ['weapon', 'trinket'] },
  { stat: 'power',   prefix: 'Arcane',    suffix: 'of the Magus', amount: t => 1 + Math.floor(t / 2),   slots: ['weapon', 'trinket'] },
  { stat: 'hp',      prefix: 'Sturdy',    suffix: 'of the Bear',  amount: t => 3 + t * 2,               slots: ['weapon', 'armor', 'trinket'] },
  { stat: 'armor',   prefix: 'Warded',    suffix: 'of Warding',   amount: t => 1 + Math.floor(t / 3),   slots: ['armor', 'trinket'] },
  { stat: 'init',    prefix: 'Alert',     suffix: 'of Haste',     amount: t => 2 + Math.floor(t / 2),   slots: ['weapon', 'armor', 'trinket'] },
  { stat: 'move',    prefix: 'Swift',     suffix: 'of the Wind',  amount: () => 1,                      slots: ['armor', 'trinket'], weight: 0.4 },
  { stat: 'range',   prefix: 'Farsighted', suffix: 'of the Hawk', amount: () => 1,                      slots: ['weapon'], families: ['bow', 'staff'], weight: 0.6 },
  { stat: 'leech',   prefix: 'Vampiric',  suffix: 'of the Leech', amount: t => 2 + Math.floor(t / 2),   slots: ['weapon', 'trinket'] },
  { stat: 'thorns',  prefix: 'Thorned',   suffix: 'of Thorns',    amount: t => 2 + Math.floor(t / 2),   slots: ['armor', 'trinket'] },
  { stat: 'blazing', prefix: 'Blazing',   suffix: 'of Embers',    amount: t => 2 + Math.floor(t / 2),   slots: ['weapon'] },
];

const lootTier = depth => clamp(Math.floor(depth / 2), 0, 6);

/** Roll a rarity; deeper floors make rarer items likelier. minRarity raises the floor (bosses). */
function rollRarity(depth, minRarity = null) {
  const r = Math.random(), epic = 0.04 + depth * 0.012, rare = 0.22 + depth * 0.02;
  let rarity = r < epic ? 'epic' : r < epic + rare ? 'rare' : 'magic';
  if (minRarity && RARITY_ORDER.indexOf(rarity) < RARITY_ORDER.indexOf(minRarity)) rarity = minRarity;
  return rarity;
}

function weightedPick(list) {
  const total = list.reduce((s, a) => s + (a.weight || 1), 0);
  let r = Math.random() * total;
  for (const a of list) { r -= a.weight || 1; if (r <= 0) return a; }
  return list[list.length - 1];
}

/** A random magic item suited to the depth, built on a random base item. */
function rollMagicItem(depth, minRarity = null) {
  const bases = Object.entries(ITEMS).filter(([, it]) => it.price <= 120 + depth * 90);
  const [baseId, base] = pick(bases);
  const rarity = rollRarity(depth, minRarity), tier = lootTier(depth);
  const item = { ...base, base: baseId, rarity, affixes: [] };
  const options = AFFIXES.filter(a => a.slots.includes(base.slot) && (!a.families || a.families.includes(base.family)));
  for (let i = 0; i < RARITIES[rarity].affixes && options.length; i++) {
    const affix = weightedPick(options);
    options.splice(options.indexOf(affix), 1);
    item[affix.stat] = (item[affix.stat] || 0) + affix.amount(tier);
    item.affixes.push(affix.stat);
  }
  const named = item.affixes.map(stat => AFFIXES.find(a => a.stat === stat));
  // Bases that already have "of" in their name (Staff of Cinders) take only a prefix.
  const suffix = named[1] && !/ of /.test(base.name) ? ' ' + named[1].suffix : '';
  item.name = `${named[0] ? named[0].prefix + ' ' : ''}${base.name}${suffix}`;
  item.price = Math.round(Math.max(40, base.price) * RARITIES[rarity].priceMul + item.affixes.length * 20);
  return item;
}

const rarityColor = entry => { const it = itemOf(entry); return it && it.rarity ? RARITIES[it.rarity].color : null; };
const itemTitle = entry => { const it = itemOf(entry); return it.rarity ? `${it.name} (${RARITIES[it.rarity].label})` : it.name; };

/** A saved magic item is trusted only if its base still exists; numbers are cleaned up. */
function validEntry(entry) {
  if (typeof entry === 'string') return !!ITEMS[entry];
  if (!entry || typeof entry !== 'object' || !ITEMS[entry.base] || !RARITIES[entry.rarity]) return false;
  for (const [k] of STAT_LABELS) if (entry[k] != null && !Number.isFinite(entry[k])) return false;
  return typeof entry.name === 'string' && Number.isFinite(entry.price);
}


/** "Damage 6 → 8, HP 24 → 29" for a would-be purchase. */
function equipPreview(hero, id) {
  const slot = itemOf(id).slot, old = hero.equipment[slot];
  const before = heroStats(hero);
  hero.equipment[slot] = id;
  const after = heroStats(hero);
  hero.equipment[slot] = old;
  const rows = [
    ['Damage', before.attack.damage, after.attack.damage], ['Power', before.power, after.power],
    ['Range', before.attack.maxRange, after.attack.maxRange], ['HP', before.maxHp, after.maxHp],
    ['Armor', before.armor, after.armor], ['Move', before.move, after.move], ['Initiative', before.initiative, after.initiative],
    ['Life per hit', before.leech, after.leech], ['Thorns', before.thorns, after.thorns], ['Fire damage', before.blazing, after.blazing],
  ].filter(([, a, b]) => a !== b).map(([label, a, b]) => `${label} ${a} → ${b}`);
  const trade = isBasic(old) ? '' : ` ${itemOf(old).name} goes to the party inventory.`;
  return `${rows.join(', ') || 'No stat change'}.${trade}`;
}

const canTrain = hero => hero.level < MAX_LEVEL && hero.xp >= xpToNext(hero.level);

function trainHero(hero) {
  const cost = trainingCost(hero.level);
  if (!canTrain(hero) || party.gold < cost) return false;
  party.gold -= cost;
  hero.xp -= xpToNext(hero.level);
  hero.level++;
  refreshHero(hero);
  Save.request();
  Sound.play('levelUp');
  return true;
}

/* ---- perks: a choice of two at levels 3, 5, 7 and 9 ---- */

const PERK_LEVELS = [3, 5, 7, 9];
const PERKS = {
  empowered:  { name: 'Empowered', about: s => `+2 skill power: ${s} hits harder or heals more.`, power: 2 },
  quickened:  { name: 'Quickened', about: s => `${s} recharges one turn faster.`, cooldown: -1 },
  mastered:   { name: 'Mastery of', about: s => `+3 skill power for ${s}.`, power: 3 },
  swift:      { name: 'Flowing', about: s => `${s} recharges another turn faster (never below 1 turn).`, cooldown: -1 },
  fleet:      { name: 'Fleet-footed', about: () => '+1 move and +2 initiative.', move: 1, init: 2 },
  titan:      { name: "Titan's Blood", about: () => '+10 max HP and +1 armour.', hp: 10, armor: 1 },
};
// Each class talent is also a level 5 perk, named after it.
for (const [id, t] of Object.entries(TALENTS)) PERKS[id] = { name: t.name, about: () => `Talent (every ${t.cooldown} turns): ${t.summary}`, talent: id };

/** The two perks offered at a level. At level 5, the two talents of the hero's class. */
function perkOptions(hero, level) {
  return { 3: ['empowered', 'quickened'], 5: CLASS_TALENTS[hero.cls] || [], 7: ['mastered', 'swift'], 9: ['fleet', 'titan'] }[level] || [];
}

const heroSkillName = hero => SKILLS[UNIT_TYPES[hero.cls].skill].name;
const perkName = (hero, id) => (['empowered', 'quickened', 'mastered', 'swift'].includes(id) ? `${PERKS[id].name} ${heroSkillName(hero)}` : PERKS[id].name);
const perkAbout = (hero, id) => PERKS[id].about(heroSkillName(hero));
/** The earliest perk level a hero has reached but not chosen yet, or null. */
const pendingPerk = hero => PERK_LEVELS.find(level => level <= hero.level && !(hero.perks || {})[level]) || null;

function choosePerk(hero, level, id) {
  if (pendingPerk(hero) !== level || !perkOptions(hero, level).includes(id)) return false;
  hero.perks = { ...(hero.perks || {}), [level]: id };
  Sound.play('levelUp');
  refreshHero(hero);
  Save.request();
  return true;
}

function grantXp(amount, heroes = activeHeroes()) {
  for (const hero of heroes) if (hero.level < MAX_LEVEL) hero.xp += amount;
}

/* ---- recruiting and the roster (Adventurers' Guild) ---- */

/** Four candidates of different classes, near the party's level. */
function refreshRecruits() {
  const levels = activeHeroes().map(h => h.level);
  const average = levels.length ? levels.reduce((a, b) => a + b, 0) / levels.length : 1;
  const classes = [...CLASS_ORDER].sort(() => Math.random() - 0.5).slice(0, 4);
  party.recruits = [];
  for (const cls of classes) party.recruits.push(makeHero(party, cls, clamp(Math.round(average) - randInt(0, 1), 1, MAX_LEVEL)));
}

function hireRecruit(index) {
  const hero = party.recruits[index];
  if (!hero || Object.keys(party.heroes).length >= ROSTER_LIMIT || party.gold < recruitPrice(hero)) return false;
  party.gold -= recruitPrice(hero);
  party.recruits.splice(index, 1);
  party.heroes[hero.id] = hero;
  refreshHero(hero);
  if (party.active.length < PARTY_SIZE) party.active.push(hero.id);
  Save.request();
  return true;
}

function benchHero(id) {
  if (party.active.length <= 1) return;
  party.active = party.active.filter(a => a !== id);
  Save.request();
}

function joinParty(id) {
  if (party.active.length >= PARTY_SIZE || party.active.includes(id)) return;
  party.active.push(id);
  Save.request();
}

/** Move a hero one place toward the front line (formation order sets starting hexes). */
function moveHeroUp(id) {
  const i = party.active.indexOf(id);
  if (i <= 0) return;
  [party.active[i - 1], party.active[i]] = [party.active[i], party.active[i - 1]];
  Save.request();
}

function dismissHero(id) {
  if (party.active.includes(id)) return;
  delete party.heroes[id];
  Save.request();
}

/* ---- quests (bounties at the Adventurers' Guild) ----
   Bounties are about the floors the party knows: slay a kind of monster that lives there, thin the
   ranks on a floor already visited, put down a named floor boss, or hunt a special monster that
   waits on one floor (an elite: a tougher, named version of a local monster, not a boss).
   Each quest counts from a stat that only grows (see questStat), measured from where it stood when
   the quest was taken (q.base). With kept floors, beaten monsters stay beaten, so a bounty is only
   posted when enough of its monsters are still alive. */

/** Titles for the special monsters a hunt can ask for, by the monster they are a version of. */
const ELITES = {
  goblin: 'Goblin Warchief', archer: 'Bone Sniper', orc: 'Orc Ravager', shaman: 'Hexmother', spider: 'Brood Mother',
  ghost: 'Wailing Wraith', bloat: 'Plague Abomination', sapper: 'Mad Sapper', gravehook: 'Grave Warden', lurker: 'Mire Horror',
  imp: 'Imp Firelord', troll: 'Troll Chieftain', zombie: 'Rotting Colossus', siren: 'Siren Matriarch', golem: 'Cinder Colossus',
};
const ELITE_NAMES = ['Skarr', 'Vexmaw', 'Old Gnash', 'Brakka', 'Thrumm', 'Ilsev', 'Mother Mal', 'Grimtooth', 'Ashka', 'Rendvar',
  'Korrin', 'Sablejaw', 'Murk', 'Hollow Tom', 'Zevra', 'Bloodnail', 'Orrek', 'Cinderfang', 'Wretch', 'Ulgra'];
/** How much tougher an elite is than the monster it is a version of. */
const ELITE = { hp: 2.5, dmg: 2, armor: 1, rewards: 5 };

/** Every kind of monster that can turn up on a floor at this depth (its warbands, natives and packs). */
function monstersAt(depth) {
  const theme = themeFor(depth), highest = Math.min(ENEMY_GROUPS.length - 1, depth * 2 + 2);
  const lowest = Math.min(highest, Math.max(0, depth * 2 - 5)), out = new Set([...theme.natives, ...(theme.pack || [])]);
  for (let i = lowest; i <= highest; i++) for (const type of ENEMY_GROUPS[i]) out.add(type);
  return out;
}

/** Depths (from 1 to `upTo`) where this kind of monster turns up. */
const depthsWith = (type, upTo) => Array.from({ length: upTo }, (_, i) => i + 1).filter(d => monstersAt(d).has(type));
const depthRange = list => (list.length === 1 ? `depth ${list[0]}` : `depths ${list[0]}–${list[list.length - 1]}`);

/**
 * How many monsters matching `test` are still alive on these floors. Floors that aren't kept (or not
 * made yet) will be made fresh, so they always have plenty.
 */
function monstersLeft(depths, test = () => true, p = party) {
  if (!keepFloors()) return Infinity;
  let n = 0;
  for (const d of depths) {
    const floor = p.floors && p.floors[d];
    if (!floor) return Infinity;
    for (const e of floor.entities) if (e.kind === 'enemies' && !e.elite) n += e.enemies.filter(test).length;
  }
  return n;
}

const bossAlive = (depth, p = party) => !keepFloors() || !p.floors || !p.floors[depth] || p.floors[depth].entities.some(e => e.kind === 'enemies' && e.boss);

/**
 * The floors bounties are about: the deepest the party has reached and the one below it. Once the party
 * has gone down past a floor, that floor is done with: no bounty is posted for it, and those on the
 * board are taken down (bounties already taken stay until finished or dropped).
 */
const questDepths = (p = party) => { const d = Math.min(FINAL_DEPTH, Math.max(1, p.deepest)); return d < FINAL_DEPTH ? [d, d + 1] : [d]; };
const floorPassed = (depth, p = party) => depth < Math.max(1, p.deepest);
/** The floors a "slay" bounty for this monster counts on now. */
const killDepths = (type, p = party) => questDepths(p).filter(d => monstersAt(d).has(type));

const QUEST_TEMPLATES = [
  { weight: 3, make: p => {                                                       // slay a kind of monster from the floors you know
    const types = [...new Set(questDepths(p).map(d => [...monstersAt(d)]).flat())].filter(t => ENEMY_REWARDS[t]);
    const target = pick(types), r = ENEMY_REWARDS[target];
    const count = Math.max(3, Math.round(70 / r.xp) + randInt(0, 2));
    if (monstersLeft(killDepths(target, p), t => t === target, p) < count + 1) return null;
    return { kind: 'kill', target, count, reward: Math.round(20 + count * r.gold * 2.5) };
  } },
  { weight: 3, make: p => {                                                       // hunt a named special monster
    const depth = pick(questDepths(p));
    const type = pick([...monstersAt(depth)].filter(t => ELITES[t]));
    if (!type) return null;
    const escort = rollEnemyGroup(depth).filter(t => t !== type).slice(0, depth < 3 ? 1 : 2);
    const used = new Set([...p.offers, ...p.quests].filter(q => q.kind === 'hunt').map(q => q.name.split(' the ')[0]));
    const name = `${pick(ELITE_NAMES.filter(n => !used.has(n)))} the ${ELITES[type]}`;
    p.nextQuestId = (p.nextQuestId || 1) + 1;
    return { kind: 'hunt', id: p.nextQuestId, target: type, depth, name, escort, count: 1, reward: 90 + depth * 30 };
  } },
  { weight: 2, make: p => {                                                       // thin the ranks on the floor you're on or the next
    const depth = pick(questDepths(p));
    const count = randInt(6, 9) + Math.floor(depth / 2);
    if (monstersLeft([depth], undefined, p) < count + 2) return null;
    return { kind: 'clear', depth, count, reward: 30 + count * (6 + depth * 2) };
  } },
  { weight: 1, make: p => {                                                       // a named floor boss, still alive
    const depth = Math.min(FINAL_DEPTH - 1, Math.max(1, p.deepest) + randInt(0, 1));
    if (!bossAlive(depth, p)) return null;
    return { kind: 'boss', depth, target: bossTypeFor(depth), count: 1, reward: 120 + depth * 30 };
  } },
  { weight: 1, make: () => ({ kind: 'chests', count: randInt(3, 5), reward: 50 + Math.max(1, party.deepest) * 10 }) },
  { weight: 1, make: p => ({ kind: 'depth', count: Math.max(2, p.deepest + 1), reward: 90 + Math.max(1, p.deepest) * 30 }) },
];

function questTitle(q) {
  if (q.kind === 'kill') return `Slay ${q.count} ${UNIT_TYPES[q.target].name}s`;
  if (q.kind === 'hunt') return `Hunt ${q.name}`;
  if (q.kind === 'clear') return `Thin the ranks: slay ${q.count} monsters on depth ${q.depth}`;
  if (q.kind === 'boss') return q.depth ? `Slay the ${UNIT_TYPES[q.target].name} of depth ${q.depth}` : 'Defeat a floor boss';
  if (q.kind === 'chests') return `Open ${q.count} treasure chests`;
  return `Reach depth ${q.count}`;
}

const withArticle = name => `${/^[AEIOU]/.test(name) ? 'An' : 'A'} ${name}`;

/** Where to look, for the line under the title (shorter once taken, where progress shares the line). */
function questWhere(q, taken = false) {
  if (q.kind === 'kill') { const at = killDepths(q.target); return at.length ? `Found on ${depthRange(at)}` : `Found on ${depthRange(depthsWith(q.target, FINAL_DEPTH))}`; }
  if (q.kind === 'hunt') return `${withArticle(UNIT_TYPES[q.target].name)} on depth ${q.depth}${taken ? '' : ' · drops rare loot'}`;
  if (q.kind === 'boss' && q.depth) return `Guards the stairs on depth ${q.depth}`;
  return '';
}

/** What the bounty pays, for the line under the title. */
const questReward = q => `${q.reward}g, ${q.xp} XP each`;

function questStat(q, p = party) {
  const s = p.stats;
  if (q.kind === 'kill') return s.kills[q.target] || 0;
  if (q.kind === 'hunt') return (s.hunts || []).includes(q.id) ? 1 : 0;
  if (q.kind === 'clear') return (s.depthKills || {})[q.depth] || 0;
  if (q.kind === 'boss') return q.depth ? (s.bossesAt || {})[q.depth] || 0 : s.bosses || 0;
  if (q.kind === 'chests') return s.chests || 0;
  return p.deepest;
}

const questProgress = q => Math.min(q.count, questStat(q) - (q.kind === 'depth' ? 0 : q.base));
const questDone = q => questProgress(q) >= q.count;
const questKey = q => `${q.kind}:${q.target || ''}:${q.depth || ''}`;

/**
 * Whether a bounty on the board could still be finished, given what's alive on the kept floors.
 * Asks for no spare monsters (posting asks for one or two), so a bounty doesn't come and go between visits.
 */
function questPossible(q, p = party) {
  if (q.depth && floorPassed(q.depth, p)) return false;                           // a floor the party has gone past
  if (q.kind === 'kill') {
    const at = killDepths(q.target, p);
    return at.length > 0 && monstersLeft(at, t => t === q.target, p) >= q.count;
  }
  if (q.kind === 'clear') return monstersLeft([q.depth], undefined, p) >= q.count;
  if (q.kind === 'boss') return !q.depth || bossAlive(q.depth, p);
  if (q.kind === 'depth') return q.count > p.deepest && q.count <= FINAL_DEPTH;
  return true;                                                                    // hunts bring their own monster; chests are always possible
}

/** Take down bounties on the board that are about floors the party has gone past (or can't be done any more). */
function dropStaleOffers(p = party) {
  if (p && Array.isArray(p.offers)) p.offers = p.offers.filter(q => questPossible(q, p));
}

function refillOffers() {
  party.offers = party.offers.filter(q => questPossible(q));                     // take down bounties that can no longer be done
  let guard = 0;
  const total = QUEST_TEMPLATES.reduce((s, t) => s + t.weight, 0);
  while (party.offers.length < 3 && guard++ < 80) {
    // A hunt on the board whenever there isn't one going: the board's headline job.
    const hunting = [...party.offers, ...party.quests].some(q => q.kind === 'hunt');
    let template = !hunting && guard < 20 ? QUEST_TEMPLATES[1] : null;
    for (let roll = Math.random() * total; !template;) for (const t of QUEST_TEMPLATES) if ((roll -= t.weight) <= 0) { template = t; break; }
    const q = template.make(party);
    if (!q) continue;
    if ([...party.offers, ...party.quests].some(o => questKey(o) === questKey(q))) continue;
    if (q.kind === 'depth' && (q.count <= party.deepest || q.count > FINAL_DEPTH)) continue;
    q.xp = Math.round(q.reward * 0.8);
    party.offers.push(q);
  }
}

function acceptQuest(index) {
  if (party.quests.length >= 3 || !party.offers[index]) return;
  const [q] = party.offers.splice(index, 1);
  q.base = questStat(q);
  party.quests.push(q);
  refillOffers();
  syncHunts();
  Save.request();
}

function claimQuest(index) {
  const q = party.quests[index];
  if (!questDone(q)) return;
  party.quests.splice(index, 1);
  party.gold += q.reward;
  grantXp(q.xp);
  refillOffers();
  Save.request();
  return q;
}

function dropQuest(index) {
  const [q] = party.quests.splice(index, 1);
  if (q) { delete q.base; party.offers.unshift(q); party.offers = party.offers.slice(0, 3); }
  refillOffers();
  syncHunts();
  Save.request();
}

/* ---- hunts: the special monster waits on its floor while the bounty is taken ---- */

/** The monster group a hunt puts on its floor. */
const huntGroup = (q, cell) => ({ kind: 'enemies', elite: { type: q.target, name: q.name, quest: q.id }, enemies: [...q.escort], ...cell, rx: cell.x, ry: cell.y });

/** A quiet room cell far from where the party arrives, where nothing else stands. */
function huntLair(floor) {
  const dist = distancesFrom(floor.grid, floor.start, structural), taken = new Set(floor.entities.map(cellKey));
  const cells = [];
  for (const room of floor.rooms.slice(1)) {
    for (let y = room.y; y < room.y + room.h; y++) for (let x = room.x; x < room.x + room.w; x++) {
      const k = cellKey({ x, y });
      if (floor.grid[y][x] === MAP.FLOOR && !taken.has(k) && !(floor.blocked && floor.blocked.has(k)) && dist[k] >= 8) cells.push({ x, y, d: dist[k] });
    }
  }
  if (!cells.length) return null;
  cells.sort((a, b) => b.d - a.d);
  const { x, y } = pick(cells.slice(0, Math.max(1, Math.ceil(cells.length / 2))));
  return { x, y };
}

/** Put each taken hunt's monster on its floor, and take away any whose bounty was dropped. */
function syncHuntsOn(floor, p = party) {
  if (!floor) return;
  const wanted = p.quests.filter(q => q.kind === 'hunt' && q.depth === floor.depth && !questDone(q));
  floor.entities = floor.entities.filter(e => !e.elite || wanted.some(q => q.id === e.elite.quest));
  for (const q of wanted) {
    if (floor.entities.some(e => e.elite && e.elite.quest === q.id)) continue;
    const lair = huntLair(floor);
    if (lair) floor.entities.push(huntGroup(q, lair));
  }
}

function syncHunts(p = party) {
  for (const floor of Object.values(p.floors || {})) syncHuntsOn(floor, p);
  if (dungeon && !Object.values(p.floors || {}).includes(dungeon)) syncHuntsOn(dungeon, p);
}

/** A hunt still waiting on this floor, for the message when the party arrives. */
const huntHere = depth => party.quests.find(q => q.kind === 'hunt' && q.depth === depth && !questDone(q)) || null;

/* ---- the ending: the Ember King falls, and the party may Ascend ----
   Ascending starts the climb again from depth 1 with the same heroes, gear and gold, against
   monsters made tougher by ASCENSION (section 1) for every Ascension taken. */

function winGame() {
  const heroes = activeHeroes();
  party.victories = (party.victories || 0) + 1;
  party.lastVictory = {
    ascension: party.ascension || 0, battles: party.stats.battles, bosses: party.stats.bosses, chests: party.stats.chests,
    kills: Object.values(party.stats.kills).reduce((a, b) => a + b, 0), wipes: party.stats.wipes || 0, gold: party.gold,
    heroes: heroes.map(h => ({ name: h.name, cls: h.cls, level: h.level, fallen: h.hp <= 0 })),
  };
  for (const hero of heroes) if (hero.hp <= 0) hero.hp = 1;       // nobody is left behind at the end
  party.buffs = {};
  refreshAllHeroes();
  tidyFloor();
  dungeon = null;
  explorer = null;
  screen = 'victory';
  Sound.play('victory');
  Save.request();
}

/** Start the climb again, harder: same heroes, gear and gold. */
function ascend() {
  party.ascension = (party.ascension || 0) + 1;
  party.deepest = 0;
  party.quests = [];
  party.offers = [];
  generateAllFloors();                                     // a fresh dungeon for the new climb
  for (const hero of rosterHeroes()) if (hero.hp > 0) hero.hp = hero.maxHp;
  party.recallPoint = null;                                // its floor is gone
  goToTown(`Ascension ${party.ascension}. The embers stir again, and every monster below is stronger.`);
}

/** Back to town after the ending without ascending: keep playing at this Ascension. */
function leaveVictory() {
  goToTown('Emberfall celebrates its heroes. The dungeon still holds treasure for those who want it.');
}

/* ---- saving: one private document per player in the artifact's storage ----
   Outside a Claude artifact (the installed PWA, GitHub Pages, a local server) there is
   no window.claude, so the save lives in this device's localStorage instead. */

const LOCAL_SAVE_KEY = 'emberfall-save';

/** The party as plain data for the save; kept floors are packed (they hold sets, maps and typed arrays). */
const packParty = p => JSON.parse(JSON.stringify({ ...p, floors: packFloors(p.floors) }));

/**
 * Where the party is, so Continue can put it back there: { place: 'town' }, or { place: 'dungeon', depth, x, y, dir }.
 * Mid-battle it is the cell the party fought from (the monsters are still there when it comes back). With
 * "New each visit" floors, the floor itself goes along too, since it isn't kept with the others.
 */
function currentLocation() {
  if (!dungeon || !explorer || screen === 'victory') return { place: 'town' };
  const at = { place: 'dungeon', depth: dungeon.depth, x: explorer.x, y: explorer.y, dir: explorer.dir };
  if (!keepFloors()) at.floor = packFloor(dungeon);
  return at;
}

/** A saved location if it makes sense, otherwise null (Continue then goes to town). */
function validLocation(at) {
  if (!at || typeof at !== 'object' || at.place !== 'dungeon') return null;
  if (!Number.isInteger(at.depth) || at.depth < 1 || at.depth > FINAL_DEPTH || !Number.isInteger(at.x) || !Number.isInteger(at.y) || !inMap(at.x, at.y)) return null;
  return { place: 'dungeon', depth: at.depth, x: at.x, y: at.y, dir: Number.isInteger(at.dir) && at.dir >= 0 && at.dir < 4 ? at.dir : 0,
    ...(at.floor && typeof at.floor === 'object' ? { floor: at.floor } : {}) };
}

/** A stand-in for an artifact db doc: same get()/set() shape, backed by localStorage. */
function localSaveRef() {
  try {
    const probe = '__emberfall_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
  } catch (e) { return null; }   // private mode or storage disabled
  return {
    async get() {
      const raw = window.localStorage.getItem(LOCAL_SAVE_KEY);
      const data = raw ? JSON.parse(raw) : null;
      return { exists: Boolean(data), data: () => data };
    },
    async set(value) { window.localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(value)); },
  };
}

const SAVE_STATUS_TEXT = {
  loading: 'Loading save…', saved: 'Progress saved', saving: 'Saving…', offline: 'Progress lasts this visit only',
  unreachable: 'Save storage unreachable', failed: 'Last save failed', readonly: 'View-only: progress is not saved',
};

const Save = {
  ref: null, status: 'loading', loaded: false, data: null, writing: false, pending: false,

  async init() {
    const api = typeof window.claude === 'object' && window.claude && typeof window.claude.use === 'function' ? window.claude : null;
    if (CONFIG.headless) { this.status = 'offline'; this.loaded = true; return; }
    if (!api) {
      const ref = localSaveRef();
      if (ref) {
        try {
          const snap = await ref.get();
          this.ref = ref;
          this.status = 'saved';
          const data = snap.exists ? snap.data() : null;
          if (data && data.party) this.data = data.party;
        } catch (e) { this.status = 'failed'; }
      } else this.status = 'offline';
      this.loaded = true;
      return;
    }
    try {
      const result = await Promise.race([
        (async () => {
          const [db, user] = await Promise.all([api.use('db'), api.use('user')]);
          const uid = db && user ? await user.id() : null;
          if (!uid) return null;
          const ref = db.doc(`data/users/${uid}/save`);
          const snap = await ref.get();
          return { ref, data: snap.exists ? snap.data() : null };
        })(),
        new Promise(resolve => setTimeout(() => resolve('timeout'), 10000)),
      ]);
      if (result === 'timeout') this.status = 'unreachable';
      else if (!result) this.status = 'offline';
      else {
        this.ref = result.ref;
        this.status = 'saved';
        if (result.data && result.data.party) this.data = result.data.party;
      }
    } catch (e) {
      this.status = 'offline';
    }
    this.loaded = true;
  },

  /** Ask for a save; bursts of requests collapse into one write at a time. */
  request() {
    if (!this.ref || !party || this.status === 'readonly' || Auto.on) return;     // the computer's games are never saved
    this.pending = true;
    this.flush();
  },

  /** For what happens all the time (each step and turn in the dungeon): one save a few seconds later. */
  requestSoon() {
    if (!this.ref || this.soonTimer) return;
    this.soonTimer = setTimeout(() => { this.soonTimer = null; this.request(); }, 3000);
  },

  async flush() {
    if (this.writing || !this.pending) return;
    this.pending = false;
    this.writing = true;
    this.status = 'saving';
    try {
      await this.ref.set({ version: 1, savedAt: Date.now(), party: { ...packParty(party), location: currentLocation() } });
      this.status = 'saved';
      this.data = null;
    } catch (e) {
      this.status = e && e.code === 'invalid_argument' ? 'readonly' : 'failed';
    }
    this.writing = false;
    if (this.pending) this.flush();
  },
};
