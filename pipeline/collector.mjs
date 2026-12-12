import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { GoogleGenAI } from "@google/genai";
import {
  LEADS_DIR,
  findBrowserExecutable,
  generateContentSafe,
  parseJsonSafe,
  pickBetterWhatsApp,
  sanitizePhoneForWhatsApp,
  sanitizeText,
  slugify
} from "./config.mjs";

const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function normalizeInstagramUrl(raw) {
  if (!raw) return "";
  const trimmed = sanitizeText(raw, 220);
  if (!trimmed) return "";
  if (trimmed.startsWith("@")) return `https://www.instagram.com/${trimmed.slice(1).replace(/\/+$/, "")}/`;
  if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/^http:\/\//i, "https://");
  if (/instagram\.com/i.test(trimmed)) return `https://${trimmed.replace(/^\/+/, "")}`;
  return `https://www.instagram.com/${trimmed.replace(/^@/, "").replace(/\/+$/, "")}/`;
}

function extractInstagramHandle(igUrlOrHandle) {
  if (!igUrlOrHandle) return "";
  const m = String(igUrlOrHandle).match(/(?:instagram\.com\/|^@)([a-zA-Z0-9._]+)/i);
  return m && !["p", "reel", "reels", "stories", "explore"].includes(m[1].toLowerCase()) ? `@${m[1]}` : "";
}

function normalizePhotoUrl(url) {
  if (!url || !url.includes("googleusercontent.com")) return "";
  // Skip small user profile avatars (/a-/ or /a/) and Google branding logos
  if (/\/a-\/|\/a\//.test(url) || url.includes("GoogleMaps_Logo")) return "";
  const base = url.split("=")[0];
  return `${base}=w960-h720-rw`;
}

function scoreOpportunity(lead) {
  let score = 0;
  const reasons = [];
  const site = (lead.website || "").toLowerCase();

  if (!site) {
    score += 40;
    reasons.push("Sem site próprio cadastrado no Google Maps (+40)");
  } else if (/instagram\.com|linktr\.ee|bio\.link|facebook\.com|wa\.me|whatsapp/.test(site)) {
    score += 30;
    reasons.push("Usa apenas rede social/agregador no lugar de site próprio (+30)");
  } else if (lead.siteAudit && (!lead.siteAudit.ok || !lead.siteAudit.https || lead.siteAudit.mobileBroken)) {
    score += 25;
    reasons.push("Site atual com falhas técnicas ou mobile quebrado (+25)");
  } else if (site) {
    score += 10;
    reasons.push("Site atual pode ser modernizado para foco em conversão (+10)");
  }

  const rating = Number(lead.rating || 0);
  const reviews = Number(lead.reviewsCount || 0);
  if (rating >= 4.2 && reviews >= 15) {
    score += 20;
    reasons.push(`Negócio validado no Maps (${rating.toFixed(1)}★, ${reviews} avaliações reais) (+20)`);
  } else if (reviews >= 5) {
    score += 10;
    reasons.push("Tem avaliações reais para usar como prova social (+10)");
  }

  if (lead.phone || lead.whatsapp) {
    score += 10;
    reasons.push("Contato direto verificado (+10)");
  } else {
    reasons.push("Sem telefone/WhatsApp no Google Maps (oportunidade imediata de captação direta)");
  }

  return { score: Math.min(100, score), reasons };
}

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#064;/g, "@")
    .replace(/&#039;/g, "'");
}

async function fetchPublicInstagramMeta(igUrl) {
  const cleanUrl = normalizeInstagramUrl(igUrl);
  if (!cleanUrl) return null;
  const userAgents = [
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)"
  ];
  for (const ua of userAgents) {
    try {
      const resp = await fetch(cleanUrl, {
        headers: {
          "user-agent": ua,
          "accept-language": "pt-BR,pt;q=0.9"
        },
        signal: AbortSignal.timeout(9000)
      });
      if (!resp.ok) continue;
      const html = await resp.text();
      const metaDescMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
        || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
      const ogTitleMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
      const ogDescMatch = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);

      const rawDesc = decodeHtmlEntities(metaDescMatch?.[1] || ogDescMatch?.[1] || "");
      const title = decodeHtmlEntities(ogTitleMatch?.[1] || "");
      if (!rawDesc && !title) continue;

      const bioQuoteMatch = rawDesc.match(/on Instagram:\s*"([\s\S]+)"$/i) || rawDesc.match(/no Instagram:\s*"([\s\S]+)"$/i);
      const followersMatch = rawDesc.match(/^([\d.,]+\s*(?:[KkMm]|mil|mi)?)\s*(?:Followers|seguidores)/i);
      const bio = sanitizeText(bioQuoteMatch ? bioQuoteMatch[1] : rawDesc, 600);
      const bioLines = (bioQuoteMatch ? bioQuoteMatch[1] : rawDesc)
        .split(/\r?\n/)
        .map((l) => sanitizeText(l, 160))
        .filter(Boolean);

      return {
        url: cleanUrl,
        handle: extractInstagramHandle(cleanUrl),
        title: sanitizeText(title, 140),
        followers: followersMatch ? followersMatch[1].trim() : "",
        bio,
        bioLines
      };
    } catch {
      // try next crawler User-Agent
    }
  }
  return null;
}

