import test from "node:test";
import assert from "node:assert/strict";
import { createEntry, DEFAULT_CONDITIONS, DEFAULT_STATE } from "../defaults.js";
import {
  computeEffectiveWeight,
  createRandomStream,
  getEligibleEntries,
  runBestDraw,
  runGroupsDraw,
  runRankingDraw
} from "../draw-engine.js";

function makeBaseState(entries, conditionOverrides = {}, settingsOverrides = {}, results = []) {
  return {
    ...structuredClone(DEFAULT_STATE),
    entries,
    conditions: { ...structuredClone(DEFAULT_CONDITIONS), ...conditionOverrides },
    settings: { ...structuredClone(DEFAULT_STATE.settings), ...settingsOverrides },
    results
  };
}

test("getEligibleEntries applies tag, score, recent winners, and maxWins filters", () => {
  const e1 = createEntry("Mati", { score: 9, tag: "Arquero", winCount: 2 });
  const e2 = createEntry("Sofi", { score: 7, tag: "Defensa", winCount: 0 });
  const e3 = createEntry("Lucas", { score: 3, tag: "Defensa", winCount: 0 });
  const e4 = createEntry("Cami", { score: 8, tag: "Delantero", winCount: 0 });
  const e5 = createEntry("Nico", { score: 8, tag: "Defensa", winCount: 0, enabled: false });

  const state = makeBaseState(
    [e1, e2, e3, e4, e5],
    {
      excludeRecentWinners: 1,
      maxWinsCap: 2,
      minScore: 5,
      excludeTags: ["Delantero"]
    },
    {},
    [{ kind: "wheel", entryId: e2.id, label: e2.label, timestamp: Date.now() }]
  );

  const { eligible, excluded } = getEligibleEntries(state);
  assert.equal(eligible.length, 0);
  const byId = new Map(excluded.map((x) => [x.entry.id, x.reasons]));
  assert.ok(byId.get(e1.id).includes("max-wins"));
  assert.ok(byId.get(e2.id).includes("recent-winner"));
  assert.ok(byId.get(e3.id).includes("below-min-score"));
  assert.ok(byId.get(e4.id).includes("tag-excluded"));
  assert.ok(byId.get(e5.id).includes("disabled"));
});

test("computeEffectiveWeight supports inverse-wins fairness mode", () => {
  const zero = createEntry("A", { winCount: 0 });
  const two = createEntry("B", { winCount: 2 });
  const state = makeBaseState([zero, two], { probabilityMode: "inverse-wins" });
  assert.equal(computeEffectiveWeight(zero, state), 1);
  assert.ok(computeEffectiveWeight(two, state) < 0.35);
});

test("runRankingDraw honors locked first and last positions and is reproducible with seed", () => {
  const entries = ["A", "B", "C", "D", "E", "F"].map((l, i) => createEntry(l, { score: i + 1 }));
  const state = makeBaseState(
    entries,
    {
      rankingStrategy: "score-plus-luck",
      luckFactor: 40,
      lockedPositions: [
        { id: "r1", entryId: entries[0].id, position: 1 },
        { id: "r2", entryId: entries[5].id, position: -1 }
      ]
    },
    { seedEnabled: true, seedValue: "amigos-2026", seedCursor: 0 }
  );

  const run1 = runRankingDraw(state);
  const run2 = runRankingDraw(state);
  assert.equal(run1.payload.positions[0].entryId, entries[0].id);
  assert.equal(run1.payload.positions[5].entryId, entries[5].id);
  assert.deepEqual(
    run1.payload.positions.map((p) => p.entryId),
    run2.payload.positions.map((p) => p.entryId)
  );
});

test("runBestDraw supports best-of, last-standing, highest-score, multi, and tournament", () => {
  const entries = Array.from({ length: 7 }, (_, i) => createEntry(`P${i + 1}`, { score: i === 6 ? 10 : 5 + (i % 3), captain: i < 2 }));

  const bestOf = runBestDraw(makeBaseState(entries, { bestSubMode: "best-of", bestOfRounds: 5 }));
  assert.equal(bestOf.kind, "best");
  assert.equal(bestOf.payload.winners.length, 1);
  assert.ok(bestOf.payload.roundsLog.length >= 5);

  const survivor = runBestDraw(makeBaseState(entries, { bestSubMode: "last-standing" }));
  assert.equal(survivor.payload.eliminationOrder.length, 6);
  assert.equal(survivor.payload.winners.length, 1);

  const highest = runBestDraw(makeBaseState(entries, { bestSubMode: "highest-score" }));
  assert.equal(highest.payload.winners[0].label, "P7");

  const multi = runBestDraw(makeBaseState(entries, { bestSubMode: "multi", winnerCount: 3 }));
  assert.equal(new Set(multi.payload.winnerIds).size, 3);

  const tourney = runBestDraw(makeBaseState(entries, { bestSubMode: "tournament", tournamentSeeded: true }));
  assert.equal(tourney.payload.rounds.length, 3); // 8-slot bracket -> QF, SF, Final
  assert.ok(tourney.payload.champion.label);
});

