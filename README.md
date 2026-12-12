# Maps Site Factory

Automated pipeline from business discovery to generated Next.js websites and Lighthouse audits.

**Stack:** `Node.js · Gemini API (@google/genai) · Playwright · Lighthouse · Axe-Core`

---

## Overview

Maps Site Factory is an end-to-end automation pipeline that collects local business leads, generates tailored website briefings using Gemini, builds responsive sites, and validates them with Playwright, Lighthouse, and Axe accessibility checks.

## Key Features

- AI-driven briefing and site generation via `@google/genai`
- Automated quality gate combining Lighthouse performance and Axe accessibility audits
- Local web UI (`ui/server.mjs`) and diagnostic smoke tests (`doctor`, `smoke`)

## Setup & Usage

```bash
npm install
cp .env.example .env  # add your Gemini API key
npm run doctor
npm start
```

## Transparency & Scope

Automation & prototyping pipeline. Lead outputs and `.env` are excluded from version control.