export async function auditExistingWebsite(url, browser) {
  if (!url || /instagram\.com|facebook\.com|linktr\.ee|bio\.link|wa\.me/i.test(url)) {
    return {
      ok: false,
      https: url?.startsWith("https://") ?? false,
      mobileBroken: true,
      discoveredLinks: {},
      note: url ? "Link aponta para rede social/agregador, não para um site próprio." : "Sem site."
    };
  }
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
    userAgent: DESKTOP_UA,
    locale: "pt-BR"
  });
  const page = await context.newPage();
  try {
    const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 12000 });
    await page.waitForTimeout(1200);
    const status = resp?.status() || 0;
    const text = sanitizeText(await page.locator("body").innerText().catch(() => ""), 1400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 8).catch(() => false);
    const linksData = await page.evaluate(() => {
      const anchors = Array.from(document.querySelectorAll("a[href]")).map((a) => a.getAttribute("href") || "");
      const wa = anchors.find((h) => /wa\.me\/|api\.whatsapp\.com\/|whatsapp:/i.test(h)) || "";
      const ig = anchors.find((h) => /instagram\.com\//i.test(h)) || "";
      const fb = anchors.find((h) => /facebook\.com\//i.test(h)) || "";
      const tel = anchors.find((h) => /^tel:/i.test(h)) || "";
      const metaDesc = document.querySelector('meta[name="description"]')?.getAttribute("content") || "";
      const h1 = document.querySelector("h1")?.textContent?.trim() || "";
      return { wa, ig, fb, tel, title: document.title, metaDesc, h1 };
    }).catch(() => ({}));

    let foundWa = "";
    if (linksData.wa) {
      const m = linksData.wa.match(/(?:wa\.me\/|phone=)(\d{10,15})/i);
      if (m) foundWa = sanitizePhoneForWhatsApp(m[1]);
    }
    if (!foundWa && linksData.tel) {
      foundWa = sanitizePhoneForWhatsApp(linksData.tel);
    }

    return {
      ok: status >= 200 && status < 400,
      status,
      https: page.url().startsWith("https://"),
      mobileBroken: overflow,
      hasWhatsAppLink: Boolean(linksData.wa),
      discoveredLinks: {
        whatsapp: foundWa,
        phone: linksData.tel ? sanitizeText(linksData.tel.replace(/^tel:/i, ""), 30) : "",
        instagram: linksData.ig || "",
        facebook: linksData.fb || ""
      },
      excerpt: sanitizeText(`${linksData.title || ""} ${linksData.h1 || ""} ${linksData.metaDesc || ""} ${text}`.trim(), 800)
    };
  } catch (err) {
    return {
      ok: false,
      https: url.startsWith("https://"),
      mobileBroken: true,
      discoveredLinks: {},
      error: err.message
    };
  } finally {
    await context.close();
  }
}

