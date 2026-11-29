import { clamp, cryptoRandom } from "./utils.js";

export function hashString(input) {
  let hash = 2166136261;
  const text = String(input ?? "");
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return hash >>> 0;
}

export function createRandomStream(settings = {}) {
  const seedText = String(settings?.seedValue || "").trim();
  const seeded = Boolean(settings?.seedEnabled && seedText);
  let cursor = Math.max(0, Number.parseInt(settings?.seedCursor, 10) || 0);
  const draws = [];

  const next = () => {
    const cursorUsed = seeded ? cursor : null;
    const value = seeded
      ? (hashString(`${seedText}:${cursor++}`) / 0x100000000)
      : cryptoRandom();
    const draw = { value, cursor: cursorUsed };
    draws.push(draw);
    return draw;
  };

  return {
    seeded,
    seedText,
    draws,
    next,
    nextFloat() {
      return next().value;
    },
    nextInt(maxExclusive) {
      if (maxExclusive <= 0) return 0;
      return Math.min(maxExclusive - 1, Math.floor(next().value * maxExclusive));
    },
    getCursor() {
      return cursor;
    },
    getMeta() {
      return {
        seeded,
        seedValue: seedText,
        drawCount: draws.length,
        cursorStart: draws[0]?.cursor ?? null,
        nextCursor: cursor
      };
    }
  };
}

export function normalizeTag(tag) {
  return String(tag || "").trim().toLowerCase();
}

