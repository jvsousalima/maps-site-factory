import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import {
  SITES_DIR,
  TOOLBOX_DIR,
  generateContentSafe,
  getContrastRatio,
  getReadableInk,
  sanitizeText
} from "./config.mjs";
import { escHtml, renderNicheShowcaseHtml, safeColor } from "./niche-renderers.mjs";

function detectAssetMime(filePath) {
  const ext = path.extname(filePath || "").toLowerCase();
  if (ext === ".webp") return "image/webp";
  if (ext === ".png") return "image/png";
  return "image/jpeg";
}

function copySiteAssets({ briefing, distDir }) {
  const assetsDir = path.join(distDir, "assets");
  fs.mkdirSync(assetsDir, { recursive: true });
  for (const stale of fs.readdirSync(assetsDir)) {
    if (/^(photo-|extra-)/i.test(stale)) {
      fs.unlinkSync(path.join(assetsDir, stale));
    }
  }
  const assetFiles = [];

  for (const photo of (briefing.photos || []).slice(0, 6)) {
    if (photo?.localPath && fs.existsSync(photo.localPath)) {
      const destName = path.basename(photo.localPath);
      fs.copyFileSync(photo.localPath, path.join(assetsDir, destName));
      assetFiles.push({
        relUrl: `./assets/${destName}`,
        localPath: path.join(assetsDir, destName),
        mimeType: detectAssetMime(photo.localPath),
        alt: `${briefing.name} — foto real do local`
      });
    }
  }

  for (const att of (briefing.attachments || []).slice(0, 4)) {
    if (att?.localPath && fs.existsSync(att.localPath) && /\.(png|jpe?g|webp)$/i.test(att.localPath)) {
      const destName = `extra-${path.basename(att.localPath)}`;
      fs.copyFileSync(att.localPath, path.join(assetsDir, destName));
      assetFiles.push({
        relUrl: `./assets/${destName}`,
        localPath: path.join(assetsDir, destName),
        mimeType: detectAssetMime(att.localPath),
        alt: `${briefing.name} — material enviado`
      });
    }
  }

  return assetFiles;
}

function buildSecurityArtifacts(distDir, ownerFile) {
  const headersContent = `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/${ownerFile}
  X-Robots-Tag: noindex, nofollow, noarchive
`;
  fs.writeFileSync(path.join(distDir, "_headers"), headersContent, "utf8");

  const vercelJson = {
    headers: [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }
        ]
      },
      {
        source: `/${ownerFile}`,
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }
        ]
      }
    ]
  };
  fs.writeFileSync(path.join(distDir, "vercel.json"), JSON.stringify(vercelJson, null, 2), "utf8");

  const robotsTxt = `User-agent: *
Allow: /
Disallow: /${ownerFile}
`;
  fs.writeFileSync(path.join(distDir, "robots.txt"), robotsTxt, "utf8");
}

