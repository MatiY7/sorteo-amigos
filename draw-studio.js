import { DEFAULT_CONDITIONS } from "./defaults.js";
import {
  collectDistinctTags,
  createRandomStream,
  getActiveConditionsSummary,
  getEligibleEntries,
  isConditionsEnabled,
  isScoresEnabled,
  normalizeTag,
  runBestDraw,
  runGroupsDraw,
  runRankingDraw
} from "./draw-engine.js";
import { getCurrentLanguage, t } from "./i18n.js";
import {
  copyResultText,
  downloadResultCsv,
  downloadResultJson,
  downloadResultPng,
  downloadResultTxt,
  formatResultAsText,
  getResultKindLabel,
  openWhatsAppShare,
  renderResultCardCanvas,
  shareResultNative
} from "./result-exporter.js";
import { THEME_PRESETS } from "./themes.js";
import { clamp, deepClone, formatTimestamp, makeId } from "./utils.js";

function installClosedByFallback() {
  if (typeof HTMLDialogElement === "undefined" || "closedBy" in HTMLDialogElement.prototype) {
    return;
  }
  const isOutside = (event, dialog) => {
    const rect = dialog.getBoundingClientRect();
    return event.clientX < rect.left
      || event.clientX > rect.right
      || event.clientY < rect.top
      || event.clientY > rect.bottom;
  };
  document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
    let pressedOutside = false;
    dialog.addEventListener("pointerdown", (event) => {
      pressedOutside = isOutside(event, dialog);
    });
    dialog.addEventListener("pointerup", (event) => {
      if (pressedOutside && isOutside(event, dialog)) {
        dialog.close();
      }
      pressedOutside = false;
    });
  });
}

function setupTabKeyboardFallback(tablistSelector, tabSelector, onActivate) {
  const tablist = document.querySelector(tablistSelector);
  if (!tablist) return;
  tablist.addEventListener("keydown", (event) => {
    const tabs = Array.from(tablist.querySelectorAll(tabSelector));
    const currentIndex = tabs.indexOf(document.activeElement);
    if (currentIndex < 0) return;

    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    if (nextIndex < 0) return;

    event.preventDefault();
    const target = tabs[nextIndex];
    target.focus();
    onActivate(target);
  });
}

