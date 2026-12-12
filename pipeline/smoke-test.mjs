import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createStrategy } from "./strategist.mjs";
import { buildSite } from "./builder.mjs";
import { evaluateSite } from "./judge.mjs";
import { LEADS_DIR, pickBetterWhatsApp, sanitizePhoneForWhatsApp } from "./config.mjs";

// Testes unitários de normalização WhatsApp Brasil (trunk 0, máscara, DDD)
assert.equal(sanitizePhoneForWhatsApp("083991456139"), "5583991456139", "Deve remover 0 de operadora sem truncar final");
assert.equal(sanitizePhoneForWhatsApp("(083) 99145-6139"), "5583991456139", "Deve limpar máscara e 0 inicial");
assert.equal(sanitizePhoneForWhatsApp("55083991456139"), "5583991456139", "Deve corrigir 550DD...");
assert.equal(pickBetterWhatsApp("550839914561", "083991456139"), "5583991456139", "Deve priorizar celular completo de 13 dígitos");

async function testCase(sample) {
  const slug = sample.slug;
  fs.mkdirSync(path.join(LEADS_DIR, slug), { recursive: true });
  const briefing = {
    ...sample,
    whatsapp: sanitizePhoneForWhatsApp(sample.phone),
    collectedAt: new Date().toISOString(),
    opportunity: { score: 85, reasons: ["Sem site próprio no Google Maps"] }
  };
  fs.writeFileSync(path.join(LEADS_DIR, slug, "briefing.json"), JSON.stringify(briefing, null, 2));

  const strategy = await createStrategy(briefing);
  assert.equal(strategy.conversionMode, sample.expectedMode, `Modo incorreto para ${slug}`);
  assert.equal(strategy.nicheProfile, sample.expectedNiche, `Nicho incorreto para ${slug}`);

  const built = await buildSite({ briefing, strategy });
  assert.ok(fs.existsSync(built.indexPath), "index.html não foi gerado");
  assert.ok(fs.existsSync(path.join(built.distDir, built.ownerFile)), "Aba do dono não foi gerada");

  const report = await evaluateSite({
    briefing,
    strategy,
    distDir: built.distDir,
    ownerFile: built.ownerFile,
    mode: "sniper_express",
    round: 1
  });

  assert.equal(report.checks.forms, 0, "Vitrine pública não pode ter formulários");
  assert.ok(report.checks.waLinks > 0, "Precisa ter link direto WhatsApp");
  assert.ok(report.checks.sectionCount >= 5, `Poucas seções em ${slug}: ${report.checks.sectionCount}`);
  assert.ok(report.checks.bodyLen >= 1200, `Texto curto demais em ${slug}: ${report.checks.bodyLen}`);
  assert.equal(report.checks.hasTruncatedWa, false, "Não pode expor wa.me/550...");
  assert.equal(report.checks.hasInventedJsonLdUrl, false, "Não pode inventar URL no JSON-LD");
  assert.equal(report.checks.hasSlopText, false, "Não pode expor texto genérico proibido");
  assert.equal(report.checks.mobileOverflow, false, "Não pode quebrar layout mobile 375px");
  assert.equal(report.checks.ownerNoIndex, true, "Aba do dono precisa ter noindex");
  assert.equal(report.checks.brokenImgs, 0, "Não pode haver imagens quebradas");
  assert.equal(report.checks.consoleErrorsCount, 0, "Não pode haver erros de console/404");
  assert.equal(report.scores.axeCriticalCount, 0, "Não pode haver violações críticas/sérias de acessibilidade");
  assert.ok(report.scores.lighthouse.performance >= 85, `Lighthouse Performance abaixo de 85: ${report.scores.lighthouse.performance}`);

  const summary = {
    slug,
    name: sample.name,
    conversionMode: strategy.conversionMode,
    nicheProfile: strategy.nicheProfile,
    builtBy: built.builtBy,
    ownerFile: built.ownerFile,
    distDir: built.distDir,
    bestRound: report.round,
    passed: report.passed,
    scores: report.scores,
    roundsExecuted: 1,
    history: [report]
  };
  fs.writeFileSync(path.join(built.siteRoot, "pipeline-summary.json"), JSON.stringify(summary, null, 2), "utf8");

  return {
    slug,
    conversionMode: strategy.conversionMode,
    nicheProfile: strategy.nicheProfile,
    headingFont: strategy.designTokens?.typography?.headingFont,
    builtBy: built.builtBy,
    sectionCount: report.checks.sectionCount,
    passed: report.passed,
    scores: report.scores,
    ownerFile: built.ownerFile
  };
}

const results = [];
results.push(await testCase({
  slug: "demo-mecanica-silva",
  name: "Auto Mecânica Silva",
  category: "Oficina Mecânica",
  address: "Av. Engenheiro Abdias de Carvalho, 420",
  phone: "(81) 99999-1234",
  rating: 4.8,
  reviewsCount: 142,
  reviewsHighlights: ["Atendimento rápido e preço justo na revisão dos freios."],
  fieldNotes: "Dono não vende peças no site, quer orçamento direto no WhatsApp.",
  expectedMode: "direct-whatsapp",
  expectedNiche: "mecanica_automotiva"
}));

results.push(await testCase({
  slug: "demo-bistro-recife",
  name: "Bistrô Sabor do Recife",
  category: "Restaurante",
  address: "Rua da Hora, 310 - Espinheiro",
  phone: "(81) 98888-4321",
  rating: 4.9,
  reviewsCount: 318,
  reviewsHighlights: ["Pratos bem servidos e ambiente aconchegante para jantar."],
  fieldNotes: "Mostrar cardápio e ambiente primeiro antes de ir para reserva no WhatsApp.",
  expectedMode: "showcase-then-action",
  expectedNiche: "gastronomia_praia_bar"
}));

assert.notEqual(
  results[0].headingFont,
  results[1].headingFont,
  "Nichos diferentes devem ter famílias tipográficas distintas"
);

console.log(JSON.stringify({ ok: true, results }, null, 2));
