import fs from "node:fs";
import path from "node:path";
import { ROOT_DIR, TOOLBOX_DIR, findBrowserExecutable, loadRubric } from "./config.mjs";

const checks = [];

function check(name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail });
}

check("Node.js", process.version, `Versão ${process.version}`);
check("PLAYBOOK.md", fs.existsSync(path.join(ROOT_DIR, "PLAYBOOK.md")), "Manual operacional presente");
check("judge-rubric.json", Boolean(loadRubric()), "Rubrica do Juiz carregada");

for (const skillPath of [
  "skills/ui-ux-pro-max/src/ui-ux-pro-max/data/colors.csv",
  "skills/frontend-design/SKILL.md",
  "skills/stop-slop/SKILL.md",
  "skills/claude-seo/seo-local/SKILL.md",
  "skills/claude-seo/seo-maps/SKILL.md",
  "skills/claude-seo/seo-schema/SKILL.md",
  "skills/claude-seo/seo-sxo/SKILL.md"
]) {
  check(`Skill: ${skillPath.split("/")[1]}`, fs.existsSync(path.join(TOOLBOX_DIR, skillPath)), skillPath);
}

const browser = findBrowserExecutable();
check("Navegador Local (Chrome/Edge)", Boolean(browser), browser || "Não encontrado");
check("GEMINI_API_KEY", Boolean(process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.includes("coloque_sua_chave")), process.env.GEMINI_API_KEY ? "Configurada" : "Pendente no .env (Google AI Studio)");

let playwrightOk = false;
try {
  await import("playwright");
  playwrightOk = true;
} catch {}
check("Pacote Playwright", playwrightOk, playwrightOk ? "Instalado" : "Pendente");

let genaiOk = false;
try {
  await import("@google/genai");
  genaiOk = true;
} catch {}
check("Pacote @google/genai", genaiOk, genaiOk ? "Instalado" : "Pendente");

console.log(JSON.stringify({ ok: checks.every((c) => c.ok), checks }, null, 2));