test("runGroupsDraw satisfies fixed group, mustTogether, mustSeparate, spreadCaptains, and score/tag balance", () => {
  const a = createEntry("Mati", { score: 9, tag: "Arquero", captain: true });
  const b = createEntry("Sofi", { score: 9, tag: "Arquero", captain: true });
  const c = createEntry("Lucas", { score: 7, tag: "Defensa" });
  const d = createEntry("Cami", { score: 7, tag: "Defensa" });
  const e = createEntry("Nico", { score: 5, tag: "Delantero" });
  const f = createEntry("Valen", { score: 5, tag: "Delantero" });
  const g = createEntry("Fede", { score: 4, tag: "Mediocampo" });
  const h = createEntry("Tomi", { score: 4, tag: "Mediocampo" });

  const state = makeBaseState(
    [a, b, c, d, e, f, g, h],
    {
      groupCount: 2,
      groupNames: "Claros, Oscuros",
      balanceByScore: true,
      balanceByTag: true,
      spreadCaptains: true,
      fixedGroups: [{ id: "fg1", entryId: a.id, groupIndex: 0 }],
      mustTogether: [{ id: "mt1", entryIds: [c.id, e.id] }],
      mustSeparate: [{ id: "ms1", entryIds: [a.id, b.id] }, { id: "ms2", entryIds: [c.id, d.id] }]
    },
    { seedEnabled: true, seedValue: "fulbo-5", seedCursor: 0 }
  );

  const res = runGroupsDraw(state, createRandomStream(state.settings));
  assert.equal(res.kind, "groups");
  assert.equal(res.payload.groups.length, 2);
  assert.equal(res.payload.groups[0].name, "Claros");
  assert.equal(res.payload.groups[1].name, "Oscuros");
  assert.equal(res.payload.report.allHardSatisfied, true);

  const groupOf = (id) => res.payload.groups.findIndex((gr) => gr.members.some((m) => m.entryId === id));
  assert.equal(groupOf(a.id), 0); // fixed to Claros
  assert.notEqual(groupOf(a.id), groupOf(b.id)); // separated + captains + arqueros
  assert.equal(groupOf(c.id), groupOf(e.id)); // mustTogether
  assert.notEqual(groupOf(c.id), groupOf(d.id)); // mustSeparate
  assert.ok(res.payload.report.scoreSpread <= 2, `Expected balanced score spread <= 2, got ${res.payload.report.scoreSpread}`);
});

test("runGroupsDraw bench strategy handles uneven remainder cleanly", () => {
  const entries = Array.from({ length: 9 }, (_, i) => createEntry(`Amigo ${i + 1}`, { score: 5 }));
  const state = makeBaseState(entries, { groupCount: 2, remainderStrategy: "bench" });
  const res = runGroupsDraw(state);
  assert.equal(res.payload.groups[0].members.length, 4);
  assert.equal(res.payload.groups[1].members.length, 4);
  assert.equal(res.payload.bench.length, 1);
});

import { encodeWheelConfig, decodeWheelConfig } from "../share-codec.js";
import { formatResultAsCsv, formatResultAsJson, formatResultAsText } from "../result-exporter.js";

test("share-codec preserves entry score, tag, captain and conditions without bloating with results", () => {
  const e1 = createEntry("Mati", { score: 8, tag: "Delantero", captain: true, weight: 3 });
  const e2 = createEntry("Sofi", { score: 9, tag: "Arquero", captain: true, weight: 2 });
  const e3 = createEntry("Lucas", { score: 5, tag: "", captain: false, weight: 1 });
  const state = makeBaseState(
    [e1, e2, e3],
    {
      probabilityMode: "score",
      mustSeparate: [{ id: "s1", entryIds: [e1.id, e2.id] }],
      fixedGroups: [{ id: "f1", entryId: e1.id, groupIndex: 0 }]
    },
    {},
    [{ id: "old1", kind: "wheel", label: "Mati", timestamp: Date.now() }]
  );

  const encoded = encodeWheelConfig(state);
  const decoded = decodeWheelConfig(encoded);
  assert.equal(decoded.entries[0].score, 8);
  assert.equal(decoded.entries[0].tag, "Delantero");
  assert.equal(decoded.entries[0].captain, true);
  assert.equal(decoded.conditions.probabilityMode, "score");
  assert.equal(decoded.conditions.mustSeparate.length, 1);
  assert.equal((decoded.results || []).length, 0);
});