async function downloadVerifiedPhotos(photoUrls, photosDir, maxPhotos = 6) {
  fs.mkdirSync(photosDir, { recursive: true });
  for (const oldFile of fs.readdirSync(photosDir)) {
    if (/^photo-\d+\./i.test(oldFile)) {
      fs.unlinkSync(path.join(photosDir, oldFile));
    }
  }

  const saved = [];
  const seenHashes = new Set();
  let idx = 1;
  for (const url of photoUrls) {
    if (saved.length >= maxPhotos) break;
    try {
      let resp = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!resp.ok && /-rw$/.test(url)) {
        resp = await fetch(url.replace(/-rw$/, "-k-no"), { signal: AbortSignal.timeout(8000) });
      }
      if (!resp.ok) continue;
      const ctype = resp.headers.get("content-type") || "";
      if (!ctype.startsWith("image/")) continue;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.byteLength < 6000) continue; // Ignore tiny corrupted placeholders

      const md5 = crypto.createHash("md5").update(buf).digest("hex");
      if (seenHashes.has(md5)) continue; // Deduplicate identical Google Maps images
      seenHashes.add(md5);

      const ext = ctype.includes("webp") ? "webp" : ctype.includes("png") ? "png" : "jpg";
      const filename = `photo-${idx}.${ext}`;
      const fullPath = path.join(photosDir, filename);
      fs.writeFileSync(fullPath, buf);
      saved.push({
        filename,
        localPath: fullPath,
        sourceUrl: url,
        bytes: buf.byteLength,
        md5
      });
      idx++;
    } catch {
      // skip unreachable image cleanly
    }
  }
  return saved;
}

function detectImageMime(filePath) {
  const ext = path.extname(filePath || "").toLowerCase();
  if (ext === ".webp") return "image/webp";
  if (ext === ".png") return "image/png";
  return "image/jpeg";
}

async function extractVisualContextWithAI(briefing, downloadedPhotos, attachments) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.includes("coloque_sua_chave")) return null;

  const imageParts = [];
  for (let i = 0; i < downloadedPhotos.slice(0, 5).length; i++) {
    const p = downloadedPhotos[i];
    try {
      const data = fs.readFileSync(p.localPath).toString("base64");
      imageParts.push({ text: `Foto [${i + 1}] (${p.filename})` });
      imageParts.push({ inlineData: { mimeType: detectImageMime(p.localPath), data } });
    } catch {}
  }
  for (const att of (attachments || []).slice(0, 2)) {
    if (att.localPath && fs.existsSync(att.localPath) && /\.(png|jpe?g|webp)$/i.test(att.localPath)) {
      try {
        const data = fs.readFileSync(att.localPath).toString("base64");
        imageParts.push({ text: `Anexo (${att.filename})` });
        imageParts.push({ inlineData: { mimeType: detectImageMime(att.localPath), data } });
      } catch {}
    }
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const textPrompt = `Analise os dados coletados + fotos reais rotuladas (Foto [1]..[N]) desta empresa local brasileira e gere um briefing visual e estratégico FIEL aos fatos.
REGRA INEGOCIÁVEL:
- NUNCA invente telefone, preço, unidade, sabor, especialidade ou nome de profissional!
- Se alguma foto mostrar placa de cardápio/sabores/serviços legível na fachada ou interior, transcreva TODOS os nomes EXATOS que estiverem visíveis nas fotos em "visibleOfferings" (até 10 itens, sem resumir nem chutar o que não dá para ler).
- Se as fotos ou reviews citarem nomes de médicos/dentistas/técnicos/donos reais (ex: "Dr. Thales", "Dra. Ávilla Aguiar", "Dr. Igor Escarião"), extraia-os em "mentionedProfessionals".
- Avalie qual foto é MELHOR para o Hero ("heroRecommendedIndex": prefira consultório limpo, equipe ou produto principal nítido; evite fachadas com placas de lojas vizinhas ou foto escura), qual foto mostra Caso Clínico/Antes e Depois/Cardápio para seção dedicada ("clinicalOrShowcaseIndex", ou null), e qual mostra equipe/material assinado ("teamPhotoIndex", ou null).

Dados brutos:
${JSON.stringify({
  name: briefing.name,
  category: briefing.category,
  address: briefing.address,
  rating: briefing.rating,
  reviewsCount: briefing.reviewsCount,
  hours: briefing.hours,
  weeklyHours: briefing.weeklyHours,
  amenities: briefing.amenities,
  social: briefing.social,
  instagramProfile: briefing.instagramProfile,
  reviews: briefing.reviews,
  fieldNotes: briefing.fieldNotes,
  websiteExcerpt: briefing.siteAudit?.excerpt || ""
}, null, 2)}

Retorne APENAS JSON válido:
{
  "visualAtmosphere": "descrição rica em 1 frase do estilo visual/ambiente real visto nas fotos",
  "brandColorsObserved": ["#hexPrimarioReal", "#hexAcentoReal"],
  "heroRecommendedIndex": 1,
  "clinicalOrShowcaseIndex": null,
  "teamPhotoIndex": null,
  "mentionedProfessionals": [
    { "name": "Nome real encontrado", "role": "Especialidade/destaque real citado" }
  ],
  "visibleOfferings": [
    { "name": "Nome exato do produto/serviço visível ou citado", "detail": "Descrição curta factual sem inventar preço", "tag": "Categoria ou destaque curto" }
  ],
  "customerPraiseThemes": ["ponto forte citado pelos clientes reais 1", "ponto forte 2", "ponto forte 3"],
  "locationsFromData": [
    { "label": "Nome da unidade (ex: Principal)", "address": "endereço real", "hours": "horário real" }
  ],
  "suggestedConversionMode": "direct-whatsapp" | "showcase-then-action" | "self-service-tool",
  "foundingOrTrustFact": "fato curto de confiança encontrado"
}`;

    const resp = await generateContentSafe(ai, {
      models: [process.env.GEMINI_MODEL_FAST, "gemini-3.8-flash", "gemini-3-flash-preview", "gemini-3.6-flash"],
      contents: [{ text: textPrompt }, ...imageParts],
      config: { responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "low" } }
    });
    const parsed = parseJsonSafe(resp.text);
    parsed._model = resp._usedModel || "gemini";
    return parsed;
  } catch (err) {
    return { _error: err.message };
  }
}

