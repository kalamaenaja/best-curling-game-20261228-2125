// SWEEP THE LONG HOUSE — every tuning number, rink, stone and opponent in one place.
// The sheet is measured in metres: x across (-2.375..2.375), y from the hack (0) to the
// far boards (40). The house centre (the tee) sits at y = 35, radius 1.83.

export const VIEW = { width: 1280, height: 800 };
export const STEP = 1 / 60;

export const SHEET = {
  halfWidth: 2.375,
  length: 40,
  teeY: 35,
  houseR: 1.83,
  hogY: 28.4, // a stone that stops short of the far hog line is removed
  backY: 38.1, // a stone fully past the back line is removed
  stoneR: 0.145,
};

// Pace choice on the title screen: QUICK keeps the cup but shortens the
// match; CUP is the full six ends. Default is CUP.
export const PACES = [
  { id: 'quick', ends: 4, label: 'QUICK · 4 ENDS', key: '1' },
  { id: 'cup', ends: 6, label: 'CUP · 6 ENDS', key: '2' },
];

export const MATCH = {
  ends: 6,
  stonesPerEnd: 6, // per team, thrown alternately
  freeGuardStones: 4, // guards cannot be removed by the first 4 stones of an end
};

// The wear law: sweeping lays slickness into the ice. Slick ice grips less (the stone
// runs farther) and bends less (curl dies on a polished path). Untouched ice roughens
// a little every end, so the roads you build matter more the longer the match runs.
export const WEAR = {
  cell: 0.25, // metres per wear cell
  sweepDeposit: 0.38, // slickness laid per second of sweeping under the brush
  slidePolish: 0.05, // a sliding stone polishes its own track faintly
  frictionCut: 0.16, // full slickness cuts friction by this fraction
  curlCut: 0.65, // full slickness cuts curl by this fraction
  roughenPerEnd: 0.06, // untouched cells roughen (negative slickness) each end
  roughCap: -0.35,
  slickCap: 1,
};

export const PHYSICS = {
  friction: 0.42, // m/s^2 on fresh ice — a draw-weight stone runs ~35 m
  curlRate: 0.03, // lateral accel scale from rotation
  restitution: 0.92, // stone-on-stone
  stopSpeed: 0.03,
  sweepFrictionCut: 0.04, // sweeping in front of a moving stone, right now
  sweepCurlCut: 0.5,
};

