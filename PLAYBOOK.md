# PLAYBOOK.md — Fábrica de Sites Locais (Google Maps → Preview Ao Vivo)

> **Princípio Central ("1 Sistema + 1 Playbook"):**
> Em vez de criar dezenas de agentes soltos sem padrão, todo o fluxo segue este manual vivo e a caixa de ferramentas aprovada em [`toolbox/`](./toolbox). Quando algo falhar ou for corrigido manualmente, **não remende só no chat** — registre a melhoria em [`toolbox/lessons-learned.md`](./toolbox/lessons-learned.md) e atualize este Playbook após aprovação.

---

## 01 · Entrevista & Coleta (`Modo Radar` vs `Modo Sniper`)

Antes de gerar qualquer código, o coletor monta o arquivo isolado da empresa em `leads/<slug>/briefing.json` (nunca misturando contexto entre empresas diferentes).

### Entradas Suportadas
- **Obrigatório (1 Passo):** Link do Google Maps **ou** simplesmente Nome + Cidade — o sistema busca automaticamente o lugar, fotos reais do Maps, nota e reviews completos, horários, endereço limpo, e descobre Instagram/Facebook/WhatsApp no site/bio quando públicos.
- **Opcional / Campo (na visita):**
  - WhatsApp comercial oficial (quando não estiver público no Maps/site)
  - `@` ou URL do Instagram / Facebook + **prints e fotos tiradas na loja** (prioridade sobre scraping automático, evitando bloqueios/login walls)
  - Cardápio, tabela de serviços ou catálogo em **PDF/imagem**
  - **Notas rápidas (texto ou transcrição de áudio)** do que você conversou com o dono e da regra específica do nicho
- **Se a empresa já tiver site:** `firecrawl` / `Playwright` audita o site atual para gerar o comparativo "Antes vs. Depois" e listar falhas reais (lento, sem HTTPS, quebrado no mobile, sem botão direto de WhatsApp).

### Modos de Operação
- **Modo Radar (Lote / Pré-visita):** Varre nicho + cidade/bairro via `gosom/google-maps-scraper` + `omkarcloud`, pontua oportunidades (`0–100`: sem site, só Instagram/Linktree, site quebrado no celular, nota boa no Maps) e roda o loop completo (**até 4 rodadas**).
- **Modo Sniper (Express na Loja):** Recebe 1 empresa + anexos da hora e gera versão enxuta e validada em **1–2 rodadas** para apresentar imediatamente.

---

## 02 · Caixa de Ferramentas (`toolbox/` — Ativos Aprovados)

A produção usa **apenas** skills e bibliotecas travadas e auditadas localmente (sem buscar skills aleatórias da internet em runtime):

| Camada | Ativo Local / Pacote | Uso Exato no Pipeline |
| :--- | :--- | :--- |
| **Design Intelligence** | `toolbox/skills/ui-ux-pro-max` | Seleção de paleta, tipografia e padrões por nicho |
| **Estética Anti-Genérico** | `toolbox/skills/frontend-design` | Direção visual autoral (zero cara de template padrão) |
| **Copy Comercial PT-BR** | `toolbox/skills/stop-slop` + `toolbox/rules/copy-ptbr-anti-slop.md` | Remove clichês de IA e adapta para linguagem direta de comércio local |
| **SEO Local & Schema** | `toolbox/skills/claude-seo/seo-local`, `seo-maps`, `seo-schema`, `seo-sxo` | Apenas SEO local, `LocalBusiness` JSON-LD e experiência de busca (sem módulos pesados de e-commerce global) |
| **UI & Micro-interações** | `shadcn/ui`, `Magic UI`, `React Bits`, `Lucide` | Blocos de alto impacto visual para prender atenção nos primeiros 8 segundos |
| **Preview & Predição** | `Playwright`, `Lighthouse`, `axe-core` | Testes funcionais reais, screenshots desktop/mobile e score objetivo |
| **Juiz & Simulação** | Juiz Multimodal (`Gemini 4 Argon` se houver cota → `Gemini 3.8 Flash (high)` → fallback full-tier `Gemini 3 Flash Preview / 3.6 Flash / 3.5 Flash`, sem `-lite`) + fluxo Playwright + rubrica `promptfoo` | Simula um cliente real e reprova/devolve lista de correções até bater a meta |

