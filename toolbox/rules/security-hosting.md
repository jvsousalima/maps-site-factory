# Segurança na Hospedagem & Links Ao Vivo (Vercel / Cloudflare Pages)

Guia obrigatório para publicar previews ao vivo com segurança sem expor suas APIs nem queimar credibilidade com o dono da empresa.

## 1. Separação Arquitetural (Local vs. Nuvem)
- **Roda 100% Local (`localhost`):**
  - Scraper do Google Maps (`gosom` / `omkarcloud`)
  - Chaves do Google AI Studio (`GEMINI_API_KEY`), `VERCEL_TOKEN` / `CLOUDFLARE_API_TOKEN`
  - Banco de prospects, áudios da visita e relatórios do Juiz
- **Sobe para a Hospedagem (Vercel ou Cloudflare Pages):**
  - **Somente** o código compilado do site demonstrativo da empresa (`sites/<slug>`).
  - **Proibido** enviar arquivos `.env`, tokens, chaves de IA ou lista de outros prospects para o projeto publicado.

## 2. Proteção da Rota do Dono (`/proposta/<token>`)
- Nunca coloque link para a "Aba do Dono" no cabeçalho ou rodapé do site público.
- Gere um token aleatório curto na URL (ex.: `/proposta/8f3k2m`) para enviar apenas no WhatsApp do proprietário.
- Aplique cabeçalho HTTP e meta tag obrigatórios nessa rota:
  - `X-Robots-Tag: noindex, nofollow, noarchive`
  - `<meta name="robots" content="noindex, nofollow" />`
- Assim, o Google não indexa páginas de proposta nem protótipos antes de você fechar a venda.

## 3. Sanitização de Dados Raspados (Anti-XSS)
- Reviews do Google Maps, descrições do Instagram e textos extraídos de sites antigos são **dados não confiáveis**.
- Sempre renderize como texto puro (React escaping padrão) — nunca use `dangerouslySetInnerHTML` com HTML externo.
- Valide URLs de telefone/WhatsApp (`https://wa.me/55...`) e links sociais (`https://`) antes de injetar em `href`.

## 4. Headers de Segurança Padrão no Site Gerado (`next.config.*` / `_headers`)
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- HTTPS automático + proteção DDoS nativa da **Vercel** ou **Cloudflare Pages** (com **Cloudflare Pages** oferecendo largura de banda ilimitada no plano gratuito para sites estáticos/Next on Edge, e **Vercel** oferecendo deploy mais rápido e nativo para Next.js).

## 5. Ciclo de Vida dos Previews (Higiene)
- Se um prospect recusar ou não responder em 14 dias, arquive ou derrube o deploy de preview para manter sua conta organizada e dentro das cotas gratuitas.
