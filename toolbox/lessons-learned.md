# Lições Aprendidas (`Protocolo Deu Ruim?`)

> Inspirado no modelo **Task Observer** + **Playbook vivo**: toda falha recorrente do gerador ou ajuste que você pedir durante a revisão entra aqui como proposta, e só é promovida para o [`PLAYBOOK.md`](../PLAYBOOK.md) após sua aprovação.

## Regras Já Promovidas na Inicialização
- **Conversão sem atrito:** Zero formulários de e-mail/telefone na Vitrine do Cliente; usar WhatsApp direto ou resolução na página.
- **Funil por Nicho (não engessado):** Mecânico/urgência vai direto para WhatsApp na 1ª dobra; restaurante/bar/experiência prende atenção no cardápio/fotos/sabores primeiro e leva à reserva/WhatsApp/Instagram na sequência.
- **Separação Cliente vs. Dono:** Ferramentas de catálogo/orçamento ficam na rota privada `/proposta/<token>` com `noindex`, nunca misturadas na vitrine pública nem com preços inventados sem aviso de simulação.

## Lições Reais Registradas em Campo (Task Observer)
- **[2026-11-12]** (`nevada-do-val` / Pipeline v1):
  - **Sintoma:** Ao colar o link de um negócio real (`Nevada do Val`), o resultado saiu com paleta Web3 roxa errada, texto genérico de template (`"Atendimento Direto"`, `"Localização Fácil"`), zero fotos, `(0)` avaliações, glifo quebrado `\uE0C8` e WhatsApp falso `5511999999999`.
  - **Causa:** (1) `gemini-2.5-flash` retornava `404` e `gemini-3.8-flash` dava `503`/timeout, fazendo IA cair em fallback silencioso e Juiz dar `8.8` no escuro; (2) `User-Agent` headless do Playwright disparava `"visualização limitada"` no Maps (ocultando contagem/reviews/fotos); (3) substring `"val"` de `"Nevada do Val"` deu match acidental com `"gold value"` em `NFT/Web3 Platform` no `colors.csv`; (4) ausência de telefone no Maps gerava `wa.me/5511999999999` inventado.
  - **Correção aplicada:** Roteamento para `gemini-3-flash-preview` + fallback `gemini-3.6-flash`; UA desktop completo no coletor puxando fotos locais (`assets/`), reviews completos, horários e bio pública do Instagram; filtro de palavra inteira no `uipro-lookup`; proibição de WhatsApp fictício e regra anti-slop dura no Juiz Multimodal.
- **[2026-11-12]** (`nevada-do-val` / Pipeline v2 — Performance, Imagens & Refinamento):
  - **Sintoma:** Tailwind CDN (`cdn.tailwindcss.com`) travava FCP/LCP no Lighthouse (nota 68–74); imagens iguais vinham duplicadas do Maps; lightbox `src=""` e ausência de favicon geravam console 404/brokenImgs; `loading="lazy"` abaixo da dobra aparecia como quadro cinza no `fullPage: true` do Playwright; e na Rodada 2 o Construtor reescrevia do zero em vez de refinar a Rodada 1.
  - **Correção aplicada:** (1) CSS puro autoral + Google Fonts assíncronas (`media="print" onload="this.media='all'"`) + `<link rel="icon">` SVG data URI -> **Lighthouse Performance saltou para 98/100**; (2) Deduplicação MD5 de fotos locais convertidas para WebP `w960-h720-rw` + envio de até 5–6 fotos no Vision para ler cardápios físicos reais; (3) Lightbox inicializado com pixel GIF 1x1 válido; (4) Rolagem progressiva no Playwright em `judge.mjs` antes do `fullPage` screenshot para decodificar imagens lazy; (5) `runner.mjs` e `builder.mjs` agora passam `previousHtml` na Rodada 2+ para **edição cirúrgica** sem perder o layout já validado.