function renderOwnerProposalHtml({ briefing, strategy }) {
  const prop = strategy.ownerProposal || {};
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow, noarchive" />
  <title>Proposta Exclusiva — ${escHtml(briefing.name)}</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="min-h-screen bg-slate-950 text-slate-100 antialiased">
  <div class="mx-auto max-w-5xl px-4 py-10 sm:px-6">
    <div class="rounded-2xl border border-emerald-500/30 bg-emerald-950/30 p-6">
      <p class="text-xs font-bold uppercase tracking-wider text-emerald-400">Área Privada do Proprietário • Não indexada no Google (noindex)</p>
      <h1 class="mt-2 text-2xl font-extrabold text-white sm:text-3xl">Diagnóstico & Ferramentas para ${escHtml(briefing.name)}</h1>
      <p class="mt-2 text-sm text-slate-300">Esta aba é exclusiva para apresentação ao dono. A vitrine pública dos seus clientes fica limpa em <a href="./index.html" class="underline text-emerald-300">Abrir Vitrine Pública</a>.</p>
    </div>

    ${prop.missingChannelNote ? `
    <div class="mt-5 rounded-2xl border border-amber-500/40 bg-amber-950/30 p-5">
      <h2 class="text-sm font-bold text-amber-300">Canal de Atendimento Direto (Pendente do Dono)</h2>
      <p class="mt-1 text-sm text-amber-100">${escHtml(prop.missingChannelNote)}</p>
      <div class="mt-3 flex flex-wrap gap-2 items-center">
        <input id="demo-wa-input" type="text" placeholder="Ex: 83 99999-0000" class="rounded-xl border border-amber-500/40 bg-slate-950 px-3 py-2 text-sm text-white" />
        <a id="demo-wa-btn" href="#" target="_blank" rel="noopener noreferrer" class="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-500">Testar Botão WhatsApp Agora</a>
      </div>
    </div>` : ""}

    <div class="mt-6 grid gap-6 md:grid-cols-2">
      <div class="rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h2 class="text-lg font-bold text-white">Comparativo: Hoje vs. Nova Vitrine</h2>
        <ul class="mt-4 space-y-2.5 text-sm text-slate-300">
          ${(prop.diagnosisSummary || []).map((d) => `<li class="flex gap-2"><span class="text-emerald-400">•</span><span>${escHtml(d)}</span></li>`).join("")}
        </ul>
      </div>

      <div class="rounded-2xl border border-slate-800 bg-slate-900 p-6">
        <h2 class="text-lg font-bold text-white">Simulador Configurável do Negócio</h2>
        <p class="mt-1 text-xs text-amber-300">${escHtml(prop.simulatorDisclaimer || "Valores ilustrativos configuráveis na hora com o proprietário.")}</p>
        <div class="mt-4 space-y-3">
          <label class="block text-xs text-slate-400">Pedidos / clientes extras por semana (estimativa)
            <input id="sim-leads" type="range" min="2" max="60" value="15" class="mt-1 w-full accent-emerald-500" />
          </label>
          <label class="block text-xs text-slate-400">Ticket médio estimado (R$ — ajustável com o dono)
            <input id="sim-ticket" type="number" min="10" value="45" class="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
          </label>
          <div class="rounded-xl bg-slate-950 p-4">
            <p class="text-xs text-slate-400">Impacto mensal estimado (simulação editável):</p>
            <p id="sim-result" class="mt-1 text-2xl font-extrabold text-emerald-400">R$ 2.700 / mês</p>
          </div>
        </div>
      </div>
    </div>

    <div class="mt-6 rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <h2 class="text-lg font-bold text-white">Módulos que podemos ativar na sua operação</h2>
      <div class="mt-4 grid gap-3 sm:grid-cols-3">
        ${(prop.suggestedTools || []).map((t) => `<div class="rounded-xl border border-slate-800 bg-slate-950 p-4 text-sm font-medium text-slate-200">${escHtml(t)}</div>`).join("")}
      </div>
    </div>
  </div>
  <script>
    const leads = document.getElementById('sim-leads');
    const ticket = document.getElementById('sim-ticket');
    const out = document.getElementById('sim-result');
    function updateSim() {
      const val = (Number(leads.value) || 0) * (Number(ticket.value) || 0) * 4;
      out.textContent = 'R$ ' + val.toLocaleString('pt-BR') + ' / mês';
    }
    leads.addEventListener('input', updateSim);
    ticket.addEventListener('input', updateSim);
    updateSim();

    const waIn = document.getElementById('demo-wa-input');
    const waBtn = document.getElementById('demo-wa-btn');
    if (waIn && waBtn) {
      waIn.addEventListener('input', () => {
        const d = waIn.value.replace(/\\D/g, '');
        const num = d.length === 10 || d.length === 11 ? '55' + d : d;
        waBtn.href = num ? 'https://wa.me/' + num + '?text=' + encodeURIComponent('Olá! Vim pelo site oficial e quero fazer um pedido.') : '#';
      });
    }
  </script>
</body>
</html>`;
}

function normalizeHexColor(val, vars = {}) {
  const s = String(val || "").trim();
  const varMatch = s.match(/^var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)$/);
  if (varMatch) {
    return vars[varMatch[1]] || (varMatch[2] ? normalizeHexColor(varMatch[2], vars) : null);
  }
  const hex3 = s.match(/^#([0-9a-fA-F]{3})$/);
  if (hex3) {
    const [a, b, c] = hex3[1];
    return `#${a}${a}${b}${b}${c}${c}`.toUpperCase();
  }
  const hex6 = s.match(/^#([0-9a-fA-F]{6})$/);
  if (hex6) return `#${hex6[1].toUpperCase()}`;
  if (/^white$/i.test(s)) return "#FFFFFF";
  if (/^black$/i.test(s)) return "#000000";
  return null;
}

