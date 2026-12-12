import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LEADS_DIR, SITES_DIR, TOOLBOX_DIR, loadEnvFile } from "../pipeline/config.mjs";
import { collectSniperLead, runRadarSearch } from "../pipeline/collector.mjs";
import { runFullPipeline } from "../pipeline/runner.mjs";
import { buildSite } from "../pipeline/builder.mjs";
import { deployLivePreview } from "../pipeline/deployer.mjs";

loadEnvFile();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3847);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8"
};

const jobs = new Map();

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 25_000_000) {
        reject(new Error("Payload muito grande (máx 25MB)."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(err);
      }
    });
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function listExistingSites() {
  if (!fs.existsSync(SITES_DIR)) return [];
  const dirs = fs.readdirSync(SITES_DIR, { withFileTypes: true }).filter((d) => d.isDirectory());
  return dirs
    .map((d) => {
      const summaryPath = path.join(SITES_DIR, d.name, "pipeline-summary.json");
      const metaPath = path.join(SITES_DIR, d.name, "build-meta.json");
      const summary = fs.existsSync(summaryPath) ? JSON.parse(fs.readFileSync(summaryPath, "utf8")) : null;
      const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, "utf8")) : null;
      return {
        slug: d.name,
        summary,
        meta
      };
    })
    .sort((a, b) => (b.meta?.builtAt || "").localeCompare(a.meta?.builtAt || ""));
}