// Eight rinks. Each is a place with its own ice: base speed, how fast untouched ice
// roughens, how eagerly swept paths take polish, and a drawn environment.
export const RINKS = [
  {
    id: 'warehouse', name: 'THE WAREHOUSE', place: 'Rink 1 · dockside cold store',
    ice: '#cfe6f2', iceDeep: '#a8cadd', boards: '#7a4a2b', surround: '#2c3542',
    crowd: ['#e8b04b', '#c65b4e', '#7fa6c9', '#d9d3c3'], banner: '#e8b04b',
    speed: 1.0, roughen: 1.0, polish: 1.0, frost: 0.5,
    note: 'Honest ice. What you sweep is what you get.',
    conditions: ['still', 'frost'],
  },
  {
    id: 'frozen-lake', name: 'FROZEN LAKE', place: 'Rink 2 · open water, roped off',
    ice: '#dceef5', iceDeep: '#b9d8e8', boards: '#5d6e57', surround: '#22303c',
    crowd: ['#d97b4f', '#8fb8a8', '#e3dcc8', '#b5524a'], banner: '#8fb8a8',
    speed: 1.06, roughen: 1.5, polish: 0.85, frost: 0.9,
    note: 'Wind-roughened. Untouched ice turns to gravel fast.',
    conditions: ['crosswind', 'frost'],
  },
  {
    id: 'night-market', name: 'NIGHT MARKET ROOF', place: 'Rink 3 · above the stalls',
    ice: '#d8e4f0', iceDeep: '#aec6de', boards: '#8c3f54', surround: '#241f33',
    crowd: ['#f2c94c', '#e5638c', '#6fc3df', '#f4ead5'], banner: '#e5638c',
    speed: 0.97, roughen: 0.8, polish: 1.25, frost: 0.35,
    note: 'Warm air, eager polish. Highways form if you breathe on them.',
    conditions: ['wet', 'still'],
  },
  {
    id: 'granary', name: 'THE GRANARY', place: 'Rink 4 · between the silos',
    ice: '#e3ecdf', iceDeep: '#bcd2b4', boards: '#6e5a33', surround: '#2e2f26',
    crowd: ['#d9a441', '#a3b18a', '#e8e3d3', '#bc6c25'], banner: '#d9a441',
    speed: 0.94, roughen: 1.1, polish: 0.95, frost: 0.65,
    note: 'Slow, heavy ice. Draw weight is a rumour here.',
    conditions: ['heavy', 'frost'],
  },
  {
    id: 'harbour', name: 'HARBOUR ICE', place: 'Rink 5 · frozen between the boats',
    ice: '#cfe0ea', iceDeep: '#9fbccf', boards: '#33566b', surround: '#1d2b36',
    crowd: ['#e07a5f', '#81b29a', '#f2cc8f', '#e8e3d3'], banner: '#81b29a',
    speed: 1.1, roughen: 1.3, polish: 0.9, frost: 0.75,
    note: 'Salt in the ice. Fast, and it forgets nothing.',
    conditions: ['crosswind', 'wet'],
  },
  {
    id: 'chapel', name: 'CHAPEL HALL', place: 'Rink 6 · pews pushed to the walls',
    ice: '#e8e6da', iceDeep: '#c9c4ae', boards: '#5b4a3a', surround: '#2b2620',
    crowd: ['#c9ada7', '#9a8c98', '#f2e9e4', '#7d6b5d'], banner: '#c9ada7',
    speed: 0.99, roughen: 0.6, polish: 1.1, frost: 0.3,
    note: 'Quiet ice. A swept path stays swept all match.',
    conditions: ['still', 'frost'],
  },
  {
    id: 'foundry', name: 'THE FOUNDRY', place: 'Rink 7 · beside the cooling pit',
    ice: '#dfe3e8', iceDeep: '#b4bcc6', boards: '#4a4a52', surround: '#26262b',
    crowd: ['#e07a5f', '#f2cc8f', '#9a9aa8', '#d9d3c3'], banner: '#e07a5f',
    speed: 1.03, roughen: 0.9, polish: 1.25, frost: 0.25,
    note: 'Waste heat polishes fast. Every road is a motorway.',
    conditions: ['wet', 'heavy'],
  },
  {
    id: 'long-house', name: 'THE LONG HOUSE', place: 'Rink 8 · the final sheet',
    ice: '#d4e8f4', iceDeep: '#a3c8e0', boards: '#3f5a78', surround: '#1c2733',
    crowd: ['#f2c94c', '#e5638c', '#6fc3df', '#f4ead5'], banner: '#f2c94c',
    speed: 1.0, roughen: 1.2, polish: 1.15, frost: 0.55,
    note: 'Eight ends of memory in the ice. Sweep like you mean it.',
    conditions: ['frost', 'crosswind', 'wet'],
  },
];

// Twelve named stones, no two alike: weight changes how far they run and how
// they collide; each carries its own band mark (twelve distinct patterns),
// handle colour and grip shape (bar / knob / loop), all drawn on the granite;
// curl is how much rotation they take.
export const STONES = [
  { name: 'MABEL', kg: 19.4, curl: 1.05, band: '#c0392b', note: 'heavy, honest', mark: 'stripe2', handle: '#f2c94c', grip: 'bar' },
  { name: 'OTTO', kg: 19.1, curl: 0.9, band: '#c0392b', note: 'runs straight', mark: 'dots', handle: '#e8edf2', grip: 'knob' },
  { name: 'VERA', kg: 18.6, curl: 1.25, band: '#c0392b', note: 'bends late', mark: 'ring', handle: '#f4ead5', grip: 'loop' },
  { name: 'PIP', kg: 17.9, curl: 1.35, band: '#c0392b', note: 'light, lively', mark: 'star', handle: '#ffd166', grip: 'knob' },
  { name: 'BRUNO', kg: 19.8, curl: 0.8, band: '#c0392b', note: 'a wall with a handle', mark: 'cross', handle: '#2c3542', grip: 'bar' },
  { name: 'ROSA', kg: 18.9, curl: 1.1, band: '#c0392b', note: 'likes the centre', mark: 'slash', handle: '#f7c8d8', grip: 'loop' },
  { name: 'HILDA', kg: 19.3, curl: 0.95, band: '#1f5fa8', note: 'never hurries', mark: 'stripe3', handle: '#ffb703', grip: 'bar' },
  { name: 'CASPAR', kg: 18.4, curl: 1.2, band: '#1f5fa8', note: 'curls on command', mark: 'ringdot', handle: '#bfe3ff', grip: 'loop' },
  { name: 'NILS', kg: 19.6, curl: 0.85, band: '#1f5fa8', note: 'takeout weight', mark: 'checker', handle: '#d7e2ee', grip: 'knob' },
  { name: 'GRETA', kg: 18.8, curl: 1.15, band: '#1f5fa8', note: 'draws to the button', mark: 'chevron', handle: '#ffe08a', grip: 'bar' },
  { name: 'EMIL', kg: 18.1, curl: 1.3, band: '#1f5fa8', note: 'skips on slick ice', mark: 'half', handle: '#c8f2d8', grip: 'loop' },
  { name: 'JUNO', kg: 19.0, curl: 1.0, band: '#1f5fa8', note: 'the closer', mark: 'diamond', handle: '#fff3d6', grip: 'knob' },
];

