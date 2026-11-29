import { THEME_PRESETS } from "./themes.js";
import { csvEscape, downloadFile, formatTimestamp } from "./utils.js";

function safeName(title) {
  return String(title || "sorteo")
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50) || "sorteo";
}

function medalForPosition(pos) {
  if (pos === 1) return "🥇";
  if (pos === 2) return "🥈";
  if (pos === 3) return "🥉";
  return `${pos}.`;
}

export function getResultKindLabel(result, t) {
  const kind = result?.kind || "wheel";
  if (kind === "ranking") return t("mode_ranking_title");
  if (kind === "groups") return t("mode_groups_title");
  if (kind === "best") {
    const sub = result.payload?.subMode || "single";
    return t(`best_submode_${sub.replaceAll("-", "_")}`) || t("mode_best_title");
  }
  return t("mode_wheel_title");
}

export function formatResultAsText(result, state, locale = "es", t = (k) => k) {
  if (!result) return "";
  const title = state?.title || "Sorteo";
  const kindLabel = getResultKindLabel(result, t);
  const when = formatTimestamp(result.timestamp, locale);
  const lines = [
    `🎲 ${title} — ${kindLabel}`,
    `🕒 ${when}`,
    ""
  ];

  const kind = result.kind || "wheel";
  const payload = result.payload || {};

  if (kind === "wheel") {
    lines.push(`🏆 ${t("winner")}: ${result.label}`);
  } else if (kind === "ranking") {
    const list = payload.positions || [];
    list.forEach((p) => {
      const extras = [];
      if (p.tag) extras.push(p.tag);
      if (p.locked) extras.push(`🔒 ${t("locked_short")}`);
      if (p.combinedScore !== null && p.combinedScore !== undefined) extras.push(`${p.combinedScore} pts`);
      const suffix = extras.length ? ` (${extras.join(" · ")})` : "";
      lines.push(`${medalForPosition(p.position)} ${p.label}${suffix}`);
    });
    if (payload.highlightLast && payload.lastPlace && list.length >= 2) {
      lines.push("");
      lines.push(`🔻 ${t("last_place_label")}: ${payload.lastPlace.label} (#${payload.lastPlace.position})`);
    }
  } else if (kind === "best") {
    const sub = payload.subMode || "single";
    if (sub === "single") {
      const w = payload.winners?.[0];
      lines.push(`🏆 ${t("winner")}: ${w?.label || result.label}`);
      if (w?.chancePct) lines.push(`🎯 ${t("chance_label")}: ${w.chancePct}%`);
    } else if (sub === "multi") {
      lines.push(`🏆 ${t("winners_label")}:`);
      (payload.winners || []).forEach((w, idx) => {
        lines.push(`${medalForPosition(idx + 1)} ${w.label}${w.tag ? ` (${w.tag})` : ""}`);
      });
    } else if (sub === "best-of") {
      const champ = payload.winners?.[0];
      lines.push(`🏆 ${t("champion_label")}: ${champ?.label || result.label} (${champ?.wins || 0} pts)`);
      if (payload.tieBreakerUsed) lines.push(`⚡ ${t("tiebreaker_applied")}`);
      lines.push("");
      (payload.standings || []).slice(0, 10).forEach((s) => {
        lines.push(`${medalForPosition(s.rank)} ${s.label} — ${s.wins} pts`);
      });
    } else if (sub === "last-standing") {
      const champ = payload.winners?.[0];
      lines.push(`🏆 ${t("survivor_label")}: ${champ?.label || result.label}`);
      lines.push("");
      lines.push(`${t("elimination_order_label")}:`);
      (payload.eliminationOrder || []).forEach((e) => {
        lines.push(`  ${e.step}. ❌ ${e.label}`);
      });
    } else if (sub === "highest-score") {
      const champ = payload.winners?.[0];
      lines.push(`🏆 ${t("best_score_winner")}: ${champ?.label || result.label} (${t("score_short")} ${payload.maxScore})`);
      if ((payload.tiedCount || 0) > 1) {
        lines.push(`🎲 ${t("tie_resolved_between")}: ${(payload.tiedLabels || []).join(", ")}`);
      }
    } else if (sub === "tournament") {
      lines.push(`🏆 ${t("champion_label")}: ${payload.champion?.label || result.label}`);
      lines.push("");
      (payload.rounds || []).forEach((round) => {
        const roundTitle = round.roundType === "final"
          ? t("tournament_final")
          : round.roundType === "semifinal"
            ? t("tournament_semifinal")
            : round.roundType === "quarterfinal"
              ? t("tournament_quarterfinal")
              : `${t("tournament_round")} ${round.roundNumber}`;
        lines.push(`📌 ${roundTitle}:`);
        round.matches.forEach((m) => {
          const a = m.playerA?.label || t("tournament_bye");
          const b = m.playerB?.label || t("tournament_bye");
          lines.push(`  • ${a} vs ${b} → 🏆 ${m.winnerLabel}`);
        });
      });
    }
  } else if (kind === "groups") {
    const showScores = payload.useScores !== false;
    (payload.groups || []).forEach((group) => {
      const headMeta = showScores
        ? `${group.members.length} · ${t("score_avg_short")}: ${group.avgScore}`
        : `${group.members.length}`;
      lines.push(`👥 ${group.name} (${headMeta})`);
      group.members.forEach((m) => {
        const parts = [];
        if (m.tag) parts.push(m.tag);
        if (showScores) parts.push(`${t("score_short")} ${m.score}`);
        const suffix = parts.length ? ` (${parts.join(" · ")})` : "";
        lines.push(`  ${m.isCaptain ? "⭐" : "•"} ${m.label}${suffix}`);
      });
      lines.push("");
    });
    if ((payload.bench || []).length > 0) {
      lines.push(`🪑 ${t("bench_label")}: ${payload.bench.map((b) => b.label).join(", ")}`);
      lines.push("");
    }
    if (payload.report) {
      if (payload.report.conditionsPaused) {
        lines.push(`🎲 ${t("conditions_paused_short")}`);
      } else if (payload.report.allHardSatisfied) {
        const diffPart = showScores ? ` (${t("score_diff_short")}: ${payload.report.scoreSpread})` : "";
        lines.push(`✅ ${t("rules_all_satisfied")}${diffPart}`);
      } else {
        lines.push(`⚠️ ${t("rules_partial_warning")}`);
      }
    }
  }

  lines.push("");
  const metaParts = [];
  if (result.verificationHash) metaParts.push(`#${result.verificationHash}`);
  if (result.randomMeta?.seeded) metaParts.push(`seed:${result.randomMeta.seedValue}`);
  metaParts.push("arginfo.com");
  lines.push(`🔒 ${metaParts.join(" · ")}`);

  return lines.join("\n").trim();
}

