import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "..");
export const TOOLBOX_DIR = path.join(ROOT_DIR, "toolbox");
export const LEADS_DIR = path.join(ROOT_DIR, "leads");
export const SITES_DIR = path.join(ROOT_DIR, "sites");

export function loadEnvFile() {
  const envPath = path.join(ROOT_DIR, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

export function loadRubric() {
  const rubricPath = path.join(TOOLBOX_DIR, "rubrics", "judge-rubric.json");
  return JSON.parse(fs.readFileSync(rubricPath, "utf8"));
}

export function slugify(input) {
  return String(input || "empresa")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "empresa";
}

export function sanitizeText(value, maxLen = 400) {
  if (!value) return "";
  return String(value)
    // Strip Google Maps Private Use Area Material icon glyphs (, , , , etc.)
    .replace(/[\uE000-\uF8FF]/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function sanitizePhoneForWhatsApp(rawPhone) {
  if (!rawPhone) return "";
  let digits = String(rawPhone).replace(/\D/g, "");
  if (!digits) return "";
  // Ignore non-WhatsApp 0800/0300 toll-free numbers if passed accidentally
  if (/^0[3589]00/.test(digits)) return "";
  // Fix broken "550DD..." where trunk 0 remained after country code 55
  if (digits.startsWith("550") && digits.length >= 13) {
    digits = `55${digits.slice(3)}`;
  }
  // Strip Brazilian trunk zero from 0DD + 8/9 digits (e.g. 083991456139 -> 83991456139)
  if (digits.startsWith("0") && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    return digits;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

export function pickBetterWhatsApp(...candidates) {
  const clean = candidates.map((c) => sanitizePhoneForWhatsApp(c)).filter(Boolean);
  if (!clean.length) return "";
  // Prefer complete 13-digit BR mobile (55 + DDD + 9 + 8 digits), then 12-digit landline
  const mobile13 = clean.find((d) => /^55[1-9]\d9\d{8}$/.test(d));
  if (mobile13) return mobile13;
  const full12 = clean.find((d) => /^55[1-9]\d\d{8}$/.test(d));
  if (full12) return full12;
  return clean[0];
}

export function findBrowserExecutable() {
  const candidates = [
    process.env.BROWSER_EXECUTABLE,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function parseJsonSafe(rawText) {
  if (!rawText) throw new Error("Resposta vazia da IA.");
  let cleaned = String(rawText).trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const startObj = cleaned.indexOf("{");
    const endObj = cleaned.lastIndexOf("}");
    if (startObj !== -1 && endObj > startObj) {
      return JSON.parse(cleaned.slice(startObj, endObj + 1));
    }
    throw new Error("JSON inválido retornado pelo modelo.");
  }
}

function relativeLuminance(hex) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(String(hex || "").trim()) ? hex.trim().slice(1) : "0F172A";
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

export function getReadableInk(bgHex) {
  const whiteRatio = getContrastRatio("#FFFFFF", bgHex);
  const darkRatio = getContrastRatio("#0B0F19", bgHex);
  return whiteRatio >= 4.5 || whiteRatio >= darkRatio ? "#FFFFFF" : "#0B0F19";
}

const modelCooldownUntil = new Map();

export async function generateContentSafe(ai, { models = [], contents, config, timeoutMs = 45000 }) {
  const rawList = [
    process.env.GEMINI_MODEL_ESCALATION,
    ...models.filter(Boolean),
    process.env.GEMINI_MODEL_HEAVY,
    "gemini-3.8-flash",
    process.env.GEMINI_MODEL_FALLBACK,
    "gemini-3-flash-preview",
    "gemini-3.6-flash",
    "gemini-3.5-flash"
  ].filter(Boolean);

  // Deduplicate keeping user's requested top-tier priority (4 Argon -> 3.8 Flash -> 3.x Flash full, NEVER -lite)
  const candidates = [...new Set(rawList)].filter(
    (m) => !/^(gemini-2\.0-flash|gemini-2\.5-flash)$/i.test(m)
  );

  let lastErr;
  const attemptNotes = [];
  const now = Date.now();

  for (const model of candidates) {
    const blockedUntil = modelCooldownUntil.get(model) || 0;
    if (blockedUntil > now) {
      attemptNotes.push(`${model}: em cooldown temporário (${Math.ceil((blockedUntil - now) / 1000)}s restantes)`);
      continue;
    }

    const attempts = /gemini-3-flash-preview|gemini-3\.6-flash|gemini-3\.5-flash/.test(model) ? 2 : 1;
    // Allow up to 55s for 3.8-flash/4-argon on heavy high-thinking tasks (30s on light tasks), while caching failures via cooldown
    const perModelTimeout = /^gemini-(?:3\.8-flash|4-argon)$/.test(model)
      ? (timeoutMs >= 50000 ? Math.min(timeoutMs, 55000) : Math.min(timeoutMs, 30000))
      : timeoutMs;

    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const resp = await Promise.race([
          ai.models.generateContent({ model, contents, config }),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`Timeout (${perModelTimeout}ms) no modelo ${model}`)), perModelTimeout)
          )
        ]);
        if (resp && typeof resp === "object") {
          resp._usedModel = model;
          resp._attemptNotes = attemptNotes;
        }
        return resp;
      } catch (err) {
        lastErr = err;
        const msg = String(err?.message || "");
        const isQuotaZero = /limit:\s*0|PerDay|RESOURCE_EXHAUSTED/i.test(msg);
        const isOverloaded = /503|UNAVAILABLE|overloaded|Timeout/i.test(msg);
        const isTransient = /429|503|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded/i.test(msg);

        if (isQuotaZero) {
          modelCooldownUntil.set(model, Date.now() + 10 * 60 * 1000);
          const reasonTag = /limit:\s*0/i.test(msg) ? "limit:0 / requer faturamento" : "cota diária 429 esgotada";
          attemptNotes.push(`${model}: ${reasonTag}`);
          break;
        }
        if (attempt === attempts && isOverloaded && /^gemini-(?:3\.8-flash|4-argon)$/.test(model)) {
          modelCooldownUntil.set(model, Date.now() + 3 * 60 * 1000);
          attemptNotes.push(`${model}: ${msg.includes("503") ? "503 alta demanda" : "timeout"}`);
          break;
        }
        if (attempt < attempts && isTransient) {
          await new Promise((r) => setTimeout(r, 2000));
          continue;
        }
        attemptNotes.push(`${model}: ${msg.slice(0, 90)}`);
        break;
      }
    }
  }
  const detailSummary = attemptNotes.length ? attemptNotes.join(" | ") : String(lastErr?.message || "sem resposta");
  const outErr = new Error(`Modelos Gemini indisponíveis (${detailSummary})`);
  outErr.attemptNotes = attemptNotes;
  outErr.cause = lastErr;
  throw outErr;
}

loadEnvFile();
