import { getContrastRatio, getReadableInk, sanitizeText } from "./config.mjs";

export function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function safeColor(hex, fallback) {
  return /^#[0-9a-fA-F]{6}$/.test(String(hex || "").trim()) ? hex.trim() : fallback;
}

export function isDarkHex(hex) {
  const clean = safeColor(hex, "#FFFFFF").slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.25;
}

function getSafeSurfaceAccent(bgHex, candidateHex, fallbackDark = "#0F172A", fallbackLight = "#FFFFFF") {
  if (candidateHex && getContrastRatio(candidateHex, bgHex) >= 4.5) return candidateHex;
  return getContrastRatio(fallbackDark, bgHex) >= 4.5 ? fallbackDark : fallbackLight;
}

function getSubtypeSchema(nicheProfile, briefing) {
  const blob = `${briefing.category || ""} ${briefing.name || ""}`.toLowerCase();
  if (nicheProfile === "odontologia_saude") {
    return /dent|odonto|ortodont|implant/.test(blob) ? "Dentist" : "MedicalClinic";
  }
  if (nicheProfile === "mecanica_automotiva") return "AutoRepair";
  if (nicheProfile === "gastronomia_praia_bar") {
    return /restaurante|bistro|pizzaria|hamburg|sushi|churrasc/.test(blob) ? "Restaurant" : "BarOrPub";
  }
  return "LocalBusiness";
}

function buildJsonLdScript({ briefing, strategy, schemaSubtype }) {
  const realSite = briefing.website && !/instagram\.com|facebook\.com|sites\.google\.com|accounts\.google|linktr\.ee/i.test(briefing.website)
    ? briefing.website
    : undefined;
  const schema = {
    "@context": "https://schema.org",
    "@type": schemaSubtype || "LocalBusiness",
    name: briefing.name,
    description: sanitizeText(strategy.brandAngle || strategy.eightSecondHook?.subheadline || briefing.category, 260),
    url: realSite,
    address: briefing.address || undefined,
    telephone: briefing.phone || undefined,
    sameAs: [briefing.social?.instagramUrl, briefing.social?.facebook, briefing.mapsUrl].filter(Boolean),
    aggregateRating: briefing.rating
      ? {
          "@type": "AggregateRating",
          ratingValue: briefing.rating,
          bestRating: 5,
          reviewCount: briefing.reviewsCount || 1
        }
      : undefined
  };
  return `<script type="application/ld+json">${JSON.stringify(schema)}</script>`;
}