export function collectDistinctTags(entries = []) {
  const seen = new Map();
  entries.forEach((entry) => {
    const raw = String(entry?.tag || "").trim();
    const norm = raw.toLowerCase();
    if (norm && !seen.has(norm)) {
      seen.set(norm, raw);
    }
  });
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export function getRecentWinnerIds(results = [], count = 0) {
  const n = Math.max(0, Number.parseInt(count, 10) || 0);
  if (n <= 0 || !Array.isArray(results)) return new Set();
  const winnerIds = new Set();
  let counted = 0;
  for (let i = 0; i < results.length && counted < n; i += 1) {
    const res = results[i];
    if (!res) continue;
    const kind = res.kind || "wheel";
    if (kind === "wheel" && res.entryId) {
      winnerIds.add(res.entryId);
      counted += 1;
    } else if (kind === "best") {
      const ids = res.payload?.winnerIds || (res.entryId ? [res.entryId] : []);
      if (ids.length) {
        ids.forEach((id) => winnerIds.add(id));
        counted += 1;
      }
    } else if (kind === "ranking" && res.payload?.positions?.[0]?.entryId) {
      winnerIds.add(res.payload.positions[0].entryId);
      counted += 1;
    }
  }
  return winnerIds;
}

export function isConditionsEnabled(state) {
  return state?.conditions?.enabled !== false;
}

export function isScoresEnabled(state) {
  return state?.conditions?.useScores !== false;
}

export function getEligibleEntries(state) {
  const entries = Array.isArray(state?.entries) ? state.entries : [];
  const cond = state?.conditions || {};
  const condOn = isConditionsEnabled(state);
  const scoresOn = isScoresEnabled(state);
  const recentIds = condOn ? getRecentWinnerIds(state?.results, cond.excludeRecentWinners) : new Set();
  const maxWinsCap = condOn ? Math.max(0, Number.parseInt(cond.maxWinsCap, 10) || 0) : 0;
  const minScore = condOn && scoresOn && cond.minScore !== null && cond.minScore !== "" && cond.minScore !== undefined
    ? Number(cond.minScore)
    : null;
  const maxScore = condOn && scoresOn && cond.maxScore !== null && cond.maxScore !== "" && cond.maxScore !== undefined
    ? Number(cond.maxScore)
    : null;
  const includeSet = condOn ? new Set((cond.includeTags || []).map(normalizeTag).filter(Boolean)) : new Set();
  const excludeSet = condOn ? new Set((cond.excludeTags || []).map(normalizeTag).filter(Boolean)) : new Set();

  const eligible = [];
  const excluded = [];

  for (const entry of entries) {
    if (!entry || !String(entry.label || "").trim()) continue;
    const reasons = [];
    if (!entry.enabled) reasons.push("disabled");
    if (entry.eliminated) reasons.push("eliminated");
    if (recentIds.has(entry.id)) reasons.push("recent-winner");
    if (maxWinsCap > 0 && (Number(entry.winCount) || 0) >= maxWinsCap) reasons.push("max-wins");
    const score = Number.isFinite(Number(entry.score)) ? Number(entry.score) : 5;
    if (minScore !== null && Number.isFinite(minScore) && score < minScore) reasons.push("below-min-score");
    if (maxScore !== null && Number.isFinite(maxScore) && score > maxScore) reasons.push("above-max-score");
    const tag = normalizeTag(entry.tag);
    if (includeSet.size > 0 && !includeSet.has(tag)) reasons.push("tag-not-included");
    if (excludeSet.size > 0 && tag && excludeSet.has(tag)) reasons.push("tag-excluded");

    if (reasons.length === 0) {
      eligible.push(entry);
    } else {
      excluded.push({ entry, reasons });
    }
  }

  return { eligible, excluded };
}

export function computeEffectiveWeight(entry, state) {
  if (!isConditionsEnabled(state)) {
    return 1;
  }
  const cond = state?.conditions || {};
  let mode = cond.probabilityMode || "equal";
  if (mode === "equal" && state?.settings?.showWeights) {
    mode = "weight";
  }
  if (mode === "score" && !isScoresEnabled(state)) {
    mode = "equal";
  }

  switch (mode) {
    case "weight":
      return clamp(Number(entry?.weight) || 1, 0.1, 100);
    case "score":
      return clamp(Math.max(0.5, Number(entry?.score) || 1), 0.5, 100);
    case "inverse-wins": {
      const wins = Math.max(0, Number(entry?.winCount) || 0);
      return Number((1 / (1 + wins)).toFixed(4));
    }
    case "equal":
    default:
      return 1;
  }
}

export function getActiveConditionsSummary(state) {
  if (!isConditionsEnabled(state)) return [];
  const cond = state?.conditions || {};
  const scoresOn = isScoresEnabled(state);
  const badges = [];
  let mode = cond.probabilityMode || (state?.settings?.showWeights ? "weight" : "equal");
  if (mode === "score" && !scoresOn) mode = "equal";
  if (mode !== "equal") badges.push({ key: "probability", value: mode });
  if (cond.autoEliminateOnWin) badges.push({ key: "autoEliminate", value: true });
  if ((Number(cond.excludeRecentWinners) || 0) > 0) {
    badges.push({ key: "excludeRecent", value: Number(cond.excludeRecentWinners) });
  }
  if ((Number(cond.maxWinsCap) || 0) > 0) {
    badges.push({ key: "maxWinsCap", value: Number(cond.maxWinsCap) });
  }
  if (scoresOn && cond.minScore !== null && cond.minScore !== "" && cond.minScore !== undefined) {
    badges.push({ key: "minScore", value: Number(cond.minScore) });
  }
  if (scoresOn && cond.maxScore !== null && cond.maxScore !== "" && cond.maxScore !== undefined) {
    badges.push({ key: "maxScore", value: Number(cond.maxScore) });
  }
  if ((cond.includeTags || []).length > 0) badges.push({ key: "includeTags", value: cond.includeTags.length });
  if ((cond.excludeTags || []).length > 0) badges.push({ key: "excludeTags", value: cond.excludeTags.length });
  if ((cond.lockedPositions || []).length > 0) badges.push({ key: "lockedPositions", value: cond.lockedPositions.length });
  if ((cond.mustTogether || []).length > 0) badges.push({ key: "mustTogether", value: cond.mustTogether.length });
  if ((cond.mustSeparate || []).length > 0) badges.push({ key: "mustSeparate", value: cond.mustSeparate.length });
  if ((cond.fixedGroups || []).length > 0) badges.push({ key: "fixedGroups", value: cond.fixedGroups.length });
  return badges;
}

function shuffleWithStream(items, stream) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = stream.nextInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function weightedPickIndex(items, weights, stream) {
  const total = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
  if (total <= 0) return stream.nextInt(items.length);
  const target = stream.nextFloat() * total;
  let cumulative = 0;
  for (let i = 0; i < items.length; i += 1) {
    cumulative += Math.max(0, weights[i]);
    if (target <= cumulative) return i;
  }
  return items.length - 1;
}

function weightedOrderWithoutReplacement(entries, getWeight, stream) {
  const pool = entries.map((entry) => ({ entry, weight: Math.max(0.0001, getWeight(entry)) }));
  const ordered = [];
  while (pool.length > 0) {
    const idx = weightedPickIndex(pool, pool.map((p) => p.weight), stream);
    ordered.push(pool[idx].entry);
    pool.splice(idx, 1);
  }
  return ordered;
}

function buildVerificationHash(kind, payload, timestamp, randomMeta) {
  return hashString(JSON.stringify({ kind, payload, timestamp, randomMeta }))
    .toString(16)
    .padStart(8, "0");
}

// ============================================================================
// MODE 1: POSICIONAMIENTO / RANKING
// ============================================================================
export function runRankingDraw(state, providedStream = null) {
  const stream = providedStream || createRandomStream(state.settings);
  const { eligible, excluded } = getEligibleEntries(state);
  if (eligible.length < 2) {
    return { error: "need_two_eligible", eligibleCount: eligible.length, excluded };
  }

  const cond = state.conditions || {};
  const condOn = isConditionsEnabled(state);
  const scoresOn = isScoresEnabled(state);
  const total = eligible.length;
  let strategy = condOn ? (cond.rankingStrategy || "weighted") : "random";
  if (!scoresOn && (strategy === "score-plus-luck" || strategy === "strict-score")) {
    strategy = "random";
  }
  const luckFactor = clamp(Number(cond.luckFactor ?? 50), 0, 100);
  const topN = Math.max(0, Number.parseInt(cond.rankingTopN, 10) || 0);
  const highlightLast = cond.highlightLast !== false;

  const eligibleById = new Map(eligible.map((e) => [e.id, e]));
  const slots = new Array(total).fill(null);
  const lockedEntryIds = new Set();
  const warnings = [];

  for (const rule of (condOn ? (cond.lockedPositions || []) : [])) {
    if (!rule || !eligibleById.has(rule.entryId)) continue;
    if (lockedEntryIds.has(rule.entryId)) continue;
    const rawPos = Number.parseInt(rule.position, 10);
    let slotIndex = rawPos === -1 ? total - 1 : rawPos - 1;
    if (!Number.isFinite(slotIndex) || slotIndex < 0 || slotIndex >= total) {
      warnings.push({ type: "position-out-of-range", entryLabel: eligibleById.get(rule.entryId).label, position: rawPos });
      continue;
    }
    if (slots[slotIndex] !== null) {
      warnings.push({
        type: "position-conflict",
        entryLabel: eligibleById.get(rule.entryId).label,
        position: slotIndex + 1,
        takenBy: slots[slotIndex].label
      });
      continue;
    }
    slots[slotIndex] = { ...eligibleById.get(rule.entryId), _locked: true };
    lockedEntryIds.add(rule.entryId);
  }

  const unlocked = eligible.filter((e) => !lockedEntryIds.has(e.id));
  let orderedUnlocked = [];

  if (strategy === "random") {
    orderedUnlocked = shuffleWithStream(unlocked, stream);
  } else if (strategy === "weighted") {
    orderedUnlocked = weightedOrderWithoutReplacement(unlocked, (e) => computeEffectiveWeight(e, state), stream);
  } else if (strategy === "strict-score") {
    orderedUnlocked = unlocked
      .map((e) => ({ entry: e, score: Number(e.score) || 0, tie: stream.nextFloat() }))
      .sort((a, b) => (b.score - a.score) || (b.tie - a.tie))
      .map((x) => x.entry);
  } else if (strategy === "score-plus-luck") {
    const scores = unlocked.map((e) => Number(e.score) || 0);
    const minS = scores.length ? Math.min(...scores) : 0;
    const maxS = scores.length ? Math.max(...scores) : 1;
    const span = Math.max(0.0001, maxS - minS);
    const alpha = luckFactor / 100;
    orderedUnlocked = unlocked
      .map((e) => {
        const normScore = scores.length > 1 && maxS !== minS ? ((Number(e.score) || 0) - minS) / span : 0.5;
        const luck = stream.nextFloat();
        const combined = (1 - alpha) * normScore + alpha * luck;
        return { entry: e, combined, luck };
      })
      .sort((a, b) => b.combined - a.combined)
      .map((x) => ({ ...x.entry, _combinedScore: Number((x.combined * 100).toFixed(1)) }));
  } else {
    orderedUnlocked = shuffleWithStream(unlocked, stream);
  }

  let cursor = 0;
  for (let i = 0; i < total; i += 1) {
    if (slots[i] === null) {
      slots[i] = orderedUnlocked[cursor++];
    }
  }

  const allPositions = slots.map((entry, idx) => ({
    position: idx + 1,
    entryId: entry.id,
    label: entry.label,
    score: Number(entry.score) || 5,
    weight: Number(entry.weight) || 1,
    tag: entry.tag || "",
    captain: Boolean(entry.captain),
    locked: Boolean(entry._locked),
    combinedScore: entry._combinedScore ?? null
  }));

  const visibleCount = topN > 0 && topN < allPositions.length ? topN : allPositions.length;
  const positions = allPositions.slice(0, visibleCount);
  const lastPlace = allPositions[allPositions.length - 1] || null;
  const timestamp = Date.now();
  const randomMeta = stream.getMeta();

  const payload = {
    strategy,
    luckFactor: strategy === "score-plus-luck" ? luckFactor : null,
    conditionsEnabled: condOn,
    useScores: scoresOn,
    totalEligible: total,
    topN: visibleCount,
    highlightLast,
    positions,
    allPositions,
    lastPlace,
    warnings,
    excludedCount: excluded.length
  };

  const verificationHash = buildVerificationHash("ranking", payload, timestamp, randomMeta);
  const top3Text = positions.slice(0, 3).map((p) => `${p.position}º ${p.label}`).join(" · ");

  return {
    id: `${timestamp}-ranking`,
    kind: "ranking",
    timestamp,
    entryId: positions[0]?.entryId || null,
    label: top3Text,
    payload,
    randomMeta,
    verificationHash,
    nextSeedCursor: stream.getCursor(),
    conditionsSnapshot: {
      probabilityMode: cond.probabilityMode,
      rankingStrategy: strategy,
      luckFactor,
      topN: visibleCount,
      excludeRecentWinners: cond.excludeRecentWinners,
      maxWinsCap: cond.maxWinsCap
    }
  };
}

// ============================================================================
// MODE 2: ELEGIR EL MEJOR / GANADOR
// ============================================================================
export function runBestDraw(state, providedStream = null) {
  const stream = providedStream || createRandomStream(state.settings);
  const { eligible, excluded } = getEligibleEntries(state);
  if (eligible.length < 2) {
    return { error: "need_two_eligible", eligibleCount: eligible.length, excluded };
  }

  const cond = state.conditions || {};
  const condOn = isConditionsEnabled(state);
  const scoresOn = isScoresEnabled(state);
  let subMode = cond.bestSubMode || "single";
  if (subMode === "highest-score" && !scoresOn) {
    subMode = "single";
  }
  const timestamp = Date.now();
  const weights = eligible.map((e) => computeEffectiveWeight(e, state));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  let payload = null;
  let headline = "";
  let winnerIds = [];

  if (subMode === "single") {
    const idx = weightedPickIndex(eligible, weights, stream);
    const winner = eligible[idx];
    const chancePct = Number(((weights[idx] / totalWeight) * 100).toFixed(1));
    winnerIds = [winner.id];
    headline = winner.label;
    payload = {
      subMode,
      winnerIds,
      winners: [{
        entryId: winner.id,
        label: winner.label,
        score: winner.score,
        tag: winner.tag || "",
        chancePct
      }],
      totalEligible: eligible.length,
      excludedCount: excluded.length
    };
  } else if (subMode === "multi") {
    const count = clamp(Number.parseInt(cond.winnerCount, 10) || 2, 1, eligible.length);
    const ordered = weightedOrderWithoutReplacement(eligible, (e) => computeEffectiveWeight(e, state), stream);
    const picked = ordered.slice(0, count);
    winnerIds = picked.map((e) => e.id);
    headline = picked.map((e) => e.label).join(", ");
    payload = {
      subMode,
      winnerCount: count,
      winnerIds,
      winners: picked.map((e, i) => ({
        rank: i + 1,
        entryId: e.id,
        label: e.label,
        score: e.score,
        tag: e.tag || ""
      })),
      totalEligible: eligible.length,
      excludedCount: excluded.length
    };
  } else if (subMode === "best-of") {
    const totalRounds = clamp(Number.parseInt(cond.bestOfRounds, 10) || 5, 2, 50);
    const tally = new Map(eligible.map((e) => [e.id, { entry: e, wins: 0 }]));
    const roundsLog = [];

    for (let r = 1; r <= totalRounds; r += 1) {
      const idx = weightedPickIndex(eligible, weights, stream);
      const picked = eligible[idx];
      tally.get(picked.id).wins += 1;
      roundsLog.push({ round: r, winnerId: picked.id, label: picked.label, tieBreaker: false });
    }

    // Sudden death tie-breaker if tied for 1st
    let maxWins = Math.max(...Array.from(tally.values()).map((x) => x.wins));
    let leaders = Array.from(tally.values()).filter((x) => x.wins === maxWins);
    let tieBreakerUsed = false;
    if (leaders.length > 1) {
      tieBreakerUsed = true;
      const leaderEntries = leaders.map((x) => x.entry);
      const leaderWeights = leaderEntries.map((e) => computeEffectiveWeight(e, state));
      const tbIdx = weightedPickIndex(leaderEntries, leaderWeights, stream);
      const tbWinner = leaderEntries[tbIdx];
      tally.get(tbWinner.id).wins += 1;
      roundsLog.push({
        round: totalRounds + 1,
        winnerId: tbWinner.id,
        label: tbWinner.label,
        tieBreaker: true
      });
    }

    const standings = Array.from(tally.values())
      .sort((a, b) => b.wins - a.wins || (Number(b.entry.score) - Number(a.entry.score)))
      .map((item, idx) => ({
        rank: idx + 1,
        entryId: item.entry.id,
        label: item.entry.label,
        wins: item.wins,
        score: item.entry.score,
        tag: item.entry.tag || ""
      }));

    const champion = standings[0];
    winnerIds = [champion.entryId];
    headline = `${champion.label} (${champion.wins} pts)`;
    payload = {
      subMode,
      bestOfRounds: totalRounds,
      tieBreakerUsed,
      winnerIds,
      winners: [champion],
      standings,
      roundsLog,
      totalEligible: eligible.length,
      excludedCount: excluded.length
    };
  } else if (subMode === "last-standing") {
    // Eliminate one by one; entries with LOWER weight get eliminated earlier (inverse survival)
    const remaining = [...eligible];
    const eliminationOrder = [];
    while (remaining.length > 1) {
      const elimWeights = remaining.map((e) => {
        const w = computeEffectiveWeight(e, state);
        return 1 / Math.max(0.05, w);
      });
      const idx = weightedPickIndex(remaining, elimWeights, stream);
      const [removed] = remaining.splice(idx, 1);
      eliminationOrder.push({
        step: eliminationOrder.length + 1,
        entryId: removed.id,
        label: removed.label,
        score: removed.score,
        tag: removed.tag || ""
      });
    }
    const survivor = remaining[0];
    winnerIds = [survivor.id];
    headline = survivor.label;
    payload = {
      subMode,
      winnerIds,
      winners: [{ entryId: survivor.id, label: survivor.label, score: survivor.score, tag: survivor.tag || "" }],
      eliminationOrder,
      totalEligible: eligible.length,
      excludedCount: excluded.length
    };
  } else if (subMode === "highest-score") {
    const maxScore = Math.max(...eligible.map((e) => Number(e.score) || 0));
    const tied = eligible.filter((e) => (Number(e.score) || 0) === maxScore);
    const tiedWeights = tied.map((e) => computeEffectiveWeight(e, state));
    const chosen = tied.length === 1 ? tied[0] : tied[weightedPickIndex(tied, tiedWeights, stream)];
    winnerIds = [chosen.id];
    headline = `${chosen.label} (${maxScore})`;
    payload = {
      subMode,
      maxScore,
      tiedCount: tied.length,
      tiedLabels: tied.map((e) => e.label),
      winnerIds,
      winners: [{ entryId: chosen.id, label: chosen.label, score: maxScore, tag: chosen.tag || "" }],
      totalEligible: eligible.length,
      excludedCount: excluded.length
    };
  } else if (subMode === "tournament") {
    const bracket = buildAndSimulateTournament(eligible, state, stream);
    winnerIds = [bracket.champion.entryId];
    headline = bracket.champion.label;
    payload = {
      subMode,
      winnerIds,
      winners: [bracket.champion],
      seeded: Boolean(cond.tournamentSeeded),
      useWeights: Boolean(cond.tournamentUseWeights),
      rounds: bracket.rounds,
      champion: bracket.champion,
      totalEligible: eligible.length,
      excludedCount: excluded.length
    };
  }

  if (payload) {
    payload.useScores = scoresOn;
    payload.conditionsEnabled = condOn;
  }

  const randomMeta = stream.getMeta();
  const verificationHash = buildVerificationHash("best", payload, timestamp, randomMeta);

  return {
    id: `${timestamp}-best`,
    kind: "best",
    timestamp,
    entryId: winnerIds[0] || null,
    label: headline,
    payload,
    randomMeta,
    verificationHash,
    nextSeedCursor: stream.getCursor(),
    conditionsSnapshot: {
      probabilityMode: cond.probabilityMode,
      bestSubMode: subMode,
      winnerCount: cond.winnerCount,
      bestOfRounds: cond.bestOfRounds,
      excludeRecentWinners: cond.excludeRecentWinners,
      maxWinsCap: cond.maxWinsCap
    }
  };
}

function buildSeededOrder(size) {
  // Standard tournament bracket seeding so 1 and 2 meet only in the final
  let order = [1, 2];
  while (order.length < size) {
    const nextSize = order.length * 2;
    const next = [];
    for (const seed of order) {
      next.push(seed, nextSize + 1 - seed);
    }
    order = next;
  }
  return order;
}

function buildAndSimulateTournament(eligible, state, stream) {
  const cond = state.conditions || {};
  const condOn = isConditionsEnabled(state);
  const scoresOn = isScoresEnabled(state);
  const seeded = condOn && cond.tournamentSeeded !== false;
  const useWeights = condOn && cond.tournamentUseWeights !== false;

  let ordered;
  if (seeded) {
    ordered = eligible
      .map((e) => ({
        entry: e,
        cap: e.captain ? 1 : 0,
        score: scoresOn ? (Number(e.score) || 0) : 0,
        tie: stream.nextFloat()
      }))
      .sort((a, b) => (b.cap - a.cap) || (b.score - a.score) || (b.tie - a.tie))
      .map((x) => x.entry);
  } else {
    ordered = shuffleWithStream(eligible, stream);
  }

  let bracketSize = 2;
  while (bracketSize < ordered.length) bracketSize *= 2;
  const seedOrder = buildSeededOrder(bracketSize);
  let currentSlots = seedOrder.map((seedNum) => {
    const entry = ordered[seedNum - 1] || null;
    if (!entry) return null;
    return {
      entryId: entry.id,
      label: entry.label,
      score: Number(entry.score) || 5,
      tag: entry.tag || "",
      seed: seedNum,
      entry
    };
  });

  const rounds = [];
  let roundNum = 1;
  while (currentSlots.length > 1) {
    const matches = [];
    const nextSlots = [];
    const totalMatches = currentSlots.length / 2;
    const roundType = totalMatches === 1
      ? "final"
      : totalMatches === 2
        ? "semifinal"
        : totalMatches === 4
          ? "quarterfinal"
          : "round";

    for (let i = 0; i < currentSlots.length; i += 2) {
      const p1 = currentSlots[i];
      const p2 = currentSlots[i + 1];
      let winner = null;
      let isBye = false;

      if (p1 && !p2) {
        winner = p1;
        isBye = true;
      } else if (!p1 && p2) {
        winner = p2;
        isBye = true;
      } else if (p1 && p2) {
        const w1 = useWeights ? computeEffectiveWeight(p1.entry, state) : 1;
        const w2 = useWeights ? computeEffectiveWeight(p2.entry, state) : 1;
        const pick = weightedPickIndex([p1, p2], [w1, w2], stream);
        winner = pick === 0 ? p1 : p2;
      }

      matches.push({
        matchNumber: i / 2 + 1,
        playerA: p1 ? { entryId: p1.entryId, label: p1.label, seed: p1.seed, score: p1.score } : null,
        playerB: p2 ? { entryId: p2.entryId, label: p2.label, seed: p2.seed, score: p2.score } : null,
        winnerId: winner?.entryId || null,
        winnerLabel: winner?.label || "",
        isBye
      });
      nextSlots.push(winner);
    }

    rounds.push({ roundNumber: roundNum, roundType, matches });
    currentSlots = nextSlots;
    roundNum += 1;
  }

  const championSlot = currentSlots[0];
  return {
    rounds,
    champion: {
      entryId: championSlot.entryId,
      label: championSlot.label,
      score: championSlot.score,
      tag: championSlot.tag
    }
  };
}

// ============================================================================
// MODE 3: GRUPOS / EQUIPOS CON MOTOR DE RESTRICCIONES Y BALANCEO
// ============================================================================
export function runGroupsDraw(state, providedStream = null, labels = {}) {
  const stream = providedStream || createRandomStream(state.settings);
  const { eligible, excluded } = getEligibleEntries(state);
  if (eligible.length < 2) {
    return { error: "need_two_eligible", eligibleCount: eligible.length, excluded };
  }

  const cond = state.conditions || {};
  const condOn = isConditionsEnabled(state);
  const scoresOn = isScoresEnabled(state);
  const groupPrefix = labels.groupPrefix || "Grupo";
  const splitBy = cond.groupSplitBy || "count";
  const remainderStrategy = cond.remainderStrategy || "distribute";

  let numGroups;
  let maxPerGroup = Infinity;
  if (splitBy === "size") {
    const targetSize = clamp(Number.parseInt(cond.groupSize, 10) || 4, 1, eligible.length);
    if (remainderStrategy === "bench") {
      numGroups = Math.max(2, Math.floor(eligible.length / targetSize));
      maxPerGroup = targetSize;
    } else {
      numGroups = Math.max(2, Math.ceil(eligible.length / targetSize));
    }
    numGroups = Math.min(numGroups, eligible.length);
  } else {
    numGroups = clamp(Number.parseInt(cond.groupCount, 10) || 2, 2, eligible.length);
  }

  // Filter constraints to eligible entries (bypass all when conditions master switch is OFF)
  const eligibleIds = new Set(eligible.map((e) => e.id));
  const fixedMap = new Map();
  if (condOn) {
    for (const rule of (cond.fixedGroups || [])) {
      if (!rule || !eligibleIds.has(rule.entryId)) continue;
      const gIdx = clamp(Number.parseInt(rule.groupIndex, 10) || 0, 0, numGroups - 1);
      fixedMap.set(rule.entryId, gIdx);
    }
  }

  const togetherPairs = [];
  if (condOn) {
    for (const rule of (cond.mustTogether || [])) {
      const ids = (rule?.entryIds || []).filter((id) => eligibleIds.has(id));
      for (let i = 1; i < ids.length; i += 1) {
        togetherPairs.push([ids[0], ids[i]]);
      }
    }
  }

  const separatePairs = [];
  if (condOn) {
    for (const rule of (cond.mustSeparate || [])) {
      const ids = (rule?.entryIds || []).filter((id) => eligibleIds.has(id));
      for (let i = 0; i < ids.length; i += 1) {
        for (let j = i + 1; j < ids.length; j += 1) {
          separatePairs.push([ids[i], ids[j]]);
        }
      }
    }
  }

  // Handle bench if remainderStrategy === "bench"
  let activePool = [...eligible];
  let bench = [];
  if (remainderStrategy === "bench") {
    const capacity = Number.isFinite(maxPerGroup)
      ? Math.min(eligible.length, numGroups * maxPerGroup)
      : Math.floor(eligible.length / numGroups) * numGroups;
    const benchCount = Math.max(0, eligible.length - capacity);
    if (benchCount > 0) {
      const constrainedIds = new Set([
        ...fixedMap.keys(),
        ...togetherPairs.flat()
      ]);
      const freeForBench = shuffleWithStream(activePool.filter((e) => !constrainedIds.has(e.id)), stream);
      const lockedPool = shuffleWithStream(activePool.filter((e) => constrainedIds.has(e.id)), stream);
      const benchCandidates = [...freeForBench, ...lockedPool];
      const benchIds = new Set(benchCandidates.slice(0, benchCount).map((e) => e.id));
      bench = activePool.filter((e) => benchIds.has(e.id));
      activePool = activePool.filter((e) => !benchIds.has(e.id));
    }
  }

  // Compute target group capacities
  const baseSize = Math.floor(activePool.length / numGroups);
  const extraCount = activePool.length % numGroups;
  const targetSizes = new Array(numGroups).fill(baseSize);
  if (extraCount > 0) {
    const extraIndices = remainderStrategy === "random"
      ? shuffleWithStream(Array.from({ length: numGroups }, (_, i) => i), stream).slice(0, extraCount)
      : Array.from({ length: extraCount }, (_, i) => i);
    extraIndices.forEach((idx) => {
      targetSizes[idx] += 1;
    });
  }

  const poolIds = new Set(activePool.map((e) => e.id));
  const activeTogether = togetherPairs.filter(([a, b]) => poolIds.has(a) && poolIds.has(b));
  const activeSeparate = separatePairs.filter(([a, b]) => poolIds.has(a) && poolIds.has(b));
  const activeFixed = new Map(Array.from(fixedMap.entries()).filter(([id]) => poolIds.has(id)));

  // Build Union-Find clusters for "mustTogether"
  const clusters = buildTogetherClusters(activePool, activeTogether, activeFixed);

  const solveOptions = {
    numGroups,
    targetSizes,
    activeTogether,
    activeSeparate,
    activeFixed,
    conditionsEnabled: condOn,
    useScores: scoresOn,
    balanceByScore: condOn && scoresOn && cond.balanceByScore !== false,
    balanceByTag: condOn && cond.balanceByTag !== false,
    spreadCaptains: condOn && cond.spreadCaptains !== false
  };

  // Multi-restart local search so repeated draws produce varied optimal solutions
  const restarts = activePool.length <= 24 ? 16 : 8;
  let bestAssignment = null;
  let bestScore = Infinity;

  for (let r = 0; r < restarts; r += 1) {
    const initial = buildInitialGroupAssignment(activePool, clusters, solveOptions, stream);
    const refined = optimizeGroupAssignment(initial, activePool, solveOptions, stream);
    const cost = evaluateGroupCost(refined, activePool, solveOptions);
    // Slight jitter on exact ties so equal-cost valid groupings vary naturally
    const tieBreak = stream.nextFloat() * 0.0001;
    if (cost + tieBreak < bestScore) {
      bestScore = cost + tieBreak;
      bestAssignment = refined;
    }
  }

  // Build final groups structure
  const customNames = String(cond.groupNames || "")
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);

  const groupsBuckets = Array.from({ length: numGroups }, () => []);
  activePool.forEach((entry, idx) => {
    groupsBuckets[bestAssignment[idx]].push(entry);
  });

  const groups = groupsBuckets.map((members, gIdx) => {
    const sortedMembers = [...members].sort((a, b) => (Number(b.captain) - Number(a.captain)) || ((Number(b.score) || 0) - (Number(a.score) || 0)));
    let captainId = sortedMembers.find((m) => m.captain)?.id || null;
    if (!captainId && cond.randomCaptain !== false && sortedMembers.length > 0) {
      captainId = sortedMembers[stream.nextInt(sortedMembers.length)].id;
    }
    const totalScore = sortedMembers.reduce((sum, m) => sum + (Number(m.score) || 0), 0);
    const avgScore = sortedMembers.length ? Number((totalScore / sortedMembers.length).toFixed(2)) : 0;
    const tagCounts = {};
    sortedMembers.forEach((m) => {
      const rawTag = String(m.tag || "").trim();
      if (rawTag) tagCounts[rawTag] = (tagCounts[rawTag] || 0) + 1;
    });

    return {
      index: gIdx,
      name: customNames[gIdx] || `${groupPrefix} ${gIdx + 1}`,
      captainId,
      totalScore: Number(totalScore.toFixed(1)),
      avgScore,
      tagCounts,
      members: sortedMembers.map((m) => ({
        entryId: m.id,
        label: m.label,
        score: Number(m.score) || 5,
        weight: Number(m.weight) || 1,
        tag: m.tag || "",
        isCaptain: m.id === captainId,
        markedCaptain: Boolean(m.captain)
      }))
    };
  });

  const report = analyzeGroupConstraints(groups, activePool, bestAssignment, solveOptions);
  const timestamp = Date.now();
  const randomMeta = stream.getMeta();

  const payload = {
    numGroups,
    splitBy,
    remainderStrategy,
    conditionsEnabled: condOn,
    useScores: scoresOn,
    groups,
    bench: bench.map((e) => ({
      entryId: e.id,
      label: e.label,
      score: Number(e.score) || 5,
      tag: e.tag || ""
    })),
    report,
    totalEligible: eligible.length,
    excludedCount: excluded.length
  };

  const verificationHash = buildVerificationHash("groups", payload, timestamp, randomMeta);
  const headline = typeof labels.formatHeadline === "function"
    ? labels.formatHeadline({ groupsCount: groups.length, activeCount: activePool.length, benchCount: bench.length })
    : `${groups.length} ${groupPrefix.toLowerCase()} · ${activePool.length}${bench.length ? ` (+${bench.length})` : ""}`;

  return {
    id: `${timestamp}-groups`,
    kind: "groups",
    timestamp,
    entryId: null,
    label: headline,
    payload,
    randomMeta,
    verificationHash,
    nextSeedCursor: stream.getCursor(),
    conditionsSnapshot: {
      groupCount: numGroups,
      balanceByScore: solveOptions.balanceByScore,
      balanceByTag: solveOptions.balanceByTag,
      spreadCaptains: solveOptions.spreadCaptains,
      mustTogetherCount: activeTogether.length,
      mustSeparateCount: activeSeparate.length,
      fixedGroupsCount: activeFixed.size
    }
  };
}