export function formatResultAsCsv(result) {
  if (!result) return "";
  const kind = result.kind || "wheel";
  const payload = result.payload || {};
  const iso = new Date(result.timestamp).toISOString();

  if (kind === "ranking") {
    const header = ["position", "name", "score", "weight", "tag", "locked", "combined_score", "timestamp", "hash"];
    const rows = (payload.allPositions || payload.positions || []).map((p) => [
      p.position,
      csvEscape(p.label),
      p.score,
      p.weight,
      csvEscape(p.tag || ""),
      p.locked ? "yes" : "no",
      p.combinedScore ?? "",
      iso,
      result.verificationHash || ""
    ]);
    return [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
  }

  if (kind === "groups") {
    const header = ["group", "name", "captain", "score", "tag", "group_total_score", "group_avg_score", "timestamp", "hash"];
    const rows = [];
    (payload.groups || []).forEach((g) => {
      g.members.forEach((m) => {
        rows.push([
          csvEscape(g.name),
          csvEscape(m.label),
          m.isCaptain ? "yes" : "no",
          m.score,
          csvEscape(m.tag || ""),
          g.totalScore,
          g.avgScore,
          iso,
          result.verificationHash || ""
        ]);
      });
    });
    (payload.bench || []).forEach((b) => {
      rows.push([
        csvEscape("Bench"),
        csvEscape(b.label),
        "no",
        b.score,
        csvEscape(b.tag || ""),
        "",
        "",
        iso,
        result.verificationHash || ""
      ]);
    });
    return [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
  }

  if (kind === "best" && payload.subMode === "tournament") {
    const header = ["round", "match", "player_a", "player_b", "winner", "bye", "timestamp", "hash"];
    const rows = [];
    (payload.rounds || []).forEach((r) => {
      r.matches.forEach((m) => {
        rows.push([
          r.roundNumber,
          m.matchNumber,
          csvEscape(m.playerA?.label || "BYE"),
          csvEscape(m.playerB?.label || "BYE"),
          csvEscape(m.winnerLabel),
          m.isBye ? "yes" : "no",
          iso,
          result.verificationHash || ""
        ]);
      });
    });
    return [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
  }

  if (kind === "best" && payload.subMode === "best-of") {
    const header = ["rank", "name", "points", "score", "tag", "timestamp", "hash"];
    const rows = (payload.standings || []).map((s) => [
      s.rank,
      csvEscape(s.label),
      s.wins,
      s.score,
      csvEscape(s.tag || ""),
      iso,
      result.verificationHash || ""
    ]);
    return [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
  }

  const header = ["timestamp", "kind", "result", "hash"];
  return [
    header.join(","),
    [iso, csvEscape(kind), csvEscape(result.label), csvEscape(result.verificationHash || "")].join(",")
  ].join("\n");
}

export function formatResultAsJson(result, state) {
  return JSON.stringify({
    exportedAt: new Date().toISOString(),
    app: "sorteo-amigos",
    title: state?.title || "Sorteo",
    result
  }, null, 2);
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text || "");
  if (ctx.measureText(str).width <= maxWidth) return str;
  let cut = str;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

export function renderResultCardCanvas(result, state, locale = "es", t = (k) => k) {
  const width = 1080;
  const kind = result?.kind || "wheel";
  const payload = result?.payload || {};

  // Estimate dynamic height cleanly
  let contentHeight = 460;
  if (kind === "ranking") {
    const count = Math.min(20, (payload.positions || []).length);
    contentHeight = 200 + count * 64 + (payload.highlightLast ? 90 : 0);
  } else if (kind === "groups") {
    const groups = payload.groups || [];
    const cols = groups.length >= 2 ? 2 : 1;
    const rows = Math.ceil(groups.length / cols);
    const maxMembers = Math.max(2, ...groups.map((g) => g.members.length));
    const cardH = 110 + maxMembers * 46;
    contentHeight = 140 + rows * (cardH + 28) + ((payload.bench || []).length ? 90 : 0);
  } else if (kind === "best") {
    const sub = payload.subMode || "single";
    if (sub === "best-of") {
      contentHeight = 240 + Math.min(12, (payload.standings || []).length) * 58;
    } else if (sub === "last-standing") {
      contentHeight = 260 + Math.min(14, (payload.eliminationOrder || []).length) * 48;
    } else if (sub === "tournament") {
      const totalMatches = (payload.rounds || []).reduce((acc, r) => acc + r.matches.length, 0);
      contentHeight = 280 + Math.min(16, totalMatches) * 52 + (payload.rounds || []).length * 46;
    } else if (sub === "multi") {
      contentHeight = 220 + Math.min(15, (payload.winners || []).length) * 62;
    } else {
      contentHeight = 440;
    }
  }

  const height = Math.max(760, Math.min(2600, 260 + contentHeight + 130));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  const preset = THEME_PRESETS[state?.theme?.preset] || THEME_PRESETS.rainbow;
  const isLight = state?.theme?.pageTheme === "light";
  const palette = isLight ? preset.pageLight : preset.pageDark;

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, palette.bg);
  grad.addColorStop(1, palette.elevated || palette.surface);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative glow orbs
  const orb1 = ctx.createRadialGradient(width * 0.15, 120, 10, width * 0.15, 120, 380);
  orb1.addColorStop(0, `${palette.accent}33`);
  orb1.addColorStop(1, "transparent");
  ctx.fillStyle = orb1;
  ctx.fillRect(0, 0, width, height);

  const orb2 = ctx.createRadialGradient(width * 0.88, height - 180, 10, width * 0.88, height - 180, 380);
  orb2.addColorStop(0, `${palette.accent2}2b`);
  orb2.addColorStop(1, "transparent");
  ctx.fillStyle = orb2;
  ctx.fillRect(0, 0, width, height);

  const textPrimary = isLight ? "#0f2441" : "#f4f8ff";
  const textSecondary = isLight ? "#486080" : "#b5c4e4";
  const cardBg = isLight ? "rgba(255,255,255,0.88)" : "rgba(17,27,53,0.78)";
  const cardBorder = isLight ? "rgba(15,36,65,0.14)" : "rgba(255,255,255,0.14)";

  // Header
  ctx.textAlign = "left";
  ctx.fillStyle = palette.accent;
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(getResultKindLabel(result, t).toUpperCase(), 64, 96);

  ctx.fillStyle = textPrimary;
  ctx.font = '800 52px "Outfit", sans-serif';
  ctx.fillText(truncateText(ctx, state?.title || "Sorteo con Amigos", width - 128), 64, 158);

  ctx.fillStyle = textSecondary;
  ctx.font = '500 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(formatTimestamp(result.timestamp, locale), 64, 202);

  let y = 248;

  if (kind === "wheel" || (kind === "best" && ["single", "highest-score"].includes(payload.subMode))) {
    const heroH = 320;
    drawRoundedRect(ctx, 64, y, width - 128, heroH, 32);
    ctx.fillStyle = cardBg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = palette.accent;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = palette.accent2;
    ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`🏆 ${t("winner").toUpperCase()}`, width / 2, y + 84);

    ctx.fillStyle = textPrimary;
    ctx.font = '800 76px "Outfit", sans-serif';
    const winnerLabel = kind === "wheel" ? result.label : (payload.winners?.[0]?.label || result.label);
    ctx.fillText(truncateText(ctx, winnerLabel, width - 200), width / 2, y + 188);

    ctx.fillStyle = textSecondary;
    ctx.font = '500 28px "Plus Jakarta Sans", sans-serif';
    const subInfo = payload.subMode === "highest-score"
      ? `${t("score_short")}: ${payload.maxScore}${(payload.tiedCount || 0) > 1 ? ` · ${t("tie_resolved_between")}: ${payload.tiedLabels.join(", ")}` : ""}`
      : payload.winners?.[0]?.chancePct
        ? `${t("chance_label")}: ${payload.winners[0].chancePct}%`
        : `${t("entries")}: ${payload.totalEligible || state?.entries?.length || 0}`;
    ctx.fillText(truncateText(ctx, subInfo, width - 200), width / 2, y + 258);
  } else if (kind === "ranking") {
    const list = (payload.positions || []).slice(0, 20);
    list.forEach((p, idx) => {
      const rowH = 54;
      drawRoundedRect(ctx, 64, y, width - 128, rowH, 16);
      ctx.fillStyle = idx < 3 ? `${palette.accent}22` : cardBg;
      ctx.fill();
      ctx.lineWidth = idx === 0 ? 2 : 1;
      ctx.strokeStyle = idx === 0 ? palette.accent : cardBorder;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = idx < 3 ? palette.accent2 : textSecondary;
      ctx.font = '800 28px "Outfit", sans-serif';
      ctx.fillText(medalForPosition(p.position), 88, y + 37);

      ctx.fillStyle = textPrimary;
      ctx.font = idx < 3 ? '700 28px "Plus Jakarta Sans", sans-serif' : '500 26px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(truncateText(ctx, `${p.label}${p.locked ? " 🔒" : ""}`, 560), 170, y + 37);

      const showScores = payload.useScores !== false;
      ctx.textAlign = "right";
      ctx.fillStyle = textSecondary;
      ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
      const rightMeta = [p.tag, p.combinedScore !== null ? `${p.combinedScore} pts` : (showScores ? `${t("score_short")} ${p.score}` : "")]
        .filter(Boolean)
        .join(" · ");
      ctx.fillText(truncateText(ctx, rightMeta, 250), width - 88, y + 36);
      y += rowH + 10;
    });

    if (payload.highlightLast && payload.lastPlace && list.length >= 2) {
      y += 10;
      drawRoundedRect(ctx, 64, y, width - 128, 64, 18);
      ctx.fillStyle = "rgba(255, 95, 121, 0.16)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 95, 121, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = textPrimary;
      ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`🔻 ${t("last_place_label")}: ${payload.lastPlace.label} (#${payload.lastPlace.position})`, 90, y + 42);
    }
  } else if (kind === "groups") {
    const groups = payload.groups || [];
    const cols = groups.length >= 2 ? 2 : 1;
    const gap = 24;
    const cardW = (width - 128 - gap * (cols - 1)) / cols;
    const maxMembers = Math.max(2, ...groups.map((g) => g.members.length));
    const cardH = 104 + maxMembers * 44;

    groups.forEach((group, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = 64 + col * (cardW + gap);
      const gy = y + row * (cardH + gap);

      drawRoundedRect(ctx, x, gy, cardW, cardH, 22);
      ctx.fillStyle = cardBg;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = cardBorder;
      ctx.stroke();

      // Top accent strip
      const groupAccent = preset.colors[idx % preset.colors.length] || palette.accent;
      drawRoundedRect(ctx, x, gy, cardW, 10, 6);
      ctx.fillStyle = groupAccent;
      ctx.fill();

      const showScores = payload.useScores !== false;
      ctx.textAlign = "left";
      ctx.fillStyle = textPrimary;
      ctx.font = '800 30px "Outfit", sans-serif';
      ctx.fillText(truncateText(ctx, group.name, cardW - (showScores ? 140 : 48)), x + 24, gy + 54);

      if (showScores) {
        ctx.textAlign = "right";
        ctx.fillStyle = palette.accent;
        ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`${t("score_avg_short")} ${group.avgScore}`, x + cardW - 24, gy + 52);
      }

      let my = gy + 96;
      group.members.forEach((m) => {
        ctx.textAlign = "left";
        ctx.fillStyle = textPrimary;
        ctx.font = m.isCaptain ? '700 24px "Plus Jakarta Sans", sans-serif' : '500 23px "Plus Jakarta Sans", sans-serif';
        const prefix = m.isCaptain ? "⭐ " : "• ";
        ctx.fillText(truncateText(ctx, `${prefix}${m.label}`, cardW - (showScores || m.tag ? 210 : 48)), x + 24, my);

        ctx.textAlign = "right";
        ctx.fillStyle = textSecondary;
        ctx.font = '500 19px "Plus Jakarta Sans", sans-serif';
        const meta = [m.tag, showScores ? String(m.score) : ""].filter(Boolean).join(" · ");
        if (meta) {
          ctx.fillText(truncateText(ctx, meta, 185), x + cardW - 24, my);
        }
        my += 44;
      });
    });

    const totalRows = Math.ceil(groups.length / cols);
    y += totalRows * (cardH + gap) + 8;

    if ((payload.bench || []).length > 0) {
      drawRoundedRect(ctx, 64, y, width - 128, 64, 16);
      ctx.fillStyle = cardBg;
      ctx.fill();
      ctx.strokeStyle = cardBorder;
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.fillStyle = textPrimary;
      ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(truncateText(ctx, `🪑 ${t("bench_label")}: ${payload.bench.map((b) => b.label).join(", ")}`, width - 168), 88, y + 41);
    }
  } else if (kind === "best") {
    const sub = payload.subMode || "multi";
    if (sub === "multi") {
      (payload.winners || []).slice(0, 15).forEach((w, idx) => {
        drawRoundedRect(ctx, 64, y, width - 128, 52, 16);
        ctx.fillStyle = cardBg;
        ctx.fill();
        ctx.strokeStyle = idx === 0 ? palette.accent : cardBorder;
        ctx.stroke();
        ctx.textAlign = "left";
        ctx.fillStyle = palette.accent2;
        ctx.font = '800 26px "Outfit", sans-serif';
        ctx.fillText(medalForPosition(idx + 1), 88, y + 36);
        ctx.fillStyle = textPrimary;
        ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(truncateText(ctx, w.label, width - 260), 164, y + 36);
        y += 62;
      });
    } else if (sub === "best-of") {
      const champ = payload.winners?.[0];
      drawRoundedRect(ctx, 64, y, width - 128, 108, 22);
      ctx.fillStyle = `${palette.accent}24`;
      ctx.fill();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillStyle = textPrimary;
      ctx.font = '800 44px "Outfit", sans-serif';
      ctx.fillText(`🏆 ${champ?.label || result.label} — ${champ?.wins || 0} pts`, width / 2, y + 68);
      y += 130;

      (payload.standings || []).slice(0, 12).forEach((s) => {
        drawRoundedRect(ctx, 64, y, width - 128, 48, 14);
        ctx.fillStyle = cardBg;
        ctx.fill();
        ctx.strokeStyle = cardBorder;
        ctx.stroke();
        ctx.textAlign = "left";
        ctx.fillStyle = textPrimary;
        ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`${medalForPosition(s.rank)} ${s.label}`, 88, y + 33);
        ctx.textAlign = "right";
        ctx.fillStyle = palette.accent2;
        ctx.font = '700 24px "Outfit", sans-serif';
        ctx.fillText(`${s.wins} pts`, width - 88, y + 33);
        y += 58;
      });
    } else if (sub === "last-standing") {
      const champ = payload.winners?.[0];
      drawRoundedRect(ctx, 64, y, width - 128, 112, 22);
      ctx.fillStyle = `${palette.accent}24`;
      ctx.fill();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillStyle = textPrimary;
      ctx.font = '800 46px "Outfit", sans-serif';
      ctx.fillText(`🏆 ${t("survivor_label")}: ${champ?.label || result.label}`, width / 2, y + 70);
      y += 136;

      (payload.eliminationOrder || []).slice(0, 14).forEach((e) => {
        drawRoundedRect(ctx, 64, y, width - 128, 40, 12);
        ctx.fillStyle = cardBg;
        ctx.fill();
        ctx.textAlign = "left";
        ctx.fillStyle = textSecondary;
        ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`#${e.step} ❌ ${e.label}`, 88, y + 28);
        y += 48;
      });
    } else if (sub === "tournament") {
      drawRoundedRect(ctx, 64, y, width - 128, 108, 22);
      ctx.fillStyle = `${palette.accent}24`;
      ctx.fill();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillStyle = textPrimary;
      ctx.font = '800 46px "Outfit", sans-serif';
      ctx.fillText(`🏆 ${payload.champion?.label || result.label}`, width / 2, y + 68);
      y += 130;

      for (const round of (payload.rounds || [])) {
        if (y > height - 180) break;
        const rName = round.roundType === "final"
          ? t("tournament_final")
          : round.roundType === "semifinal"
            ? t("tournament_semifinal")
            : round.roundType === "quarterfinal"
              ? t("tournament_quarterfinal")
              : `${t("tournament_round")} ${round.roundNumber}`;
        ctx.textAlign = "left";
        ctx.fillStyle = palette.accent2;
        ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(rName.toUpperCase(), 68, y + 26);
        y += 40;

        for (const m of round.matches) {
          if (y > height - 140) break;
          drawRoundedRect(ctx, 64, y, width - 128, 44, 12);
          ctx.fillStyle = cardBg;
          ctx.fill();
          ctx.strokeStyle = cardBorder;
          ctx.stroke();

          const a = m.playerA?.label || t("tournament_bye");
          const b = m.playerB?.label || t("tournament_bye");
          ctx.textAlign = "left";
          ctx.fillStyle = textPrimary;
          ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(truncateText(ctx, `${a}  vs  ${b}`, 620), 86, y + 30);

          ctx.textAlign = "right";
          ctx.fillStyle = palette.accent;
          ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
          ctx.fillText(truncateText(ctx, `🏆 ${m.winnerLabel}`, 280), width - 86, y + 30);
          y += 52;
        }
        y += 10;
      }
    }
  }

  // Footer
  ctx.textAlign = "left";
  ctx.fillStyle = textSecondary;
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  const footerLeft = result.verificationHash ? `🔒 #${result.verificationHash}` : `🔒 ${t("local_draw_label")}`;
  ctx.fillText(footerLeft, 64, height - 52);

  ctx.textAlign = "right";
  ctx.fillText(`${t("app_brand")} · ${t("sponsor_png_footer")}`, width - 64, height - 52);

  return canvas;
}

