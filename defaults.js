import { makeId } from "./utils.js";

export const SCHEMA_VERSION = 3;

export function createEntry(label, overrides = {}) {
  return {
    id: makeId(),
    label,
    subtitle: "",
    weight: 1,
    score: 5,
    tag: "",
    captain: false,
    sliceColor: null,
    textColor: null,
    image: null,
    imageMode: "image-text",
    enabled: true,
    eliminated: false,
    winCount: 0,
    meta: {},
    ...overrides
  };
}

export const TEAM_PICKER_NAMES = [
  "Mati",
  "Sofi",
  "Lucas",
  "Cami",
  "Nico",
  "Valen",
  "Fede",
  "Tomi"
];

export const DEFAULT_ENTRIES = [
  createEntry("Mati", { score: 8, tag: "Delantero", captain: true }),
  createEntry("Sofi", { score: 8, tag: "Mediocampo", captain: true }),
  createEntry("Lucas", { score: 7, tag: "Arquero" }),
  createEntry("Cami", { score: 7, tag: "Arquero" }),
  createEntry("Nico", { score: 6, tag: "Defensa" }),
  createEntry("Valen", { score: 6, tag: "Defensa" }),
  createEntry("Fede", { score: 5, tag: "Mediocampo" }),
  createEntry("Tomi", { score: 5, tag: "Delantero" })
];

export const DEFAULT_CONDITIONS = {
  // Master switches
  enabled: true,
  useScores: true,

  // Eligibility & probability
  probabilityMode: "equal", // "equal" | "weight" | "score" | "inverse-wins"
  autoEliminateOnWin: false,
  excludeRecentWinners: 0,
  maxWinsCap: 0,
  minScore: null,
  maxScore: null,
  includeTags: [],
  excludeTags: [],

  // Mode: Posicionamiento / Ranking
  rankingTopN: 0, // 0 = all eligible
  rankingStrategy: "weighted", // "random" | "weighted" | "score-plus-luck" | "strict-score"
  luckFactor: 50, // 0..100
  highlightLast: true,
  lockedPositions: [], // [{ id, entryId, position }] (-1 = last)

  // Mode: Elegir el mejor / Ganador
  bestSubMode: "single", // "single" | "multi" | "best-of" | "tournament" | "last-standing" | "highest-score"
  winnerCount: 2,
  bestOfRounds: 5,
  tournamentSeeded: true,
  tournamentUseWeights: true,

  // Mode: Grupos / Equipos
  groupSplitBy: "count", // "count" | "size"
  groupCount: 2,
  groupSize: 4,
  groupNames: "",
  balanceByScore: true,
  balanceByTag: true,
  spreadCaptains: true,
  randomCaptain: true,
  remainderStrategy: "distribute", // "distribute" | "random" | "bench"
  mustTogether: [], // [{ id, entryIds: [idA, idB, ...] }]
  mustSeparate: [], // [{ id, entryIds: [idA, idB] }]
  fixedGroups: [] // [{ id, entryId, groupIndex }]
};

export const DEFAULT_STATE = {
  schemaVersion: SCHEMA_VERSION,
  title: "Sorteo con Amigos",
  description: "",
  entries: DEFAULT_ENTRIES,
  conditions: DEFAULT_CONDITIONS,
  tournament: {
    rounds: [],
    winnerId: null,
    winnerLabel: "",
    generatedAt: 0
  },
  results: [],
  settings: {
    mode: "normal",
    spinDuration: 5,
    spinTurns: 8,
    easingCurve: "cubic-out",
    manualStop: false,
    randomInitialAngle: true,
    showWeights: false,
    mysteryWheel: false,
    teamCount: 2,
    numberMin: 1,
    numberMax: 20,
    numberStep: 1,
    numberCount: 3,
    seedEnabled: false,
    seedValue: "",
    seedCursor: 0,
    celebrationMode: "confetti",
    cinematicMode: false,
    hapticsEnabled: true,
    idleAnimationEnabled: true,
    tournamentMode: false,
    performanceModeAuto: true,
    performanceOverview: false,
    confettiEnabled: true,
    reduceMotionOverride: false
  },
  theme: {
    preset: "rainbow",
    sliceColors: [],
    backgroundColor: "#091126",
    borderColor: "#ffffff22",
    borderWidth: 2,
    pointerStyle: "classic",
    centerStyle: "spin-button",
    centerImage: null,
    centerText: "",
    centerColor: null,
    fontFamily: "auto",
    pageTheme: "dark",
    backgroundType: "default",
    backgroundSolid: "#091126",
    backgroundGradientFrom: "#091126",
    backgroundGradientTo: "#14335d",
    backgroundGradientAngle: 150,
    backgroundImage: null,
    eventPreset: "default"
  },
  audio: {
    tickSound: "click",
    winSound: "fanfare",
    spinSound: "whoosh",
    masterVolume: 0.7,
    tickEnabled: true,
    winEnabled: true,
    spinEnabled: false
  },
  ui: {
    language: "es",
    activeTab: "entries",
    activeDrawMode: "ranking", // "ranking" | "best" | "groups"
    historyFilter: "all", // "all" | "wheel" | "ranking" | "best" | "groups"
    firstRunHintDismissed: false
  }
};

export const SUPPORTED_LANGUAGES = [
  { code: "es", label: "Español", flag: "🇪🇸" },
  { code: "en", label: "English", flag: "🇺🇸" },
  { code: "pt", label: "Português", flag: "🇧🇷" },
  { code: "zh", label: "简体中文", flag: "🇨🇳" },
  { code: "fr", label: "Français", flag: "🇫🇷" },
  { code: "de", label: "Deutsch", flag: "🇩🇪" },
  { code: "ja", label: "日本語", flag: "🇯🇵" },
  { code: "ko", label: "한국어", flag: "🇰🇷" },
  { code: "vi", label: "Tiếng Việt", flag: "🇻🇳" },
  { code: "id", label: "Bahasa Indonesia", flag: "🇮🇩" }
];

export const HREFLANG_CODES = ["es", "en", "pt", "vi", "fr", "de", "ja", "ko", "zh", "id"];