export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
    const pathname = decodeURIComponent(url.pathname);

    try {
      // Static UI
      if (req.method === "GET" && pathname === "/") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        fs.createReadStream(path.join(__dirname, "index.html")).pipe(res);
        return;
      }

      // Serve generated site previews safely: /preview/<slug>/...
      if (req.method === "GET" && pathname.startsWith("/preview/")) {
        const parts = pathname.replace(/^\/preview\//, "").split("/");
        const slug = parts[0];
        const rel = parts.slice(1).join("/") || "index.html";
        const distRoot = path.resolve(SITES_DIR, slug, "dist");
        const target = path.resolve(distRoot, rel);
        if (!target.startsWith(distRoot) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
          res.writeHead(404);
          res.end("Preview não encontrado");
          return;
        }
        const ext = path.extname(target).toLowerCase();
        const mime = MIME_TYPES[ext] || "application/octet-stream";
        res.writeHead(200, { "Content-Type": mime });
        fs.createReadStream(target).pipe(res);
        return;
      }

      // Serve collected lead photos safely for preview card: /lead-photo/<slug>/<filename>
      if (req.method === "GET" && pathname.startsWith("/lead-photo/")) {
        const parts = pathname.replace(/^\/lead-photo\//, "").split("/");
        const slug = parts[0];
        const file = parts[1];
        const photosRoot = path.resolve(LEADS_DIR, slug, "photos");
        const target = path.resolve(photosRoot, file || "");
        if (!target.startsWith(photosRoot) || !fs.existsSync(target)) {
          res.writeHead(404);
          res.end("Foto não encontrada");
          return;
        }
        const ext = path.extname(target).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "image/jpeg" });
        fs.createReadStream(target).pipe(res);
        return;
      }

      // API: status & sites list
      if (req.method === "GET" && pathname === "/api/state") {
        sendJson(res, 200, {
          hasGeminiKey: Boolean(process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.includes("coloque_sua_chave")),
          modelFast: process.env.GEMINI_MODEL_FAST || "gemini-3-flash-preview",
          modelHeavy: process.env.GEMINI_MODEL_HEAVY || "gemini-3-flash-preview",
          hasVercelToken: Boolean(process.env.VERCEL_TOKEN),
          hasCloudflareToken: Boolean(process.env.CLOUDFLARE_API_TOKEN),
          sites: listExistingSites(),
          jobs: Array.from(jobs.values()).slice(-10)
        });
        return;
      }

      // API: Read existing briefing for a slug
      if (req.method === "GET" && pathname.startsWith("/api/briefing/")) {
        const slug = pathname.replace("/api/briefing/", "").replace(/[^a-zA-Z0-9-_]/g, "");
        const bPath = path.join(LEADS_DIR, slug, "briefing.json");
        if (!fs.existsSync(bPath)) return sendJson(res, 404, { error: "Briefing não encontrado." });
        sendJson(res, 200, { briefing: JSON.parse(fs.readFileSync(bPath, "utf8")) });
        return;
      }

      // API: 1-Step Collect & Auto-Enrich (preview before generating)
      if (req.method === "POST" && pathname === "/api/collect") {
        const body = await readJsonBody(req);
        const inp = body.input || body;
        if (!inp.query && !inp.mapsUrl && !inp.name) {
          return sendJson(res, 400, { error: "Cole o link do Google Maps ou informe nome + cidade." });
        }
        const briefing = await collectSniperLead(inp);
        sendJson(res, 200, { briefing });
        return;
      }

      // API: Radar Search
      if (req.method === "POST" && pathname === "/api/radar") {
        const body = await readJsonBody(req);
        if (!body.query) return sendJson(res, 400, { error: "Informe nicho e cidade." });
        const results = await runRadarSearch(body.query, Number(body.limit || 6));
        sendJson(res, 200, { results });
        return;
      }

      // API: Run Sniper / Full Pipeline
      if (req.method === "POST" && pathname === "/api/generate") {
        const body = await readJsonBody(req);
        const inp = body.input || {};
        if (!inp.query && !inp.mapsUrl && !inp.name) {
          return sendJson(res, 400, { error: "Cole o link do Google Maps ou digite o nome + cidade da empresa." });
        }
        const jobId = `job-${Date.now()}`;
        const job = { id: jobId, status: "running", events: [], result: null, error: null };
        jobs.set(jobId, job);

        runFullPipeline({
          input: inp,
          mode: body.mode || "sniper_express",
          customTheme: body.customTheme || {},
          onProgress: (ev) => job.events.push({ at: new Date().toISOString(), ...ev })
        })
          .then((resData) => {
            job.status = "done";
            job.result = resData.summary;
          })
          .catch((err) => {
            job.status = "error";
            job.error = err.message;
          });

        sendJson(res, 202, { jobId });
        return;
      }

      // API: Job poll
      if (req.method === "GET" && pathname.startsWith("/api/jobs/")) {
        const id = pathname.replace("/api/jobs/", "");
        const job = jobs.get(id);
        if (!job) return sendJson(res, 404, { error: "Job não encontrado" });
        sendJson(res, 200, job);
        return;
      }

      // API: Live Theme/Font Tweaker (re-renders in milliseconds using rich Bento base)
      if (req.method === "POST" && pathname === "/api/theme") {
        const body = await readJsonBody(req);
        const slug = body.slug;
        const briefingPath = path.join(LEADS_DIR, slug, "briefing.json");
        const strategyPath = path.join(LEADS_DIR, slug, "strategy.json");
        if (!fs.existsSync(briefingPath) || !fs.existsSync(strategyPath)) {
          return sendJson(res, 404, { error: "Lead/estratégia não encontrados." });
        }
        const briefing = JSON.parse(fs.readFileSync(briefingPath, "utf8"));
        const strategy = JSON.parse(fs.readFileSync(strategyPath, "utf8"));
        const prev = process.env.USE_LLM_HTML_REFINEMENT;
        process.env.USE_LLM_HTML_REFINEMENT = "false";
        try {
          const built = await buildSite({ briefing, strategy, customTheme: body.customTheme || {} });
          sendJson(res, 200, { ok: true, ownerFile: built.ownerFile });
        } finally {
          if (prev === undefined) delete process.env.USE_LLM_HTML_REFINEMENT;
          else process.env.USE_LLM_HTML_REFINEMENT = prev;
        }
        return;
      }

      // API: Deploy Live Link
      if (req.method === "POST" && pathname === "/api/deploy") {
        const body = await readJsonBody(req);
        const deployed = await deployLivePreview({ slug: body.slug, provider: body.provider });
        sendJson(res, 200, deployed);
        return;
      }

      // API: Protocolo Deu Ruim? (Task Observer log)
      if (req.method === "POST" && pathname === "/api/lesson") {
        const body = await readJsonBody(req);
        const lessonsPath = path.join(TOOLBOX_DIR, "lessons-learned.md");
        const line = `\n- **[${new Date().toISOString().slice(0, 10)}]** (${body.slug || "geral"}): ${String(body.note || "").trim()}\n`;
        fs.appendFileSync(lessonsPath, line, "utf8");
        sendJson(res, 200, { ok: true });
        return;
      }

      sendJson(res, 404, { error: "Rota não encontrada" });
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createServer();
  server.listen(PORT, "127.0.0.1", () => {
    console.log(`Painel local rodando em http://127.0.0.1:${PORT}`);
  });
}