function buildTogetherClusters(pool, togetherPairs, fixedMap) {
  const indexById = new Map(pool.map((e, i) => [e.id, i]));
  const parent = pool.map((_, i) => i);
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  togetherPairs.forEach(([idA, idB]) => {
    const a = indexById.get(idA);
    const b = indexById.get(idB);
    if (a !== undefined && b !== undefined) union(a, b);
  });

  const map = new Map();
  pool.forEach((entry, idx) => {
    const root = find(idx);
    if (!map.has(root)) map.set(root, []);
    map.get(root).push(idx);
  });

  return Array.from(map.values()).map((indices) => {
    let fixedGroup = null;
    for (const idx of indices) {
      const fg = fixedMap.get(pool[idx].id);
      if (fg !== undefined) {
        fixedGroup = fg;
        break;
      }
    }
    return { indices, fixedGroup };
  });
}

function buildInitialGroupAssignment(pool, clusters, options, stream) {
  const { numGroups, targetSizes } = options;
  const assignment = new Array(pool.length).fill(0);
  const counts = new Array(numGroups).fill(0);

  // Place fixed clusters first, then larger clusters, randomized within same size
  const orderedClusters = shuffleWithStream(clusters, stream).sort((a, b) => {
    const aFixed = a.fixedGroup !== null ? 1 : 0;
    const bFixed = b.fixedGroup !== null ? 1 : 0;
    if (bFixed !== aFixed) return bFixed - aFixed;
    return b.indices.length - a.indices.length;
  });

  for (const cluster of orderedClusters) {
    let chosenGroup = cluster.fixedGroup;
    if (chosenGroup === null) {
      // Pick among groups with enough remaining room, preferring most available space
      const candidates = [];
      for (let g = 0; g < numGroups; g += 1) {
        const remaining = targetSizes[g] - counts[g];
        if (remaining >= cluster.indices.length) {
          candidates.push({ g, remaining });
        }
      }
      if (candidates.length > 0) {
        candidates.sort((a, b) => b.remaining - a.remaining);
        const topRemain = candidates[0].remaining;
        const bestCands = candidates.filter((c) => c.remaining === topRemain);
        chosenGroup = bestCands[stream.nextInt(bestCands.length)].g;
      } else {
        // Fallback: least filled group
        let minCount = Infinity;
        let minGroups = [0];
        for (let g = 0; g < numGroups; g += 1) {
          if (counts[g] < minCount) {
            minCount = counts[g];
            minGroups = [g];
          } else if (counts[g] === minCount) {
            minGroups.push(g);
          }
        }
        chosenGroup = minGroups[stream.nextInt(minGroups.length)];
      }
    }
    cluster.indices.forEach((idx) => {
      assignment[idx] = chosenGroup;
      counts[chosenGroup] += 1;
    });
  }

  return assignment;
}