export async function collectSniperLead(input = {}) {
  const executablePath = findBrowserExecutable();
  if (!executablePath) {
    throw new Error("Nenhum navegador Chrome/Edge encontrado no sistema para rodar a coleta.");
  }

  // Smart single-field normalization: allow `query` to hold either Maps URL OR "Business Name City"
  const rawQuery = sanitizeText(input.query || "", 500);
  const queryIsUrl = /^https?:\/\/(www\.)?(google\.[^/]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(rawQuery);
  const initialMapsUrl = sanitizeText(input.mapsUrl || (queryIsUrl ? rawQuery : ""), 500);
  const initialName = sanitizeText(input.name || (!queryIsUrl && rawQuery ? rawQuery : ""), 140) || "Empresa Local";

  // Extract accidental WhatsApp/Instagram from fieldNotes if user pasted a quick voice/text note
  const notesText = sanitizeText(input.fieldNotes || "", 2000);
  const notePhoneMatch = !input.whatsapp && notesText.match(/(?:\+?55[\s.-]*)?\(?0?[1-9]\d\)?[\s.-]*(?:9[\s.-]*)?\d{4}[\s.-]?\d{4}\b/);
  const noteIgMatch = !input.instagram && notesText.match(/@([a-zA-Z0-9._]{3,30})/);

  const extracted = {
    name: initialName,
    category: sanitizeText(input.category || "Negócio Local", 80),
    address: sanitizeText(input.address || "", 220),
    phone: sanitizeText(input.phone || "", 40),
    whatsapp: pickBetterWhatsApp(input.whatsapp, input.phone, notePhoneMatch ? notePhoneMatch[0] : ""),
    website: sanitizeText(input.website || "", 300),
    mapsUrl: initialMapsUrl,
    plusCode: "",
    rating: Number(input.rating || 0),
    reviewsCount: Number(input.reviewsCount || 0),
    hours: sanitizeText(input.hours || "", 200),
    weeklyHours: [],
    amenities: [],
    reviews: [],
    reviewsHighlights: Array.isArray(input.reviewsHighlights) ? input.reviewsHighlights : [],
    photoUrls: []
  };

  let igInput = sanitizeText(input.instagram || (noteIgMatch ? noteIgMatch[0] : ""), 220);
  let fbInput = sanitizeText(input.facebook || "", 220);

  let browser;
  try {
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ["--disable-blink-features=AutomationControlled"]
    });

    const ctx = await browser.newContext({
      locale: "pt-BR",
      viewport: { width: 1280, height: 900 },
      userAgent: DESKTOP_UA
    });
    const page = await ctx.newPage();

    let targetUrl = extracted.mapsUrl;
    if (!targetUrl && initialName !== "Empresa Local") {
      const searchQ = sanitizeText(`${initialName} ${input.category || ""} ${input.address || ""}`, 200);
      await page.goto(`https://www.google.com/maps/search/${encodeURIComponent(searchQ)}`, {
        waitUntil: "domcontentloaded",
        timeout: 25000
      });
      await page.waitForTimeout(3200);

      // If Maps shows search results feed instead of single place page, click the first match
      const firstPlace = page.locator('a[href*="/maps/place/"]').first();
      if (!/\/maps\/place\//.test(page.url()) && (await firstPlace.count())) {
        await firstPlace.click();
        await page.waitForTimeout(3200);
      }
      targetUrl = page.url();
    } else if (targetUrl) {
      await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 25000 });
      await page.waitForTimeout(3500);
    }

    if (targetUrl) {
      extracted.mapsUrl = page.url() || targetUrl;

      const overview = await page.evaluate(() => {
        const title = document.querySelector("h1")?.textContent?.trim() || "";
        const category = document.querySelector('button[jsaction*="category"]')?.textContent?.trim() || "";
        const ratingEl = document.querySelector('div.F7nice span[aria-hidden="true"]')?.textContent?.trim() || "";
        const ariaLabels = Array.from(document.querySelectorAll("div.F7nice [aria-label]")).map(
          (el) => el.getAttribute("aria-label") || ""
        );
        const reviewsTextFallback = document.querySelector("div.F7nice")?.innerText || "";
        const addressBtn = document.querySelector('button[data-item-id="address"]');
        const address = addressBtn?.getAttribute("aria-label")?.replace(/^Endereço:\s*/i, "").trim()
          || addressBtn?.textContent?.trim()
          || "";
        const phoneBtn = document.querySelector('button[data-item-id^="phone:"]');
        const phone = phoneBtn?.getAttribute("aria-label")?.replace(/^Telefone:\s*/i, "").trim()
          || phoneBtn?.textContent?.trim()
          || "";
        const webLink = document.querySelector('a[data-item-id="authority"]')?.getAttribute("href") || "";
        const plusCodeBtn = document.querySelector('button[data-item-id="oloc"]');
        const plusCode = plusCodeBtn?.getAttribute("aria-label")?.replace(/^Plus Code:\s*/i, "").trim()
          || plusCodeBtn?.textContent?.trim()
          || "";

        const weeklyHours = Array.from(document.querySelectorAll("table.eK4R0e tr"))
          .map((tr) =>
            Array.from(tr.querySelectorAll("td, th"))
              .map((c) => c.innerText.replace(/\s+/g, " ").replace(/[:\s]+$/, "").trim())
              .filter(Boolean)
              .join(": ")
          )
          .filter(Boolean);
        const ohSummary = document.querySelector('button[data-item-id="oh"], [aria-label*="Horário"], div.o0Svhf')?.innerText
          || document.querySelector('span.ZDu9vd')?.innerText
          || "";

        const initialImgs = Array.from(document.querySelectorAll('img[src*="googleusercontent"]'))
          .map((img) => img.src)
          .filter(Boolean);

        return {
          title,
          category,
          ratingEl,
          ariaLabels,
          reviewsTextFallback,
          address,
          phone,
          webLink,
          plusCode,
          weeklyHours,
          ohSummary,
          initialImgs
        };
      }).catch(() => ({}));

      if (overview.title) extracted.name = sanitizeText(overview.title, 120);
      if (overview.category) extracted.category = sanitizeText(overview.category, 80);
      if (overview.ratingEl) extracted.rating = Number(overview.ratingEl.replace(",", ".")) || extracted.rating;

      // Parse reviewsCount accurately ("670 avaliações", "(1.240)", etc.)
      const revAria = (overview.ariaLabels || []).find((a) => /avalia|review/i.test(a));
      if (revAria) {
        const num = Number(revAria.replace(/\D/g, ""));
        if (num) extracted.reviewsCount = num;
      } else if (overview.reviewsTextFallback) {
        const parenMatch = overview.reviewsTextFallback.match(/\(([\d.,]+)\)/);
        if (parenMatch) {
          const num = Number(parenMatch[1].replace(/\D/g, ""));
          if (num) extracted.reviewsCount = num;
        }
      }

      if (overview.address && !extracted.address) extracted.address = sanitizeText(overview.address, 220);
      else if (overview.address && input.address === undefined) extracted.address = sanitizeText(overview.address, 220);

      if (overview.phone && !extracted.phone) extracted.phone = sanitizeText(overview.phone, 40);
      if (overview.phone && !input.whatsapp) {
        extracted.whatsapp = pickBetterWhatsApp(extracted.whatsapp, overview.phone);
      } else if (!extracted.whatsapp) {
        extracted.whatsapp = sanitizePhoneForWhatsApp(extracted.phone);
      }
      if (overview.webLink && !extracted.website) extracted.website = sanitizeText(overview.webLink, 300);
      if (overview.plusCode) extracted.plusCode = sanitizeText(overview.plusCode, 120);

      if (Array.isArray(overview.weeklyHours) && overview.weeklyHours.length) {
        extracted.weeklyHours = overview.weeklyHours
          .map((h) => sanitizeText(h, 120).replace(/:+$/, "").trim())
          .filter(Boolean);
        extracted.hours = extracted.weeklyHours[0] || sanitizeText(overview.ohSummary, 140);
      } else if (overview.ohSummary) {
        extracted.hours = sanitizeText(overview.ohSummary, 140);
      }

      // Click Avaliações tab to scrape real full customer reviews (deduped)
      try {
        const revTab = page.locator('button[role="tab"]', { hasText: /Avalia|Review/i }).first();
        if (await revTab.count()) {
          await revTab.click();
          await page.waitForTimeout(2400);
          // Expand "Mais" buttons inside visible reviews
          const moreBtns = page.locator("button.w8nwRe");
          const moreCount = Math.min(await moreBtns.count(), 6);
          for (let i = 0; i < moreCount; i++) {
            await moreBtns.nth(i).click().catch(() => {});
          }
          await page.waitForTimeout(500);

          const scrapedReviews = await page.evaluate(() => {
            const seen = new Set();
            const list = [];
            for (const card of document.querySelectorAll("div[data-review-id]")) {
              const author = card.querySelector(".d4r55")?.innerText?.trim() || "";
              const stars = card.querySelector('[role="img"][aria-label]')?.getAttribute("aria-label") || "";
              const text = card.querySelector("span.wiI7pd")?.innerText?.trim() || "";
              const key = `${author}|${text.slice(0, 60)}`;
              if (!text || seen.has(key)) continue;
              seen.add(key);
              list.push({ author, stars, text });
              if (list.length >= 8) break;
            }
            return list;
          }).catch(() => []);

          if (scrapedReviews.length) {
            extracted.reviews = scrapedReviews.map((r) => ({
              author: sanitizeText(r.author, 60) || "Cliente Google",
              stars: sanitizeText(r.stars, 30) || "5 estrelas",
              text: sanitizeText(r.text, 340)
            }));
            extracted.reviewsHighlights = extracted.reviews.map((r) => r.text);
          }
        }
      } catch {}

      // Click Sobre tab to extract accessibility & highlights
      try {
        const aboutTab = page.locator('button[role="tab"]', { hasText: /Sobre|About/i }).first();
        if (await aboutTab.count()) {
          await aboutTab.click();
          await page.waitForTimeout(1400);
          const amenities = await page.evaluate(() => {
            return Array.from(document.querySelectorAll('div[role="main"] li, div[role="region"] li'))
              .map((li) => li.innerText?.replace(/\s+/g, " ").trim())
              .filter((t) => t && t.length > 3 && t.length < 90);
          }).catch(() => []);
          extracted.amenities = [...new Set(amenities.map((a) => sanitizeText(a, 90)))].slice(0, 10);
        }
      } catch {}

      // Open Photos gallery via Visão Geral -> Ver fotos
      let galleryPhotoUrls = [];
      try {
        const overviewTab = page.locator('button[role="tab"]', { hasText: /Visão geral|Overview/i }).first();
        if (await overviewTab.count()) {
          await overviewTab.click();
          await page.waitForTimeout(1000);
        }
        const photoBtn = page
          .locator('button[jsaction*="heroHeaderImage"], button[aria-label*="Foto de"], button:has-text("Ver fotos")')
          .first();
        if (await photoBtn.count()) {
          await photoBtn.click();
          await page.waitForTimeout(2400);
          // Scroll photo gallery slightly to load more distinct photos beyond hero thumbnails
          for (let s = 0; s < 2; s++) {
            await page.evaluate(() => {
              const scroller = document.querySelector('div.m6QErb[aria-label], div[role="main"]');
              if (scroller) scroller.scrollBy(0, 700);
            }).catch(() => {});
            await page.waitForTimeout(600);
          }
          galleryPhotoUrls = await page.evaluate(() => {
            const raw = Array.from(
              document.querySelectorAll(
                'a[data-photo-index] div[style*="background-image"], div.U39Pmb[style*="background-image"], img[src*="googleusercontent"]'
              )
            ).map((el) =>
              el.tagName === "IMG"
                ? el.src
                : (el.style.backgroundImage || "").replace(/^url\(["']?/, "").replace(/["']?\)$/, "")
            );
            return raw.filter(Boolean);
          }).catch(() => []);
        }
      } catch {}

      const rawCandidates = [...galleryPhotoUrls, ...(overview.initialImgs || [])];
      const normalizedSet = new Set();
      for (const u of rawCandidates) {
        const n = normalizePhotoUrl(u);
        if (n) normalizedSet.add(n);
      }
      extracted.photoUrls = [...normalizedSet].slice(0, 20);
    }

    await ctx.close();

    // Auto-detect social profiles from Maps authority website OR crawl official site
    if (extracted.website) {
      if (/instagram\.com/i.test(extracted.website) && !igInput) {
        igInput = extracted.website;
      } else if (/facebook\.com/i.test(extracted.website) && !fbInput) {
        fbInput = extracted.website;
      }

      extracted.siteAudit = await auditExistingWebsite(extracted.website, browser);
      const disc = extracted.siteAudit?.discoveredLinks || {};
      if (disc.whatsapp && !extracted.whatsapp) extracted.whatsapp = disc.whatsapp;
      if (disc.phone && !extracted.phone) extracted.phone = disc.phone;
      if (disc.instagram && !igInput) igInput = disc.instagram;
      if (disc.facebook && !fbInput) fbInput = disc.facebook;
    }
  } finally {
    if (browser) await browser.close();
  }

  const normalizedIgUrl = normalizeInstagramUrl(igInput);
  const igMeta = normalizedIgUrl ? await fetchPublicInstagramMeta(normalizedIgUrl) : null;

  const slug = slugify(extracted.name);
  const leadDir = path.join(LEADS_DIR, slug);
  const attachmentsDir = path.join(leadDir, "attachments");
  const photosDir = path.join(leadDir, "photos");
  fs.mkdirSync(attachmentsDir, { recursive: true });

  // Persist user uploaded attachments safely
  const savedAttachments = Array.isArray(input.attachments) ? [...input.attachments] : [];
  if (Array.isArray(input.uploadedFiles)) {
    for (const file of input.uploadedFiles.slice(0, 8)) {
      if (!file?.base64 || !file?.filename) continue;
      const safeName = `${Date.now()}-${slugify(path.basename(file.filename, path.extname(file.filename)))}${path.extname(file.filename).replace(/[^a-zA-Z0-9.]/g, "").slice(0, 8) || ".bin"}`;
      const dest = path.join(attachmentsDir, safeName);
      const rawB64 = String(file.base64).replace(/^data:[^;]+;base64,/, "");
      fs.writeFileSync(dest, Buffer.from(rawB64, "base64"));
      savedAttachments.push({ filename: safeName, localPath: dest, mimeType: file.mimeType || "application/octet-stream" });
    }
  }

  // Download verified Google Maps photos locally (avoids external hotlink breakage & enables Vision inspection)
  const photos = await downloadVerifiedPhotos(extracted.photoUrls, photosDir, 6);

  const opportunity = scoreOpportunity(extracted);
  const briefing = {
    slug,
    collectedAt: new Date().toISOString(),
    ...extracted,
    photos,
    social: {
      instagram: igMeta?.handle || extractInstagramHandle(normalizedIgUrl) || igInput,
      instagramUrl: normalizedIgUrl,
      facebook: fbInput
    },
    instagramProfile: igMeta || null,
    fieldNotes: notesText,
    desiredGoalOverride: sanitizeText(input.desiredGoalOverride || "", 300),
    attachments: savedAttachments,
    opportunity
  };

  // Run Multimodal Vision + Review Enrichment so Strategist & Builder receive deep authentic context
  // Never overwrite a valid prior visualContext if Vision fails on quota/timeout
  const briefingPath = path.join(leadDir, "briefing.json");
  let previousValidVisual = null;
  if (fs.existsSync(briefingPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(briefingPath, "utf8"));
      if (prev?.visualContext && !prev.visualContext._error) previousValidVisual = prev.visualContext;
    } catch {}
  }

  const visualContext = await extractVisualContextWithAI(briefing, photos, savedAttachments);
  if (visualContext && !visualContext._error) {
    briefing.visualContext = visualContext;
  } else if (previousValidVisual) {
    briefing.visualContext = previousValidVisual;
    briefing.visualContext._staleNote = visualContext?._error || "Mantida leitura visual anterior.";
  } else if (visualContext) {
    briefing.visualContext = visualContext;
  }

  fs.writeFileSync(briefingPath, JSON.stringify(briefing, null, 2), "utf8");
  return briefing;
}