export function createDrawStudio({
  stateManager,
  showToast,
  onSelectTab,
  onPlayWinSound,
  onTriggerHaptic,
  onExportBackup
}) {
  let editingEntryId = null;
  let editingEntryColorTouched = false;
  let editingEntryColorValue = null;
  let activeStudioResult = null;
  let exportingResult = null;

  const el = {
    drawTitleInput: document.querySelector("#drawTitleInput"),
    entriesScoresToggleBtn: document.querySelector("#entriesScoresToggleBtn"),
    conditionsBadge: document.querySelector("#conditionsBadge"),
    studioEligibleSummary: document.querySelector("#studioEligibleSummary"),
    quickCondToggleBtn: document.querySelector("#quickCondToggleBtn"),
    quickScoresToggleBtn: document.querySelector("#quickScoresToggleBtn"),
    studioGoConditionsBtn: document.querySelector("#studioGoConditionsBtn"),
    modePills: Array.from(document.querySelectorAll(".mode-pill")),
    modePanels: {
      ranking: document.querySelector("#modePanelRanking"),
      best: document.querySelector("#modePanelBest"),
      groups: document.querySelector("#modePanelGroups")
    },
    // Ranking controls
    rankingStrategySelect: document.querySelector("#rankingStrategySelect"),
    luckFactorRow: document.querySelector("#luckFactorRow"),
    luckFactorSlider: document.querySelector("#luckFactorSlider"),
    luckFactorOutput: document.querySelector("#luckFactorOutput"),
    rankingTopNInput: document.querySelector("#rankingTopNInput"),
    highlightLastToggle: document.querySelector("#highlightLastToggle"),
    runRankingButton: document.querySelector("#runRankingButton"),
    // Best controls
    bestSubModeSelect: document.querySelector("#bestSubModeSelect"),
    bestMultiRow: document.querySelector("#bestMultiRow"),
    winnerCountInput: document.querySelector("#winnerCountInput"),
    bestOfRow: document.querySelector("#bestOfRow"),
    bestOfRoundsInput: document.querySelector("#bestOfRoundsInput"),
    tournamentOptionsRow: document.querySelector("#tournamentOptionsRow"),
    tournamentSeededToggle: document.querySelector("#tournamentSeededToggle"),
    tournamentWeightsToggle: document.querySelector("#tournamentWeightsToggle"),
    runBestButton: document.querySelector("#runBestButton"),
    // Groups controls
    groupSplitBySelect: document.querySelector("#groupSplitBySelect"),
    groupCountWrap: document.querySelector("#groupCountWrap"),
    groupCountInput: document.querySelector("#groupCountInput"),
    groupSizeWrap: document.querySelector("#groupSizeWrap"),
    groupSizeInput: document.querySelector("#groupSizeInput"),
    groupNamesInput: document.querySelector("#groupNamesInput"),
    remainderStrategySelect: document.querySelector("#remainderStrategySelect"),
    balanceByScoreLabel: document.querySelector("#balanceByScoreLabel"),
    balanceByScoreToggle: document.querySelector("#balanceByScoreToggle"),
    balanceByTagToggle: document.querySelector("#balanceByTagToggle"),
    spreadCaptainsToggle: document.querySelector("#spreadCaptainsToggle"),
    randomCaptainToggle: document.querySelector("#randomCaptainToggle"),
    runGroupsButton: document.querySelector("#runGroupsButton"),
    studioResultStage: document.querySelector("#studioResultStage"),
    // Conditions tab
    conditionsEnabledToggle: document.querySelector("#conditionsEnabledToggle"),
    useScoresToggle: document.querySelector("#useScoresToggle"),
    conditionsPausedBanner: document.querySelector("#conditionsPausedBanner"),
    conditionsRulesWrap: document.querySelector("#conditionsRulesWrap"),
    scoreFiltersRow: document.querySelector("#scoreFiltersRow"),
    conditionsEligibleText: document.querySelector("#conditionsEligibleText"),
    conditionsExcludedList: document.querySelector("#conditionsExcludedList"),
    resetConditionsButton: document.querySelector("#resetConditionsButton"),
    probabilityModeSelect: document.querySelector("#probabilityModeSelect"),
    autoEliminateToggle: document.querySelector("#autoEliminateToggle"),
    excludeRecentInput: document.querySelector("#excludeRecentInput"),
    maxWinsCapInput: document.querySelector("#maxWinsCapInput"),
    minScoreInput: document.querySelector("#minScoreInput"),
    maxScoreInput: document.querySelector("#maxScoreInput"),
    includeTagsChips: document.querySelector("#includeTagsChips"),
    excludeTagsChips: document.querySelector("#excludeTagsChips"),
    lockPosEntrySelect: document.querySelector("#lockPosEntrySelect"),
    lockPosSlotSelect: document.querySelector("#lockPosSlotSelect"),
    addLockPosButton: document.querySelector("#addLockPosButton"),
    lockedPositionsList: document.querySelector("#lockedPositionsList"),
    togetherEntryASelect: document.querySelector("#togetherEntryASelect"),
    togetherEntryBSelect: document.querySelector("#togetherEntryBSelect"),
    addTogetherButton: document.querySelector("#addTogetherButton"),
    mustTogetherList: document.querySelector("#mustTogetherList"),
    separateEntryASelect: document.querySelector("#separateEntryASelect"),
    separateEntryBSelect: document.querySelector("#separateEntryBSelect"),
    addSeparateButton: document.querySelector("#addSeparateButton"),
    mustSeparateList: document.querySelector("#mustSeparateList"),
    fixedGroupEntrySelect: document.querySelector("#fixedGroupEntrySelect"),
    fixedGroupIndexSelect: document.querySelector("#fixedGroupIndexSelect"),
    addFixedGroupButton: document.querySelector("#addFixedGroupButton"),
    fixedGroupsList: document.querySelector("#fixedGroupsList"),
    condSeedModeToggle: document.querySelector("#condSeedModeToggle"),
    condSeedInput: document.querySelector("#condSeedInput"),
    // History tab
    historyFilterButtons: Array.from(document.querySelectorAll("[data-history-filter]")),
    inlineHistoryList: document.querySelector("#inlineHistoryList"),
    exportBackupJsonButton: document.querySelector("#exportBackupJsonButton"),
    // Mobile nav
    mobileNavButtons: Array.from(document.querySelectorAll("[data-mobile-nav]")),
    wheelSection: document.querySelector("#wheelSection"),
    sidePanel: document.querySelector("#sidePanel"),
    // Entry editor <dialog>
    entryEditorDialog: document.querySelector("#entryEditorDialog"),
    entryEditorForm: document.querySelector("#entryEditorForm"),
    editEntryName: document.querySelector("#editEntryName"),
    editEntryScoreGroup: document.querySelector("#editEntryScoreGroup"),
    editEntryScore: document.querySelector("#editEntryScore"),
    editEntryWeight: document.querySelector("#editEntryWeight"),
    editEntryTag: document.querySelector("#editEntryTag"),
    editEntrySubtitle: document.querySelector("#editEntrySubtitle"),
    editEntryColor: document.querySelector("#editEntryColor"),
    editEntryColorReset: document.querySelector("#editEntryColorReset"),
    editEntryCaptain: document.querySelector("#editEntryCaptain"),
    existingTagsDatalist: document.querySelector("#existingTagsDatalist"),
    // Export studio <dialog>
    exportResultDialog: document.querySelector("#exportResultDialog"),
    exportDialogWhatsappBtn: document.querySelector("#exportDialogWhatsappBtn"),
    exportDialogShareBtn: document.querySelector("#exportDialogShareBtn"),
    exportDialogCopyBtn: document.querySelector("#exportDialogCopyBtn"),
    exportDialogPngBtn: document.querySelector("#exportDialogPngBtn"),
    exportDialogTxtBtn: document.querySelector("#exportDialogTxtBtn"),
    exportDialogCsvBtn: document.querySelector("#exportDialogCsvBtn"),
    exportDialogJsonBtn: document.querySelector("#exportDialogJsonBtn"),
    exportPreviewTextarea: document.querySelector("#exportPreviewTextarea"),
    exportCardPreviewWrap: document.querySelector("#exportCardPreviewWrap")
  };

  function getState() {
    return stateManager.getState();
  }

  function updateCondition(recipe, reason = "condition-change") {
    if (getState().settings.spinOnly) return;
    stateManager.update((draft) => {
      recipe(draft.conditions, draft);
    }, { reason });
  }

  function renderModeSelection(activeMode) {
    const mode = ["ranking", "best", "groups"].includes(activeMode) ? activeMode : "ranking";
    el.modePills.forEach((btn) => {
      const selected = btn.dataset.drawMode === mode;
      btn.classList.toggle("active", selected);
      btn.setAttribute("aria-selected", String(selected));
      btn.toggleAttribute("focusgroupstart", selected);
    });
    Object.entries(el.modePanels).forEach(([key, panel]) => {
      if (!panel) return;
      const isActive = key === mode;
      panel.classList.toggle("active", isActive);
      panel.hidden = !isActive;
    });
  }

  function recordDrawResult(result) {
    if (!result || result.error) {
      showToast(t(result?.error || "need_two_eligible"));
      return;
    }

    activeStudioResult = result;
    stateManager.update((draft) => {
      draft.results.unshift(result);
      draft.results = draft.results.slice(0, 300);

      if (result.randomMeta?.seeded && Number.isFinite(result.nextSeedCursor)) {
        draft.settings.seedCursor = Math.max(Number(draft.settings.seedCursor) || 0, result.nextSeedCursor);
      }

      // Increment win counts for single/best winners (not groups)
      const winnerIds = result.kind === "best"
        ? (result.payload?.winnerIds || [])
        : result.kind === "ranking" && result.payload?.positions?.[0]?.entryId
          ? [result.payload.positions[0].entryId]
          : [];

      winnerIds.forEach((id) => {
        const entry = draft.entries.find((item) => item.id === id);
        if (entry) {
          entry.winCount = (Number(entry.winCount) || 0) + 1;
        }
      });
    }, { reason: `draw-${result.kind}` });

    onPlayWinSound?.();
    onTriggerHaptic?.("result");
  }

  function createExportBar(result, rerollHandler = null) {
    const bar = document.createElement("div");
    bar.className = "result-export-bar";

    const state = getState();
    const locale = getCurrentLanguage();

    const waBtn = document.createElement("button");
    waBtn.type = "button";
    waBtn.className = "ghost-btn export-btn-whatsapp";
    waBtn.textContent = `💬 ${t("export_whatsapp")}`;
    waBtn.addEventListener("click", () => openWhatsAppShare(result, getState(), getCurrentLanguage(), t));

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "ghost-btn";
    copyBtn.textContent = `📋 ${t("export_copy_text")}`;
    copyBtn.addEventListener("click", async () => {
      const res = await copyResultText(result, getState(), getCurrentLanguage(), t);
      showToast(res.ok ? t("copied") : t("copy_failed"));
    });

    const pngBtn = document.createElement("button");
    pngBtn.type = "button";
    pngBtn.className = "ghost-btn";
    pngBtn.textContent = `🖼️ ${t("export_png")}`;
    pngBtn.addEventListener("click", async () => {
      await downloadResultPng(result, getState(), getCurrentLanguage(), t);
      showToast(t("export_done"));
    });

    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "accent-btn";
    moreBtn.textContent = `📤 ${t("export_result_btn")}…`;
    moreBtn.addEventListener("click", () => openExportDialog(result));

    bar.append(waBtn, copyBtn, pngBtn, moreBtn);

    if (typeof rerollHandler === "function") {
      const rerollBtn = document.createElement("button");
      rerollBtn.type = "button";
      rerollBtn.className = "ghost-btn";
      rerollBtn.textContent = `🎲 ${t("reroll_btn")}`;
      rerollBtn.addEventListener("click", rerollHandler);
      bar.append(rerollBtn);
    }

    // Keep state/locale used subtly via closures
    void state;
    void locale;
    return bar;
  }

  function renderStudioResult(state) {
    if (!el.studioResultStage) return;
    el.studioResultStage.innerHTML = "";

    const activeMode = state.ui.activeDrawMode || "ranking";
    let resultToShow = activeStudioResult;
    if (!resultToShow || resultToShow.kind !== activeMode) {
      resultToShow = state.results.find((r) => (r.kind || "wheel") === activeMode) || null;
    }

    if (!resultToShow) {
      const hint = document.createElement("p");
      hint.className = "small-note";
      hint.textContent = t("studio_empty_hint");
      el.studioResultStage.appendChild(hint);
      return;
    }

    const card = document.createElement("article");
    card.className = "result-banner-card";

    const header = document.createElement("div");
    header.className = "result-banner-header";
    const headCopy = document.createElement("div");
    const titleEl = document.createElement("h3");
    titleEl.className = "result-banner-title";
    titleEl.textContent = getResultKindLabel(resultToShow, t);
    const subEl = document.createElement("p");
    subEl.className = "result-banner-sub";
    subEl.textContent = `${formatTimestamp(resultToShow.timestamp, getCurrentLanguage())}${resultToShow.verificationHash ? ` · #${resultToShow.verificationHash}` : ""}`;
    headCopy.append(titleEl, subEl);
    header.appendChild(headCopy);
    card.appendChild(header);

    const payload = resultToShow.payload || {};

    if (resultToShow.kind === "ranking") {
      const list = document.createElement("div");
      list.className = "ranking-list";
      const positions = payload.positions || [];
      positions.forEach((p, idx) => {
        const row = document.createElement("div");
        row.className = "ranking-row";
        if (idx < 3) row.classList.add("is-podium");
        if (payload.highlightLast && payload.lastPlace && p.position === payload.lastPlace.position && positions.length >= 2) {
          row.classList.add("is-last");
        }
        const posEl = document.createElement("span");
        posEl.className = "ranking-pos";
        posEl.textContent = p.position === 1 ? "🥇" : p.position === 2 ? "🥈" : p.position === 3 ? "🥉" : `#${p.position}`;
        const nameEl = document.createElement("span");
        nameEl.className = "ranking-name";
        nameEl.textContent = `${p.label}${p.locked ? " 🔒" : ""}`;
        const metaEl = document.createElement("span");
        metaEl.className = "ranking-meta";
        const parts = [];
        if (p.tag) parts.push(p.tag);
        if (p.combinedScore !== null && p.combinedScore !== undefined) parts.push(`${p.combinedScore} pts`);
        else if (payload.useScores !== false) parts.push(`${t("score_short")} ${p.score}`);
        metaEl.textContent = parts.join(" · ");
        row.append(posEl, nameEl, metaEl);
        list.appendChild(row);
      });
      card.appendChild(list);

      if (payload.highlightLast && payload.lastPlace && positions.length < (payload.allPositions?.length || 0)) {
        const lastNote = document.createElement("div");
        lastNote.className = "constraints-report is-warn";
        lastNote.textContent = `🔻 ${t("last_place_label")}: ${payload.lastPlace.label} (#${payload.lastPlace.position})`;
        card.appendChild(lastNote);
      }

      card.appendChild(createExportBar(resultToShow, () => triggerDraw("ranking")));
    } else if (resultToShow.kind === "best") {
      const sub = payload.subMode || "single";
      const hero = document.createElement("div");
      hero.className = "best-hero-box";
      const kicker = document.createElement("div");
      kicker.className = "ranking-meta";
      kicker.textContent = getResultKindLabel(resultToShow, t);
      const name = document.createElement("div");
      name.className = "best-hero-name";
      name.textContent = `🏆 ${payload.champion?.label || payload.winners?.[0]?.label || resultToShow.label}`;
      hero.append(kicker, name);

      if (sub === "single" && payload.winners?.[0]?.chancePct) {
        const info = document.createElement("div");
        info.className = "ranking-meta";
        info.textContent = `${t("chance_label")}: ${payload.winners[0].chancePct}%`;
        hero.appendChild(info);
      } else if (sub === "highest-score") {
        const info = document.createElement("div");
        info.className = "ranking-meta";
        info.textContent = `${t("score_short")}: ${payload.maxScore}${(payload.tiedCount || 0) > 1 ? ` · ${t("tie_resolved_between")}: ${payload.tiedLabels.join(", ")}` : ""}`;
        hero.appendChild(info);
      } else if (sub === "best-of" && payload.tieBreakerUsed) {
        const info = document.createElement("div");
        info.className = "ranking-meta";
        info.textContent = `⚡ ${t("tiebreaker_applied")}`;
        hero.appendChild(info);
      }
      card.appendChild(hero);

      if (sub === "multi") {
        const list = document.createElement("div");
        list.className = "ranking-list";
        (payload.winners || []).forEach((w, i) => {
          const row = document.createElement("div");
          row.className = "ranking-row is-podium";
          const pos = document.createElement("span");
          pos.className = "ranking-pos";
          pos.textContent = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`;
          const lbl = document.createElement("span");
          lbl.className = "ranking-name";
          lbl.textContent = w.label;
          const meta = document.createElement("span");
          meta.className = "ranking-meta";
          meta.textContent = [w.tag, payload.useScores !== false ? `${t("score_short")} ${w.score}` : ""].filter(Boolean).join(" · ");
          row.append(pos, lbl, meta);
          list.appendChild(row);
        });
        card.appendChild(list);
      } else if (sub === "best-of") {
        const list = document.createElement("div");
        list.className = "ranking-list";
        (payload.standings || []).forEach((s) => {
          const row = document.createElement("div");
          row.className = `ranking-row${s.rank === 1 ? " is-podium" : ""}`;
          const pos = document.createElement("span");
          pos.className = "ranking-pos";
          pos.textContent = `#${s.rank}`;
          const lbl = document.createElement("span");
          lbl.className = "ranking-name";
          lbl.textContent = s.label;
          const pts = document.createElement("strong");
          pts.textContent = `${s.wins} pts`;
          row.append(pos, lbl, pts);
          list.appendChild(row);
        });
        card.appendChild(list);
      } else if (sub === "last-standing") {
        const list = document.createElement("div");
        list.className = "ranking-list";
        (payload.eliminationOrder || []).forEach((e) => {
          const row = document.createElement("div");
          row.className = "ranking-row";
          const step = document.createElement("span");
          step.className = "ranking-pos";
          step.textContent = `#${e.step}`;
          const lbl = document.createElement("span");
          lbl.className = "ranking-name";
          lbl.textContent = `❌ ${e.label}`;
          const meta = document.createElement("span");
          meta.className = "ranking-meta";
          meta.textContent = e.tag || "";
          row.append(step, lbl, meta);
          list.appendChild(row);
        });
        card.appendChild(list);
      } else if (sub === "tournament") {
        const bracket = document.createElement("div");
        bracket.className = "tournament-bracket";
        bracket.setAttribute("tabindex", "0");
        bracket.setAttribute("role", "region");
        bracket.setAttribute("aria-label", t("tournament_title"));
        (payload.rounds || []).forEach((round) => {
          const col = document.createElement("div");
          col.className = "tournament-round";
          const h4 = document.createElement("h4");
          h4.textContent = round.roundType === "final"
            ? t("tournament_final")
            : round.roundType === "semifinal"
              ? t("tournament_semifinal")
              : round.roundType === "quarterfinal"
                ? t("tournament_quarterfinal")
                : `${t("tournament_round")} ${round.roundNumber}`;
          col.appendChild(h4);

          round.matches.forEach((m) => {
            const matchEl = document.createElement("div");
            matchEl.className = "tournament-match";
            const pA = document.createElement("div");
            pA.className = `tournament-player${m.playerA && m.winnerId === m.playerA.entryId ? " is-winner" : ""}`;
            pA.textContent = m.playerA ? `${m.playerA.seed ? `#${m.playerA.seed} ` : ""}${m.playerA.label}` : t("tournament_bye");
            const pB = document.createElement("div");
            pB.className = `tournament-player${m.playerB && m.winnerId === m.playerB.entryId ? " is-winner" : ""}`;
            pB.textContent = m.playerB ? `${m.playerB.seed ? `#${m.playerB.seed} ` : ""}${m.playerB.label}` : t("tournament_bye");
            matchEl.append(pA, pB);
            col.appendChild(matchEl);
          });
          bracket.appendChild(col);
        });
        card.appendChild(bracket);
      }

      card.appendChild(createExportBar(resultToShow, () => triggerDraw("best")));
    } else if (resultToShow.kind === "groups") {
      const presetColors = THEME_PRESETS[state.theme?.preset]?.colors || THEME_PRESETS.rainbow.colors;
      const showScores = payload.useScores !== false;
      const grid = document.createElement("div");
      grid.className = "groups-grid";

      (payload.groups || []).forEach((group, idx) => {
        const gCard = document.createElement("div");
        gCard.className = "group-card";
        gCard.style.setProperty("--group-accent", presetColors[idx % presetColors.length]);

        const head = document.createElement("div");
        head.className = "group-card-head";
        const gTitle = document.createElement("strong");
        gTitle.textContent = `${group.name} (${group.members.length})`;
        head.appendChild(gTitle);
        if (showScores) {
          const gScore = document.createElement("span");
          gScore.className = "group-score-pill";
          gScore.textContent = `${t("score_avg_short")} ${group.avgScore}`;
          head.appendChild(gScore);
        }

        const ul = document.createElement("ul");
        ul.className = "group-members-list";
        group.members.forEach((m) => {
          const li = document.createElement("li");
          li.className = `group-member-item${m.isCaptain ? " is-captain" : ""}`;
          const nameSpan = document.createElement("span");
          nameSpan.textContent = `${m.isCaptain ? "⭐ " : ""}${m.label}`;
          const metaSpan = document.createElement("span");
          metaSpan.className = "group-member-meta";
          metaSpan.textContent = [m.tag, showScores ? `${t("score_short")} ${m.score}` : ""].filter(Boolean).join(" · ");
          li.append(nameSpan, metaSpan);
          ul.appendChild(li);
        });

        gCard.append(head, ul);
        grid.appendChild(gCard);
      });
      card.appendChild(grid);

      if ((payload.bench || []).length > 0) {
        const benchBox = document.createElement("div");
        benchBox.className = "constraints-report";
        benchBox.textContent = `🪑 ${t("bench_label")}: ${payload.bench.map((b) => b.label).join(", ")}`;
        card.appendChild(benchBox);
      }

      if (payload.report) {
        const rep = document.createElement("div");
        if (payload.report.conditionsPaused) {
          rep.className = "constraints-report";
          rep.textContent = `🎲 ${t("conditions_paused_short")}`;
        } else {
          rep.className = `constraints-report ${payload.report.allHardSatisfied ? "is-ok" : "is-warn"}`;
          if (payload.report.allHardSatisfied) {
            const diffStr = showScores ? ` · ${t("score_diff_short")}: ${payload.report.scoreSpread}` : "";
            rep.textContent = `✅ ${t("rules_all_satisfied")}${diffStr}`;
          } else {
            const details = (payload.report.violations || [])
              .map((v) => {
                if (v.type === "must-separate") return `≠ (${v.names.join(", ")})`;
                if (v.type === "must-together") return `🤝 (${v.names.join(", ")})`;
                if (v.type === "fixed-group") return `📌 ${v.names[0]} → ${v.groupName}`;
                return "";
              })
              .filter(Boolean)
              .join(" · ");
            rep.textContent = `⚠️ ${t("rules_partial_warning")}${details ? `: ${details}` : ""}`;
          }
        }
        card.appendChild(rep);
      }

      card.appendChild(createExportBar(resultToShow, () => triggerDraw("groups")));
    }

    el.studioResultStage.appendChild(card);
  }

  function triggerDraw(mode) {
    const state = getState();
    const stream = createRandomStream(state.settings);
    let result = null;
    if (mode === "ranking") result = runRankingDraw(state, stream);
    else if (mode === "best") result = runBestDraw(state, stream);
    else if (mode === "groups") {
      result = runGroupsDraw(state, stream, {
        groupPrefix: t("group_word"),
        formatHeadline: ({ groupsCount, activeCount, benchCount }) => t(
          benchCount > 0 ? "groups_headline_bench" : "groups_headline",
          { groups: groupsCount, count: activeCount, bench: benchCount }
        )
      });
    }
    recordDrawResult(result);
  }

  function populateEntrySelect(select, entries, placeholder = "—") {
    if (!select) return;
    const prev = select.value;
    select.innerHTML = "";
    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = placeholder;
    select.appendChild(defOpt);
    entries.forEach((entry) => {
      const opt = document.createElement("option");
      opt.value = entry.id;
      opt.textContent = entry.label;
      select.appendChild(opt);
    });
    if (prev && entries.some((e) => e.id === prev)) {
      select.value = prev;
    }
  }

  function renderConditionsPanel(state) {
    const cond = state.conditions || {};
    const condOn = isConditionsEnabled(state);
    const scoresOn = isScoresEnabled(state);
    const { eligible, excluded } = getEligibleEntries(state);
    const totalNamed = state.entries.filter((e) => String(e.label || "").trim()).length;
    const statusText = t("cond_live_status", { eligible: eligible.length, total: totalNamed });

    if (el.studioEligibleSummary) el.studioEligibleSummary.textContent = statusText;
    if (el.conditionsEligibleText) el.conditionsEligibleText.textContent = statusText;

    // Master switches & quick pills
    if (el.conditionsEnabledToggle) el.conditionsEnabledToggle.checked = condOn;
    if (el.useScoresToggle) el.useScoresToggle.checked = scoresOn;
    if (el.conditionsPausedBanner) el.conditionsPausedBanner.classList.toggle("hidden", condOn);
    if (el.conditionsRulesWrap) el.conditionsRulesWrap.classList.toggle("is-paused", !condOn);
    if (el.scoreFiltersRow) el.scoreFiltersRow.classList.toggle("hidden", !scoresOn);
    if (el.balanceByScoreLabel) {
      el.balanceByScoreLabel.classList.toggle("is-dimmed", !scoresOn || !condOn);
    }
    if (el.balanceByScoreToggle) {
      el.balanceByScoreToggle.disabled = !scoresOn || !condOn || Boolean(state.settings.spinOnly);
    }

    if (el.quickCondToggleBtn) {
      el.quickCondToggleBtn.classList.toggle("is-on", condOn);
      el.quickCondToggleBtn.setAttribute("aria-pressed", String(condOn));
      el.quickCondToggleBtn.textContent = condOn ? `⚡ ${t("cond_on_pill")}` : `⏸ ${t("cond_off_pill")}`;
    }
    [el.quickScoresToggleBtn, el.entriesScoresToggleBtn].forEach((btn) => {
      if (!btn) return;
      btn.classList.toggle("is-on", scoresOn);
      btn.setAttribute("aria-pressed", String(scoresOn));
      btn.textContent = scoresOn ? `📊 ${t("scores_on_pill")}` : `📊 ${t("scores_off_pill")}`;
    });

    // Disable score-dependent dropdown options gracefully when levels are OFF
    const probScoreOpt = el.probabilityModeSelect?.querySelector('option[value="score"]');
    if (probScoreOpt) probScoreOpt.disabled = !scoresOn;
    el.rankingStrategySelect?.querySelectorAll('option[value="score-plus-luck"], option[value="strict-score"]').forEach((opt) => {
      opt.disabled = !scoresOn;
    });
    const bestHighOpt = el.bestSubModeSelect?.querySelector('option[value="highest-score"]');
    if (bestHighOpt) bestHighOpt.disabled = !scoresOn;

    // Active conditions badge on wheel
    const activeBadges = getActiveConditionsSummary(state);
    if (el.conditionsBadge) {
      if (!condOn) {
        el.conditionsBadge.classList.remove("hidden");
        el.conditionsBadge.classList.add("is-paused-badge");
        el.conditionsBadge.textContent = `⏸ ${t("cond_off_pill")}`;
      } else {
        el.conditionsBadge.classList.remove("is-paused-badge");
        el.conditionsBadge.classList.toggle("hidden", activeBadges.length === 0);
        el.conditionsBadge.textContent = t("cond_active_badge", { count: activeBadges.length });
      }
    }

    // Excluded list
    if (el.conditionsExcludedList) {
      el.conditionsExcludedList.innerHTML = "";
      excluded.slice(0, 12).forEach(({ entry, reasons }) => {
        const chip = document.createElement("span");
        chip.className = "meta-chip";
        const reasonLabels = reasons.map((r) => t(`reason_${r.replaceAll("-", "_")}`)).join(", ");
        chip.textContent = `${entry.label}: ${reasonLabels}`;
        el.conditionsExcludedList.appendChild(chip);
      });
    }

    // Sync controls values
    if (el.drawTitleInput && document.activeElement !== el.drawTitleInput) {
      el.drawTitleInput.value = state.title || "";
    }
    if (el.probabilityModeSelect) el.probabilityModeSelect.value = cond.probabilityMode || "equal";
    if (el.autoEliminateToggle) el.autoEliminateToggle.checked = Boolean(cond.autoEliminateOnWin);
    if (el.excludeRecentInput && document.activeElement !== el.excludeRecentInput) {
      el.excludeRecentInput.value = String(cond.excludeRecentWinners || 0);
    }
    if (el.maxWinsCapInput && document.activeElement !== el.maxWinsCapInput) {
      el.maxWinsCapInput.value = String(cond.maxWinsCap || 0);
    }
    if (el.minScoreInput && document.activeElement !== el.minScoreInput) {
      el.minScoreInput.value = cond.minScore ?? "";
    }
    if (el.maxScoreInput && document.activeElement !== el.maxScoreInput) {
      el.maxScoreInput.value = cond.maxScore ?? "";
    }
    if (el.condSeedModeToggle) el.condSeedModeToggle.checked = Boolean(state.settings.seedEnabled);
    if (el.condSeedInput && document.activeElement !== el.condSeedInput) {
      el.condSeedInput.value = state.settings.seedValue || "";
    }

    // Studio mode controls sync
    if (el.rankingStrategySelect) el.rankingStrategySelect.value = cond.rankingStrategy || "weighted";
    if (el.luckFactorRow) el.luckFactorRow.classList.toggle("hidden", cond.rankingStrategy !== "score-plus-luck");
    if (el.luckFactorSlider) el.luckFactorSlider.value = String(cond.luckFactor ?? 50);
    if (el.luckFactorOutput) el.luckFactorOutput.textContent = `${cond.luckFactor ?? 50}%`;
    if (el.rankingTopNInput && document.activeElement !== el.rankingTopNInput) {
      el.rankingTopNInput.value = String(cond.rankingTopN || 0);
    }
    if (el.highlightLastToggle) el.highlightLastToggle.checked = cond.highlightLast !== false;

    const bestSub = cond.bestSubMode || "single";
    if (el.bestSubModeSelect) el.bestSubModeSelect.value = bestSub;
    if (el.bestMultiRow) el.bestMultiRow.classList.toggle("hidden", bestSub !== "multi");
    if (el.bestOfRow) el.bestOfRow.classList.toggle("hidden", bestSub !== "best-of");
    if (el.tournamentOptionsRow) el.tournamentOptionsRow.classList.toggle("hidden", bestSub !== "tournament");
    if (el.winnerCountInput && document.activeElement !== el.winnerCountInput) {
      el.winnerCountInput.value = String(cond.winnerCount || 2);
    }
    if (el.bestOfRoundsInput && document.activeElement !== el.bestOfRoundsInput) {
      el.bestOfRoundsInput.value = String(cond.bestOfRounds || 5);
    }
    if (el.tournamentSeededToggle) el.tournamentSeededToggle.checked = cond.tournamentSeeded !== false;
    if (el.tournamentWeightsToggle) el.tournamentWeightsToggle.checked = cond.tournamentUseWeights !== false;

    const splitBy = cond.groupSplitBy || "count";
    if (el.groupSplitBySelect) el.groupSplitBySelect.value = splitBy;
    if (el.groupCountWrap) el.groupCountWrap.classList.toggle("hidden", splitBy !== "count");
    if (el.groupSizeWrap) el.groupSizeWrap.classList.toggle("hidden", splitBy !== "size");
    if (el.groupCountInput && document.activeElement !== el.groupCountInput) {
      el.groupCountInput.value = String(cond.groupCount || 2);
    }
    if (el.groupSizeInput && document.activeElement !== el.groupSizeInput) {
      el.groupSizeInput.value = String(cond.groupSize || 4);
    }
    if (el.groupNamesInput && document.activeElement !== el.groupNamesInput) {
      el.groupNamesInput.value = cond.groupNames || "";
    }
    if (el.remainderStrategySelect) el.remainderStrategySelect.value = cond.remainderStrategy || "distribute";
    if (el.balanceByScoreToggle) el.balanceByScoreToggle.checked = cond.balanceByScore !== false;
    if (el.balanceByTagToggle) el.balanceByTagToggle.checked = cond.balanceByTag !== false;
    if (el.spreadCaptainsToggle) el.spreadCaptainsToggle.checked = cond.spreadCaptains !== false;
    if (el.randomCaptainToggle) el.randomCaptainToggle.checked = cond.randomCaptain !== false;

    // Distinct tag chips
    const distinctTags = collectDistinctTags(state.entries);
    if (el.existingTagsDatalist) {
      el.existingTagsDatalist.innerHTML = "";
      distinctTags.forEach((tag) => {
        const opt = document.createElement("option");
        opt.value = tag;
        el.existingTagsDatalist.appendChild(opt);
      });
    }

    renderTagFilterChips(el.includeTagsChips, distinctTags, cond.includeTags || [], false);
    renderTagFilterChips(el.excludeTagsChips, distinctTags, cond.excludeTags || [], true);

    // Populate rule builder selects
    const namedEntries = state.entries.filter((e) => String(e.label || "").trim());
    const entryById = new Map(namedEntries.map((e) => [e.id, e]));

    populateEntrySelect(el.lockPosEntrySelect, namedEntries, t("cond_pos_select_entry"));
    if (el.lockPosSlotSelect) {
      const prevSlot = el.lockPosSlotSelect.value;
      el.lockPosSlotSelect.innerHTML = "";
      const maxSlots = Math.max(3, namedEntries.length);
      for (let pos = 1; pos <= maxSlots; pos += 1) {
        const opt = document.createElement("option");
        opt.value = String(pos);
        opt.textContent = `#${pos}`;
        el.lockPosSlotSelect.appendChild(opt);
      }
      const lastOpt = document.createElement("option");
      lastOpt.value = "-1";
      lastOpt.textContent = t("cond_pos_last_option");
      el.lockPosSlotSelect.appendChild(lastOpt);
      if (prevSlot) el.lockPosSlotSelect.value = prevSlot;
    }

    populateEntrySelect(el.togetherEntryASelect, namedEntries, "A");
    populateEntrySelect(el.togetherEntryBSelect, namedEntries, "B");
    populateEntrySelect(el.separateEntryASelect, namedEntries, "A");
    populateEntrySelect(el.separateEntryBSelect, namedEntries, "B");
    populateEntrySelect(el.fixedGroupEntrySelect, namedEntries, t("cond_pos_select_entry"));

    if (el.fixedGroupIndexSelect) {
      const prevG = el.fixedGroupIndexSelect.value;
      const gCount = clamp(Number(cond.groupCount) || 2, 2, 12);
      const customNames = String(cond.groupNames || "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
      el.fixedGroupIndexSelect.innerHTML = "";
      for (let g = 0; g < gCount; g += 1) {
        const opt = document.createElement("option");
        opt.value = String(g);
        opt.textContent = customNames[g] || t("cond_group_number", { n: g + 1 });
        el.fixedGroupIndexSelect.appendChild(opt);
      }
      if (prevG && Number(prevG) < gCount) el.fixedGroupIndexSelect.value = prevG;
    }

    // Render existing rules chips
    renderRuleChips(el.lockedPositionsList, cond.lockedPositions || [], (r) => {
      const name = entryById.get(r.entryId)?.label || "?";
      const slot = Number(r.position) === -1 ? t("cond_pos_last_option") : `#${r.position}`;
      return `🔒 ${name} → ${slot}`;
    }, (id) => updateCondition((c) => {
      c.lockedPositions = c.lockedPositions.filter((r) => r.id !== id);
    }));

    renderRuleChips(el.mustTogetherList, cond.mustTogether || [], (r) => {
      const names = (r.entryIds || []).map((id) => entryById.get(id)?.label || "?").join(" + ");
      return `🤝 ${names}`;
    }, (id) => updateCondition((c) => {
      c.mustTogether = c.mustTogether.filter((r) => r.id !== id);
    }));

    renderRuleChips(el.mustSeparateList, cond.mustSeparate || [], (r) => {
      const names = (r.entryIds || []).map((id) => entryById.get(id)?.label || "?").join(" ≠ ");
      return `⚡ ${names}`;
    }, (id) => updateCondition((c) => {
      c.mustSeparate = c.mustSeparate.filter((r) => r.id !== id);
    }));

    const customNames = String(cond.groupNames || "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    renderRuleChips(el.fixedGroupsList, cond.fixedGroups || [], (r) => {
      const name = entryById.get(r.entryId)?.label || "?";
      const gName = customNames[r.groupIndex] || t("cond_group_number", { n: Number(r.groupIndex) + 1 });
      return `📌 ${name} → ${gName}`;
    }, (id) => updateCondition((c) => {
      c.fixedGroups = c.fixedGroups.filter((r) => r.id !== id);
    }));
  }

  function renderTagFilterChips(container, distinctTags, selectedTags, isExclude) {
    if (!container) return;
    container.innerHTML = "";
    if (!distinctTags.length) {
      const hint = document.createElement("span");
      hint.className = "small-note";
      hint.textContent = t("cond_no_tags_hint");
      container.appendChild(hint);
      return;
    }
    const selectedSet = new Set(selectedTags.map(normalizeTag));
    distinctTags.forEach((tag) => {
      const norm = normalizeTag(tag);
      const isActive = selectedSet.has(norm);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `tag-toggle-chip${isExclude ? " is-exclude" : ""}${isActive ? " is-active" : ""}`;
      btn.textContent = tag;
      btn.setAttribute("aria-pressed", String(isActive));
      btn.addEventListener("click", () => {
        updateCondition((c) => {
          const key = isExclude ? "excludeTags" : "includeTags";
          const current = Array.isArray(c[key]) ? c[key] : [];
          if (current.some((x) => normalizeTag(x) === norm)) {
            c[key] = current.filter((x) => normalizeTag(x) !== norm);
          } else {
            c[key] = [...current, tag];
          }
        }, "tag-filter");
      });
      container.appendChild(btn);
    });
  }

  function renderRuleChips(container, rules, formatFn, onRemove) {
    if (!container) return;
    container.innerHTML = "";
    rules.forEach((rule) => {
      const chip = document.createElement("span");
      chip.className = "rule-chip";
      const text = document.createElement("span");
      text.textContent = formatFn(rule);
      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.textContent = "✕";
      rmBtn.setAttribute("aria-label", t("delete"));
      rmBtn.addEventListener("click", () => onRemove(rule.id));
      chip.append(text, rmBtn);
      container.appendChild(chip);
    });
  }

  function renderInlineHistory(state) {
    if (!el.inlineHistoryList) return;
    const filter = state.ui.historyFilter || "all";
    el.historyFilterButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.historyFilter === filter);
    });

    const filtered = state.results.filter((res) => {
      const kind = res.kind || "wheel";
      return filter === "all" || kind === filter;
    });

    el.inlineHistoryList.innerHTML = "";
    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "result-item";
      empty.textContent = t("no_results");
      el.inlineHistoryList.appendChild(empty);
      return;
    }

    filtered.slice(0, 30).forEach((result) => {
      const row = document.createElement("div");
      row.className = "result-item";

      const left = document.createElement("div");
      const titleLine = document.createElement("strong");
      const pill = document.createElement("span");
      pill.className = "history-kind-pill";
      pill.textContent = getResultKindLabel(result, t);
      titleLine.append(pill, document.createTextNode(result.label));

      const meta = document.createElement("small");
      meta.textContent = `${formatTimestamp(result.timestamp, getCurrentLanguage())}${result.verificationHash ? ` · #${result.verificationHash}` : ""}`;
      left.append(titleLine, meta);

      const actions = document.createElement("div");
      actions.className = "history-item-actions";
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "ghost-btn";
      openBtn.style.minHeight = "2.1rem";
      openBtn.style.padding = "0 0.6rem";
      openBtn.style.fontSize = "var(--text-xs)";
      openBtn.textContent = `📤 ${t("export_result_btn")}`;
      openBtn.addEventListener("click", () => openExportDialog(result));
      actions.appendChild(openBtn);

      row.append(left, actions);
      el.inlineHistoryList.appendChild(row);
    });
  }

  function openEntryEditor(entryId) {
    const state = getState();
    if (state.settings.spinOnly) return;
    const entry = state.entries.find((e) => e.id === entryId);
    if (!entry || !el.entryEditorDialog) return;

    editingEntryId = entryId;
    editingEntryColorTouched = false;
    editingEntryColorValue = entry.sliceColor || null;
    if (el.editEntryScoreGroup) {
      el.editEntryScoreGroup.classList.toggle("hidden", !isScoresEnabled(state));
    }
    el.editEntryName.value = entry.label || "";
    el.editEntryScore.value = String(entry.score ?? 5);
    el.editEntryWeight.value = String(entry.weight ?? 1);
    el.editEntryTag.value = entry.tag || "";
    el.editEntrySubtitle.value = entry.subtitle || "";
    if (el.editEntryColor) {
      el.editEntryColor.value = /^#[0-9a-f]{6}$/i.test(entry.sliceColor || "") ? entry.sliceColor : "#4ae4ff";
    }
    el.editEntryCaptain.checked = Boolean(entry.captain);

    if (!el.entryEditorDialog.open) {
      el.entryEditorDialog.showModal();
    }
  }

  function openExportDialog(result) {
    if (!result || !el.exportResultDialog) {
      showToast(t("no_results"));
      return;
    }
    exportingResult = result;
    const state = getState();
    const locale = getCurrentLanguage();
    const text = formatResultAsText(result, state, locale, t);
    if (el.exportPreviewTextarea) {
      el.exportPreviewTextarea.value = text;
    }
    if (el.exportCardPreviewWrap) {
      el.exportCardPreviewWrap.innerHTML = "";
      try {
        const canvas = renderResultCardCanvas(result, state, locale, t);
        const img = document.createElement("img");
        img.src = canvas.toDataURL("image/png");
        img.alt = getResultKindLabel(result, t);
        el.exportCardPreviewWrap.appendChild(img);
      } catch {
        // Ignore preview error in constrained canvas environments
      }
    }
    if (!el.exportResultDialog.open) {
      el.exportResultDialog.showModal();
    }
  }

  function syncMobileNav(activeTab) {
    el.mobileNavButtons.forEach((btn) => {
      const target = btn.dataset.mobileNav;
      btn.classList.toggle("active", target === activeTab);
    });
  }

  function bindEvents() {
    installClosedByFallback();

    setupTabKeyboardFallback("#panelTabs", '[role="tab"]', (tabBtn) => {
      const tab = tabBtn.dataset.tab;
      if (tab) onSelectTab?.(tab);
    });

    setupTabKeyboardFallback(".mode-pills", '[role="tab"]', (pillBtn) => {
      const mode = pillBtn.dataset.drawMode;
      if (!mode) return;
      stateManager.update((draft) => {
        draft.ui.activeDrawMode = mode;
      }, { skipSave: true, skipHistory: true, reason: "draw-mode-change" });
    });

    el.drawTitleInput?.addEventListener("change", () => {
      if (getState().settings.spinOnly) return;
      stateManager.update((draft) => {
        draft.title = el.drawTitleInput.value.trim() || t("app_brand");
      }, { reason: "title-change" });
    });

    el.conditionsBadge?.addEventListener("click", () => onSelectTab?.("conditions"));
    el.studioGoConditionsBtn?.addEventListener("click", () => onSelectTab?.("conditions"));

    const toggleConditionsMaster = (nextEnabled) => {
      updateCondition((c) => {
        c.enabled = Boolean(nextEnabled);
      }, "conditions-master-toggle");
      showToast(nextEnabled ? t("cond_turned_on_toast") : t("cond_turned_off_toast"));
    };

    const toggleScoresMaster = (nextUseScores) => {
      updateCondition((c) => {
        c.useScores = Boolean(nextUseScores);
      }, "scores-master-toggle");
      showToast(nextUseScores ? t("scores_turned_on_toast") : t("scores_turned_off_toast"));
    };

    el.conditionsEnabledToggle?.addEventListener("change", () => {
      toggleConditionsMaster(el.conditionsEnabledToggle.checked);
    });
    el.useScoresToggle?.addEventListener("change", () => {
      toggleScoresMaster(el.useScoresToggle.checked);
    });
    el.quickCondToggleBtn?.addEventListener("click", () => {
      toggleConditionsMaster(!isConditionsEnabled(getState()));
    });
    el.quickScoresToggleBtn?.addEventListener("click", () => {
      toggleScoresMaster(!isScoresEnabled(getState()));
    });
    el.entriesScoresToggleBtn?.addEventListener("click", () => {
      toggleScoresMaster(!isScoresEnabled(getState()));
    });

    // Mode switcher pills
    el.modePills.forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.drawMode;
        if (!mode) return;
        stateManager.update((draft) => {
          draft.ui.activeDrawMode = mode;
        }, { skipSave: true, skipHistory: true, reason: "draw-mode-change" });
        btn.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
    });

    // Ranking controls
    el.rankingStrategySelect?.addEventListener("change", () => {
      updateCondition((c) => { c.rankingStrategy = el.rankingStrategySelect.value; });
    });
    el.luckFactorSlider?.addEventListener("input", () => {
      const val = Number.parseInt(el.luckFactorSlider.value, 10) || 50;
      if (el.luckFactorOutput) el.luckFactorOutput.textContent = `${val}%`;
      stateManager.update((draft) => {
        draft.conditions.luckFactor = val;
      }, { skipHistory: true, reason: "luck-factor" });
    });
    el.rankingTopNInput?.addEventListener("change", () => {
      updateCondition((c) => { c.rankingTopN = Math.max(0, Number.parseInt(el.rankingTopNInput.value, 10) || 0); });
    });
    el.highlightLastToggle?.addEventListener("change", () => {
      updateCondition((c) => { c.highlightLast = el.highlightLastToggle.checked; });
    });
    el.runRankingButton?.addEventListener("click", () => triggerDraw("ranking"));

    // Best controls
    el.bestSubModeSelect?.addEventListener("change", () => {
      updateCondition((c) => { c.bestSubMode = el.bestSubModeSelect.value; });
    });
    el.winnerCountInput?.addEventListener("change", () => {
      updateCondition((c) => { c.winnerCount = clamp(Number.parseInt(el.winnerCountInput.value, 10) || 2, 1, 50); });
    });
    el.bestOfRoundsInput?.addEventListener("change", () => {
      updateCondition((c) => { c.bestOfRounds = clamp(Number.parseInt(el.bestOfRoundsInput.value, 10) || 5, 2, 50); });
    });
    el.tournamentSeededToggle?.addEventListener("change", () => {
      updateCondition((c) => { c.tournamentSeeded = el.tournamentSeededToggle.checked; });
    });
    el.tournamentWeightsToggle?.addEventListener("change", () => {
      updateCondition((c) => { c.tournamentUseWeights = el.tournamentWeightsToggle.checked; });
    });
    el.runBestButton?.addEventListener("click", () => triggerDraw("best"));

    // Groups controls
    el.groupSplitBySelect?.addEventListener("change", () => {
      updateCondition((c) => { c.groupSplitBy = el.groupSplitBySelect.value; });
    });
    el.groupCountInput?.addEventListener("change", () => {
      updateCondition((c) => { c.groupCount = clamp(Number.parseInt(el.groupCountInput.value, 10) || 2, 2, 24); });
    });
    el.groupSizeInput?.addEventListener("change", () => {
      updateCondition((c) => { c.groupSize = clamp(Number.parseInt(el.groupSizeInput.value, 10) || 4, 1, 50); });
    });
    el.groupNamesInput?.addEventListener("change", () => {
      updateCondition((c) => { c.groupNames = el.groupNamesInput.value.trim(); });
    });
    el.remainderStrategySelect?.addEventListener("change", () => {
      updateCondition((c) => { c.remainderStrategy = el.remainderStrategySelect.value; });
    });
    el.balanceByScoreToggle?.addEventListener("change", () => {
      updateCondition((c) => { c.balanceByScore = el.balanceByScoreToggle.checked; });
    });
    el.balanceByTagToggle?.addEventListener("change", () => {
      updateCondition((c) => { c.balanceByTag = el.balanceByTagToggle.checked; });
    });
    el.spreadCaptainsToggle?.addEventListener("change", () => {
      updateCondition((c) => { c.spreadCaptains = el.spreadCaptainsToggle.checked; });
    });
    el.randomCaptainToggle?.addEventListener("change", () => {
      updateCondition((c) => { c.randomCaptain = el.randomCaptainToggle.checked; });
    });
    el.runGroupsButton?.addEventListener("click", () => triggerDraw("groups"));

    // Conditions tab controls
    el.resetConditionsButton?.addEventListener("click", () => {
      if (getState().settings.spinOnly) return;
      stateManager.update((draft) => {
        draft.conditions = deepClone(DEFAULT_CONDITIONS);
        draft.settings.showWeights = false;
      }, { reason: "conditions-reset" });
      showToast(t("cond_reset_btn"));
    });

    el.probabilityModeSelect?.addEventListener("change", () => {
      updateCondition((c, draft) => {
        c.probabilityMode = el.probabilityModeSelect.value;
        draft.settings.showWeights = c.probabilityMode === "weight";
      });
    });
    el.autoEliminateToggle?.addEventListener("change", () => {
      updateCondition((c) => { c.autoEliminateOnWin = el.autoEliminateToggle.checked; });
    });
    el.excludeRecentInput?.addEventListener("change", () => {
      updateCondition((c) => { c.excludeRecentWinners = clamp(Number.parseInt(el.excludeRecentInput.value, 10) || 0, 0, 50); });
    });
    el.maxWinsCapInput?.addEventListener("change", () => {
      updateCondition((c) => { c.maxWinsCap = clamp(Number.parseInt(el.maxWinsCapInput.value, 10) || 0, 0, 99); });
    });
    el.minScoreInput?.addEventListener("change", () => {
      const raw = el.minScoreInput.value.trim();
      updateCondition((c) => { c.minScore = raw === "" ? null : clamp(Number(raw), 0, 100); });
    });
    el.maxScoreInput?.addEventListener("change", () => {
      const raw = el.maxScoreInput.value.trim();
      updateCondition((c) => { c.maxScore = raw === "" ? null : clamp(Number(raw), 0, 100); });
    });
    el.condSeedModeToggle?.addEventListener("change", () => {
      if (getState().settings.spinOnly) return;
      stateManager.update((draft) => {
        draft.settings.seedEnabled = el.condSeedModeToggle.checked;
        if (!draft.settings.seedEnabled) draft.settings.seedCursor = 0;
      }, { reason: "seed-toggle" });
    });
    el.condSeedInput?.addEventListener("change", () => {
      if (getState().settings.spinOnly) return;
      stateManager.update((draft) => {
        const value = el.condSeedInput.value.trim();
        if (value !== draft.settings.seedValue) draft.settings.seedCursor = 0;
        draft.settings.seedValue = value;
      }, { reason: "seed-value" });
    });

    // Rule builders
    el.addLockPosButton?.addEventListener("click", () => {
      const entryId = el.lockPosEntrySelect?.value;
      const position = Number.parseInt(el.lockPosSlotSelect?.value, 10);
      if (!entryId || !Number.isFinite(position)) return;
      updateCondition((c) => {
        c.lockedPositions = c.lockedPositions.filter((r) => r.entryId !== entryId && Number(r.position) !== position);
        c.lockedPositions.push({ id: makeId(), entryId, position });
      });
      showToast(t("cond_rule_added"));
    });

    el.addTogetherButton?.addEventListener("click", () => {
      const a = el.togetherEntryASelect?.value;
      const b = el.togetherEntryBSelect?.value;
      if (!a || !b || a === b) {
        showToast(t("cond_rule_same_entry"));
        return;
      }
      updateCondition((c) => {
        const exists = c.mustTogether.some((r) => r.entryIds.includes(a) && r.entryIds.includes(b));
        if (!exists) c.mustTogether.push({ id: makeId(), entryIds: [a, b] });
      });
      showToast(t("cond_rule_added"));
    });

    el.addSeparateButton?.addEventListener("click", () => {
      const a = el.separateEntryASelect?.value;
      const b = el.separateEntryBSelect?.value;
      if (!a || !b || a === b) {
        showToast(t("cond_rule_same_entry"));
        return;
      }
      updateCondition((c) => {
        const exists = c.mustSeparate.some((r) => r.entryIds.includes(a) && r.entryIds.includes(b));
        if (!exists) c.mustSeparate.push({ id: makeId(), entryIds: [a, b] });
      });
      showToast(t("cond_rule_added"));
    });

    el.addFixedGroupButton?.addEventListener("click", () => {
      const entryId = el.fixedGroupEntrySelect?.value;
      const groupIndex = Number.parseInt(el.fixedGroupIndexSelect?.value, 10);
      if (!entryId || !Number.isFinite(groupIndex)) return;
      updateCondition((c) => {
        c.fixedGroups = c.fixedGroups.filter((r) => r.entryId !== entryId);
        c.fixedGroups.push({ id: makeId(), entryId, groupIndex });
      });
      showToast(t("cond_rule_added"));
    });

    // History filters & backup
    el.historyFilterButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        stateManager.update((draft) => {
          draft.ui.historyFilter = btn.dataset.historyFilter || "all";
        }, { skipSave: true, skipHistory: true, reason: "history-filter" });
      });
    });

    el.exportBackupJsonButton?.addEventListener("click", () => onExportBackup?.());

    // Mobile bottom bar
    el.mobileNavButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.mobileNav;
        if (!target) return;
        if (target === "wheel") {
          el.wheelSection?.scrollIntoView({ behavior: "smooth", block: "start" });
          syncMobileNav("wheel");
        } else {
          onSelectTab?.(target);
          el.sidePanel?.scrollIntoView({ behavior: "smooth", block: "start" });
          syncMobileNav(target);
        }
      });
    });

    el.editEntryColor?.addEventListener("input", () => {
      editingEntryColorTouched = true;
      editingEntryColorValue = el.editEntryColor.value;
    });

    el.editEntryColorReset?.addEventListener("click", () => {
      editingEntryColorTouched = true;
      editingEntryColorValue = null;
      if (el.editEntryColor) el.editEntryColor.value = "#4ae4ff";
      showToast(t("reset_colors"));
    });

    // Entry editor <dialog> close handling (read returnValue & reset it!)
    el.entryEditorDialog?.addEventListener("close", () => {
      const action = el.entryEditorDialog.returnValue;
      el.entryEditorDialog.returnValue = "";
      if (action !== "save" || !editingEntryId) {
        editingEntryId = null;
        return;
      }
      const targetId = editingEntryId;
      const colorChanged = editingEntryColorTouched;
      const nextColor = editingEntryColorValue;
      editingEntryId = null;
      editingEntryColorTouched = false;
      const nextLabel = el.editEntryName.value.trim();
      const nextScore = clamp(Number.parseFloat(el.editEntryScore.value) || 0, 0, 100);
      const nextWeight = clamp(Number.parseFloat(el.editEntryWeight.value) || 1, 0.1, 100);
      const nextTag = el.editEntryTag.value.trim();
      const nextSubtitle = el.editEntrySubtitle.value.trim();
      const nextCaptain = el.editEntryCaptain.checked;

      stateManager.update((draft) => {
        const entry = draft.entries.find((e) => e.id === targetId);
        if (!entry) return;
        entry.label = nextLabel || entry.label;
        entry.score = nextScore;
        entry.weight = nextWeight;
        entry.tag = nextTag;
        entry.subtitle = nextSubtitle;
        entry.captain = nextCaptain;
        if (colorChanged) {
          entry.sliceColor = nextColor;
        }
      }, { reason: "entry-edit-details" });
    });

    // Export studio <dialog> buttons
    el.exportResultDialog?.addEventListener("close", () => {
      el.exportResultDialog.returnValue = "";
    });
    el.exportDialogWhatsappBtn?.addEventListener("click", () => {
      if (exportingResult) openWhatsAppShare(exportingResult, getState(), getCurrentLanguage(), t);
    });
    el.exportDialogShareBtn?.addEventListener("click", async () => {
      if (!exportingResult) return;
      const res = await shareResultNative(exportingResult, getState(), getCurrentLanguage(), t, { includeImage: true });
      if (!res.aborted) {
        showToast(res.method === "clipboard-fallback" ? t("copied") : t("shared_ok"));
      }
    });
    el.exportDialogCopyBtn?.addEventListener("click", async () => {
      if (!exportingResult) return;
      const res = await copyResultText(exportingResult, getState(), getCurrentLanguage(), t);
      showToast(res.ok ? t("copied") : t("copy_failed"));
    });
    el.exportDialogPngBtn?.addEventListener("click", async () => {
      if (!exportingResult) return;
      await downloadResultPng(exportingResult, getState(), getCurrentLanguage(), t);
      showToast(t("export_done"));
    });
    el.exportDialogTxtBtn?.addEventListener("click", () => {
      if (!exportingResult) return;
      downloadResultTxt(exportingResult, getState(), getCurrentLanguage(), t);
      showToast(t("export_done"));
    });
    el.exportDialogCsvBtn?.addEventListener("click", () => {
      if (!exportingResult) return;
      downloadResultCsv(exportingResult, getState());
      showToast(t("export_done"));
    });
    el.exportDialogJsonBtn?.addEventListener("click", () => {
      if (!exportingResult) return;
      downloadResultJson(exportingResult, getState());
      showToast(t("export_done"));
    });
  }

  function render(state) {
    renderModeSelection(state.ui.activeDrawMode || "ranking");
    renderConditionsPanel(state);
    renderStudioResult(state);
    renderInlineHistory(state);
    syncMobileNav(state.ui.activeTab || "entries");
  }

  bindEvents();

  return {
    render,
    openEntryEditor,
    openExportDialog
  };
}