---

## 03 · Estratégia Caso a Caso & Regra dos 8 Segundos

### Regra Obrigatória dos 8 Segundos (1ª Dobra)
O visitante decide nos primeiros **8 segundos** se fica ou fecha a aba. A primeira tela (`100vh` desktop e mobile) precisa entregar imediatamente:
1. **O que a empresa faz e onde atende** em linguagem humana (sem frase vazia de IA).
2. **Prova real imediata** (ex.: nota e quantidade de avaliações reais do Maps, anos de atuação ou destaque real dos reviews).
3. **Hook visual + micro-interação** (`Magic UI` / `React Bits`) que prenda o olhar sem pesar o carregamento.
4. **Próximo passo claro conforme o nicho** (definido caso a caso abaixo).

### Blueprint Dinâmico por Objetivo (Nunca Engessado)
O Estrategista define `conversion_mode` antes da geração (ou respeita instrução explícita sua):
- **`direct-whatsapp` (ex.: mecânico, chaveiro, clínica de urgência, serviço sem catálogo):** CTA principal vai **direto para o WhatsApp** na 1ª dobra com mensagem pré-preenchida.
- **`showcase-then-action` (ex.: restaurante, barbearia, estética, loja com cardápio/portfólio):** 1ª dobra prende o cliente para **explorar cardápio/serviços/fotos no site**, levando para **reserva ou WhatsApp** na sequência.
- **`self-service-tool` (quando aplicável):** Resolve a dúvida/simulação dentro do próprio site antes de chamar o atendente.

### Separação Obrigatória de Visões & Segurança
1. **Vitrine Pública (`/`):** Para o cliente final. **Proibido** pedir e-mail/telefone em formulário chato para "retornarmos depois". Conversão vai direto para WhatsApp ou resolve na hora.
2. **Rota Privada do Dono (`/proposta/<token>`):** Nunca vinculada no menu público e sempre com `noindex, nofollow`. Mostra:
   - Comparativo **Antes (Maps/Site atual) vs. Novo Site**
   - Ferramentas do negócio (catálogo, calculadora/simulador de orçamento). **Regra anti-invenção:** se preços exatos não foram fornecidos na coleta, marcar explicitamente como *"Simulação demonstrativa editável"* — jamais inventar preços como se fossem reais.
3. **Isolamento de Chaves:** Nenhuma chave de API (`GEMINI_API_KEY`, tokens) vai para o código do site publicado. O painel/gerador roda local; apenas o build estático/público sobe para o preview ao vivo.

---

## 04 · Prova Real (Portões de Aprovação antes de Publicar)

Um site só recebe status **PRONTO** quando passa nos 3 portões definidos em [`toolbox/rubrics/judge-rubric.json`](./toolbox/rubrics/judge-rubric.json):
1. **Checklist Determinístico (`Playwright`):** 0 erros de console, 0 imagens quebradas, 0 overflow horizontal em `375px`, dados 100% fiéis ao `briefing.json`, 0 formulários invasivos na Vitrine, rota `/proposta/<token>` protegida com `noindex`.
2. **Predição Técnica & CRO:** `Lighthouse` >= **90** (Performance, Acessibilidade, SEO), `axe-core` = **0 falhas críticas**, Score Preditivo CRO >= **80/100**.
3. **Juiz Multimodal + Simulador de Cliente:** Nota >= **8.5/10** avaliando impacto em 8s, estética anti-template e conclusão da jornada do cliente em até 2 cliques.

> **Gatilho de Refação:** Reprovou em qualquer critério → devolve JSON estruturado de falhas para o Construtor corrigir apenas os pontos reprovados, até o limite configurado (**4 rodadas** no Radar / **2 rodadas** no Express), salvando sempre o build de maior pontuação.

---

## 05 · Protocolo "Deu Ruim?" (Auto-Melhoria Controlada)

Sempre que você reprovar manualmente um resultado ou um erro aparecer 2+ vezes:
1. O observador registra **sintoma + causa + correção proposta** em [`toolbox/lessons-learned.md`](./toolbox/lessons-learned.md).
2. Nenhuma regra muda sozinha sem seu **"ok"** — após aprovação, a regra entra neste `PLAYBOOK.md`.
