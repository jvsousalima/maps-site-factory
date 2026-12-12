import fs from "node:fs";
import path from "node:path";
import { loadRubric, SITES_DIR } from "./config.mjs";
import { collectSniperLead } from "./collector.mjs";
import { createStrategy } from "./strategist.mjs";
import { buildSite } from "./builder.mjs";
import { evaluateSite } from "./judge.mjs";

export async function runFullPipeline({
  input,
  mode = "radar_full",
  customTheme = {},
  onProgress = () => {}
}) {
  const rubric = loadRubric();
  const maxRounds = (rubric.modes[mode] || rubric.modes.radar_full).maxRefinementRounds;

  onProgress({ step: "collect", message: "Buscando no Google Maps, puxando fotos reais, avaliações, horários e redes sociais..." });
  const briefing = await collectSniperLead(input);

  onProgress({
    step: "collect_done",
    slug: briefing.slug,
    message: `Coleta concluída: ${briefing.name} (${briefing.rating ? `${briefing.rating}★ · ${briefing.reviewsCount} avaliações` : briefing.category} · ${briefing.photos?.length || 0} fotos locais${briefing.social?.instagram ? ` · ${briefing.social.instagram}` : ""}).`
  });

  onProgress({ step: "strategy", message: `Definindo funil (${briefing.category}) e identidade visual com IA...`, slug: briefing.slug });
  const strategy = await createStrategy(briefing);

  onProgress({
    step: "strategy_done",
    slug: briefing.slug,
    message: `Estratégia (${strategy.conversionMode}): ${strategy.aiEngine?.used ? `IA ${strategy.aiEngine.model}` : `Determinística (${strategy.aiEngine?.error || "sem chave"})`}.`
  });

  let bestBuild = null;
  let lastFeedback = null;
  const history = [];

  for (let round = 1; round <= maxRounds; round++) {
    onProgress({
      step: "build",
      round,
      maxRounds,
      message: `Construindo site + vitrine + aba privada (Rodada ${round}/${maxRounds})...`,
      slug: briefing.slug
    });

    const previousHtml =
      round > 1 && bestBuild?.snapshotPath && fs.existsSync(bestBuild.snapshotPath)
        ? fs.readFileSync(bestBuild.snapshotPath, "utf8")
        : null;

    const built = await buildSite({
      briefing,
      strategy,
      judgeFeedback: lastFeedback,
      previousHtml,
      customTheme
    });

    onProgress({
      step: "judge",
      round,
      maxRounds,
      message: `Build (${built.builtBy}). Rodando Playwright, Lighthouse, Axe e Juiz Multimodal (Rodada ${round}/${maxRounds})...`,
      slug: briefing.slug
    });

    const report = await evaluateSite({
      briefing,
      strategy,
      distDir: built.distDir,
      ownerFile: built.ownerFile,
      mode,
      round
    });

    // Save exact HTML snapshot of each evaluated round
    const roundHtmlSnapshot = path.join(path.dirname(report.screenshots.desktopShot), "index.html");
    if (fs.existsSync(built.indexPath)) {
      fs.copyFileSync(built.indexPath, roundHtmlSnapshot);
    }

    history.push(report);
    const composite = report.scores.judgeScore * 10 + report.scores.predictiveCro;
    if (!bestBuild || composite > bestBuild.composite) {
      bestBuild = { built, report, composite, snapshotPath: roundHtmlSnapshot };
    }

    onProgress({
      step: "round_result",
      round,
      passed: report.passed,
      scores: report.scores,
      judgeModel: report.judgeModel,
      judgeRationale: report.judgeRationale,
      fixList: report.fixList,
      builtBy: built.builtBy,
      slug: briefing.slug,
      message: `Rodada ${round}: Juiz ${report.scores.judgeScore}/10 (${report.judgeModel}) · CRO ${report.scores.predictiveCro}/100 · LH ${report.scores.lighthouse.performance}/${report.scores.lighthouse.seo}/${report.scores.lighthouse.accessibility} ${report.passed ? "✓ APROVADO" : "→ Refinando..."}`
    });

    if (report.passed) break;
    lastFeedback = report.fixList;
  }

  // Ensure published dist/index.html matches the highest-scoring round
  if (bestBuild?.snapshotPath && fs.existsSync(bestBuild.snapshotPath)) {
    fs.copyFileSync(bestBuild.snapshotPath, bestBuild.built.indexPath);
  }

  const summary = {
    slug: briefing.slug,
    name: briefing.name,
    conversionMode: strategy.conversionMode,
    hasVerifiedWhatsApp: strategy.hasVerifiedWhatsApp,
    photosCount: briefing.photos?.length || 0,
    reviewsCount: briefing.reviewsCount || 0,
    instagram: briefing.social?.instagram || "",
    builtBy: bestBuild.built.builtBy,
    judgeModel: bestBuild.report.judgeModel,
    ownerFile: bestBuild.built.ownerFile,
    distDir: bestBuild.built.distDir,
    bestRound: bestBuild.report.round,
    passed: bestBuild.report.passed,
    scores: bestBuild.report.scores,
    roundsExecuted: history.length,
    history
  };

  fs.writeFileSync(
    path.join(SITES_DIR, briefing.slug, "pipeline-summary.json"),
    JSON.stringify(summary, null, 2),
    "utf8"
  );

  return { briefing, strategy, summary };
}