function evaluateGroupCost(assignment, pool, options) {
  const {
    numGroups,
    targetSizes,
    activeTogether,
    activeSeparate,
    activeFixed,
    balanceByScore,
    balanceByTag,
    spreadCaptains
  } = options;

  const indexById = new Map(pool.map((e, i) => [e.id, i]));
  const counts = new Array(numGroups).fill(0);
  const scores = new Array(numGroups).fill(0);
  const captains = new Array(numGroups).fill(0);
  const tagDistribution = new Map();

  for (let i = 0; i < pool.length; i += 1) {
    const g = assignment[i];
    const entry = pool[i];
    counts[g] += 1;
    scores[g] += Number(entry.score) || 0;
    if (entry.captain) captains[g] += 1;
    const tag = normalizeTag(entry.tag);
    if (tag) {
      if (!tagDistribution.has(tag)) {
        tagDistribution.set(tag, new Array(numGroups).fill(0));
      }
      tagDistribution.get(tag)[g] += 1;
    }
  }

  let cost = 0;

  // 1. Group size adherence (hard)
  for (let g = 0; g < numGroups; g += 1) {
    const diff = Math.abs(counts[g] - targetSizes[g]);
    if (diff > 0) cost += diff * diff * 8000;
  }

  // 2. Fixed groups (hard)
  for (const [id, reqGroup] of activeFixed.entries()) {
    const idx = indexById.get(id);
    if (idx !== undefined && assignment[idx] !== reqGroup) {
      cost += 12000;
    }
  }

  // 3. Must together (hard)
  for (const [idA, idB] of activeTogether) {
    const a = indexById.get(idA);
    const b = indexById.get(idB);
    if (a !== undefined && b !== undefined && assignment[a] !== assignment[b]) {
      cost += 10000;
    }
  }

  // 4. Must separate (hard)
  for (const [idA, idB] of activeSeparate) {
    const a = indexById.get(idA);
    const b = indexById.get(idB);
    if (a !== undefined && b !== undefined && assignment[a] === assignment[b]) {
      cost += 10000;
    }
  }

  // 5. Spread captains (high priority)
  if (spreadCaptains) {
    const totalCaps = captains.reduce((a, b) => a + b, 0);
    if (totalCaps > 0) {
      const ideal = totalCaps / numGroups;
      for (let g = 0; g < numGroups; g += 1) {
        const excess = Math.max(0, captains[g] - Math.ceil(ideal));
        cost += excess * excess * 1800;
        cost += Math.pow(captains[g] - ideal, 2) * 400;
      }
    }
  }

  // 6. Balance by tag/role
  if (balanceByTag) {
    for (const dist of tagDistribution.values()) {
      const totalTag = dist.reduce((a, b) => a + b, 0);
      const mean = totalTag / numGroups;
      for (let g = 0; g < numGroups; g += 1) {
        cost += Math.pow(dist[g] - mean, 2) * 350;
      }
    }
  }

  // 7. Balance by score (both total and average)
  if (balanceByScore) {
    const totalScore = scores.reduce((a, b) => a + b, 0);
    const meanTotal = totalScore / numGroups;
    const avgs = scores.map((s, g) => (counts[g] > 0 ? s / counts[g] : 0));
    const meanAvg = avgs.reduce((a, b) => a + b, 0) / numGroups;
    for (let g = 0; g < numGroups; g += 1) {
      cost += Math.pow(scores[g] - meanTotal, 2) * 28;
      cost += Math.pow(avgs[g] - meanAvg, 2) * 90;
    }
  }

  return cost;
}