function healCssContrast(html) {
  return html.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (full, css) => {
    const vars = {};
    for (const m of css.matchAll(/(--[a-zA-Z0-9_-]+)\s*:\s*([^;}{]+);/g)) {
      const hex = normalizeHexColor(m[2]);
      if (hex) vars[m[1]] = hex;
    }

    let nextCss = css;
    const pairs = [
      ["--primary", "--on-primary"],
      ["--cta", "--on-cta"],
      ["--accent", "--on-accent"],
      ["--secondary", "--on-secondary"]
    ];
    for (const [bgVar, fgVar] of pairs) {
      if (vars[bgVar] && vars[fgVar] && getContrastRatio(vars[fgVar], vars[bgVar]) < 4.5) {
        const safeInk = getReadableInk(vars[bgVar]);
        vars[fgVar] = safeInk;
        nextCss = nextCss.replace(
          new RegExp(`(${fgVar.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*:\\s*)([^;}{]+)(;)`, "gi"),
          `$1${safeInk}$3`
        );
      }
    }

    // Corrigir estrelas amarelas (#F59E0B/#FBBF24) em fundos claros para #B45309 (>= 4.5:1)
    nextCss = nextCss.replace(/(--stars\s*:\s*|color\s*:\s*)(#f59e0b|#fbbf24)/gi, "$1#B45309");

    // Also inspect individual CSS declaration blocks with solid hex / var background + color
    nextCss = nextCss.replace(/([^{}]+)\{([^{}]+)\}/g, (ruleFull, selector, body) => {
      if (/^\s*:(?:root|where)/i.test(selector) || /gradient|url\(/i.test(body)) return ruleFull;
      const bgMatch = body.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;!\n}]+)/i);
      const fgMatch = body.match(/(?:^|;)\s*color\s*:\s*([^;!\n}]+)/i);
      if (!bgMatch || !fgMatch) return ruleFull;
      const bgHex = normalizeHexColor(bgMatch[1], vars);
      const fgHex = normalizeHexColor(fgMatch[1], vars);
      if (!bgHex || !fgHex) return ruleFull;
      if (getContrastRatio(fgHex, bgHex) >= 4.5) return ruleFull;
      const safeInk = getReadableInk(bgHex);
      const patchedBody = body.replace(/((?:^|;)\s*color\s*:\s*)([^;!\n}]+)/i, `$1${safeInk}`);
      return `${selector}{${patchedBody}}`;
    });

    return full.replace(css, nextCss);
  });
}