export async function runRadarSearch(query, limit = 6) {
  const executablePath = findBrowserExecutable();
  if (!executablePath) {
    throw new Error("Nenhum navegador Chrome/Edge encontrado no sistema.");
  }

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ["--disable-blink-features=AutomationControlled"]
  });
  const ctx = await browser.newContext({
    locale: "pt-BR",
    viewport: { width: 1280, height: 800 },
    userAgent: DESKTOP_UA
  });
  const page = await ctx.newPage();

  try {
    const searchUrl = `https://www.google.com/maps/search/${encodeURIComponent(query)}`;
    await page.goto(searchUrl, { waitUntil: "domcontentloaded", timeout: 25000 });
    await page.waitForTimeout(3200);

    const feed = page.locator('div[role="feed"]').first();
    for (let i = 0; i < 3; i++) {
      await feed.evaluate((el) => el.scrollBy(0, 900)).catch(() => {});
      await page.waitForTimeout(800);
    }

    const links = await page.evaluate((maxItems) => {
      const anchors = Array.from(document.querySelectorAll('a[href*="/maps/place/"]'));
      const seen = new Set();
      const out = [];
      for (const a of anchors) {
        const href = a.getAttribute("href");
        const label = a.getAttribute("aria-label") || a.textContent?.trim() || "";
        if (!href || seen.has(href)) continue;
        seen.add(href);
        out.push({ name: label, mapsUrl: href });
        if (out.length >= maxItems) break;
      }
      return out;
    }, limit);

    const results = [];
    for (const item of links) {
      const lead = await collectSniperLead({ name: item.name, mapsUrl: item.mapsUrl });
      results.push({
        slug: lead.slug,
        name: lead.name,
        category: lead.category,
        address: lead.address,
        rating: lead.rating,
        reviewsCount: lead.reviewsCount,
        website: lead.website,
        whatsapp: lead.whatsapp,
        instagram: lead.social?.instagram || "",
        instagramUrl: lead.social?.instagramUrl || "",
        mapsUrl: lead.mapsUrl,
        photosCount: lead.photos?.length || 0,
        opportunityScore: lead.opportunity.score,
        reasons: lead.opportunity.reasons
      });
    }

    results.sort((a, b) => b.opportunityScore - a.opportunityScore);
    return results;
  } finally {
    await browser.close();
  }
}