function optimizeGroupAssignment(initial, pool, options, stream) {
  const { numGroups, activeFixed } = options;
  const n = pool.length;
  if (n <= 2 || numGroups <= 1) return [...initial];

  const current = [...initial];
  let currentCost = evaluateGroupCost(current, pool, options);
  const best = [...current];
  let bestCost = currentCost;

  const steps = Math.min(900, Math.max(240, n * 35));
  let temperature = 120;
  const cooling = 0.992;

  for (let step = 0; step < steps; step += 1) {
    if (bestCost === 0) break;

    if (stream.nextFloat() < 0.72) {
      // Try swapping two entries from different groups
      const i = stream.nextInt(n);
      const j = stream.nextInt(n);
      if (i === j || current[i] === current[j]) continue;
      if (activeFixed.has(pool[i].id) || activeFixed.has(pool[j].id)) continue;

      [current[i], current[j]] = [current[j], current[i]];
      const nextCost = evaluateGroupCost(current, pool, options);
      const delta = nextCost - currentCost;

      if (delta <= 0 || stream.nextFloat() < Math.exp(-delta / Math.max(0.5, temperature))) {
        currentCost = nextCost;
        if (currentCost < bestCost) {
          bestCost = currentCost;
          for (let k = 0; k < n; k += 1) best[k] = current[k];
        }
      } else {
        [current[i], current[j]] = [current[j], current[i]];
      }
    } else {
      // Try moving one entry to another group (helps resolve clusters/size adjustments)
      const i = stream.nextInt(n);
      if (activeFixed.has(pool[i].id)) continue;
      const oldG = current[i];
      const newG = stream.nextInt(numGroups);
      if (newG === oldG) continue;

      current[i] = newG;
      const nextCost = evaluateGroupCost(current, pool, options);
      const delta = nextCost - currentCost;

      if (delta <= 0 || stream.nextFloat() < Math.exp(-delta / Math.max(0.5, temperature))) {
        currentCost = nextCost;
        if (currentCost < bestCost) {
          bestCost = currentCost;
          for (let k = 0; k < n; k += 1) best[k] = current[k];
        }
      } else {
        current[i] = oldG;
      }
    }

    temperature *= cooling;
  }

  return best;
}