function healGeneratedHtml(html, briefingName, primaryColor) {
  let fixed = html;
  const blankGif = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  const safePrimary = safeColor(primaryColor, "#15803D");
  const safeInk = getReadableInk(safePrimary);
  const initialChar = escHtml((briefingName || "E").slice(0, 1).toUpperCase());

  // 1. Avoid /favicon.ico 404 console error when LLM omits favicon
  if (!/<link[^>]+rel=["'][^"']*icon/i.test(fixed)) {
    const iconTag = `  <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='${encodeURIComponent(safePrimary)}'/><text x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' fill='${encodeURIComponent(safeInk)}' font-family='sans-serif' font-size='14' font-weight='bold'>${initialChar}</text></svg>" />\n`;
    fixed = fixed.replace(/<\/head>/i, `${iconTag}</head>`);
  }

  // 2. Avoid empty <img src=""> in hidden lightbox causing naturalWidth === 0
  fixed = fixed.replace(/(<img\b[^>]*\bsrc=)(["'])\s*\2/gi, `$1"${blankGif}"`);

  // 3. Make Google Fonts stylesheet non-blocking for FCP/LCP >= 95 Performance (skipping <noscript>)
  fixed = fixed.replace(
    /<noscript>[\s\S]*?<\/noscript>|<link\b([^>]*href=["']https:\/\/fonts\.googleapis\.com\/css2[^"']*["'][^>]*?)\s*\/?>/gi,
    (full, attrs) => {
      if (!attrs) return full;
      return /onload=/i.test(attrs) ? full : `<link${attrs} media="print" onload="this.media='all'" />`;
    }
  );

  // 4. Heal CSS custom property / rule pairs with insufficient WCAG AA contrast (< 4.5:1)
  fixed = healCssContrast(fixed);

  // 5. Guarantee overflow-x: clip safety
  if (!/overflow-x\s*:\s*clip/i.test(fixed)) {
    fixed = fixed.replace(/<\/head>/i, `  <style>html,body{overflow-x:clip;}</style>\n</head>`);
  }

  return fixed;
}

export async function buildSite({ briefing, strategy, judgeFeedback = null, previousHtml = null, customTheme = {} }) {
  const siteRoot = path.join(SITES_DIR, briefing.slug);
  const distDir = path.join(siteRoot, "dist");
  fs.mkdirSync(distDir, { recursive: true });

  const assetFiles = copySiteAssets({ briefing, distDir });
  const ownerFile = `proposta-${strategy.ownerToken}.html`;
  let showcaseHtml = previousHtml || renderNicheShowcaseHtml({ briefing, strategy, assetFiles, customTheme });
  showcaseHtml = healGeneratedHtml(showcaseHtml, briefing.name, customTheme.primary || strategy.designTokens?.palette?.primary);
  let builtBy = previousHtml ? "refined-bespoke" : `bespoke-${strategy.nicheProfile || "local"}`;
  let llmNote = "";

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && !apiKey.includes("coloque_sua_chave") && process.env.USE_LLM_HTML_REFINEMENT !== "false") {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const frontendDesignSkill = fs.existsSync(path.join(TOOLBOX_DIR, "skills", "frontend-design", "SKILL.md"))
        ? fs.readFileSync(path.join(TOOLBOX_DIR, "skills", "frontend-design", "SKILL.md"), "utf8").slice(0, 2600)
        : "";

      const roles = strategy.photoRoles || {};
      const imageParts = [];
      for (let idx = 0; idx < assetFiles.slice(0, 6).length; idx++) {
        const a = assetFiles[idx];
        const roleTag = idx === roles.heroIndex
          ? " [RECOMENDADA PARA HERO]"
          : idx === roles.clinicalShowcaseIndex
            ? " [CASO CLÍNICO / VITRINE PRINCIPAL — EXIBIR INTEIRA SEM CORTAR]"
            : idx === roles.teamIndex
              ? " [EQUIPE / CUIDADO]"
              : "";
        try {
          const b64 = fs.readFileSync(a.localPath).toString("base64");
          imageParts.push({ text: `Foto [${idx + 1}]${roleTag} — caminho EXATO para usar em src: "${a.relUrl}"` });
          imageParts.push({ inlineData: { mimeType: a.mimeType || "image/jpeg", data: b64 } });
        } catch {}
      }

      const chosenHeading = sanitizeText(customTheme.headingFont || strategy.designTokens?.typography?.headingFont || "Outfit", 60);
      const chosenBody = sanitizeText(customTheme.bodyFont || strategy.designTokens?.typography?.bodyFont || "Work Sans", 60);
      const chosenPalette = {
        ...strategy.designTokens?.palette,
        ...(customTheme.primary ? { primary: customTheme.primary } : {}),
        ...(customTheme.cta ? { cta: customTheme.cta } : {}),
        ...(customTheme.background ? { background: customTheme.background } : {})
      };
      chosenPalette.onPrimary = getReadableInk(chosenPalette.primary || "#15803D");
      chosenPalette.onCta = getReadableInk(chosenPalette.cta || "#047857");
      chosenPalette.onAccent = getReadableInk(chosenPalette.accent || chosenPalette.cta || "#047857");

      const isRefinement = Boolean(previousHtml && judgeFeedback && judgeFeedback.length);
      const allItems = strategy.sections?.[0]?.items || [];
      const prompt = isRefinement
        ? `Você é o Diretor de Design e Engenheiro Frontend Sênior fazendo REFINAMENTO CIRÚRGICO na página abaixo.

### REGRA CRÍTICA DO REFINAMENTO (LEIA ANTES DE EDITAR):
- **NÃO jogue fora** a estrutura, as seções do nicho ("${strategy.nicheProfile || "servicos_locais"}"), o bloco de conversão exclusivo ou as fotos reais que já funcionam neste HTML!
- Veja TODAS as fotos rotuladas acima (\`Foto [1]..[N]\`): se o Hero estiver mostrando fachada cortada ou fundo escuro em vez da foto marcada \`[RECOMENDADA PARA HERO]\`, atualize mantendo o bloco \`[CASO CLÍNICO / VITRINE PRINCIPAL]\` nítido e sem cortes (\`height: auto\`).
- Garanta contraste WCAG AA >= 4.5:1 usando sempre \`onCta: ${chosenPalette.onCta}\` sobre \`cta: ${chosenPalette.cta}\` e \`onPrimary: ${chosenPalette.onPrimary}\` sobre \`primary: ${chosenPalette.primary}\` (NUNCA branco sobre verde/âmbar claro; estrelas use \`#B45309\` no claro).
- Faça EXCLUSIVAMENTE os ajustes necessários para resolver 100% das críticas do Juiz abaixo, mantendo CSS puro em \`<style>\` (PROIBIDO CDN externa / Tailwind CDN) e zero imagem quebrada.
- Retorne APENAS o HTML5 completo atualizado (<!DOCTYPE html> ... </html>).

### CRÍTICAS DO JUIZ A CORRIGIR NESTA RODADA:
${JSON.stringify(judgeFeedback, null, 2)}

### Assets Locais Disponíveis (USE APENAS ESTES CAMINHOS EXATOS):
${JSON.stringify(assetFiles.map((a) => ({ src: a.relUrl, alt: a.alt })))}

### HTML ATUAL A SER REFINADO:
${previousHtml}`
        : `Você é o Diretor de Design e Engenheiro Frontend Sênior criando um site ÚNICO, COMPLETO, PROFUNDO (no mínimo 6 seções ricas), ULTRA-RÁPIDO (Lighthouse >= 95) e SOB MEDIDA para o nicho "${strategy.nicheProfile || "servicos_locais"}" de uma empresa real brasileira.

### Diretriz Anti-Template & Profundidade Obrigatória
${frontendDesignSkill}

### Regras Inegociáveis de Construção & Performance 95+
1. Retorne APENAS HTML5 completo válido (começando com <!DOCTYPE html> e terminando com </html>). Sem markdown fences, sem explicações fora do HTML.
2. **ZERO Site Minúsculo / Zero Template Idêntico:**
   - **PROIBIDO** entregar página curta de 3–4 caixinhas iguais! Renderize **no mínimo 6 seções distintas e substanciais** adaptadas exclusivamente ao nicho \`${strategy.nicheProfile || "servicos_locais"}\` (ex: Hero Split + Especialidades/Cardápio completo com filtros em JS + Seção Assinatura do Nicho [${strategy.nicheSignatureSection?.eyebrow || "Diferencial"}] com CTA [${strategy.nicheSignatureSection?.ctaLabel || "WhatsApp"}] + Equipe/Confiança + Galeria Real + Avaliações Google com âncora numérica + Onde Fica & FAQ).
   - Inclua TODOS os **${allItems.length} itens** de \`items\` listados abaixo (NUNCA resuma 8 itens em 4!).
   - Quando existir \`nicheSignatureSection\` de \`Casos Clínicos\` + \`clinicalPhoto\`, destaque-a em seção escura contrastante mostrando a imagem INTEIRA (\`width: 100%; height: auto\` sem cortar) com o botão direto **"${strategy.nicheSignatureSection?.ctaLabel || "Quero meu novo sorriso"}"**.
3. **ZERO CDN Render-Blocking:**
   - **PROIBIDO** incluir \`<script src="https://cdn.tailwindcss.com"></script>\` ou qualquer framework JS/CSS externo! Use **CSS puro dentro de \`<style>\`** e Google Fonts ('${chosenHeading}' e '${chosenBody}') de forma assíncrona não-bloqueante (\`media="print" onload="this.media='all'"\`).
   - Inclua \`<link rel="icon" href="data:image/svg+xml,...">\` e JSON-LD no \`<head>\` usando \`@type\` específico do nicho (\`Dentist\`, \`AutoRepair\`, \`BarOrPub\`, \`Restaurant\` ou \`LocalBusiness\`). **NUNCA invente URL \`.com.br\` no JSON-LD** se a empresa não tiver site próprio verificado!
4. **Contraste WCAG AA >= 4.5:1 Obrigatório (ZERO erro no axe-core):**
   - Pares pré-validados desta paleta: fundo \`primary\` (${chosenPalette.primary}) -> texto \`${chosenPalette.onPrimary}\`; fundo \`cta\` (${chosenPalette.cta}) -> texto \`${chosenPalette.onCta}\`; estrelas no fundo claro use \`#B45309\` (NUNCA \`#F59E0B\`).
   - Garanta \`*, *::before, *::after { box-sizing: border-box; } html, body { margin: 0; overflow-x: clip; }\` e \`h1 { font-size: clamp(2rem, 4.2vw, 3.45rem); }\`.
5. **Assets Locais REAIS (ZERO URL externa em imagem ou CSS):**
   - Use APENAS os caminhos exatos abaixo (coloque \`Hero\` = Foto [${roles.heroIndex >= 0 ? roles.heroIndex + 1 : 1}] se disponível; evite usar foto noturna com loja vizinha no Hero se houver foto interna melhor!):
     ${JSON.stringify(assetFiles.map((a) => ({ src: a.relUrl, alt: a.alt })))}
   - Lightbox acessível em vanilla JS + CSS iniciando \`#lightbox-img\` com \`src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"\`.
6. **Segurança & Veracidade Absoluta:**
   - **PROIBIDO** \`<form>\`, \`<input type="email|tel">\`, telefones falsos ("5511999999999"), \`wa.me/550...\` com zero na frente do DDD, ou frases genéricas ("Atendimento Direto", "Localização Fácil", "Avaliação Real", "Excelência em cada detalhe").
   - Canal principal verificado: ${strategy.hasVerifiedWhatsApp ? `WhatsApp oficial ${strategy.whatsappUrl}` : `Sem WhatsApp cadastrado — use apenas Instagram (${strategy.instagramUrl || "não informado"}) e Google Maps (${briefing.mapsUrl || "não informado"}) + âncora #unidades`}.

### Paleta e Atmosfera da Marca
- Paleta base recomendada: ${JSON.stringify(chosenPalette)}
- Atmosfera observada nas fotos reais: ${JSON.stringify(briefing.visualContext?.visualAtmosphere || "Negócio local autêntico")}

### Briefing & Estratégia Completos (USE ESTES DADOS REAIS!)
${JSON.stringify({
  name: briefing.name,
  category: briefing.category,
  nicheProfile: strategy.nicheProfile,
  hasVerifiedWebsite: Boolean(briefing.website && !/instagram\.com|facebook\.com|sites\.google\.com|linktr\.ee/i.test(briefing.website)),
  address: briefing.address,
  phone: briefing.phone,
  rating: briefing.rating,
  reviewsCount: briefing.reviewsCount,
  hours: briefing.hours,
  weeklyHours: briefing.weeklyHours,
  amenities: briefing.amenities,
  mapsUrl: briefing.mapsUrl,
  social: briefing.social,
  instagramProfile: briefing.instagramProfile,
  eightSecondHook: strategy.eightSecondHook,
  offeringsTitle: strategy.offeringsTitle,
  offeringsSubtitle: strategy.offeringsSubtitle,
  items: allItems,
  nicheSignatureSection: strategy.nicheSignatureSection,
  verifiedTeam: strategy.verifiedTeam,
  photoRoles: roles,
  locations: strategy.locations,
  reviews: strategy.socialProof,
  faq: strategy.faq
}, null, 2)}`;

      const resp = await generateContentSafe(ai, {
        models: [process.env.GEMINI_MODEL_HEAVY, "gemini-3.8-flash", "gemini-3-flash-preview", "gemini-3.6-flash"],
        contents: [{ text: prompt }, ...imageParts],
        config: { thinkingConfig: { thinkingLevel: "high" } },
        timeoutMs: 85000
      });

      const raw = (resp.text || "")
        .replace(/^```html\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```$/i, "")
        .trim();

      const validAssetSet = new Set(assetFiles.map((a) => a.relUrl));
      const assetRefs = [...raw.matchAll(/["'](\.\/assets\/[^"']+)["']/g)].map((m) => m[1]);
      const hasInvalidAssetRef = assetRefs.some((ref) => !validAssetSet.has(ref));
      const uniqueAssetUsedCount = new Set(assetRefs.filter((r) => validAssetSet.has(r))).size;
      const underUsesAssets = assetFiles.length >= 3 && uniqueAssetUsedCount < Math.min(3, assetFiles.length);
      const sectionCount = (raw.match(/<section\b/gi) || []).length;
      const hasOwnWebsite = Boolean(briefing.website && !/instagram\.com|facebook\.com|sites\.google\.com|linktr\.ee/i.test(briefing.website));
      const hasInventedJsonUrl = !hasOwnWebsite && /"@type"\s*:[\s\S]*?"url"\s*:\s*"https?:\/\/(?![^"]*(?:google\.com|instagram\.com|facebook\.com|wa\.me))/i.test(raw);
      const hasTruncatedWa = /wa\.me\/550\d{7,12}/.test(raw);
      const tooShallow = sectionCount < 5 || raw.length < 4500;

      const hasForbidden =
        /<form|<input\s+type=['"]?(?:email|tel)/i.test(raw) ||
        /cdn\.tailwindcss\.com/i.test(raw) ||
        /google\.com\/maps\/vt|unsplash\.com|picsum\.photos|via\.placeholder/i.test(raw) ||
        /5511999999999/.test(raw) ||
        hasTruncatedWa ||
        hasInventedJsonUrl ||
        /resolva seu atendimento direto|solu[çc][õo]es inovadoras|excel[êe]ncia em cada detalhe/i.test(raw) ||
        /\b(?:Atendimento Direto|Localiza[çc][ãa]o F[áa]cil|Avalia[çc][ãa]o Real)\b/.test(raw) ||
        /[\uE000-\uF8FF]/.test(raw);

      const rendersHeroImg = assetFiles.length === 0 || (assetRefs.length > 0 && !hasInvalidAssetRef && !underUsesAssets);

      if (raw.startsWith("<!DOCTYPE html") && raw.includes("</html>") && !hasForbidden && rendersHeroImg && !tooShallow) {
        showcaseHtml = healGeneratedHtml(raw, briefing.name, chosenPalette.primary);
        builtBy = resp._usedModel || "gemini-3.8-flash";
      } else {
        llmNote = `Build LLM descartado por guardrail (${tooShallow ? "página curta" : hasForbidden ? "CDN/url/form/slop/wa" : hasInvalidAssetRef ? "asset inexistente" : underUsesAssets ? "poucas fotos" : "formato"}) — usando arquitetura ${strategy.nicheProfile || "local"}.`;
      }
    } catch (err) {
      llmNote = `Arquitetura de nicho determinística (${err.message})`;
    }
  }

  const ownerHtml = renderOwnerProposalHtml({ briefing, strategy });
  fs.writeFileSync(path.join(distDir, "index.html"), showcaseHtml, "utf8");
  fs.writeFileSync(path.join(distDir, ownerFile), ownerHtml, "utf8");
  buildSecurityArtifacts(distDir, ownerFile);

  const meta = {
    slug: briefing.slug,
    builtAt: new Date().toISOString(),
    ownerFile,
    conversionMode: strategy.conversionMode,
    builtBy,
    llmNote,
    assetsCount: assetFiles.length,
    customTheme
  };
  fs.writeFileSync(path.join(siteRoot, "build-meta.json"), JSON.stringify(meta, null, 2), "utf8");

  return { siteRoot, distDir, ownerFile, indexPath: path.join(distDir, "index.html"), builtBy, llmNote };
}