function buildHeadAssets({ title, description, primary, onPrimary, initialChar, headingFont, bodyFont, schemaScriptTag }) {
  const googleFontsHref = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(headingFont)}:wght@600;700;800&family=${encodeURIComponent(bodyFont)}:wght@400;500;600;700&display=swap`;
  return `  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(title)}</title>
  <meta name="description" content="${escHtml(description)}" />
  <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='${encodeURIComponent(primary)}'/><text x='50%25' y='55%25' dominant-baseline='middle' text-anchor='middle' fill='${encodeURIComponent(onPrimary)}' font-family='sans-serif' font-size='14' font-weight='bold'>${escHtml(initialChar)}</text></svg>" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="${googleFontsHref}" rel="stylesheet" media="print" onload="this.media='all'" />
  <noscript><link href="${googleFontsHref}" rel="stylesheet" /></noscript>
  ${schemaScriptTag}`;
}

function iconSvg(kind, size = 20) {
  const attrs = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;
  switch (kind) {
    case "whatsapp":
      return `<svg ${attrs}><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`;
    case "map":
      return `<svg ${attrs}><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`;
    case "instagram":
      return `<svg ${attrs}><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg>`;
    case "clock":
      return `<svg ${attrs}><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
    case "check":
      return `<svg ${attrs}><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`;
    case "smile":
      return `<svg ${attrs}><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" x2="9.01" y1="9" y2="9"/><line x1="15" x2="15.01" y1="9" y2="9"/></svg>`;
    case "sparkle":
      return `<svg ${attrs}><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>`;
    case "shield":
      return `<svg ${attrs}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/></svg>`;
    case "heart":
      return `<svg ${attrs}><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>`;
    case "wrench":
      return `<svg ${attrs}><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`;
    case "cup":
      return `<svg ${attrs}><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" x2="6" y1="2" y2="4"/><line x1="10" x2="10" y1="2" y2="4"/><line x1="14" x2="14" y1="2" y2="4"/></svg>`;
    case "tooth":
      return `<svg ${attrs}><path d="M7 3c-2.5 0-4 2-4 5 0 2.7 1.3 4.2 2 6.8.6 2.2.8 5.2 2.2 5.2 1.2 0 1.8-2.6 2.8-4.5.6-1.1 1.4-1.5 2-1.5s1.4.4 2 1.5c1 1.9 1.6 4.5 2.8 4.5 1.4 0 1.6-3 2.2-5.2.7-2.6 2-4.1 2-6.8 0-3-1.5-5-4-5-1.8 0-3.2 1-5 1S8.8 3 7 3Z"/></svg>`;
    case "user":
      return `<svg ${attrs}><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
    case "arrow":
      return `<svg ${attrs}><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`;
    default:
      return `<svg ${attrs}><circle cx="12" cy="12" r="9"/><path d="m9 12 2 2 4-4"/></svg>`;
  }
}

function pickSemanticDentalIcon(title) {
  const t = String(title || "").toLowerCase();
  if (/ortodont|alinhad/.test(t)) return "smile";
  if (/harmoniz|estet|clareament/.test(t)) return "sparkle";
  if (/odontopediatr|infantil|crianc/.test(t)) return "heart";
  if (/protese|implant|reabilit/.test(t)) return "tooth";
  if (/endodont|canal/.test(t)) return "shield";
  if (/periodont|gengiv/.test(t)) return "check";
  if (/particular/.test(t)) return "user";
  return "tooth";
}

function resolveAssets(assetFiles, strategy) {
  const roles = strategy.photoRoles || {};
  const heroPhoto = assetFiles[roles.heroIndex] || assetFiles[0] || null;
  const clinicalPhoto = roles.clinicalShowcaseIndex >= 0 ? (assetFiles[roles.clinicalShowcaseIndex] || null) : null;
  const teamPhoto = roles.teamIndex >= 0 ? (assetFiles[roles.teamIndex] || null) : null;

  // Lista limpa para suporte e galeria evitando repetições do destaque clínico e fotos duplicadas de fachada à noite quando há >= 3 melhores
  const cleanGallery = assetFiles.filter((p, idx) => {
    if (clinicalPhoto && p.relUrl === clinicalPhoto.relUrl && assetFiles.length >= 4) return false;
    // Se existe photo-1 (dia) e photo-4 (crepúsculo repetido), evite poluir a galeria principal se já temos >= 3 fotos distintas no site
    if (idx === 3 && assetFiles.length >= 5) return false;
    return true;
  });

  return {
    heroPhoto,
    clinicalPhoto,
    teamPhoto,
    cleanGallery: cleanGallery.length ? cleanGallery : assetFiles.slice(0, 4)
  };
}

function lightboxMarkupAndScript() {
  const blankGif = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  return `  <div id="lightbox" class="lightbox" role="dialog" aria-modal="true" aria-label="Visualização ampliada da foto" onclick="if(event.target===this)closeLightbox()">
    <button type="button" class="lightbox-close" aria-label="Fechar foto" onclick="closeLightbox()">✕</button>
    <img id="lightbox-img" src="${blankGif}" alt="Foto ampliada do local" />
  </div>
  <script>
    var TRANSPARENT_PX = '${blankGif}';
    function openLightbox(src, altText) {
      var lb = document.getElementById('lightbox');
      var img = document.getElementById('lightbox-img');
      if (!lb || !img) return;
      img.src = src;
      if (altText) img.alt = altText;
      lb.classList.add('open');
    }
    function closeLightbox() {
      var lb = document.getElementById('lightbox');
      var img = document.getElementById('lightbox-img');
      if (img) img.src = TRANSPARENT_PX;
      if (lb) lb.classList.remove('open');
    }
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') closeLightbox();
    });
  </script>`;
}

/* ============================================================================
 * 1. ARQUITETURA ODONTOLOGIA & SAÚDE — Arquitetônica Clínica + Casos Clínicos
 * ============================================================================ */
export function renderDentalClinicHtml({ briefing, strategy, assetFiles = [], customTheme = {} }) {
  const palette = strategy.designTokens?.palette || {};
  const typo = strategy.designTokens?.typography || {};

  const primary = safeColor(customTheme.primary || palette.primary, "#0A3D62");
  const onPrimary = getReadableInk(primary);
  const cta = safeColor(customTheme.cta || palette.cta, "#047857");
  const onCta = getReadableInk(cta);
  const bg = safeColor(customTheme.background || palette.background, "#F8FAFC");
  const headingFont = sanitizeText(customTheme.headingFont || typo.headingFont || "Figtree", 60);
  const bodyFont = sanitizeText(customTheme.bodyFont || typo.bodyFont || "Noto Sans", 60);

  const hook = strategy.eightSecondHook || {};
  const section = strategy.sections?.[0] || { title: strategy.offeringsTitle, items: [] };
  const items = section.items || [];
  const groups = [...new Set(items.map((i) => i.group).filter(Boolean))];
  const sig = strategy.nicheSignatureSection || {};
  const team = strategy.verifiedTeam || [];
  const reviews = strategy.socialProof || [];
  const locations = strategy.locations || [];
  const faq = strategy.faq || [];
  const amenities = briefing.amenities || [];
  const proofMetrics = hook.proofMetrics || [];

  const primaryContactUrl = strategy.whatsappUrl || strategy.instagramUrl || briefing.mapsUrl || "#unidades";
  const ctaHeaderLabel = strategy.hasVerifiedWhatsApp ? "Agendar no WhatsApp" : "Onde Fica";
  const { heroPhoto, clinicalPhoto, teamPhoto, cleanGallery } = resolveAssets(assetFiles, strategy);

  const addrCityMatch = String(briefing.address || "").match(/([A-ZÀ-Úa-zà-ú\s]+)\s*-\s*(PB|PE|RN|CE|SP|RJ|MG|BA|PR|RS|SC|DF|GO)\b/);
  const cityLabel = addrCityMatch ? addrCityMatch[1].trim() : "";
  const isManaira = /mana[ií]ra/i.test(`${briefing.name || ""} ${briefing.address || ""}`);
  const locationContext = isManaira ? "em Manaíra" : (cityLabel ? `em ${cityLabel}` : "");

  const schemaTag = buildJsonLdScript({ briefing, strategy, schemaSubtype: getSubtypeSchema("odontologia_saude", briefing) });
  const headHtml = buildHeadAssets({
    title: `${briefing.name} — Odontologia${locationContext ? ` ${locationContext}` : ""}`,
    description: sanitizeText(hook.subheadline || strategy.brandAngle || briefing.category, 160),
    primary,
    onPrimary,
    initialChar: (briefing.name || "M").slice(0, 1).toUpperCase(),
    headingFont,
    bodyFont,
    schemaScriptTag: schemaTag
  });

  const deepClinicalBg = isDarkHex(primary) ? primary : "#072B47";
  const primaryTextOnLight = getSafeSurfaceAccent("#FFFFFF", primary, "#0A3D62", "#0F172A");
  const ctaTextOnLight = getSafeSurfaceAccent("#FFFFFF", cta, "#047857", "#0F172A");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
${headHtml}
  <style>
    :root {
      --primary: ${primary};
      --on-primary: ${onPrimary};
      --primary-ink: ${primaryTextOnLight};
      --cta-ink: ${ctaTextOnLight};
      --deep: ${deepClinicalBg};
      --cta: ${cta};
      --on-cta: ${onCta};
      --bg: ${bg};
      --surface: #FFFFFF;
      --surface-soft: #EFF6FF;
      --text: #0F172A;
      --muted: #334155;
      --border: #DCE6F2;
      --stars: #B45309;
      --font-h: '${headingFont}', system-ui, -apple-system, sans-serif;
      --font-b: '${bodyFont}', system-ui, -apple-system, sans-serif;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html { scroll-behavior: smooth; overflow-x: clip; }
    body { margin: 0; background: var(--bg); color: var(--text); font-family: var(--font-b); line-height: 1.6; overflow-x: clip; }
    h1, h2, h3, p { margin: 0; }
    h1, h2, h3 { font-family: var(--font-h); letter-spacing: -0.02em; }
    a { color: inherit; text-decoration: none; }
    img { display: block; max-width: 100%; }
    .container { max-width: 78rem; margin: 0 auto; padding: 0 1.25rem; }

    /* Header clínico arquitetônico */
    .header {
      position: sticky; top: 0; z-index: 40;
      background: rgba(255, 255, 255, 0.94); backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }
    .header-inner { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.85rem 0; }
    .brand { display: flex; align-items: center; gap: 0.75rem; min-width: 0; }
    .brand-mark {
      width: 2.55rem; height: 2.55rem; border-radius: 0.8rem; flex-shrink: 0;
      background: var(--primary); color: var(--on-primary); display: grid; place-items: center;
    }
    .brand-name { font-size: 1.02rem; font-weight: 800; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .brand-sub { font-size: 0.76rem; color: var(--muted); font-weight: 500; }
    .nav { display: none; gap: 1.35rem; font-size: 0.875rem; font-weight: 600; color: var(--muted); }
    .nav a:hover { color: var(--primary-ink); }

    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 0.55rem;
      font-weight: 700; border-radius: 0.85rem; transition: transform .18s ease, box-shadow .18s ease;
      cursor: pointer; border: 1px solid transparent; font-family: var(--font-b);
    }
    .btn:hover { transform: translateY(-2px); }
    .btn-cta { background: var(--cta); color: var(--on-cta); padding: 0.92rem 1.5rem; box-shadow: 0 14px 28px -12px rgba(4, 120, 87, 0.45); }
    .btn-outline { background: var(--surface); color: var(--text); border-color: #CBD5E1; padding: 0.92rem 1.35rem; }
    .btn-light { background: #FFFFFF; color: #0F172A; padding: 0.92rem 1.55rem; box-shadow: 0 14px 28px -12px rgba(0, 0, 0, 0.35); }
    .btn-sm { padding: 0.55rem 1.1rem; font-size: 0.84rem; border-radius: 999px; background: var(--cta); color: var(--on-cta); }

    /* Hero split com enquadramento de consultório */
    .hero { padding: 2.25rem 0 3.75rem; background: linear-gradient(180deg, #FFFFFF 0%, #F1F6FB 100%); }
    .hero-grid { display: grid; gap: 2.25rem; align-items: center; }
    .trust-pill {
      display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.82rem; font-weight: 700;
      padding: 0.42rem 0.95rem; border-radius: 999px; background: var(--surface-soft);
      border: 1px solid var(--border); color: var(--primary-ink);
    }
    .hero-h1 { margin-top: 1.1rem; font-size: clamp(2rem, 4.1vw, 3.35rem); font-weight: 800; line-height: 1.09; color: #0F172A; }
    .hero-sub { margin-top: 1rem; font-size: 1.05rem; color: var(--muted); max-width: 37rem; }
    .cta-group { margin-top: 1.65rem; display: flex; flex-wrap: wrap; gap: 0.85rem; }
    .metrics-row { margin-top: 1.85rem; display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.75rem; }
    .metric-card { background: var(--surface); border: 1px solid var(--border); border-radius: 1rem; padding: 0.85rem 1rem; }
    .metric-k { font-size: 0.74rem; font-weight: 600; color: var(--muted); }
    .metric-v { margin-top: 0.2rem; font-size: 0.98rem; font-weight: 800; color: var(--text); }

    .hero-media { display: grid; gap: 0.85rem; }
    .hero-frame {
      border-radius: 1.35rem; overflow: hidden; border: 1px solid var(--border);
      background: #FFFFFF; box-shadow: 0 24px 48px -22px rgba(10, 61, 98, 0.28);
    }
    .hero-frame img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; cursor: zoom-in; }
    .hero-caption {
      padding: 0.75rem 1rem; font-size: 0.82rem; font-weight: 600; color: var(--muted);
      background: #FFFFFF; border-top: 1px solid var(--border); display: flex; align-items: center; gap: 0.45rem;
    }
    .mini-thumbs { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.75rem; }
    .mini-thumb { border-radius: 0.95rem; overflow: hidden; border: 1px solid var(--border); background: #FFFFFF; aspect-ratio: 16 / 10; }
    .mini-thumb img { width: 100%; height: 100%; object-fit: cover; cursor: zoom-in; }

    /* Faixa de pilares clínicos */
    .pillars-bar { background: #FFFFFF; border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); padding: 1.35rem 0; }
    .pillars-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 1rem; }
    .pillar-item { display: flex; align-items: flex-start; gap: 0.65rem; font-size: 0.88rem; font-weight: 600; color: var(--text); }
    .pillar-icon { color: var(--cta-ink); flex-shrink: 0; margin-top: 0.1rem; }

    /* Seções */
    .band { padding: 4.25rem 0; }
    .band-white { background: #FFFFFF; border-top: 1px solid var(--border); }
    .eyebrow {
      display: inline-block; font-size: 0.78rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase;
      color: var(--primary-ink); margin-bottom: 0.45rem;
    }
    .band-title { font-size: clamp(1.6rem, 3vw, 2.3rem); font-weight: 800; color: var(--text); }
    .band-sub { margin-top: 0.5rem; color: var(--muted); max-width: 44rem; font-size: 1rem; }

    /* Filtros e grade das 8 especialidades */
    .filter-tabs { margin-top: 1.6rem; display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .filter-tab {
      background: #FFFFFF; color: #0F172A; border: 1px solid #CBD5E1; border-radius: 999px;
      padding: 0.5rem 1rem; font-size: 0.84rem; font-weight: 700; cursor: pointer; font-family: var(--font-b);
      transition: background .15s ease, color .15s ease, border-color .15s ease;
    }
    .filter-tab.active, .filter-tab:hover { background: var(--primary); color: var(--on-primary); border-color: var(--primary); }
    .spec-grid { margin-top: 1.65rem; display: grid; gap: 1rem; }
    .spec-card {
      background: #FFFFFF; border: 1px solid var(--border); border-radius: 1.15rem; padding: 1.4rem;
      display: flex; flex-direction: column; justify-content: space-between; gap: 1rem;
      box-shadow: 0 8px 24px -18px rgba(15, 23, 42, 0.25); transition: transform .18s ease, border-color .18s ease;
    }
    .spec-card:hover { transform: translateY(-3px); border-color: var(--primary-ink); }
    .spec-card.hidden { display: none; }
    .spec-top { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
    .spec-ico {
      width: 2.55rem; height: 2.55rem; border-radius: 0.75rem; background: var(--surface-soft);
      color: var(--primary-ink); display: grid; place-items: center;
    }
    .spec-group { font-size: 0.73rem; font-weight: 700; color: var(--muted); }
    .spec-card h3 { font-size: 1.12rem; font-weight: 800; color: var(--text); margin-top: 0.75rem; }
    .spec-card p { margin-top: 0.35rem; font-size: 0.9rem; color: var(--muted); }
    .spec-link {
      display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.84rem; font-weight: 700;
      color: var(--cta-ink); padding-top: 0.4rem; border-top: 1px solid var(--border);
    }

    /* Bloco Assinatura Escuro: Casos Clínicos & Transformações Reais */
    .clinical-band {
      background: radial-gradient(circle at top right, rgba(255,255,255,0.08), transparent 45%), var(--deep);
      color: #FFFFFF; padding: 4.5rem 0;
    }
    .clinical-grid { display: grid; gap: 2.25rem; align-items: center; }
    .clinical-eyebrow {
      display: inline-block; font-size: 0.78rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase;
      padding: 0.35rem 0.85rem; border-radius: 999px; background: rgba(255, 255, 255, 0.14); color: #FFFFFF;
    }
    .clinical-title { margin-top: 0.9rem; font-size: clamp(1.75rem, 3.2vw, 2.5rem); font-weight: 800; color: #FFFFFF; line-height: 1.12; }
    .clinical-sub { margin-top: 0.85rem; color: #E2E8F0; font-size: 1rem; }
    .clinical-checks { margin: 1.4rem 0 0; padding: 0; list-style: none; display: grid; gap: 0.65rem; }
    .clinical-checks li { display: flex; align-items: center; gap: 0.6rem; font-size: 0.95rem; font-weight: 600; color: #FFFFFF; }
    .clinical-frame {
      background: #FFFFFF; padding: 0.75rem; border-radius: 1.25rem;
      box-shadow: 0 28px 60px -20px rgba(0, 0, 0, 0.55);
    }
    .clinical-frame img { width: 100%; height: auto; border-radius: 0.85rem; cursor: zoom-in; }
    .clinical-note { margin-top: 0.6rem; font-size: 0.8rem; color: #334155; font-weight: 600; text-align: center; }

    /* Equipe / Corpo Clínico */
    .team-split { margin-top: 2rem; display: grid; gap: 1.75rem; align-items: start; }
    .team-cards { display: grid; gap: 1rem; }
    .team-card { background: var(--surface); border: 1px solid var(--border); border-radius: 1.1rem; padding: 1.35rem; }
    .team-card h3 { font-size: 1.1rem; font-weight: 800; color: var(--text); }
    .team-role { margin-top: 0.25rem; font-size: 0.84rem; font-weight: 700; color: var(--primary-ink); }
    .team-quote { margin-top: 0.65rem; font-size: 0.9rem; color: var(--muted); font-style: italic; }
    .team-source { margin-top: 0.5rem; font-size: 0.75rem; font-weight: 600; color: var(--muted); }
    .team-photo-box { border-radius: 1.2rem; overflow: hidden; border: 1px solid var(--border); background: #FFFFFF; }
    .team-photo-box img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; cursor: zoom-in; }
    .team-photo-cap { padding: 0.85rem 1rem; font-size: 0.82rem; font-weight: 600; color: var(--muted); }

    /* Estrutura & Galeria */
    .gallery-grid { margin-top: 1.75rem; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 1rem; }
    .gallery-item { border-radius: 1rem; overflow: hidden; aspect-ratio: 4 / 3; border: 1px solid var(--border); background: #FFFFFF; }
    .gallery-item img { width: 100%; height: 100%; object-fit: cover; cursor: zoom-in; transition: transform .25s ease; }
    .gallery-item:hover img { transform: scale(1.03); }
    .amenities-row { margin-top: 1.5rem; display: flex; flex-wrap: wrap; gap: 0.65rem; }
    .amenity-pill {
      display: inline-flex; align-items: center; gap: 0.45rem; font-size: 0.83rem; font-weight: 600;
      padding: 0.5rem 0.9rem; border-radius: 0.75rem; background: var(--surface-soft); color: var(--text); border: 1px solid var(--border);
    }

    /* Avaliações com âncora numérica */
    .reviews-layout { margin-top: 2rem; display: grid; gap: 1.5rem; align-items: start; }
    .score-anchor {
      background: var(--surface-soft); border: 1px solid var(--border); border-radius: 1.25rem;
      padding: 1.75rem; text-align: left;
    }
    .score-big { font-family: var(--font-h); font-size: 3.4rem; font-weight: 800; line-height: 1; color: var(--text); }
    .rev-stars { color: var(--stars); font-size: 0.92rem; font-weight: 800; letter-spacing: 0.02em; }
    .reviews-grid { display: grid; gap: 1rem; }
    .rev-card { background: #FFFFFF; border: 1px solid var(--border); border-radius: 1.1rem; padding: 1.3rem; }
    .rev-text { margin-top: 0.55rem; font-size: 0.92rem; color: var(--text); }
    .rev-author { margin-top: 0.7rem; font-size: 0.8rem; font-weight: 700; color: var(--muted); }

    /* Localização + FAQ */
    .loc-grid { margin-top: 1.75rem; display: grid; gap: 1rem; }
    .loc-card { background: #FFFFFF; border: 1px solid var(--border); border-radius: 1.15rem; padding: 1.5rem; }
    .faq-list { margin-top: 1.5rem; display: grid; gap: 0.75rem; max-width: 54rem; }
    .faq-item { background: #FFFFFF; border: 1px solid var(--border); border-radius: 0.95rem; padding: 1.05rem 1.25rem; }
    .faq-item summary { font-weight: 700; cursor: pointer; color: var(--text); }
    .faq-item p { margin-top: 0.6rem; font-size: 0.92rem; color: var(--muted); }

    /* Faixa CTA final + Footer */
    .final-cta { background: var(--surface-soft); border-top: 1px solid var(--border); padding: 3.5rem 0; text-align: center; }
    .final-cta h2 { font-size: clamp(1.5rem, 3vw, 2.2rem); font-weight: 800; }
    .final-cta p { margin: 0.65rem auto 0; max-width: 38rem; color: var(--muted); }
    .footer { background: #020617; color: #CBD5E1; padding: 2.75rem 0 5.5rem; border-top: 1px solid #1E293B; }
    .footer-inner { display: flex; flex-direction: column; gap: 1.5rem; justify-content: space-between; }

    .lightbox { display: none; position: fixed; inset: 0; z-index: 60; background: rgba(2,6,23,0.92); align-items: center; justify-content: center; padding: 1.25rem; }
    .lightbox.open { display: flex; }
    .lightbox img { max-height: 88vh; max-width: 92vw; border-radius: 1rem; object-fit: contain; }
    .lightbox-close { position: fixed; top: 1rem; right: 1rem; background: #FFFFFF; color: #0F172A; border: 0; border-radius: 999px; width: 2.5rem; height: 2.5rem; font-weight: 800; cursor: pointer; }
    .mobile-fab {
      position: fixed; bottom: 1rem; right: 1rem; z-index: 50; display: inline-flex; align-items: center; gap: 0.45rem;
      padding: 0.85rem 1.25rem; border-radius: 999px; font-weight: 800; font-size: 0.86rem;
      background: var(--cta); color: var(--on-cta); box-shadow: 0 18px 34px -12px rgba(0,0,0,0.45);
    }

    @media (min-width: 768px) {
      .nav { display: flex; }
      .hero { padding: 3.25rem 0 4.5rem; }
      .hero-grid { grid-template-columns: 1.1fr 0.9fr; gap: 2.75rem; }
      .spec-grid { grid-template-columns: repeat(2, 1fr); }
      .clinical-grid { grid-template-columns: 1.05fr 0.95fr; gap: 3rem; }
      .team-split { grid-template-columns: 0.85fr 1.15fr; gap: 2rem; }
      .reviews-layout { grid-template-columns: 280px 1fr; gap: 2rem; }
      .reviews-grid { grid-template-columns: repeat(2, 1fr); }
      .loc-grid { grid-template-columns: repeat(2, 1fr); }
      .footer { padding-bottom: 2.75rem; }
      .footer-inner { flex-direction: row; align-items: center; }
      .mobile-fab { display: none; }
    }
    @media (min-width: 1080px) {
      .spec-grid { grid-template-columns: repeat(4, 1fr); }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition: none !important; animation: none !important; }
    }
  </style>
</head>
<body>
  <header class="header">
    <div class="container header-inner">
      <div class="brand">
        <div class="brand-mark">${iconSvg("tooth", 22)}</div>
        <div style="min-width:0">
          <p class="brand-name">${escHtml(briefing.name)}</p>
          <p class="brand-sub">${escHtml(briefing.category)}${cityLabel ? ` · ${escHtml(cityLabel)}` : ""}</p>
        </div>
      </div>
      <nav class="nav" aria-label="Navegação principal">
        <a href="#especialidades">Especialidades</a>
        ${clinicalPhoto || sig.kind === "clinical_showcase" ? '<a href="#transformacoes">Casos Clínicos</a>' : ""}
        ${team.length ? '<a href="#equipe">Corpo Clínico</a>' : ""}
        ${reviews.length ? '<a href="#avaliacoes">Avaliações</a>' : ""}
        <a href="#unidades">Onde Fica</a>
      </nav>
      <a href="${escHtml(primaryContactUrl)}" ${primaryContactUrl.startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="btn btn-sm">
        ${iconSvg("whatsapp", 16)}
        <span>${escHtml(ctaHeaderLabel)}</span>
      </a>
    </div>
  </header>

  <main>
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <div class="trust-pill">
            <span>${escHtml(hook.badge || `${briefing.category} Verificada`)}</span>
          </div>
          <h1 class="hero-h1">${escHtml(hook.headline)}</h1>
          <p class="hero-sub">${escHtml(hook.subheadline)}</p>
          <div class="cta-group">
            <a href="${escHtml(hook.primaryCtaHref || primaryContactUrl)}"
               ${String(hook.primaryCtaHref || primaryContactUrl).startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""}
               class="btn btn-cta">
               ${iconSvg("whatsapp", 18)}
               <span>${escHtml(hook.primaryCtaLabel || "Agendar pelo WhatsApp")}</span>
            </a>
            <a href="${escHtml(hook.secondaryCtaHref || "#especialidades")}"
               ${String(hook.secondaryCtaHref || "").startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""}
               class="btn btn-outline">
               <span>${escHtml(hook.secondaryCtaLabel || "Conhecer especialidades")}</span>
            </a>
          </div>
          ${proofMetrics.length ? `
          <div class="metrics-row">
            ${proofMetrics.map((m) => `
            <div class="metric-card">
              <p class="metric-k">${escHtml(m.label)}</p>
              <p class="metric-v">${escHtml(m.value)}</p>
            </div>`).join("")}
          </div>` : ""}
        </div>

        <div class="hero-media">
          ${heroPhoto ? `
          <div class="hero-frame">
            <img src="${escHtml(heroPhoto.relUrl)}" alt="${escHtml(briefing.name)} — ambiente clínico odontológico" fetchpriority="high" decoding="sync" onclick="openLightbox('${escHtml(heroPhoto.relUrl)}', 'Consultório ${escHtml(briefing.name)}')" />
            <div class="hero-caption">${iconSvg("map", 16)}<span>${escHtml(briefing.address || briefing.name)}</span></div>
          </div>
          ${cleanGallery.filter((p) => p.relUrl !== heroPhoto.relUrl).slice(0, 2).length ? `
          <div class="mini-thumbs">
            ${cleanGallery.filter((p) => p.relUrl !== heroPhoto.relUrl).slice(0, 2).map((p) => `
            <div class="mini-thumb">
              <img src="${escHtml(p.relUrl)}" alt="${escHtml(p.alt)}" loading="lazy" decoding="async" onclick="openLightbox('${escHtml(p.relUrl)}', '${escHtml(briefing.name)}')" />
            </div>`).join("")}
          </div>` : ""}` : ""}
        </div>
      </div>
    </section>

    <section class="pillars-bar" aria-label="Diferenciais de atendimento">
      <div class="container pillars-grid">
        <div class="pillar-item"><span class="pillar-icon">${iconSvg("check", 18)}</span><span>Cada etapa explicada com calma antes de iniciar</span></div>
        <div class="pillar-item"><span class="pillar-icon">${iconSvg("check", 18)}</span><span>Agendamento direto no WhatsApp, sem formulários</span></div>
        <div class="pillar-item"><span class="pillar-icon">${iconSvg("check", 18)}</span><span>${amenities.length ? "Consultório com acessibilidade para cadeira de rodas" : `Atendimento organizado${locationContext ? ` ${locationContext}` : ""}`}</span></div>
      </div>
    </section>

    <section id="especialidades" class="band band-white">
      <div class="container">
        <span class="eyebrow">Atendimento Completo no Local</span>
        <h2 class="band-title">${escHtml(section.title || strategy.offeringsTitle)}</h2>
        <p class="band-sub">${escHtml(strategy.offeringsSubtitle || "")}</p>

        ${groups.length > 1 ? `
        <div class="filter-tabs" role="group" aria-label="Filtrar especialidades">
          <button type="button" class="filter-tab active" aria-pressed="true" data-group="all" onclick="filterSpecialties('all', this)">Todas (${items.length})</button>
          ${groups.map((g) => `<button type="button" class="filter-tab" aria-pressed="false" data-group="${escHtml(g)}" onclick="filterSpecialties('${escHtml(g)}', this)">${escHtml(g)}</button>`).join("")}
        </div>` : ""}

        <div class="spec-grid">
          ${items.map((item) => `
          <article class="spec-card" data-spec-group="${escHtml(item.group || "Geral")}">
            <div>
              <div class="spec-top">
                <div class="spec-ico">${iconSvg(pickSemanticDentalIcon(item.title), 20)}</div>
                <span class="spec-group">${escHtml(item.group || item.tag || "")}</span>
              </div>
              <h3>${escHtml(item.title)}</h3>
              <p>${escHtml(item.desc)}</p>
            </div>
            <a href="${escHtml(item.waPrefill || primaryContactUrl)}" ${String(item.waPrefill || primaryContactUrl).startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="spec-link">
              <span>Tirar dúvida no WhatsApp</span>
              ${iconSvg("arrow", 15)}
            </a>
          </article>`).join("")}
        </div>
      </div>
    </section>

    ${clinicalPhoto || sig.title ? `
    <section id="transformacoes" class="clinical-band">
      <div class="container clinical-grid">
        ${clinicalPhoto ? `
        <div class="clinical-frame">
          <img src="${escHtml(clinicalPhoto.relUrl)}" alt="${escHtml(briefing.name)} — Caso clínico Antes e Depois" loading="lazy" decoding="async" onclick="openLightbox('${escHtml(clinicalPhoto.relUrl)}', 'Caso clínico real ${escHtml(briefing.name)}')" />
          <p class="clinical-note">${escHtml(sig.visualCaption || "Registro clínico oficial publicado pela clínica")}</p>
        </div>` : ""}
        <div>
          <span class="clinical-eyebrow">${escHtml(sig.eyebrow || "Casos Clínicos & Transformações Reais")}</span>
          <h2 class="clinical-title">${escHtml(sig.title || "Resultados reais que devolvem confiança ao sorrir")}</h2>
          <p class="clinical-sub">${escHtml(sig.subtitle || "")}</p>
          ${Array.isArray(sig.highlights) && sig.highlights.length ? `
          <ul class="clinical-checks">
            ${sig.highlights.map((h) => `<li>${iconSvg("check", 18)}<span>${escHtml(h)}</span></li>`).join("")}
          </ul>` : ""}
          <div style="margin-top:1.75rem">
            <a href="${escHtml(sig.ctaHref || primaryContactUrl)}" ${String(sig.ctaHref || primaryContactUrl).startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="btn btn-cta" style="font-size:1.02rem;padding:1rem 1.75rem">
              ${iconSvg("whatsapp", 19)}
              <span>${escHtml(sig.ctaLabel || "Quero meu novo sorriso")}</span>
            </a>
          </div>
        </div>
      </div>
    </section>` : ""}

    ${team.length ? `
    <section id="equipe" class="band">
      <div class="container">
        <span class="eyebrow">Confiança de Verdade</span>
        <h2 class="band-title">Profissionais elogiados pelos pacientes</h2>
        <p class="band-sub">Nomes citados nas avaliações reais do Google Maps e no material oficial da clínica.</p>
        <div class="team-split">
          ${teamPhoto ? `
          <div class="team-photo-box">
            <img src="${escHtml(teamPhoto.relUrl)}" alt="Equipe e cuidados ${escHtml(briefing.name)}" loading="lazy" decoding="async" onclick="openLightbox('${escHtml(teamPhoto.relUrl)}', 'Equipe ${escHtml(briefing.name)}')" />
            <p class="team-photo-cap">Cuidado restaurador e atenção pós-atendimento no consultório.</p>
          </div>` : ""}
          <div class="team-cards">
            ${team.map((pro) => `
            <article class="team-card">
              <h3>${escHtml(pro.name)}</h3>
              ${pro.role ? `<p class="team-role">${escHtml(pro.role)}</p>` : ""}
              ${pro.quote ? `<p class="team-quote">“${escHtml(pro.quote)}”</p>` : ""}
              ${pro.source ? `<p class="team-source">${escHtml(pro.source)}</p>` : ""}
            </article>`).join("")}
          </div>
        </div>
      </div>
    </section>` : ""}

    ${cleanGallery.length > 1 ? `
    <section id="estrutura" class="band band-white">
      <div class="container">
        <span class="eyebrow">Estrutura & Acessibilidade</span>
        <h2 class="band-title">Consultório${locationContext ? ` ${locationContext}` : ""} preparado para receber você</h2>
        <p class="band-sub">Clique em qualquer imagem real do Google Maps para ampliar.</p>
        <div class="gallery-grid">
          ${cleanGallery.map((p) => `
          <div class="gallery-item">
            <img src="${escHtml(p.relUrl)}" alt="${escHtml(p.alt)}" loading="lazy" decoding="async" onclick="openLightbox('${escHtml(p.relUrl)}', '${escHtml(p.alt)}')" />
          </div>`).join("")}
        </div>
        ${amenities.length ? `
        <div class="amenities-row">
          ${amenities.map((a) => `<span class="amenity-pill">${iconSvg("check", 16)}<span>${escHtml(a)}</span></span>`).join("")}
        </div>` : ""}
      </div>
    </section>` : ""}

    ${reviews.length ? `
    <section id="avaliacoes" class="band">
      <div class="container">
        <span class="eyebrow">Prova Social Real</span>
        <h2 class="band-title">O que os pacientes dizem no Google</h2>
        <div class="reviews-layout">
          <div class="score-anchor">
            <p class="score-big">${escHtml(briefing.rating ? briefing.rating.toFixed(1).replace(".", ",") : "5,0")}</p>
            <p class="rev-stars" style="margin-top:0.35rem">★★★★★ Nota no Google</p>
            <p style="margin-top:0.5rem;font-size:0.9rem;color:var(--muted)">Baseado em ${escHtml(briefing.reviewsCount || reviews.length)} avaliações reais verificadas.</p>
          </div>
          <div class="reviews-grid">
            ${reviews.map((rev) => `
            <blockquote class="rev-card" style="margin:0">
              <div class="rev-stars">★★★★★ · ${escHtml(rev.stars || "5 estrelas")}</div>
              <p class="rev-text">“${escHtml(rev.text || rev)}”</p>
              ${rev.author ? `<footer class="rev-author">— ${escHtml(rev.author)}</footer>` : ""}
            </blockquote>`).join("")}
          </div>
        </div>
      </div>
    </section>` : ""}

    <section id="unidades" class="band band-white">
      <div class="container">
        <span class="eyebrow">Localização & Perguntas</span>
        <h2 class="band-title">Onde fica, horários e dúvidas rápidas</h2>
        <div class="loc-grid">
          ${locations.map((loc) => `
          <div class="loc-card">
            <h3 style="font-size:1.15rem">${escHtml(loc.label || briefing.name)}</h3>
            <p style="margin-top:0.45rem;color:var(--muted)">${escHtml(loc.address || briefing.address)}</p>
            ${loc.hours ? `<p style="margin-top:0.55rem;font-weight:700">${escHtml(loc.hours)}</p>` : ""}
            ${loc.note ? `<p style="margin-top:0.35rem;font-size:0.86rem;color:var(--muted)">${escHtml(loc.note)}</p>` : ""}
            <div style="margin-top:1.1rem;display:flex;flex-wrap:wrap;gap:0.65rem">
              ${briefing.mapsUrl ? `<a href="${escHtml(briefing.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline" style="padding:0.65rem 1.05rem;font-size:0.86rem">${iconSvg("map", 16)}<span>Abrir rota no Maps</span></a>` : ""}
              ${strategy.instagramUrl ? `<a href="${escHtml(strategy.instagramUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline" style="padding:0.65rem 1.05rem;font-size:0.86rem">${iconSvg("instagram", 16)}<span>${escHtml(briefing.social?.instagram || "Instagram")}</span></a>` : ""}
            </div>
          </div>`).join("")}
          <div class="loc-card">
            <h3 style="font-size:1.15rem">Atendimento sem formulário</h3>
            <p style="margin-top:0.45rem;color:var(--muted)">Escolha se prefere falar direto sobre consulta particular, ortodontia, criança ou implantes.</p>
            ${briefing.phone ? `<p style="margin-top:0.55rem;font-weight:700">Telefone / WhatsApp: ${escHtml(briefing.phone)}</p>` : ""}
            ${briefing.instagramProfile?.bio ? `<p style="margin-top:0.45rem;font-size:0.86rem;color:var(--muted)">${escHtml(briefing.instagramProfile.bio)}</p>` : ""}
            ${strategy.hasVerifiedWhatsApp ? `<div style="margin-top:1.1rem"><a href="${escHtml(strategy.whatsappUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-cta" style="padding:0.7rem 1.15rem;font-size:0.88rem">${iconSvg("whatsapp", 16)}<span>Chamar agora no WhatsApp</span></a></div>` : ""}
          </div>
        </div>

        ${faq.length ? `
        <div class="faq-list">
          ${faq.map((f) => `
          <details class="faq-item">
            <summary>${escHtml(f.q)}</summary>
            <p>${escHtml(f.a)}</p>
          </details>`).join("")}
        </div>` : ""}
      </div>
    </section>

    <section class="final-cta">
      <div class="container">
        <h2>Pronto para cuidar do seu sorriso${locationContext ? ` ${locationContext}` : ""}?</h2>
        <p>Sem formulários longos: clique abaixo para conversar diretamente pelo WhatsApp e escolher seu horário.</p>
        <div style="margin-top:1.4rem;display:flex;justify-content:center;flex-wrap:wrap;gap:0.85rem">
          <a href="${escHtml(primaryContactUrl)}" ${primaryContactUrl.startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="btn btn-cta">${iconSvg("whatsapp", 18)}<span>Quero agendar minha avaliação</span></a>
          ${briefing.mapsUrl ? `<a href="${escHtml(briefing.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline">${iconSvg("map", 18)}<span>Traçar rota</span></a>` : ""}
        </div>
      </div>
    </section>
  </main>

  <footer class="footer">
    <div class="container footer-inner">
      <div>
        <p style="font-size:1.08rem;font-weight:800;color:#FFFFFF">${escHtml(briefing.name)}</p>
        <p style="font-size:0.875rem;color:#CBD5E1;margin-top:0.25rem">${escHtml(briefing.address || briefing.category)}</p>
        ${briefing.phone ? `<p style="font-size:0.875rem;color:#CBD5E1">Contato: ${escHtml(briefing.phone)}</p>` : ""}
        <p style="font-size:0.78rem;color:#94A3B8;margin-top:0.45rem">© ${new Date().getFullYear()} ${escHtml(briefing.name)} · Dados verificados no Google Maps</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:0.75rem">
        ${briefing.mapsUrl ? `<a href="${escHtml(briefing.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline" style="background:transparent;color:#FFFFFF;border-color:#475569">Google Maps</a>` : ""}
        ${strategy.instagramUrl ? `<a href="${escHtml(strategy.instagramUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline" style="background:transparent;color:#FFFFFF;border-color:#475569">Instagram</a>` : ""}
        ${strategy.hasVerifiedWhatsApp ? `<a href="${escHtml(strategy.whatsappUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-cta">WhatsApp</a>` : ""}
      </div>
    </div>
  </footer>

  <a href="${escHtml(primaryContactUrl)}" ${primaryContactUrl.startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="mobile-fab">
    ${iconSvg("whatsapp", 16)}
    <span>Agendar agora</span>
  </a>

  ${lightboxMarkupAndScript()}
  <script>
    function filterSpecialties(group, btn) {
      var tabs = document.querySelectorAll('.filter-tab');
      for (var i = 0; i < tabs.length; i++) {
        tabs[i].classList.remove('active');
        tabs[i].setAttribute('aria-pressed', 'false');
      }
      if (btn) {
        btn.classList.add('active');
        btn.setAttribute('aria-pressed', 'true');
      }
      var cards = document.querySelectorAll('.spec-card');
      for (var j = 0; j < cards.length; j++) {
        var g = cards[j].getAttribute('data-spec-group') || '';
        cards[j].classList.toggle('hidden', group !== 'all' && g !== group);
      }
    }
  </script>
</body>
</html>`;
}

/* ============================================================================
 * 2. ARQUITETURA MECÂNICA AUTOMOTIVA — Carbon Asphalt + Diagnóstico Interativo
 * ============================================================================ */
export function renderAutomotiveWorkshopHtml({ briefing, strategy, assetFiles = [], customTheme = {} }) {
  const palette = strategy.designTokens?.palette || {};
  const typo = strategy.designTokens?.typography || {};

  const primary = safeColor(customTheme.primary || palette.primary, "#111827");
  const onPrimary = getReadableInk(primary);
  const cta = safeColor(customTheme.cta || palette.cta, "#C2410C");
  const onCta = getReadableInk(cta);
  const bg = safeColor(customTheme.background || palette.background, "#F4F4F5");
  const headingFont = sanitizeText(customTheme.headingFont || typo.headingFont || "Space Grotesk", 60);
  const bodyFont = sanitizeText(customTheme.bodyFont || typo.bodyFont || "DM Sans", 60);

  const hook = strategy.eightSecondHook || {};
  const section = strategy.sections?.[0] || { title: strategy.offeringsTitle, items: [] };
  const items = section.items || [];
  const sig = strategy.nicheSignatureSection || {};
  const reviews = strategy.socialProof || [];
  const locations = strategy.locations || [];
  const faq = strategy.faq || [];
  const proofMetrics = hook.proofMetrics || [];

  const primaryContactUrl = strategy.whatsappUrl || strategy.instagramUrl || briefing.mapsUrl || "#unidades";
  const heroPhoto = assetFiles[0] || null;
  const waNumber = briefing.whatsapp || "";

  const schemaTag = buildJsonLdScript({ briefing, strategy, schemaSubtype: getSubtypeSchema("mecanica_automotiva", briefing) });
  const headHtml = buildHeadAssets({
    title: `${briefing.name} — ${briefing.category}`,
    description: sanitizeText(hook.subheadline || briefing.category, 160),
    primary,
    onPrimary,
    initialChar: (briefing.name || "M").slice(0, 1).toUpperCase(),
    headingFont,
    bodyFont,
    schemaScriptTag: schemaTag
  });

  const ctaInkOnLight = getSafeSurfaceAccent("#FFFFFF", cta, "#9A3412", "#111827");
  const fallbackProtocolSteps = [
    { step: "01", title: "Você conta o sintoma", desc: "Selecione o sintoma ou envie foto/áudio pelo WhatsApp." },
    { step: "02", title: "Avaliação transparente", desc: "Explicamos exatamente o serviço antes de iniciar." },
    { step: "03", title: "Entrega com segurança", desc: "Revisão acompanhada de perto e sem surpresas na retirada." }
  ];
  const protocolSteps = Array.isArray(sig.protocolSteps) && sig.protocolSteps.length ? sig.protocolSteps : fallbackProtocolSteps;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
${headHtml}
  <style>
    :root {
      --primary: ${primary};
      --on-primary: ${onPrimary};
      --cta: ${cta};
      --on-cta: ${onCta};
      --cta-ink: ${ctaInkOnLight};
      --bg: ${bg};
      --surface: #FFFFFF;
      --dark-panel: #111827;
      --dark-card: #1F2937;
      --text: #111827;
      --muted: #3F3F46;
      --border: #D4D4D8;
      --stars: #B45309;
      --font-h: '${headingFont}', system-ui, -apple-system, sans-serif;
      --font-b: '${bodyFont}', system-ui, -apple-system, sans-serif;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html { scroll-behavior: smooth; overflow-x: clip; }
    body { margin: 0; background: var(--bg); color: var(--text); font-family: var(--font-b); line-height: 1.58; overflow-x: clip; }
    h1, h2, h3, p { margin: 0; }
    h1, h2, h3 { font-family: var(--font-h); letter-spacing: -0.025em; }
    a { color: inherit; text-decoration: none; }
    img { display: block; max-width: 100%; }
    .container { max-width: 78rem; margin: 0 auto; padding: 0 1.25rem; }

    .header {
      position: sticky; top: 0; z-index: 40;
      background: #0F172A; color: #FFFFFF; border-bottom: 2px solid var(--cta);
    }
    .header-inner { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.85rem 0; }
    .brand { display: flex; align-items: center; gap: 0.75rem; min-width: 0; }
    .brand-mark { width: 2.5rem; height: 2.5rem; border-radius: 0.55rem; background: var(--cta); color: var(--on-cta); display: grid; place-items: center; flex-shrink: 0; }
    .brand-name { font-size: 1.02rem; font-weight: 800; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .brand-sub { font-size: 0.75rem; color: #CBD5E1; }
    .nav { display: none; gap: 1.35rem; font-size: 0.86rem; font-weight: 700; color: #E2E8F0; }
    .nav a:hover { color: #FFFFFF; }

    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
      font-weight: 700; border-radius: 0.65rem; transition: transform .16s ease; cursor: pointer; border: 1px solid transparent;
    }
    .btn:hover { transform: translateY(-2px); }
    .btn-cta { background: var(--cta); color: var(--on-cta); padding: 0.95rem 1.55rem; }
    .btn-ghost-dark { background: #1E293B; color: #FFFFFF; border-color: #475569; padding: 0.95rem 1.35rem; }
    .btn-ghost-light { background: #FFFFFF; color: #111827; border-color: var(--border); padding: 0.85rem 1.25rem; }
    .btn-sm { padding: 0.55rem 1.05rem; font-size: 0.84rem; background: var(--cta); color: var(--on-cta); }

    /* Hero escuro estilo painel automotivo */
    .hero { background: linear-gradient(135deg, #090D16 0%, #111827 55%, #1E293B 100%); color: #FFFFFF; padding: 3rem 0 4rem; }
    .hero-grid { display: grid; gap: 2.25rem; align-items: center; }
    .badge-mech {
      display: inline-flex; align-items: center; gap: 0.45rem; font-size: 0.8rem; font-weight: 700;
      padding: 0.4rem 0.9rem; border-radius: 0.45rem; background: rgba(194, 65, 12, 0.25);
      border: 1px solid rgba(251, 146, 60, 0.45); color: #FDE68A;
    }
    .hero-h1 { margin-top: 1rem; font-size: clamp(2.05rem, 4.3vw, 3.45rem); font-weight: 800; line-height: 1.07; color: #FFFFFF; }
    .hero-sub { margin-top: 1rem; font-size: 1.04rem; color: #E2E8F0; max-width: 38rem; }
    .cta-group { margin-top: 1.65rem; display: flex; flex-wrap: wrap; gap: 0.85rem; }
    .metrics-row { margin-top: 1.8rem; display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.75rem; }
    .metric-dark { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.14); border-radius: 0.75rem; padding: 0.85rem 1rem; }
    .metric-dark-k { font-size: 0.73rem; color: #CBD5E1; font-weight: 600; }
    .metric-dark-v { margin-top: 0.2rem; font-size: 0.96rem; color: #FFFFFF; font-weight: 800; }

    .hero-board {
      background: #1E293B; border: 1px solid #334155; border-radius: 1rem; padding: 1.5rem;
      box-shadow: 0 24px 50px -20px rgba(0, 0, 0, 0.65);
    }
    .hero-board img { width: 100%; border-radius: 0.65rem; aspect-ratio: 4 / 3; object-fit: cover; cursor: zoom-in; }

    .band { padding: 4rem 0; }
    .band-surface { background: #FFFFFF; border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); }
    .eyebrow { font-size: 0.78rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--cta-ink); }
    .band-title { margin-top: 0.35rem; font-size: clamp(1.6rem, 3vw, 2.25rem); font-weight: 800; }
    .band-sub { margin-top: 0.45rem; color: var(--muted); max-width: 44rem; }

    /* Seção interativa: Pré-diagnóstico por sintoma */
    .triage-box { margin-top: 1.75rem; background: var(--bg); border: 1px solid var(--border); border-radius: 1rem; padding: 1.5rem; }
    .symptom-chips { display: flex; flex-wrap: wrap; gap: 0.6rem; }
    .symptom-chip {
      background: #FFFFFF; color: #111827; border: 1px solid #A1A1AA; border-radius: 0.6rem;
      padding: 0.62rem 1rem; font-size: 0.88rem; font-weight: 700; cursor: pointer; font-family: var(--font-b);
    }
    .symptom-chip.active { background: var(--cta); color: var(--on-cta); border-color: var(--cta); }
    .triage-bar { margin-top: 1.25rem; display: flex; flex-wrap: wrap; gap: 0.85rem; align-items: center; }
    .car-input {
      flex: 1 1 240px; padding: 0.85rem 1rem; border-radius: 0.65rem; border: 1px solid #A1A1AA;
      background: #FFFFFF; color: #111827; font-size: 0.92rem; font-family: var(--font-b);
    }

    .steps-grid { margin-top: 2rem; display: grid; gap: 1rem; }
    .step-card { background: #FFFFFF; border: 1px solid var(--border); border-left: 4px solid var(--cta); border-radius: 0.85rem; padding: 1.35rem; }
    .step-num { font-family: var(--font-h); font-size: 1.5rem; font-weight: 800; color: var(--cta-ink); }

    .services-grid { margin-top: 1.75rem; display: grid; gap: 1rem; }
    .srv-card { background: #FFFFFF; border: 1px solid var(--border); border-radius: 0.9rem; padding: 1.4rem; display: flex; flex-direction: column; justify-content: space-between; gap: 0.9rem; }
    .srv-link { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.85rem; font-weight: 700; color: var(--cta-ink); }

    .reviews-grid { margin-top: 1.75rem; display: grid; gap: 1rem; }
    .rev-card { background: #FFFFFF; border: 1px solid var(--border); border-radius: 0.95rem; padding: 1.35rem; }
    .rev-stars { color: var(--stars); font-size: 0.9rem; font-weight: 800; }
    .loc-grid { margin-top: 1.75rem; display: grid; gap: 1rem; }
    .loc-card { background: #FFFFFF; border: 1px solid var(--border); border-radius: 0.95rem; padding: 1.4rem; }
    .faq-list { margin-top: 1.5rem; display: grid; gap: 0.75rem; max-width: 54rem; }
    .faq-item { background: #FFFFFF; border: 1px solid var(--border); border-radius: 0.8rem; padding: 1rem 1.25rem; }
    .faq-item summary { font-weight: 700; cursor: pointer; }
    .faq-item p { margin-top: 0.55rem; color: var(--muted); font-size: 0.92rem; }

    .footer { background: #090D16; color: #CBD5E1; padding: 2.75rem 0 5.5rem; border-top: 2px solid var(--cta); }
    .footer-inner { display: flex; flex-direction: column; gap: 1.5rem; justify-content: space-between; }
    .mobile-fab {
      position: fixed; bottom: 1rem; right: 1rem; z-index: 50; display: inline-flex; align-items: center; gap: 0.45rem;
      padding: 0.85rem 1.25rem; border-radius: 0.75rem; font-weight: 800; font-size: 0.86rem;
      background: var(--cta); color: var(--on-cta); box-shadow: 0 18px 32px -12px rgba(0,0,0,0.5);
    }
    .lightbox { display: none; position: fixed; inset: 0; z-index: 60; background: rgba(2,6,23,0.92); align-items: center; justify-content: center; padding: 1.25rem; }
    .lightbox.open { display: flex; }
    .lightbox img { max-height: 88vh; max-width: 92vw; border-radius: 1rem; object-fit: contain; }
    .lightbox-close { position: fixed; top: 1rem; right: 1rem; background: #FFFFFF; color: #0F172A; border: 0; border-radius: 999px; width: 2.5rem; height: 2.5rem; font-weight: 800; cursor: pointer; }

    @media (min-width: 768px) {
      .nav { display: flex; }
      .hero { padding: 4rem 0 4.75rem; }
      .hero-grid { grid-template-columns: 1.15fr 0.85fr; gap: 2.75rem; }
      .steps-grid { grid-template-columns: repeat(3, 1fr); }
      .services-grid { grid-template-columns: repeat(2, 1fr); }
      .reviews-grid { grid-template-columns: repeat(2, 1fr); }
      .loc-grid { grid-template-columns: repeat(2, 1fr); }
      .footer { padding-bottom: 2.75rem; }
      .footer-inner { flex-direction: row; align-items: center; }
      .mobile-fab { display: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition: none !important; }
    }
  </style>
</head>
<body>
  <header class="header">
    <div class="container header-inner">
      <div class="brand">
        <div class="brand-mark">${iconSvg("wrench", 20)}</div>
        <div style="min-width:0">
          <p class="brand-name">${escHtml(briefing.name)}</p>
          <p class="brand-sub">${escHtml(briefing.category)}</p>
        </div>
      </div>
      <nav class="nav" aria-label="Navegação principal">
        <a href="#triagem">Pré-Diagnóstico</a>
        <a href="#destaques">Serviços</a>
        <a href="#avaliacoes">Avaliações</a>
        <a href="#unidades">Onde Fica</a>
      </nav>
      <a href="${escHtml(primaryContactUrl)}" ${primaryContactUrl.startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="btn btn-sm">
        ${iconSvg("whatsapp", 16)}<span>Orçamento WhatsApp</span>
      </a>
    </div>
  </header>

  <main>
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <div class="badge-mech">${escHtml(hook.badge || briefing.category)}</div>
          <h1 class="hero-h1">${escHtml(hook.headline)}</h1>
          <p class="hero-sub">${escHtml(hook.subheadline)}</p>
          <div class="cta-group">
            <a href="${escHtml(hook.primaryCtaHref || primaryContactUrl)}" ${String(hook.primaryCtaHref || primaryContactUrl).startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="btn btn-cta">
              ${iconSvg("whatsapp", 18)}<span>${escHtml(hook.primaryCtaLabel || "Chamar no WhatsApp agora")}</span>
            </a>
            <a href="#triagem" class="btn btn-ghost-dark">Selecionar sintoma do carro</a>
          </div>
          ${proofMetrics.length ? `
          <div class="metrics-row">
            ${proofMetrics.map((m) => `
            <div class="metric-dark">
              <p class="metric-dark-k">${escHtml(m.label)}</p>
              <p class="metric-dark-v">${escHtml(m.value)}</p>
            </div>`).join("")}
          </div>` : ""}
        </div>

        <div class="hero-board">
          ${heroPhoto ? `
          <img src="${escHtml(heroPhoto.relUrl)}" alt="${escHtml(briefing.name)} — estrutura da oficina" fetchpriority="high" decoding="sync" onclick="openLightbox('${escHtml(heroPhoto.relUrl)}', '${escHtml(briefing.name)}')" />
          ` : `
          <p style="font-size:0.78rem;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#FDE68A">Atendimento sem enrolação</p>
          <h2 style="margin-top:0.55rem;font-size:1.35rem;color:#FFFFFF">${escHtml(strategy.brandAngle || briefing.name)}</h2>
          <p style="margin-top:0.55rem;color:#CBD5E1;font-size:0.92rem">${escHtml(briefing.address || "Atendimento verificado no Google Maps.")}</p>
          <ul style="margin:1rem 0 0;padding:0;list-style:none;display:grid;gap:0.5rem;font-size:0.88rem;color:#E2E8F0">
            <li>✓ Orçamento transparente antes da execução</li>
            <li>✓ Contato direto no WhatsApp sem formulários</li>
            <li>✓ Rota direta pelo Google Maps</li>
          </ul>`}
        </div>
      </div>
    </section>

    <section id="triagem" class="band band-surface">
      <div class="container">
        <span class="eyebrow">${escHtml(sig.eyebrow || "Pré-Diagnóstico Interativo")}</span>
        <h2 class="band-title">${escHtml(sig.title || "Escolha o sintoma do veículo e envie pronto")}</h2>
        <p class="band-sub">${escHtml(sig.subtitle || "")}</p>
        <div class="triage-box">
          <div class="symptom-chips" id="symptom-chips">
            ${(sig.symptoms || ["Barulho ao frear", "Revisão periódica", "Falha no motor"]).map((s, idx) => `
            <button type="button" class="symptom-chip${idx === 0 ? " active" : ""}" data-symptom="${escHtml(s)}" onclick="selectSymptom(this)">${escHtml(s)}</button>`).join("")}
          </div>
          <div class="triage-bar">
            <input id="car-model-input" type="text" aria-label="Modelo e ano do veículo (opcional)" placeholder="Opcional: modelo/ano do carro (ex: Onix 2020)" class="car-input" oninput="updateWaSymptom()" />
            <a id="wa-symptom-btn" href="${escHtml(sig.ctaHref || primaryContactUrl)}" ${String(sig.ctaHref || primaryContactUrl).startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="btn btn-cta">
              ${iconSvg("whatsapp", 18)}<span>${escHtml(sig.ctaLabel || "Enviar sintoma no WhatsApp")}</span>
            </a>
          </div>
        </div>
      </div>
    </section>

    <section id="protocolo" class="band">
      <div class="container">
        <span class="eyebrow">Transparência na Oficina</span>
        <h2 class="band-title">Como funciona do primeiro contato à entrega</h2>
        <div class="steps-grid">
          ${protocolSteps.map((st) => `
          <article class="step-card">
            <p class="step-num">${escHtml(st.step)}</p>
            <h3 style="margin-top:0.35rem;font-size:1.12rem">${escHtml(st.title)}</h3>
            <p style="margin-top:0.35rem;color:var(--muted);font-size:0.92rem">${escHtml(st.desc)}</p>
          </article>`).join("")}
        </div>
      </div>
    </section>

    <section id="destaques" class="band band-surface">
      <div class="container">
        <span class="eyebrow">Especialidades Automotivas</span>
        <h2 class="band-title">${escHtml(section.title || strategy.offeringsTitle)}</h2>
        <p class="band-sub">${escHtml(strategy.offeringsSubtitle || "")}</p>
        <div class="services-grid">
          ${items.map((item) => `
          <article class="srv-card">
            <div>
              <p style="font-size:0.74rem;font-weight:800;color:var(--cta-ink);text-transform:uppercase">${escHtml(item.tag || "Oficina")}</p>
              <h3 style="margin-top:0.35rem;font-size:1.14rem">${escHtml(item.title)}</h3>
              <p style="margin-top:0.4rem;color:var(--muted);font-size:0.92rem">${escHtml(item.desc)}</p>
            </div>
            <a href="${escHtml(item.waPrefill || primaryContactUrl)}" ${String(item.waPrefill || primaryContactUrl).startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="srv-link">
              <span>Consultar no WhatsApp</span>${iconSvg("arrow", 15)}
            </a>
          </article>`).join("")}
        </div>
      </div>
    </section>

    ${assetFiles.length > 1 ? `
    <section id="fotos" class="band">
      <div class="container">
        <span class="eyebrow">Estrutura Real</span>
        <h2 class="band-title">Fotos da oficina e atendimento</h2>
        <div style="margin-top:1.75rem;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:1rem">
          ${assetFiles.slice(0, 4).map((p) => `
          <div style="border-radius:0.9rem;overflow:hidden;aspect-ratio:4/3;border:1px solid var(--border);background:#FFFFFF">
            <img src="${escHtml(p.relUrl)}" alt="${escHtml(p.alt)}" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover;cursor:zoom-in" onclick="openLightbox('${escHtml(p.relUrl)}', '${escHtml(p.alt)}')" />
          </div>`).join("")}
        </div>
      </div>
    </section>` : ""}

    ${reviews.length ? `
    <section id="avaliacoes" class="band">
      <div class="container">
        <span class="eyebrow">Avaliações Reais</span>
        <h2 class="band-title">Quem já revisou o carro aqui recomenda</h2>
        <div class="reviews-grid">
          ${reviews.map((rev) => `
          <blockquote class="rev-card" style="margin:0">
            <div class="rev-stars">★★★★★ · ${escHtml(rev.stars || "5 estrelas")}</div>
            <p style="margin-top:0.55rem;font-size:0.94rem">“${escHtml(rev.text || rev)}”</p>
            ${rev.author ? `<footer style="margin-top:0.65rem;font-size:0.8rem;font-weight:700;color:var(--muted)">— ${escHtml(rev.author)}</footer>` : ""}
          </blockquote>`).join("")}
        </div>
      </div>
    </section>` : ""}

    <section id="unidades" class="band band-surface">
      <div class="container">
        <span class="eyebrow">Endereço & Dúvidas</span>
        <h2 class="band-title">Onde fica & Perguntas frequentes</h2>
        <div class="loc-grid">
          ${locations.map((loc) => `
          <div class="loc-card">
            <h3>${escHtml(loc.label || briefing.name)}</h3>
            <p style="margin-top:0.4rem;color:var(--muted)">${escHtml(loc.address || briefing.address)}</p>
            ${loc.hours ? `<p style="margin-top:0.5rem;font-weight:700">${escHtml(loc.hours)}</p>` : ""}
          </div>`).join("")}
          <div class="loc-card">
            <h3>Orçamento pelo WhatsApp</h3>
            <p style="margin-top:0.4rem;color:var(--muted)">Clique e converse direto com a equipe sem preencher cadastro.</p>
            ${briefing.phone ? `<p style="margin-top:0.5rem;font-weight:700">${escHtml(briefing.phone)}</p>` : ""}
            <div style="margin-top:1rem;display:flex;flex-wrap:wrap;gap:0.65rem">
              ${strategy.hasVerifiedWhatsApp ? `<a href="${escHtml(strategy.whatsappUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-cta" style="padding:0.7rem 1.15rem;font-size:0.88rem">Chamar no WhatsApp</a>` : ""}
              ${briefing.mapsUrl ? `<a href="${escHtml(briefing.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost-light" style="padding:0.7rem 1.05rem;font-size:0.88rem">Google Maps</a>` : ""}
            </div>
          </div>
        </div>
        ${faq.length ? `
        <div class="faq-list">
          ${faq.map((f) => `<details class="faq-item"><summary>${escHtml(f.q)}</summary><p>${escHtml(f.a)}</p></details>`).join("")}
        </div>` : ""}
      </div>
    </section>
  </main>

  <footer class="footer">
    <div class="container footer-inner">
      <div>
        <p style="font-size:1.05rem;font-weight:800;color:#FFFFFF">${escHtml(briefing.name)}</p>
        <p style="font-size:0.875rem;color:#CBD5E1;margin-top:0.25rem">${escHtml(briefing.address || briefing.category)}</p>
        ${briefing.phone ? `<p style="font-size:0.875rem;color:#CBD5E1">Contato: ${escHtml(briefing.phone)}</p>` : ""}
        <p style="font-size:0.78rem;color:#94A3B8;margin-top:0.4rem">© ${new Date().getFullYear()} ${escHtml(briefing.name)}</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:0.75rem">
        ${briefing.mapsUrl ? `<a href="${escHtml(briefing.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost-dark">Google Maps</a>` : ""}
        ${strategy.hasVerifiedWhatsApp ? `<a href="${escHtml(strategy.whatsappUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-cta">WhatsApp</a>` : ""}
      </div>
    </div>
  </footer>

  <a href="${escHtml(primaryContactUrl)}" ${primaryContactUrl.startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="mobile-fab">
    ${iconSvg("whatsapp", 16)}<span>WhatsApp</span>
  </a>

  ${lightboxMarkupAndScript()}
  <script>
    var WA_NUM = '${escHtml(waNumber)}';
    var BIZ_NAME = '${escHtml(briefing.name)}';
    var activeSymptom = (document.querySelector('.symptom-chip.active') || {}).getAttribute ? document.querySelector('.symptom-chip.active').getAttribute('data-symptom') : '';
    function selectSymptom(btn) {
      var list = document.querySelectorAll('.symptom-chip');
      for (var i = 0; i < list.length; i++) list[i].classList.remove('active');
      btn.classList.add('active');
      activeSymptom = btn.getAttribute('data-symptom') || '';
      updateWaSymptom();
    }
    function updateWaSymptom() {
      var btn = document.getElementById('wa-symptom-btn');
      var model = (document.getElementById('car-model-input') || {}).value || '';
      if (!btn || !WA_NUM) return;
      var msg = 'Olá! Vi o site da ' + BIZ_NAME + '. Meu carro está com: ' + activeSymptom + (model.trim() ? ' (Veículo: ' + model.trim() + ')' : '') + '.';
      btn.href = 'https://wa.me/' + WA_NUM + '?text=' + encodeURIComponent(msg);
    }
    updateWaSymptom();
  </script>
</body>
</html>`;
}

/* ============================================================================
 * 3. ARQUITETURA GASTRONOMIA, PRAIA & BAR — Produto em 1º Plano + Guia da Orla
 * ============================================================================ */
export function renderGastronomyCoastalHtml({ briefing, strategy, assetFiles = [], customTheme = {} }) {
  const palette = strategy.designTokens?.palette || {};
  const typo = strategy.designTokens?.typography || {};

  const primary = safeColor(customTheme.primary || palette.primary, "#063724");
  const onPrimary = getReadableInk(primary);
  const cta = safeColor(customTheme.cta || palette.cta, "#047857");
  const onCta = getReadableInk(cta);
  const bg = safeColor(customTheme.background || palette.background, "#FAF8F2");
  const headingFont = sanitizeText(customTheme.headingFont || typo.headingFont || "Outfit", 60);
  const bodyFont = sanitizeText(customTheme.bodyFont || typo.bodyFont || "Work Sans", 60);

  const hook = strategy.eightSecondHook || {};
  const section = strategy.sections?.[0] || { title: strategy.offeringsTitle, items: [] };
  const items = section.items || [];
  const groups = [...new Set(items.map((i) => i.group).filter(Boolean))];
  const sig = strategy.nicheSignatureSection || {};
  const reviews = strategy.socialProof || [];
  const locations = strategy.locations || [];
  const faq = strategy.faq || [];
  const proofMetrics = hook.proofMetrics || [];

  const primaryContactUrl = strategy.whatsappUrl || strategy.instagramUrl || briefing.mapsUrl || "#unidades";
  const secondaryHeaderLabel = strategy.hasVerifiedWhatsApp
    ? "Pedir no WhatsApp"
    : (briefing.social?.instagram ? `Instagram ${briefing.social.instagram}` : "Onde Fica");
  const { heroPhoto, clinicalPhoto, cleanGallery } = resolveAssets(assetFiles, strategy);

  const schemaTag = buildJsonLdScript({ briefing, strategy, schemaSubtype: getSubtypeSchema("gastronomia_praia_bar", briefing) });
  const headHtml = buildHeadAssets({
    title: `${briefing.name} — ${briefing.category}`,
    description: sanitizeText(hook.subheadline || briefing.category, 160),
    primary,
    onPrimary,
    initialChar: (briefing.name || "N").slice(0, 1).toUpperCase(),
    headingFont,
    bodyFont,
    schemaScriptTag: schemaTag
  });

  const deepBannerBg = isDarkHex(primary) ? primary : "#063724";
  const primaryInkOnLight = getSafeSurfaceAccent("#FFFFFF", primary, "#063724", "#0F172A");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
${headHtml}
  <style>
    :root {
      --primary: ${primary};
      --on-primary: ${onPrimary};
      --primary-ink: ${primaryInkOnLight};
      --deep: ${deepBannerBg};
      --cta: ${cta};
      --on-cta: ${onCta};
      --bg: ${bg};
      --surface: #FFFFFF;
      --surface-warm: #F3EFE4;
      --text: #11241C;
      --muted: #3A4D43;
      --border: #E5DFD0;
      --stars: #B45309;
      --font-h: '${headingFont}', system-ui, -apple-system, sans-serif;
      --font-b: '${bodyFont}', system-ui, -apple-system, sans-serif;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html { scroll-behavior: smooth; overflow-x: clip; }
    body { margin: 0; background: var(--bg); color: var(--text); font-family: var(--font-b); line-height: 1.6; overflow-x: clip; }
    h1, h2, h3, p { margin: 0; }
    h1, h2, h3 { font-family: var(--font-h); letter-spacing: -0.02em; }
    a { color: inherit; text-decoration: none; }
    img { display: block; max-width: 100%; }
    .container { max-width: 78rem; margin: 0 auto; padding: 0 1.25rem; }

    .header {
      position: sticky; top: 0; z-index: 40;
      background: rgba(250, 248, 242, 0.94); backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }
    .header-inner { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.85rem 0; }
    .brand { display: flex; align-items: center; gap: 0.75rem; min-width: 0; }
    .brand-mark { width: 2.55rem; height: 2.55rem; border-radius: 999px; background: var(--primary); color: var(--on-primary); display: grid; place-items: center; flex-shrink: 0; }
    .brand-name { font-size: 1.04rem; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .brand-sub { font-size: 0.76rem; color: var(--muted); }
    .nav { display: none; gap: 1.35rem; font-size: 0.87rem; font-weight: 600; color: var(--muted); }
    .nav a:hover { color: var(--text); }

    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
      font-weight: 700; border-radius: 999px; transition: transform .18s ease; cursor: pointer; border: 1px solid transparent;
    }
    .btn:hover { transform: translateY(-2px); }
    .btn-cta { background: var(--cta); color: var(--on-cta); padding: 0.95rem 1.6rem; box-shadow: 0 14px 26px -12px rgba(0, 0, 0, 0.28); }
    .btn-outline { background: var(--surface); color: var(--text); border-color: var(--border); padding: 0.95rem 1.35rem; }
    .btn-sm { padding: 0.55rem 1.1rem; font-size: 0.84rem; background: var(--cta); color: var(--on-cta); }

    .hero { padding: 2.25rem 0 4rem; }
    .hero-grid { display: grid; gap: 2.25rem; align-items: center; }
    .rating-pill {
      display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.82rem; font-weight: 700;
      padding: 0.42rem 1rem; border-radius: 999px; background: var(--surface); border: 1px solid var(--border); color: var(--primary-ink);
    }
    .hero-h1 { margin-top: 1.1rem; font-size: clamp(2.05rem, 4.3vw, 3.55rem); font-weight: 800; line-height: 1.07; }
    .hero-sub { margin-top: 1rem; font-size: 1.06rem; color: var(--muted); max-width: 37rem; }
    .cta-group { margin-top: 1.65rem; display: flex; flex-wrap: wrap; gap: 0.85rem; }
    .metrics-row { margin-top: 1.85rem; display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 0.75rem; }
    .metric-card { background: var(--surface); border: 1px solid var(--border); border-radius: 1rem; padding: 0.85rem 1rem; }
    .metric-k { font-size: 0.73rem; font-weight: 600; color: var(--muted); }
    .metric-v { margin-top: 0.2rem; font-size: 0.96rem; font-weight: 800; color: var(--text); }

    .hero-showcase { position: relative; }
    .hero-dish-card {
      background: #FFFFFF; border: 1px solid var(--border); border-radius: 1.45rem; overflow: hidden;
      box-shadow: 0 28px 54px -22px rgba(6, 55, 36, 0.28);
    }
    .hero-dish-card img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; cursor: zoom-in; }
    .dish-caption { padding: 0.9rem 1.15rem; display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; font-size: 0.84rem; font-weight: 700; color: var(--muted); }

    .band { padding: 4rem 0; }
    .band-white { background: #FFFFFF; border-top: 1px solid var(--border); }
    .eyebrow { display: inline-block; font-size: 0.78rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--primary-ink); }
    .band-title { margin-top: 0.35rem; font-size: clamp(1.6rem, 3vw, 2.3rem); font-weight: 800; }
    .band-sub { margin-top: 0.45rem; color: var(--muted); max-width: 44rem; }

    .menu-tabs { margin-top: 1.5rem; display: flex; flex-wrap: wrap; gap: 0.5rem; }
    .menu-tab {
      background: var(--bg); color: var(--text); border: 1px solid var(--border); border-radius: 999px;
      padding: 0.48rem 1rem; font-size: 0.84rem; font-weight: 700; cursor: pointer; font-family: var(--font-b);
    }
    .menu-tab.active, .menu-tab:hover { background: var(--primary); color: var(--on-primary); border-color: var(--primary); }

    .menu-grid { margin-top: 1.75rem; display: grid; gap: 1rem; }
    .menu-card {
      background: var(--bg); border: 1px solid var(--border); border-radius: 1.15rem; padding: 1.4rem;
      display: flex; flex-direction: column; justify-content: space-between; gap: 0.65rem;
    }
    .menu-card.hidden { display: none; }
    .menu-tag { display: inline-block; align-self: flex-start; font-size: 0.73rem; font-weight: 800; padding: 0.24rem 0.68rem; border-radius: 999px; background: var(--primary); color: var(--on-primary); }

    /* Seção editorial escura: Do Coco ao Copo / Alma da Casa */
    .story-band { background: var(--deep); color: #FFFFFF; padding: 4.5rem 0; }
    .story-grid { display: grid; gap: 2.25rem; align-items: center; }
    .story-img { border-radius: 1.25rem; overflow: hidden; border: 1px solid rgba(255,255,255,0.18); box-shadow: 0 26px 50px -20px rgba(0,0,0,0.5); }
    .story-img img { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; cursor: zoom-in; }
    .story-checks { margin: 1.3rem 0 0; padding: 0; list-style: none; display: grid; gap: 0.65rem; }
    .story-checks li { display: flex; align-items: center; gap: 0.6rem; font-weight: 600; color: #FFFFFF; }
    .tips-grid { margin-top: 2rem; display: grid; gap: 1rem; }
    .tip-card { background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.16); border-radius: 1rem; padding: 1.25rem; }

    .gallery-grid { margin-top: 1.75rem; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 1rem; }
    .gallery-item { border-radius: 1.1rem; overflow: hidden; aspect-ratio: 4 / 3; border: 1px solid var(--border); background: #FFFFFF; }
    .gallery-item img { width: 100%; height: 100%; object-fit: cover; cursor: zoom-in; }

    .reviews-layout { margin-top: 1.85rem; display: grid; gap: 1.5rem; align-items: start; }
    .score-anchor { background: var(--bg); border: 1px solid var(--border); border-radius: 1.25rem; padding: 1.75rem; }
    .score-big { font-family: var(--font-h); font-size: 3.4rem; font-weight: 800; line-height: 1; }
    .rev-stars { color: var(--stars); font-size: 0.92rem; font-weight: 800; }
    .reviews-grid { display: grid; gap: 1rem; }
    .rev-card { background: #FFFFFF; border: 1px solid var(--border); border-radius: 1.1rem; padding: 1.35rem; }

    .loc-grid { margin-top: 1.75rem; display: grid; gap: 1rem; }
    .loc-card { background: var(--bg); border: 1px solid var(--border); border-radius: 1.15rem; padding: 1.5rem; }
    .faq-list { margin-top: 1.5rem; display: grid; gap: 0.75rem; max-width: 54rem; }
    .faq-item { background: #FFFFFF; border: 1px solid var(--border); border-radius: 0.95rem; padding: 1rem 1.25rem; }
    .faq-item summary { font-weight: 700; cursor: pointer; }
    .faq-item p { margin-top: 0.55rem; color: var(--muted); font-size: 0.92rem; }

    .footer { background: #071A12; color: #D1FAE5; padding: 2.75rem 0 5.5rem; border-top: 1px solid #064E3B; }
    .footer-inner { display: flex; flex-direction: column; gap: 1.5rem; justify-content: space-between; }
    .mobile-fab {
      position: fixed; bottom: 1rem; right: 1rem; z-index: 50; display: inline-flex; align-items: center; gap: 0.45rem;
      padding: 0.85rem 1.25rem; border-radius: 999px; font-weight: 800; font-size: 0.86rem;
      background: var(--cta); color: var(--on-cta); box-shadow: 0 18px 32px -12px rgba(0,0,0,0.45);
    }
    .lightbox { display: none; position: fixed; inset: 0; z-index: 60; background: rgba(2,6,23,0.92); align-items: center; justify-content: center; padding: 1.25rem; }
    .lightbox.open { display: flex; }
    .lightbox img { max-height: 88vh; max-width: 92vw; border-radius: 1rem; object-fit: contain; }
    .lightbox-close { position: fixed; top: 1rem; right: 1rem; background: #FFFFFF; color: #0F172A; border: 0; border-radius: 999px; width: 2.5rem; height: 2.5rem; font-weight: 800; cursor: pointer; }

    @media (min-width: 768px) {
      .nav { display: flex; }
      .hero { padding: 3.5rem 0 4.5rem; }
      .hero-grid { grid-template-columns: 1.08fr 0.92fr; gap: 2.75rem; }
      .menu-grid { grid-template-columns: repeat(2, 1fr); }
      .story-grid { grid-template-columns: 1fr 1fr; gap: 3rem; }
      .tips-grid { grid-template-columns: repeat(3, 1fr); }
      .reviews-layout { grid-template-columns: 280px 1fr; gap: 2rem; }
      .reviews-grid { grid-template-columns: repeat(2, 1fr); }
      .loc-grid { grid-template-columns: repeat(2, 1fr); }
      .footer { padding-bottom: 2.75rem; }
      .footer-inner { flex-direction: row; align-items: center; }
      .mobile-fab { display: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition: none !important; }
    }
  </style>
</head>
<body>
  <header class="header">
    <div class="container header-inner">
      <div class="brand">
        <div class="brand-mark">${iconSvg("cup", 20)}</div>
        <div style="min-width:0">
          <p class="brand-name">${escHtml(briefing.name)}</p>
          <p class="brand-sub">${escHtml(briefing.category)}</p>
        </div>
      </div>
      <nav class="nav" aria-label="Navegação principal">
        <a href="#destaques">Sabores & Destaques</a>
        ${sig.title ? `<a href="#${escHtml(sig.id || "preparo")}">A Experiência</a>` : ""}
        ${reviews.length ? '<a href="#avaliacoes">Avaliações</a>' : ""}
        <a href="#unidades">Horários & Local</a>
      </nav>
      <a href="${escHtml(primaryContactUrl)}" ${primaryContactUrl.startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="btn btn-sm">
        ${escHtml(secondaryHeaderLabel)}
      </a>
    </div>
  </header>

  <main>
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <div class="rating-pill">${escHtml(hook.badge || briefing.category)}</div>
          <h1 class="hero-h1">${escHtml(hook.headline)}</h1>
          <p class="hero-sub">${escHtml(hook.subheadline)}</p>
          <div class="cta-group">
            <a href="${escHtml(hook.primaryCtaHref || "#destaques")}" class="btn btn-cta">${escHtml(hook.primaryCtaLabel || "Explorar destaques")}</a>
            <a href="${escHtml(hook.secondaryCtaHref || primaryContactUrl)}" ${String(hook.secondaryCtaHref || primaryContactUrl).startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="btn btn-outline">${escHtml(hook.secondaryCtaLabel || "Como chegar")}</a>
          </div>
          ${proofMetrics.length ? `
          <div class="metrics-row">
            ${proofMetrics.map((m) => `
            <div class="metric-card">
              <p class="metric-k">${escHtml(m.label)}</p>
              <p class="metric-v">${escHtml(m.value)}</p>
            </div>`).join("")}
          </div>` : ""}
        </div>

        <div class="hero-showcase">
          ${heroPhoto ? `
          <div class="hero-dish-card">
            <img src="${escHtml(heroPhoto.relUrl)}" alt="${escHtml(briefing.name)} — produto servido fresco" fetchpriority="high" decoding="sync" onclick="openLightbox('${escHtml(heroPhoto.relUrl)}', '${escHtml(briefing.name)}')" />
            <div class="dish-caption">
              <span>${escHtml(briefing.address || briefing.name)}</span>
              <span>Ampliar foto</span>
            </div>
          </div>` : `
          <div class="loc-card" style="background:#FFFFFF">
            <span class="menu-tag">${escHtml(briefing.category)}</span>
            <h2 style="margin-top:0.85rem;font-size:1.35rem">${escHtml(strategy.brandAngle || briefing.name)}</h2>
            <p style="margin-top:0.55rem;color:var(--muted)">${escHtml(briefing.address || "Confira horários e avaliações abaixo.")}</p>
            ${briefing.hours ? `<p style="margin-top:0.75rem;font-weight:700">${escHtml(briefing.hours)}</p>` : ""}
          </div>`}
        </div>
      </div>
    </section>

    <section id="destaques" class="band band-white">
      <div class="container">
        <span class="eyebrow">Cardápio & Recomendações</span>
        <h2 class="band-title">${escHtml(section.title || strategy.offeringsTitle)}</h2>
        <p class="band-sub">${escHtml(strategy.offeringsSubtitle || "")}</p>
        ${groups.length > 1 ? `
        <div class="menu-tabs" role="group" aria-label="Filtrar itens">
          <button type="button" class="menu-tab active" aria-pressed="true" onclick="filterMenu('all', this)">Todos (${items.length})</button>
          ${groups.map((g) => `<button type="button" class="menu-tab" aria-pressed="false" onclick="filterMenu('${escHtml(g)}', this)">${escHtml(g)}</button>`).join("")}
        </div>` : ""}
        <div class="menu-grid">
          ${items.map((item) => `
          <article class="menu-card" data-menu-group="${escHtml(item.group || "Casa")}">
            ${item.tag ? `<span class="menu-tag">${escHtml(item.tag)}</span>` : ""}
            <div>
              <h3 style="font-size:1.18rem;margin-top:0.4rem">${escHtml(item.title)}</h3>
              <p style="margin-top:0.4rem;color:var(--muted);font-size:0.93rem">${escHtml(item.desc)}</p>
            </div>
          </article>`).join("")}
        </div>
      </div>
    </section>

    ${sig.title ? `
    <section id="${escHtml(sig.id || "preparo")}" class="story-band">
      <div class="container">
        <div class="story-grid">
          ${clinicalPhoto ? `
          <div class="story-img">
            <img src="${escHtml(clinicalPhoto.relUrl)}" alt="${escHtml(briefing.name)} — preparo e movimento no local" loading="lazy" decoding="async" onclick="openLightbox('${escHtml(clinicalPhoto.relUrl)}', '${escHtml(briefing.name)}')" />
          </div>` : ""}
          <div>
            <span style="display:inline-block;font-size:0.78rem;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#A7F3D0">${escHtml(sig.eyebrow || "Experiência Real")}</span>
            <h2 style="margin-top:0.55rem;font-size:clamp(1.65rem,3vw,2.35rem);color:#FFFFFF;line-height:1.14">${escHtml(sig.title)}</h2>
            <p style="margin-top:0.85rem;color:#E2E8F0;font-size:1rem">${escHtml(sig.subtitle || "")}</p>
            ${Array.isArray(sig.highlights) && sig.highlights.length ? `
            <ul class="story-checks">
              ${sig.highlights.map((h) => `<li>${iconSvg("check", 18)}<span>${escHtml(h)}</span></li>`).join("")}
            </ul>` : ""}
            <div style="margin-top:1.5rem">
              <a href="${escHtml(sig.ctaHref || primaryContactUrl)}" ${String(sig.ctaHref || primaryContactUrl).startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="btn btn-cta">${escHtml(sig.ctaLabel || "Ver mais")}</a>
            </div>
          </div>
        </div>
        ${Array.isArray(sig.practicalTips) && sig.practicalTips.length ? `
        <div class="tips-grid">
          ${sig.practicalTips.map((tp) => `
          <div class="tip-card">
            <h3 style="font-size:1.05rem;color:#FFFFFF">${escHtml(tp.title)}</h3>
            <p style="margin-top:0.4rem;color:#E2E8F0;font-size:0.89rem">${escHtml(tp.desc)}</p>
          </div>`).join("")}
        </div>` : ""}
      </div>
    </section>` : ""}

    ${cleanGallery.length > 1 ? `
    <section id="fotos" class="band">
      <div class="container">
        <span class="eyebrow">Registro Real</span>
        <h2 class="band-title">Fotos reais do local</h2>
        <div class="gallery-grid">
          ${cleanGallery.map((p) => `
          <div class="gallery-item">
            <img src="${escHtml(p.relUrl)}" alt="${escHtml(p.alt)}" loading="lazy" decoding="async" onclick="openLightbox('${escHtml(p.relUrl)}', '${escHtml(p.alt)}')" />
          </div>`).join("")}
        </div>
      </div>
    </section>` : ""}

    ${reviews.length ? `
    <section id="avaliacoes" class="band band-white">
      <div class="container">
        <span class="eyebrow">Opinião de Quem Visitou</span>
        <h2 class="band-title">Avaliações verificadas no Google Maps</h2>
        <div class="reviews-layout">
          <div class="score-anchor">
            <p class="score-big">${escHtml(briefing.rating ? briefing.rating.toFixed(1).replace(".", ",") : "4,7")}</p>
            <p class="rev-stars" style="margin-top:0.35rem">★★★★★ Nota no Google</p>
            <p style="margin-top:0.5rem;font-size:0.9rem;color:var(--muted)">${escHtml((briefing.reviewsCount || reviews.length).toLocaleString("pt-BR"))} avaliações registradas.</p>
          </div>
          <div class="reviews-grid">
            ${reviews.map((rev) => `
            <blockquote class="rev-card" style="margin:0">
              <div class="rev-stars">★★★★★ · ${escHtml(rev.stars || "5 estrelas")}</div>
              <p style="margin-top:0.55rem;font-size:0.93rem">“${escHtml(rev.text || rev)}”</p>
              ${rev.author ? `<footer style="margin-top:0.7rem;font-size:0.8rem;font-weight:700;color:var(--muted)">— ${escHtml(rev.author)}</footer>` : ""}
            </blockquote>`).join("")}
          </div>
        </div>
      </div>
    </section>` : ""}

    <section id="unidades" class="band">
      <div class="container">
        <span class="eyebrow">Como Chegar</span>
        <h2 class="band-title">Endereço, horários e perguntas frequentes</h2>
        <div class="loc-grid">
          ${locations.map((loc) => `
          <div class="loc-card" style="background:#FFFFFF">
            <h3>${escHtml(loc.label || briefing.name)}</h3>
            <p style="margin-top:0.45rem;color:var(--muted)">${escHtml(loc.address || briefing.address)}</p>
            ${loc.hours ? `<p style="margin-top:0.5rem;font-weight:700">${escHtml(loc.hours)}</p>` : ""}
            ${loc.note ? `<p style="margin-top:0.35rem;font-size:0.86rem;color:var(--muted)">${escHtml(loc.note)}</p>` : ""}
            <div style="margin-top:1.1rem;display:flex;flex-wrap:wrap;gap:0.65rem">
              ${briefing.mapsUrl ? `<a href="${escHtml(briefing.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-cta" style="padding:0.7rem 1.15rem;font-size:0.88rem">${iconSvg("map", 16)}<span>Traçar rota no Maps</span></a>` : ""}
              ${strategy.instagramUrl ? `<a href="${escHtml(strategy.instagramUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline" style="padding:0.7rem 1.05rem;font-size:0.88rem">${iconSvg("instagram", 16)}<span>${escHtml(briefing.social?.instagram || "Instagram")}</span></a>` : ""}
            </div>
          </div>`).join("")}
          ${briefing.weeklyHours?.length ? `
          <div class="loc-card" style="background:#FFFFFF">
            <h3>Horários da semana</h3>
            <ul style="margin:0.6rem 0 0;padding:0;list-style:none;font-size:0.9rem;display:grid;gap:0.32rem;color:var(--muted)">
              ${briefing.weeklyHours.map((h) => `<li>${escHtml(h)}</li>`).join("")}
            </ul>
          </div>` : ""}
        </div>

        ${faq.length ? `
        <div class="faq-list">
          ${faq.map((f) => `<details class="faq-item"><summary>${escHtml(f.q)}</summary><p>${escHtml(f.a)}</p></details>`).join("")}
        </div>` : ""}
      </div>
    </section>
  </main>

  <footer class="footer">
    <div class="container footer-inner">
      <div>
        <p style="font-size:1.05rem;font-weight:800;color:#FFFFFF">${escHtml(briefing.name)}</p>
        <p style="font-size:0.875rem;color:#D1FAE5;margin-top:0.25rem">${escHtml(briefing.address || briefing.category)}</p>
        <p style="font-size:0.78rem;color:#A7F3D0;margin-top:0.4rem">© ${new Date().getFullYear()} ${escHtml(briefing.name)}</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:0.75rem">
        ${briefing.mapsUrl ? `<a href="${escHtml(briefing.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline" style="background:transparent;color:#FFFFFF;border-color:#065F46">Google Maps</a>` : ""}
        ${strategy.instagramUrl ? `<a href="${escHtml(strategy.instagramUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline" style="background:transparent;color:#FFFFFF;border-color:#065F46">Instagram</a>` : ""}
        ${strategy.hasVerifiedWhatsApp ? `<a href="${escHtml(strategy.whatsappUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-cta">WhatsApp</a>` : ""}
      </div>
    </div>
  </footer>

  <a href="${escHtml(primaryContactUrl)}" ${primaryContactUrl.startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="mobile-fab">${escHtml(secondaryHeaderLabel)}</a>

  ${lightboxMarkupAndScript()}
  <script>
    function filterMenu(group, btn) {
      var tabs = document.querySelectorAll('.menu-tab');
      for (var i = 0; i < tabs.length; i++) {
        tabs[i].classList.remove('active');
        tabs[i].setAttribute('aria-pressed', 'false');
      }
      if (btn) {
        btn.classList.add('active');
        btn.setAttribute('aria-pressed', 'true');
      }
      var cards = document.querySelectorAll('.menu-card');
      for (var j = 0; j < cards.length; j++) {
        var g = cards[j].getAttribute('data-menu-group') || '';
        cards[j].classList.toggle('hidden', group !== 'all' && g !== group);
      }
    }
  </script>
</body>
</html>`;
}

/* ============================================================================
 * 4. ARQUITETURA SERVIÇOS LOCAIS GERAL — Light Editorial + Seleção de Necessidade
 * ============================================================================ */
export function renderLocalServiceHtml({ briefing, strategy, assetFiles = [], customTheme = {} }) {
  const palette = strategy.designTokens?.palette || {};
  const typo = strategy.designTokens?.typography || {};

  const primary = safeColor(customTheme.primary || palette.primary, "#1E293B");
  const onPrimary = getReadableInk(primary);
  const cta = safeColor(customTheme.cta || palette.cta, "#047857");
  const onCta = getReadableInk(cta);
  const bg = safeColor(customTheme.background || palette.background, "#F8FAFC");
  const headingFont = sanitizeText(customTheme.headingFont || typo.headingFont || "Plus Jakarta Sans", 60);
  const bodyFont = sanitizeText(customTheme.bodyFont || typo.bodyFont || "Inter", 60);

  const hook = strategy.eightSecondHook || {};
  const section = strategy.sections?.[0] || { title: strategy.offeringsTitle, items: [] };
  const items = section.items || [];
  const sig = strategy.nicheSignatureSection || {};
  const reviews = strategy.socialProof || [];
  const locations = strategy.locations || [];
  const faq = strategy.faq || [];
  const proofMetrics = hook.proofMetrics || [];

  const primaryContactUrl = strategy.whatsappUrl || strategy.instagramUrl || briefing.mapsUrl || "#unidades";
  const heroPhoto = assetFiles[0] || null;
  const waNumber = briefing.whatsapp || "";

  const schemaTag = buildJsonLdScript({ briefing, strategy, schemaSubtype: "LocalBusiness" });
  const headHtml = buildHeadAssets({
    title: `${briefing.name} — ${briefing.category}`,
    description: sanitizeText(hook.subheadline || briefing.category, 160),
    primary,
    onPrimary,
    initialChar: (briefing.name || "S").slice(0, 1).toUpperCase(),
    headingFont,
    bodyFont,
    schemaScriptTag: schemaTag
  });

  const primaryInkOnLight = getSafeSurfaceAccent("#FFFFFF", primary, "#1E293B", "#0F172A");
  const ctaInkOnLight = getSafeSurfaceAccent("#FFFFFF", cta, "#047857", "#0F172A");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
${headHtml}
  <style>
    :root {
      --primary: ${primary}; --on-primary: ${onPrimary}; --primary-ink: ${primaryInkOnLight};
      --cta: ${cta}; --on-cta: ${onCta}; --cta-ink: ${ctaInkOnLight}; --bg: ${bg}; --surface: #FFFFFF;
      --text: #0F172A; --muted: #334155; --border: #E2E8F0; --stars: #B45309;
      --font-h: '${headingFont}', system-ui, sans-serif; --font-b: '${bodyFont}', system-ui, sans-serif;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html { scroll-behavior: smooth; overflow-x: clip; }
    body { margin: 0; background: var(--bg); color: var(--text); font-family: var(--font-b); line-height: 1.6; overflow-x: clip; }
    h1, h2, h3, p { margin: 0; }
    h1, h2, h3 { font-family: var(--font-h); letter-spacing: -0.02em; }
    a { color: inherit; text-decoration: none; }
    img { display: block; max-width: 100%; }
    .container { max-width: 78rem; margin: 0 auto; padding: 0 1.25rem; }
    .header { position: sticky; top: 0; z-index: 40; background: rgba(255,255,255,0.94); backdrop-filter: blur(12px); border-bottom: 1px solid var(--border); }
    .header-inner { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.85rem 0; }
    .brand { display: flex; align-items: center; gap: 0.75rem; min-width: 0; }
    .brand-mark { width: 2.5rem; height: 2.5rem; border-radius: 0.8rem; background: var(--primary); color: var(--on-primary); display: grid; place-items: center; font-weight: 800; flex-shrink: 0; }
    .nav { display: none; gap: 1.35rem; font-size: 0.87rem; font-weight: 600; color: var(--muted); }
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; font-weight: 700; border-radius: 0.85rem; cursor: pointer; border: 1px solid transparent; transition: transform .16s ease; }
    .btn:hover { transform: translateY(-2px); }
    .btn-cta { background: var(--cta); color: var(--on-cta); padding: 0.92rem 1.5rem; }
    .btn-outline { background: #FFFFFF; color: var(--text); border-color: #CBD5E1; padding: 0.92rem 1.35rem; }
    .btn-sm { padding: 0.55rem 1.05rem; font-size: 0.84rem; border-radius: 999px; background: var(--cta); color: var(--on-cta); }
    .hero { padding: 2.5rem 0 4rem; background: #FFFFFF; }
    .hero-grid { display: grid; gap: 2.25rem; align-items: center; }
    .badge-loc { display: inline-flex; font-size: 0.82rem; font-weight: 700; padding: 0.4rem 0.95rem; border-radius: 999px; background: var(--bg); border: 1px solid var(--border); color: var(--primary-ink); }
    .hero-h1 { margin-top: 1.05rem; font-size: clamp(2rem, 4.2vw, 3.35rem); font-weight: 800; line-height: 1.08; }
    .hero-sub { margin-top: 1rem; font-size: 1.05rem; color: var(--muted); max-width: 37rem; }
    .cta-group { margin-top: 1.6rem; display: flex; flex-wrap: wrap; gap: 0.85rem; }
    .metrics-row { margin-top: 1.8rem; display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 0.75rem; }
    .metric-card { background: #F8FAFC; border: 1px solid var(--border); border-radius: 1rem; padding: 0.85rem 1rem; color: #0F172A; }
    .band { padding: 4rem 0; border-top: 1px solid var(--border); }
    .band-white { background: #FFFFFF; }
    .eyebrow { font-size: 0.78rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--primary-ink); }
    .band-title { margin-top: 0.35rem; font-size: clamp(1.6rem, 3vw, 2.25rem); font-weight: 800; }
    .band-sub { margin-top: 0.45rem; color: var(--muted); max-width: 44rem; }
    .srv-grid { margin-top: 1.75rem; display: grid; gap: 1rem; }
    .srv-card { background: #FFFFFF; border: 1px solid var(--border); border-radius: 1.15rem; padding: 1.4rem; display: flex; flex-direction: column; justify-content: space-between; gap: 0.85rem; }
    .chip-row { margin-top: 1.35rem; display: flex; flex-wrap: wrap; gap: 0.55rem; }
    .need-chip { background: #FFFFFF; color: var(--text); border: 1px solid #CBD5E1; border-radius: 999px; padding: 0.52rem 1rem; font-size: 0.86rem; font-weight: 700; cursor: pointer; }
    .need-chip.active { background: var(--primary); color: var(--on-primary); border-color: var(--primary); }
    .rev-card { background: #FFFFFF; border: 1px solid var(--border); border-radius: 1.1rem; padding: 1.35rem; }
    .rev-stars { color: var(--stars); font-size: 0.9rem; font-weight: 800; }
    .reviews-grid, .loc-grid { margin-top: 1.75rem; display: grid; gap: 1rem; }
    .loc-card { background: var(--bg); border: 1px solid var(--border); border-radius: 1.1rem; padding: 1.4rem; }
    .faq-list { margin-top: 1.5rem; display: grid; gap: 0.75rem; max-width: 54rem; }
    .faq-item { background: #FFFFFF; border: 1px solid var(--border); border-radius: 0.9rem; padding: 1rem 1.2rem; }
    .faq-item summary { font-weight: 700; cursor: pointer; }
    .faq-item p { margin-top: 0.55rem; color: var(--muted); font-size: 0.9rem; }
    .footer { background: #020617; color: #CBD5E1; padding: 2.5rem 0 5.5rem; }
    .footer-inner { display: flex; flex-direction: column; gap: 1.5rem; justify-content: space-between; }
    .mobile-fab { position: fixed; bottom: 1rem; right: 1rem; z-index: 50; display: inline-flex; align-items: center; gap: 0.45rem; padding: 0.85rem 1.25rem; border-radius: 999px; font-weight: 800; font-size: 0.86rem; background: var(--cta); color: var(--on-cta); }
    .lightbox { display: none; position: fixed; inset: 0; z-index: 60; background: rgba(2,6,23,0.92); align-items: center; justify-content: center; padding: 1.25rem; }
    .lightbox.open { display: flex; }
    .lightbox img { max-height: 88vh; max-width: 92vw; border-radius: 1rem; object-fit: contain; }
    .lightbox-close { position: fixed; top: 1rem; right: 1rem; background: #FFFFFF; color: #0F172A; border: 0; border-radius: 999px; width: 2.5rem; height: 2.5rem; font-weight: 800; cursor: pointer; }
    @media (min-width: 768px) {
      .nav { display: flex; }
      .hero { padding: 3.5rem 0 4.5rem; }
      .hero-grid { grid-template-columns: 1.12fr 0.88fr; gap: 2.75rem; }
      .srv-grid, .reviews-grid, .loc-grid { grid-template-columns: repeat(2, 1fr); }
      .footer { padding-bottom: 2.5rem; }
      .footer-inner { flex-direction: row; align-items: center; }
      .mobile-fab { display: none; }
    }
  </style>
</head>
<body>
  <header class="header">
    <div class="container header-inner">
      <div class="brand">
        <div class="brand-mark">${escHtml((briefing.name || "E").slice(0, 2).toUpperCase())}</div>
        <div style="min-width:0">
          <p style="font-size:1rem;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escHtml(briefing.name)}</p>
          <p style="font-size:0.75rem;color:var(--muted)">${escHtml(briefing.category)}</p>
        </div>
      </div>
      <nav class="nav" aria-label="Navegação principal">
        <a href="#destaques">Serviços</a>
        <a href="#processo">Atendimento</a>
        ${reviews.length ? '<a href="#avaliacoes">Avaliações</a>' : ""}
        <a href="#unidades">Onde Fica</a>
      </nav>
      <a href="${escHtml(primaryContactUrl)}" ${primaryContactUrl.startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="btn btn-sm">Contato Direto</a>
    </div>
  </header>

  <main>
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <span class="badge-loc">${escHtml(hook.badge || briefing.category)}</span>
          <h1 class="hero-h1">${escHtml(hook.headline)}</h1>
          <p class="hero-sub">${escHtml(hook.subheadline)}</p>
          <div class="cta-group">
            <a href="${escHtml(hook.primaryCtaHref || primaryContactUrl)}" ${String(hook.primaryCtaHref || primaryContactUrl).startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="btn btn-cta">${escHtml(hook.primaryCtaLabel || "Chamar agora")}</a>
            <a href="#destaques" class="btn btn-outline">Ver serviços</a>
          </div>
          ${proofMetrics.length ? `
          <div class="metrics-row">
            ${proofMetrics.map((m) => `<div class="metric-card"><p style="font-size:0.74rem;font-weight:600;color:var(--muted)">${escHtml(m.label)}</p><p style="margin-top:0.2rem;font-size:0.96rem;font-weight:800">${escHtml(m.value)}</p></div>`).join("")}
          </div>` : ""}
        </div>
        <div>
          ${heroPhoto ? `
          <div style="border-radius:1.25rem;overflow:hidden;border:1px solid var(--border)">
            <img src="${escHtml(heroPhoto.relUrl)}" alt="${escHtml(briefing.name)}" fetchpriority="high" decoding="sync" style="width:100%;aspect-ratio:4/3;object-fit:cover;cursor:zoom-in" onclick="openLightbox('${escHtml(heroPhoto.relUrl)}', '${escHtml(briefing.name)}')" />
          </div>` : `
          <div class="loc-card">
            <h2 style="font-size:1.3rem">${escHtml(strategy.brandAngle || briefing.name)}</h2>
            <p style="margin-top:0.5rem;color:var(--muted)">${escHtml(briefing.address || "Atendimento verificado no Google Maps.")}</p>
            ${briefing.hours ? `<p style="margin-top:0.65rem;font-weight:700">${escHtml(briefing.hours)}</p>` : ""}
          </div>`}
        </div>
      </div>
    </section>

    <section id="destaques" class="band">
      <div class="container">
        <span class="eyebrow">O que realizamos</span>
        <h2 class="band-title">${escHtml(section.title || strategy.offeringsTitle)}</h2>
        <p class="band-sub">${escHtml(strategy.offeringsSubtitle || "")}</p>
        <div class="srv-grid">
          ${items.map((item) => `
          <article class="srv-card">
            <div>
              <p style="font-size:0.74rem;font-weight:800;color:var(--primary-ink);text-transform:uppercase">${escHtml(item.tag || "Serviço")}</p>
              <h3 style="margin-top:0.35rem;font-size:1.15rem">${escHtml(item.title)}</h3>
              <p style="margin-top:0.4rem;color:var(--muted);font-size:0.92rem">${escHtml(item.desc)}</p>
            </div>
            <a href="${escHtml(item.waPrefill || primaryContactUrl)}" ${String(item.waPrefill || primaryContactUrl).startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} style="font-size:0.85rem;font-weight:700;color:var(--cta-ink)">Tirar dúvida direta →</a>
          </article>`).join("")}
        </div>
      </div>
    </section>

    <section id="processo" class="band band-white">
      <div class="container">
        <span class="eyebrow">${escHtml(sig.eyebrow || "Sem formulários")}</span>
        <h2 class="band-title">${escHtml(sig.title || "Escolha o assunto e fale direto")}</h2>
        <p class="band-sub">${escHtml(sig.subtitle || "")}</p>
        ${items.length ? `
        <div class="chip-row">
          ${items.map((it, i) => `<button type="button" class="need-chip${i === 0 ? " active" : ""}" data-need="${escHtml(it.title)}" onclick="pickNeed(this)">${escHtml(it.title)}</button>`).join("")}
        </div>` : ""}
        <div style="margin-top:1.35rem">
          <a id="wa-need-btn" href="${escHtml(primaryContactUrl)}" ${primaryContactUrl.startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="btn btn-cta">${escHtml(sig.ctaLabel || "Chamar no WhatsApp agora")}</a>
        </div>
      </div>
    </section>

    ${assetFiles.length > 1 ? `
    <section id="fotos" class="band">
      <div class="container">
        <span class="eyebrow">Estrutura</span>
        <h2 class="band-title">Fotos do local</h2>
        <div style="margin-top:1.5rem;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:1rem">
          ${assetFiles.slice(0, 4).map((p) => `<div style="border-radius:1rem;overflow:hidden;aspect-ratio:4/3;border:1px solid var(--border)"><img src="${escHtml(p.relUrl)}" alt="${escHtml(p.alt)}" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover;cursor:zoom-in" onclick="openLightbox('${escHtml(p.relUrl)}', '${escHtml(p.alt)}')" /></div>`).join("")}
        </div>
      </div>
    </section>` : ""}

    ${reviews.length ? `
    <section id="avaliacoes" class="band band-white">
      <div class="container">
        <span class="eyebrow">Prova Social</span>
        <h2 class="band-title">Avaliações reais no Google Maps</h2>
        <div class="reviews-grid">
          ${reviews.map((rev) => `
          <blockquote class="rev-card" style="margin:0">
            <div class="rev-stars">★★★★★ · ${escHtml(rev.stars || "5 estrelas")}</div>
            <p style="margin-top:0.55rem;font-size:0.93rem">“${escHtml(rev.text || rev)}”</p>
            ${rev.author ? `<footer style="margin-top:0.65rem;font-size:0.8rem;font-weight:700;color:var(--muted)">— ${escHtml(rev.author)}</footer>` : ""}
          </blockquote>`).join("")}
        </div>
      </div>
    </section>` : ""}

    <section id="unidades" class="band">
      <div class="container">
        <span class="eyebrow">Localização & Perguntas</span>
        <h2 class="band-title">Onde fica & Dúvidas comuns</h2>
        <div class="loc-grid">
          ${locations.map((loc) => `<div class="loc-card" style="background:#FFFFFF"><h3>${escHtml(loc.label || briefing.name)}</h3><p style="margin-top:0.4rem;color:var(--muted)">${escHtml(loc.address || briefing.address)}</p>${loc.hours ? `<p style="margin-top:0.5rem;font-weight:700">${escHtml(loc.hours)}</p>` : ""}</div>`).join("")}
          <div class="loc-card" style="background:#FFFFFF">
            <h3>Canal Oficial</h3>
            <p style="margin-top:0.4rem;color:var(--muted)">Acesse o mapa ou fale diretamente sem cadastros.</p>
            ${briefing.phone ? `<p style="margin-top:0.5rem;font-weight:700">${escHtml(briefing.phone)}</p>` : ""}
            <div style="margin-top:1rem;display:flex;flex-wrap:wrap;gap:0.65rem">
              ${briefing.mapsUrl ? `<a href="${escHtml(briefing.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline" style="padding:0.65rem 1rem;font-size:0.86rem">Google Maps</a>` : ""}
              ${strategy.hasVerifiedWhatsApp ? `<a href="${escHtml(strategy.whatsappUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-cta" style="padding:0.65rem 1.1rem;font-size:0.86rem">WhatsApp</a>` : ""}
            </div>
          </div>
        </div>
        ${faq.length ? `<div class="faq-list">${faq.map((f) => `<details class="faq-item"><summary>${escHtml(f.q)}</summary><p>${escHtml(f.a)}</p></details>`).join("")}</div>` : ""}
      </div>
    </section>
  </main>

  <footer class="footer">
    <div class="container footer-inner">
      <div>
        <p style="font-size:1.05rem;font-weight:800;color:#FFFFFF">${escHtml(briefing.name)}</p>
        <p style="font-size:0.875rem;color:#CBD5E1;margin-top:0.25rem">${escHtml(briefing.address || briefing.category)}</p>
        <p style="font-size:0.78rem;color:#94A3B8;margin-top:0.4rem">© ${new Date().getFullYear()} ${escHtml(briefing.name)}</p>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:0.75rem">
        ${briefing.mapsUrl ? `<a href="${escHtml(briefing.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline" style="background:transparent;color:#FFFFFF;border-color:#475569">Google Maps</a>` : ""}
        ${strategy.hasVerifiedWhatsApp ? `<a href="${escHtml(strategy.whatsappUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-cta">WhatsApp</a>` : ""}
      </div>
    </div>
  </footer>
  <a href="${escHtml(primaryContactUrl)}" ${primaryContactUrl.startsWith("http") ? 'target="_blank" rel="noopener noreferrer"' : ""} class="mobile-fab">Contato Direto</a>
  ${lightboxMarkupAndScript()}
  <script>
    var WA_NUM_SVC = '${escHtml(waNumber)}';
    var BIZ_SVC = '${escHtml(briefing.name)}';
    function pickNeed(btn) {
      var list = document.querySelectorAll('.need-chip');
      for (var i = 0; i < list.length; i++) list[i].classList.remove('active');
      btn.classList.add('active');
      var link = document.getElementById('wa-need-btn');
      if (link && WA_NUM_SVC) {
        var msg = 'Olá! Vi o site da ' + BIZ_SVC + ' e gostaria de saber mais sobre: ' + (btn.getAttribute('data-need') || '');
        link.href = 'https://wa.me/' + WA_NUM_SVC + '?text=' + encodeURIComponent(msg);
      }
    }
  </script>
</body>
</html>`;
}

export function renderNicheShowcaseHtml({ briefing, strategy, assetFiles = [], customTheme = {} }) {
  const niche = strategy.nicheProfile || "servicos_locais";
  if (niche === "odontologia_saude") {
    return renderDentalClinicHtml({ briefing, strategy, assetFiles, customTheme });
  }
  if (niche === "mecanica_automotiva") {
    return renderAutomotiveWorkshopHtml({ briefing, strategy, assetFiles, customTheme });
  }
  if (niche === "gastronomia_praia_bar") {
    return renderGastronomyCoastalHtml({ briefing, strategy, assetFiles, customTheme });
  }
  return renderLocalServiceHtml({ briefing, strategy, assetFiles, customTheme });
}