function analyzeGroupConstraints(groups, pool, assignment, options) {
  const indexById = new Map(pool.map((e, i) => [e.id, i]));
  const entryById = new Map(pool.map((e) => [e.id, e]));
  const violations = [];

  for (const [id, reqGroup] of options.activeFixed.entries()) {
    const idx = indexById.get(id);
    if (idx !== undefined && assignment[idx] !== reqGroup) {
      violations.push({
        type: "fixed-group",
        names: [entryById.get(id)?.label || ""],
        groupName: groups[reqGroup]?.name || `Grupo ${reqGroup + 1}`
      });
    }
  }

  for (const [idA, idB] of options.activeTogether) {
    const a = indexById.get(idA);
    const b = indexById.get(idB);
    if (a !== undefined && b !== undefined && assignment[a] !== assignment[b]) {
      violations.push({
        type: "must-together",
        names: [entryById.get(idA)?.label || "", entryById.get(idB)?.label || ""]
      });
    }
  }

  for (const [idA, idB] of options.activeSeparate) {
    const a = indexById.get(idA);
    const b = indexById.get(idB);
    if (a !== undefined && b !== undefined && assignment[a] === assignment[b]) {
      violations.push({
        type: "must-separate",
        names: [entryById.get(idA)?.label || "", entryById.get(idB)?.label || ""]
      });
    }
  }

  const totalScores = groups.map((g) => g.totalScore);
  const avgScores = groups.map((g) => g.avgScore);
  const scoreSpread = totalScores.length ? Number((Math.max(...totalScores) - Math.min(...totalScores)).toFixed(1)) : 0;
  const avgScoreSpread = avgScores.length ? Number((Math.max(...avgScores) - Math.min(...avgScores)).toFixed(2)) : 0;

  return {
    conditionsPaused: !options.conditionsEnabled,
    useScores: Boolean(options.useScores),
    allHardSatisfied: violations.length === 0,
    violations,
    scoreSpread,
    avgScoreSpread,
    balancedByScore: options.balanceByScore,
    balancedByTag: options.balanceByTag,
    captainsSpread: options.spreadCaptains
  };
}