export async function copyResultText(result, state, locale, t) {
  const text = formatResultAsText(result, state, locale, t);
  try {
    await navigator.clipboard.writeText(text);
    return { ok: true, text };
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      return { ok: true, text };
    } catch {
      return { ok: false, text };
    }
  }
}

export function openWhatsAppShare(result, state, locale, t) {
  const text = formatResultAsText(result, state, locale, t);
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, "_blank", "noopener,noreferrer");
}

function canvasToPngBlob(canvas) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

export async function shareResultNative(result, state, locale, t, { includeImage = true } = {}) {
  const text = formatResultAsText(result, state, locale, t);
  const title = `${state?.title || "Sorteo"} — ${getResultKindLabel(result, t)}`;

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      if (includeImage) {
        const canvas = renderResultCardCanvas(result, state, locale, t);
        const blob = await canvasToPngBlob(canvas);
        if (blob) {
          const file = new File([blob], `${safeName(state?.title)}-${result.kind || "sorteo"}.png`, { type: "image/png" });
          if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
            await navigator.share({ title, text, files: [file] });
            return { ok: true, method: "native-image" };
          }
        }
      }
      await navigator.share({ title, text });
      return { ok: true, method: "native-text" };
    } catch (err) {
      if (err && err.name === "AbortError") {
        return { ok: false, aborted: true };
      }
    }
  }

  const copied = await copyResultText(result, state, locale, t);
  return { ok: copied.ok, method: "clipboard-fallback" };
}

export async function downloadResultPng(result, state, locale, t) {
  const canvas = renderResultCardCanvas(result, state, locale, t);
  const blob = await canvasToPngBlob(canvas);
  const filename = `${safeName(state?.title)}-${result.kind || "sorteo"}.png`;
  if (blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }
  const dataUrl = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}

export function downloadResultTxt(result, state, locale, t) {
  const text = formatResultAsText(result, state, locale, t);
  const filename = `${safeName(state?.title)}-${result.kind || "sorteo"}.txt`;
  downloadFile(filename, text, "text/plain;charset=utf-8");
}

export function downloadResultCsv(result, state) {
  const csv = formatResultAsCsv(result);
  const filename = `${safeName(state?.title)}-${result.kind || "sorteo"}.csv`;
  downloadFile(filename, csv, "text/csv;charset=utf-8");
}

export function downloadResultJson(result, state) {
  const json = formatResultAsJson(result, state);
  const filename = `${safeName(state?.title)}-${result.kind || "sorteo"}.json`;
  downloadFile(filename, json, "application/json;charset=utf-8");
}