// Six skips you meet across the rinks. Style is how they treat the wear map:
// 'highway' builds slick roads and rides them, 'keeper' guards rough ice and
// refuses your roads, 'thief' waits and rides the roads YOU built.
export const OPPONENTS = [
  {
    name: 'MABEL VOSS', team: 'VOSS', colour: '#1f5fa8', style: 'highway',
    skill: 0.37, aggression: 0.4,
    line: 'She sweeps a motorway down the middle and lives on it.',
    outfit: { coat: '#274b73', hat: 'cap', scarf: '#f2c94c', skin: '#e8b48c', hair: '#5a3a22' },
  },
  {
    name: 'OLD PETTER', team: 'PETTER', colour: '#1f5fa8', style: 'keeper',
    skill: 0.47, aggression: 0.35,
    line: 'He guards the rough ice like it owes him money.',
    outfit: { coat: '#4a4238', hat: 'flat', scarf: '#a33b2e', skin: '#d99e73', hair: '#cfcfcf' },
  },
  {
    name: 'VERA LIND', team: 'LIND', colour: '#1f5fa8', style: 'thief',
    skill: 0.54, aggression: 0.5,
    line: 'She never builds a road. She rides yours.',
    outfit: { coat: '#5b2a4a', hat: 'hood', scarf: '#e5638c', skin: '#f0c8a8', hair: '#22202a' },
  },
  {
    name: 'BRUNO HALE', team: 'HALE', colour: '#1f5fa8', style: 'highway',
    skill: 0.62, aggression: 0.8,
    line: 'Takeout weight, every stone, roads be damned.',
    outfit: { coat: '#333a44', hat: 'beanie', scarf: '#e07a5f', skin: '#c98a5e', hair: '#1d1d1d' },
  },
  {
    name: 'GRETA AHL', team: 'AHL', colour: '#1f5fa8', style: 'keeper',
    skill: 0.7, aggression: 0.45,
    line: 'Draws to the button through ice nobody else can read.',
    outfit: { coat: '#2e5a50', hat: 'cap', scarf: '#f4ead5', skin: '#eec39f', hair: '#b5524a' },
  },
  {
    name: 'THE ICEMAN', team: 'ICEMAN', colour: '#1f5fa8', style: 'thief',
    skill: 0.77, aggression: 0.58,
    line: 'Eight ends of your own sweeping, handed back to you.',
    outfit: { coat: '#16222e', hat: 'hood', scarf: '#9fd8f2', skin: '#d8b294', hair: '#e8edf2' },
  },
];

// Ice conditions: one named condition per end, rotating predictably per
// rink (banner + chip announce it, the forecast includes it). Each one is
// physics, not paint: frost grabs and bends, heavy ice eats weight, a wet
// patch in front of the house runs slick and straight, crosswind pushes
// every stone sideways the whole way down.
export const CONDITIONS = {
  still: {
    id: 'still', name: 'STILL ICE', friction: 1, curl: 1, wind: 0,
    effect: 'honest ice — forecast is truth',
  },
  frost: {
    id: 'frost', name: 'FROST', friction: 1.05, curl: 1.18, wind: 0,
    effect: 'grabs: stones run short, bend harder',
  },
  heavy: {
    id: 'heavy', name: 'HEAVY ICE', friction: 1.09, curl: 0.92, wind: 0,
    effect: 'eats weight — throw firmer',
  },
  wet: {
    id: 'wet', name: 'WET PATCH', friction: 1, curl: 1, wind: 0,
    patch: { x: 0.55, y: 28.6, rx: 1.3, ry: 2.5, friction: 0.82, curl: 0.55 },
    effect: 'slick and straight through the patch',
  },
  crosswind: {
    id: 'crosswind', name: 'CROSSWIND', friction: 1, curl: 1, wind: 0.0085,
    effect: 'pushes stones sideways — aim off',
  },
};