test("runGroupsDraw reports impossible conflicts clearly", () => {
  const a = createEntry("A", { score: 5 });
  const b = createEntry("B", { score: 5 });
  const c = createEntry("C", { score: 5 });
  const d = createEntry("D", { score: 5 });
  // 3 people all separated into only 2 groups -> mathematically impossible
  const state = makeBaseState([a, b, c, d], {
    groupCount: 2,
    mustSeparate: [
      { id: "s1", entryIds: [a.id, b.id] },
      { id: "s2", entryIds: [b.id, c.id] },
      { id: "s3", entryIds: [a.id, c.id] }
    ]
  });
  const res = runGroupsDraw(state);
  assert.equal(res.payload.report.allHardSatisfied, false);
  assert.ok(res.payload.report.violations.length >= 1);
});

test("result-exporter formats ranking, best, and groups into text, CSV, and JSON cleanly", () => {
  const entries = ["Mati", "Sofi", "Lucas", "Cami"].map((n, i) => createEntry(n, { score: 6 + i, tag: i < 2 ? "A" : "B" }));
  const state = makeBaseState(entries, { groupCount: 2, groupNames: "Rojo, Azul" });
  const groupsRes = runGroupsDraw(state);
  const rankRes = runRankingDraw(state);

  const txt = formatResultAsText(groupsRes, state, "es", (k) => k);
  assert.ok(txt.includes("Rojo") && txt.includes("Azul") && txt.includes("#"));

  const csv = formatResultAsCsv(groupsRes);
  assert.ok(csv.startsWith("group,name,captain,score,tag"));
  assert.equal(csv.split("\n").length, 5);

  const rankCsv = formatResultAsCsv(rankRes);
  assert.ok(rankCsv.startsWith("position,name,score"));
  assert.equal(rankCsv.split("\n").length, 5);

  const json = JSON.parse(formatResultAsJson(groupsRes, state));
  assert.equal(json.result.kind, "groups");
  assert.equal(json.result.payload.groups.length, 2);
});

test("conditions.enabled = false pauses filters, weights, locks, and group rules non-destructively", () => {
  const a = createEntry("A", { score: 1, tag: "X", weight: 50, winCount: 5 });
  const b = createEntry("B", { score: 9, tag: "Y", weight: 1, winCount: 0 });
  const c = createEntry("C", { score: 8, tag: "Y", weight: 1, winCount: 0 });
  const d = createEntry("D", { score: 7, tag: "Y", weight: 1, winCount: 0 });

  const state = makeBaseState([a, b, c, d], {
    enabled: false,
    probabilityMode: "weight",
    minScore: 5,
    maxWinsCap: 2,
    excludeTags: ["X"],
    groupCount: 2,
    mustTogether: [{ id: "t1", entryIds: [a.id, b.id] }]
  });

  const { eligible } = getEligibleEntries(state);
  assert.equal(eligible.length, 4);
  assert.equal(computeEffectiveWeight(a, state), 1);

  const grp = runGroupsDraw(state);
  assert.equal(grp.payload.report.conditionsPaused, true);
});

test("conditions.useScores = false hides score from groups, ranking, and text export", () => {
  const entries = ["Mati", "Sofi", "Lucas", "Cami"].map((n, i) => createEntry(n, { score: 9 - i }));
  const state = makeBaseState(entries, {
    useScores: false,
    probabilityMode: "score",
    minScore: 8,
    groupCount: 2
  });

  // minScore ignored & probabilityMode score falls back to equal when useScores = false
  assert.equal(getEligibleEntries(state).eligible.length, 4);
  assert.equal(computeEffectiveWeight(entries[0], state), 1);

  const grp = runGroupsDraw(state);
  assert.equal(grp.payload.useScores, false);
  const txt = formatResultAsText(grp, state, "es", (k) => k);
  assert.ok(!txt.includes("score_avg_short"), "Should not include score average when useScores is false");
  assert.ok(!txt.includes("score_short"), "Should not include individual score when useScores is false");
});
