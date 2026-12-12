import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { SITES_DIR } from "./config.mjs";

const execFileAsync = promisify(execFile);

export async function deployLivePreview({ slug, provider = process.env.DEPLOY_PROVIDER || "vercel" }) {
  const distDir = path.join(SITES_DIR, slug, "dist");
  if (!fs.existsSync(distDir)) {
    throw new Error(`Build não encontrado para ${slug}. Execute o gerador primeiro.`);
  }

  // Segurança: garante que nenhum arquivo .env exista dentro de dist/
  const envInsideDist = path.join(distDir, ".env");
  if (fs.existsSync(envInsideDist)) {
    throw new Error("Bloqueio de segurança: arquivo .env detectado dentro do diretório de publicação.");
  }

  if (provider === "cloudflare") {
    const token = process.env.CLOUDFLARE_API_TOKEN;
    if (!token) {
      throw new Error("Configure CLOUDFLARE_API_TOKEN no .env (ou rode npx wrangler login) para publicar no Cloudflare Pages.");
    }
    const { stdout } = await execFileAsync(
      "C:\\Program Files\\nodejs\\npx.cmd",
      ["--yes", "wrangler", "pages", "deploy", distDir, "--project-name", `demo-${slug}`],
      { env: { ...process.env, CLOUDFLARE_API_TOKEN: token } }
    );
    const match = stdout.match(/https:\/\/[^\s]+\.pages\.dev[^\s]*/i);
    return { provider: "cloudflare", url: match ? match[0] : "", raw: stdout };
  }

  const token = process.env.VERCEL_TOKEN;
  if (!token) {
    throw new Error("Configure VERCEL_TOKEN no .env para publicar automaticamente o link ao vivo na Vercel.");
  }

  const { stdout } = await execFileAsync(
    "C:\\Program Files\\nodejs\\npx.cmd",
    ["--yes", "vercel", "deploy", distDir, "--prod", "--yes", "--token", token],
    { cwd: distDir }
  );
  const lines = stdout.trim().split(/\r?\n/);
  const url = lines.reverse().find((l) => l.startsWith("https://")) || "";
  return { provider: "vercel", url, raw: stdout };
}