// Two named sweepers per team. Power is how hard the brush bites at full
// legs, endurance how slowly the legs go: sweeping drains stamina, a tired
// pair sweeps weaker (less distance bought, less polish deposited), and the
// fork panel prices the crew by name before you commit. Each wears their
// own coat/hat/scarf so the pair reads as two people, not two clones.
export const CREWS = {
  YOU: [
    { name: 'WREN', power: 1.06, endurance: 1.1, outfit: { coat: '#a93226', hat: 'beanie', scarf: '#f4ead5', skin: '#f0c8a8', hair: '#22202a' } },
    { name: 'ALDO', power: 0.98, endurance: 0.9, outfit: { coat: '#7b241c', hat: 'flat', scarf: '#f2c94c', skin: '#c98a5e', hair: '#1d1d1d' } },
  ],
  VOSS: [
    { name: 'SIF', power: 1.02, endurance: 1.0, outfit: { coat: '#1f5fa8', hat: 'cap', scarf: '#f4ead5', skin: '#eec39f', hair: '#b5524a' } },
    { name: 'ORO', power: 0.96, endurance: 1.15, outfit: { coat: '#274b73', hat: 'beanie', scarf: '#e8b04b', skin: '#a96f47', hair: '#1d1d1d' } },
  ],
  PETTER: [
    { name: 'ANSELM', power: 0.94, endurance: 1.2, outfit: { coat: '#4a4238', hat: 'flat', scarf: '#d9d3c3', skin: '#d99e73', hair: '#cfcfcf' } },
    { name: 'RUT', power: 1.0, endurance: 0.95, outfit: { coat: '#5d5346', hat: 'hood', scarf: '#a33b2e', skin: '#e8b48c', hair: '#5a3a22' } },
  ],
  LIND: [
    { name: 'NOA', power: 1.08, endurance: 0.9, outfit: { coat: '#5b2a4a', hat: 'cap', scarf: '#f4ead5', skin: '#a96f47', hair: '#1d1d1d' } },
    { name: 'FEN', power: 0.97, endurance: 1.1, outfit: { coat: '#7a3a5e', hat: 'beanie', scarf: '#e5638c', skin: '#f0c8a8', hair: '#22202a' } },
  ],
  HALE: [
    { name: 'GOR', power: 1.12, endurance: 0.85, outfit: { coat: '#333a44', hat: 'beanie', scarf: '#d9d3c3', skin: '#c98a5e', hair: '#1d1d1d' } },
    { name: 'MIRA', power: 1.0, endurance: 1.05, outfit: { coat: '#454f5c', hat: 'cap', scarf: '#e07a5f', skin: '#eec39f', hair: '#5a3a22' } },
  ],
  AHL: [
    { name: 'SOL', power: 1.04, endurance: 1.15, outfit: { coat: '#2e5a50', hat: 'hood', scarf: '#f2c94c', skin: '#f0c8a8', hair: '#b5524a' } },
    { name: 'IVAR', power: 0.95, endurance: 1.0, outfit: { coat: '#24473f', hat: 'flat', scarf: '#f4ead5', skin: '#e8b48c', hair: '#cfcfcf' } },
  ],
  ICEMAN: [
    { name: 'VESK', power: 1.1, endurance: 1.1, outfit: { coat: '#16222e', hat: 'hood', scarf: '#e8edf2', skin: '#d8b294', hair: '#e8edf2' } },
    { name: 'HALD', power: 1.04, endurance: 1.2, outfit: { coat: '#1f3242', hat: 'beanie', scarf: '#9fd8f2', skin: '#a96f47', hair: '#22202a' } },
  ],
};

export const PLAYER = { name: 'YOU', team: 'YOU', colour: '#c0392b' };

export const FONT = 'Georgia, "Times New Roman", serif';
export const FONT_UI = 'system-ui, -apple-system, "Segoe UI", sans-serif';
