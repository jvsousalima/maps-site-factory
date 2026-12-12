import fs from "node:fs";
import path from "node:path";
import { TOOLBOX_DIR } from "./config.mjs";

const DATA_DIR = path.join(TOOLBOX_DIR, "skills", "ui-ux-pro-max", "src", "ui-ux-pro-max", "data");

function stripAccents(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasWholeToken(haystack, token) {
  if (!haystack || !token) return false;
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(token)}(?:$|[^a-z0-9])`, "i");
  return re.test(haystack);
}

function parseCsvLine(line) {
  const cols = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cols.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  cols.push(cur);
  return cols;
}

export function readCsvTable(filename) {
  const full = path.join(DATA_DIR, filename);
  if (!fs.existsSync(full)) return [];
  const raw = fs.readFileSync(full, "utf8").split(/\r?\n/).filter(Boolean);
  if (raw.length < 2) return [];
  const headers = parseCsvLine(raw[0]);
  return raw.slice(1).map((line) => {
    const values = parseCsvLine(line);
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = values[idx] ?? "";
    });
    return obj;
  });
}

// Perfis arquitetônicos distintos para cada nicho local real (fim dos sites iguais)
export function classifyNicheProfile(categoryText = "", contextHint = "") {
  const full = stripAccents(`${categoryText} ${contextHint}`);
  if (/\b(odonto|odontologia|dentista|dentaria|ortodont|implant|clinica odont|consultorio|saude|medic|fisio|psicol|dermat|estetica facial|veterin|pet)\b/.test(full)) {
    return "odontologia_saude";
  }
  if (/\b(mecanica|oficina|auto eletric|autoeletric|funilar|borrach|pneu|centro automotivo|autopecas|alinhamento|balanceamento|retifica)\b/.test(full)) {
    return "mecanica_automotiva";
  }
  if (/\b(bar|quiosque|pub|lounge|choperia|cervej|boteco|adega|drinks?|coquetel|orla|praia|lanchonete|acai|sorvet|gelato|coco|shake|frozen|suco|doceria|confeitaria|padaria|cafe|cafeteria|bistro|restaurante|pizzaria|hamburg|sushi|churrasc|gastronom|frutos do mar)\b/.test(full)) {
    return "gastronomia_praia_bar";
  }
  return "servicos_locais";
}

const NICHE_COLOR_HINTS = [
  { re: /\b(bar|quiosque|praia|orla|coco|acai|sorvet|suco|shake)\b/i, target: /agriculture\/farm tech|bakery\/cafe|brewery\/winery/i },
  { re: /\b(restaurante|pizzaria|hamburg|sushi|churrasc|gastronom|comida|frutos do mar|salada|bistro|padaria|cafe|doceria)\b/i, target: /brewery\/winery|restaurant\/food|bakery\/cafe/i },
  { re: /\b(mecanica|oficina|auto|carro|funilar|borrach|pneu|vidracaria|serralheria|grafica)\b/i, target: /automotive\/car|construction\/architecture|home services/i },
  { re: /\b(eletric|encanad|chaveiro|desentup|marido|reparo|manutenc|climatiz|ar condicionado|dedetiz)\b/i, target: /home services|construction/i },
  { re: /\b(clinica|medic|odonto|dentista|ortodont|fisio|saude|psicol|veterin|pet|farmacia)\b/i, target: /legal services|medical clinic|dental practice|veterinary clinic/i },
  { re: /\b(barbearia|salao|estetica|beleza|spa|unha|cabelo|sobrancelha)\b/i, target: /architecture\/interior|beauty\/spa\/wellness|luxury\/premium/i },
  { re: /\b(advog|advocacia|contab|consult|imob|corret|engenharia|arquit)\b/i, target: /legal services|real estate|architecture|b2b service/i },
  { re: /\b(academia|crossfit|pilates|personal|esporte|futebol|arena)\b/i, target: /fitness\/gym|sports/i }
];

const NICHE_FONT_PREFERENCES = [
  { re: /\b(clinica|medic|odonto|dentista|ortodont|saude|veterin|pet)\b/i, preferred: /medical clean|friendly saas|corporate trust/i },
  { re: /\b(mecanica|oficina|auto|automot|eletric|encanad|chaveiro|constru|reparo|vidracaria)\b/i, preferred: /tech startup|bold statement|sports\/fitness|startup bold/i },
  { re: /\b(bar|quiosque|praia|orla|acai|sorvet|coco|bebida|drink|lounge)\b/i, preferred: /geometric modern|startup bold|fashion forward/i },
  { re: /\b(restaurante|bistro|pizzaria|cafe|padaria|doceria|cafeteria|frutos do mar)\b/i, preferred: /restaurant menu|classic elegant|retro vintage/i },
  { re: /\b(barbearia|salao|estetica|beleza|spa|imob|advog|arquit)\b/i, preferred: /classic elegant|luxury serif|editorial classic/i }
];

const BLOCKED_TECH_PRODUCT_TYPES = /nft|web3|crypto|quantum|autonomous drone|cybersecurity|ide|api developer|changelog|bug|gaming|arcade|biotech/i;

export function recommendDesignTokens(categoryText = "", contextHint = "") {
  const categoryNorm = stripAccents(categoryText);
  const fullNorm = stripAccents(`${categoryText} ${contextHint}`);
  const nicheProfile = classifyNicheProfile(categoryText, contextHint);
  const colors = readCsvTable("colors.csv");
  const typography = readCsvTable("typography.csv");
  const styles = readCsvTable("styles.csv");
  const landing = readCsvTable("landing.csv");

  const catTokens = categoryNorm.split(/\s+/).filter((t) => t.length > 2);

  const pickColor = () => {
    const nicheHint = NICHE_COLOR_HINTS.find((h) => h.re.test(fullNorm));
    const safePool = colors.filter((row) => !BLOCKED_TECH_PRODUCT_TYPES.test(row["Product Type"] || ""));
    const pool = safePool.length ? safePool : colors;

    return [...pool].sort((a, b) => {
      const score = (row) => {
        const productType = stripAccents(row["Product Type"] || "");
        const notes = stripAccents(row["Notes"] || "");
        let s = 0;
        if (nicheHint && nicheHint.target.test(productType)) s += 40;
        for (const t of catTokens) {
          if (hasWholeToken(productType, t)) s += 12;
          else if (hasWholeToken(notes, t)) s += 3;
        }
        return s;
      };
      return score(b) - score(a);
    })[0] || {};
  };

  const pickFont = () => {
    const nichePref = NICHE_FONT_PREFERENCES.find((h) => h.re.test(fullNorm));
    const filtered = typography.filter((row) => {
      const cat = (row["Category"] || "").toLowerCase();
      const name = (row["Font Pairing Name"] || "").toLowerCase();
      if (/pixel|cyberpunk|hud|terminal cli|kinetic motion|brutalist raw|kids|crypto|gaming/.test(name)) return false;
      if (/mono \+ mono|script \+ serif/.test(cat)) return false;
      return true;
    });
    const pool = filtered.length ? filtered : typography;
    return [...pool].sort((a, b) => {
      const score = (row) => {
        const name = stripAccents(`${row["Font Pairing Name"]} ${row["Heading Font"]}`);
        const bestFor = stripAccents(row["Best For"] || "");
        let s = 0;
        if (nichePref && nichePref.preferred.test(name)) s += 30;
        for (const t of catTokens) {
          if (hasWholeToken(bestFor, t)) s += 6;
        }
        return s;
      };
      return score(b) - score(a);
    })[0] || {};
  };

  const scoreGeneric = (row) => {
    const blob = stripAccents(Object.values(row).join(" "));
    let score = 0;
    for (const t of catTokens) {
      if (hasWholeToken(blob, t)) score += 4;
    }
    return score;
  };

  const bestColor = pickColor();
  const bestFont = pickFont();
  const bestStyle = [...styles].sort((a, b) => scoreGeneric(b) - scoreGeneric(a))[0] || {};
  const bestLanding = [...landing].sort((a, b) => scoreGeneric(b) - scoreGeneric(a))[0] || {};

  // Curadoria WCAG AA por perfil de nicho para identidade visual inconfundível
  let curatedPalette = {
    category: bestColor["Product Type"] || "Local Business",
    primary: bestColor["Primary"] || "#0F172A",
    onPrimary: bestColor["On Primary"] || "#FFFFFF",
    secondary: bestColor["Secondary"] || "#1E293B",
    cta: bestColor["Accent"] || "#047857",
    onCta: bestColor["On Accent"] || "#FFFFFF",
    background: bestColor["Background"] || "#F8FAFC",
    text: bestColor["Foreground"] || "#0F172A",
    accent: "#0284C7",
    raw: bestColor
  };

  let curatedTypography = {
    pairing: bestFont["Font Pairing Name"] || bestFont["Name"] || "Outfit + Work Sans",
    headingFont: bestFont["Heading Font"] || "Outfit",
    bodyFont: bestFont["Body Font"] || "Work Sans",
    raw: bestFont
  };

  if (nicheProfile === "odontologia_saude") {
    curatedPalette = {
      ...curatedPalette,
      category: "Clinical Dental Authority",
      primary: "#0A3D62",
      onPrimary: "#FFFFFF",
      secondary: "#0F172A",
      cta: "#047857",
      onCta: "#FFFFFF",
      background: "#F8FAFC",
      text: "#0F172A",
      accent: "#0369A1"
    };
    if (!/figtree|plus jakarta|lexend/i.test(curatedTypography.headingFont)) {
      curatedTypography = { ...curatedTypography, pairing: "Medical Clean", headingFont: "Figtree", bodyFont: "Noto Sans" };
    }
  } else if (nicheProfile === "mecanica_automotiva") {
    curatedPalette = {
      ...curatedPalette,
      category: "Automotive Workshop",
      primary: "#111827",
      onPrimary: "#FFFFFF",
      secondary: "#1F2937",
      cta: "#C2410C",
      onCta: "#FFFFFF",
      background: "#F4F4F5",
      text: "#111827",
      accent: "#D97706"
    };
    if (!/space grotesk|bebas|barlow/i.test(curatedTypography.headingFont)) {
      curatedTypography = { ...curatedTypography, pairing: "Tech Startup", headingFont: "Space Grotesk", bodyFont: "DM Sans" };
    }
  } else if (nicheProfile === "gastronomia_praia_bar") {
    const isSitDownDining = /\b(restaurante|bistro|pizzaria|hamburg|sushi|churrasc|cantina|padaria|confeitaria)\b/.test(fullNorm);
    if (isSitDownDining) {
      curatedPalette = {
        ...curatedPalette,
        category: "Culinary Dining & Bistro",
        primary: "#7C2D12",
        onPrimary: "#FFFFFF",
        secondary: "#291711",
        cta: "#B45309",
        onCta: "#FFFFFF",
        background: "#FFFBF5",
        text: "#291711",
        accent: "#9A3412"
      };
      curatedTypography = { ...curatedTypography, pairing: "Classic Elegant", headingFont: "Playfair Display", bodyFont: "Inter" };
    } else {
      curatedPalette = {
        ...curatedPalette,
        category: "Tropical Coast & Drinks",
        primary: "#063724",
        onPrimary: "#FFFFFF",
        secondary: "#0B4D33",
        cta: "#047857",
        onCta: "#FFFFFF",
        background: "#FAF8F2",
        text: "#0F291E",
        accent: "#B45309"
      };
      curatedTypography = { ...curatedTypography, pairing: "Geometric Modern", headingFont: "Outfit", bodyFont: "Work Sans" };
    }
  }

  return {
    source: "ui-ux-pro-max-skill",
    nicheProfile,
    palette: curatedPalette,
    typography: curatedTypography,
    styleHint: bestStyle["Style Category"] || bestStyle["Name"] || "Bento Grid & Editorial Contrast",
    landingStructure: bestLanding["Pattern Name"] || "Bento Grid Showcase -> Social Proof -> Action"
  };
}
