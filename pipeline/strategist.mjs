import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import {
  LEADS_DIR,
  TOOLBOX_DIR,
  generateContentSafe,
  getContrastRatio,
  getReadableInk,
  parseJsonSafe,
  sanitizeText
} from "./config.mjs";
import { classifyNicheProfile, recommendDesignTokens } from "./uipro-lookup.mjs";

function detectConversionMode(briefing) {
  const overrideText = `${briefing.desiredGoalOverride || ""} ${briefing.fieldNotes || ""}`.toLowerCase();
  if (/direto whatsapp|direct-whatsapp/.test(overrideText)) return "direct-whatsapp";
  if (/simulador|orcamento online|self-service/.test(overrideText)) return "self-service-tool";
  if (/cardapio|showcase/.test(overrideText)) return "showcase-then-action";

  if (briefing.visualContext?.suggestedConversionMode) {
    return briefing.visualContext.suggestedConversionMode;
  }

  const text = `${briefing.category || ""} ${briefing.name || ""}`.toLowerCase();
  if (/restaurante|pizzaria|hamburg|bar|pub|quiosque|boteco|choperia|lounge|barbearia|salao|cafeteria|doceria|padaria|sorvet|acai|sushi|bistro|floricultura|pousada|hotel/.test(text)) {
    return "showcase-then-action";
  }
  if (/vidracaria|grafica|sob medida|locacao/.test(text)) {
    return "self-service-tool";
  }
  return "direct-whatsapp";
}

function loadCopyRules() {
  const p = path.join(TOOLBOX_DIR, "rules", "copy-ptbr-anti-slop.md");
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

function isValidHex(c) {
  return /^#[0-9a-fA-F]{6}$/.test(String(c || "").trim());
}

function buildWaUrl(waPhone, msgText) {
  if (!waPhone) return "";
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(msgText)}`;
}

function extractVerifiedTeam(briefing) {
  const map = new Map();
  const upsert = (name, patch) => {
    const cleanName = sanitizeText(name, 70).replace(/[.,;:]+$/, "");
    if (!cleanName || cleanName.length < 4) return;
    const key = cleanName.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const existing = map.get(key) || { name: cleanName, role: "", quote: "", source: "" };
    map.set(key, {
      name: cleanName,
      role: patch.role || existing.role,
      quote: patch.quote || existing.quote,
      source: patch.source || existing.source
    });
  };

  for (const pro of briefing.visualContext?.mentionedProfessionals || []) {
    if (pro?.name) {
      upsert(pro.name, {
        role: sanitizeText(pro.role || "", 120),
        source: "Identificado no material da clínica"
      });
    }
  }

  const reviews = Array.isArray(briefing.reviews) ? briefing.reviews : [];
  for (const r of reviews) {
    const text = String(r?.text || "");
    const matches = text.matchAll(/\b(Dr\.?|Dra\.?)\s+([A-ZÀ-Ú][a-zà-ú]+(?:\s+[A-ZÀ-Ú][a-zà-ú]+){0,2})/g);
    for (const m of matches) {
      const prefix = m[1].endsWith(".") ? m[1] : `${m[1]}.`;
      const full = `${prefix} ${m[2]}`;
      let roleHint = "Atendimento clínico elogiado por pacientes";
      if (/implante/i.test(text)) roleHint = "Implantes & Reabilitação";
      else if (/medo|acalmei|explicar/i.test(text)) roleHint = "Atendimento Acolhedor & Didático";
      else if (/aparelho|ortodon/i.test(text)) roleHint = "Ortodontia & Acompanhamento";
      upsert(full, {
        role: roleHint,
        quote: sanitizeText(text, 160),
        source: r.author ? `Avaliação real de ${sanitizeText(r.author, 50)} no Google` : "Avaliação real no Google"
      });
    }
  }

  const notesBlob = `${briefing.fieldNotes || ""} ${briefing.instagramProfile?.bio || ""}`;
  for (const m of notesBlob.matchAll(/\b(Dr\.?|Dra\.?)\s+([A-ZÀ-Ú][a-zà-ú]+(?:\s+[A-ZÀ-Ú][a-zà-ú]+){0,2})/g)) {
    const prefix = m[1].endsWith(".") ? m[1] : `${m[1]}.`;
    upsert(`${prefix} ${m[2]}`, { role: "Equipe especializada", source: "Dados oficiais do perfil" });
  }

  return Array.from(map.values()).slice(0, 6);
}

function classifyOfferingGroup(title, nicheProfile) {
  const t = String(title || "").toLowerCase();
  if (nicheProfile === "odontologia_saude") {
    if (/ortodont|harmoniz|estet|clareament|lente|alinhad/.test(t)) return "Estética & Alinhamento";
    if (/protes|implant|endodont|canal/.test(t)) return "Reabilitação & Canal";
    if (/pediatr|infantil|familia|particular/.test(t)) return "Infantil & Atendimento";
    return "Prevenção & Saúde";
  }
  if (nicheProfile === "mecanica_automotiva") {
    if (/freio|suspens|alinhamento|amortecedor/.test(t)) return "Freios & Suspensão";
    if (/injec|motor|eletric|cambio|bateria/.test(t)) return "Motor & Elétrica";
    return "Revisão & Preventiva";
  }
  if (nicheProfile === "gastronomia_praia_bar") {
    if (/alcool|drink|caipirinha|vodka|cervej|chopp/.test(t)) return "Com Álcool";
    if (/fruta|morango|maracuja|abacaxi|especial|combinac/.test(t)) return "Frutas & Combinações";
    if (/porcao|chorinho|copo|atendimento|familia|sobremesa/.test(t)) return "Experiência & Porção";
    return "Clássicos da Casa";
  }
  return "Serviços Principais";
}

function enrichOfferingsList(rawItems, briefing, nicheProfile, waPhone) {
  const items = [];
  const seen = new Set();

  for (const raw of rawItems) {
    const title = sanitizeText(raw.title || raw.name || "", 75);
    if (!title) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    let desc = sanitizeText(raw.desc || raw.detail || "", 200);
    // Remova sufixos burocráticos repetitivos de OCR ("conforme placa da fachada.")
    desc = desc.replace(/\s*,?\s*conforme placa da fachada\.?/gi, ".").replace(/\.\./g, ".").trim();
    if (nicheProfile === "odontologia_saude") {
      if (/cl[ií]nica geral/i.test(title) && (!desc || desc.length < 30 || /serviço de odontologia geral/i.test(desc))) {
        desc = "Check-up preventivo, limpeza, restaurações e acompanhamento completo para manter dentes e gengivas saudáveis.";
      } else if (/odontopediatria/i.test(title) && (!desc || desc.length < 35 || /atendimento odontológico infantil/i.test(desc))) {
        desc = "Cuidado paciente e acolhedor voltado para crianças e adolescentes, criando confiança desde a primeira visita.";
      } else if (/ortodontia/i.test(title) && (!desc || desc.length < 35 || /alinhamento dentário/i.test(desc))) {
        desc = "Aparelhos e alinhamento planejado para melhorar mordida, estética do sorriso e conforto na mastigação.";
      } else if (/harmoniza/i.test(title) && (!desc || desc.length < 35 || /procedimentos estéticos faciais/i.test(desc))) {
        desc = "Protocolos de estética facial e equilíbrio do sorriso com avaliação individual e planejamento natural.";
      } else if (/pr[oó]tese/i.test(title) && (!desc || desc.length < 40 || /confecção de próteses/i.test(desc))) {
        desc = "Reabilitação com próteses e implantes explicados etapa por etapa, devolvendo segurança para sorrir e mastigar.";
      } else if (/endodontia/i.test(title) && (!desc || desc.length < 35 || /tratamento de canal/i.test(desc))) {
        desc = "Tratamento de canal conduzido com calma e controle de conforto para salvar o dente e aliviar dores.";
      } else if (/periodontia/i.test(title) && (!desc || desc.length < 35 || /tratamento de gengivas/i.test(desc))) {
        desc = "Prevenção e tratamento especializado de gengivas e tecidos de suporte para evitar inflamações e sensibilidade.";
      } else if (/particular/i.test(title) && (!desc || desc.length < 35 || /atendimento odontológico particular/i.test(desc))) {
        desc = "Horários dedicados com escuta atenta, zero pressa na cadeira e clareza em todo o plano de tratamento.";
      }
    }

    const group = sanitizeText(raw.group || classifyOfferingGroup(title, nicheProfile), 36);
    let tag = sanitizeText(raw.tag || "", 28);
    if (!tag || /^destaque$/i.test(tag)) {
      tag = group;
    }

    const waPrefill = waPhone
      ? buildWaUrl(waPhone, `Olá! Vi o site da ${briefing.name} e gostaria de saber mais sobre: ${title}.`)
      : (briefing.social?.instagramUrl || briefing.mapsUrl || "#unidades");

    items.push({ title, desc, tag, group, waPrefill });
  }

  return items.slice(0, 8);
}

function buildFallbackOfferings(briefing, fallbackMode, nicheProfile, waPhone) {
  const vis = briefing.visualContext?.visibleOfferings;
  if (Array.isArray(vis) && vis.length >= 2) {
    return enrichOfferingsList(vis, briefing, nicheProfile, waPhone);
  }

  if (nicheProfile === "mecanica_automotiva") {
    return enrichOfferingsList([
      { name: "Revisão de Freios & Suspensão", detail: briefing.reviewsHighlights?.[0] || "Inspeção de pastilhas, discos, amortecedores e folgas com explicação clara antes de trocar qualquer peça.", tag: "Segurança" },
      { name: "Revisão Preventiva Periódica", detail: "Troca de óleo, filtros, fluidos e check-up de itens essenciais antes de viajar ou no uso urbano.", tag: "Preventiva" },
      { name: "Diagnóstico Eletrônico & Injeção", detail: "Leitura de falhas no painel, falha de partida e consumo elevado avaliados direto com o mecânico.", tag: "Precisão" },
      { name: "Alinhamento, Direção & Arrefecimento", detail: "Verificação de trepidações, superaquecimento e vazamentos sem empurroterapia.", tag: "Transparência" },
      { name: "Orçamento Ágil pelo WhatsApp", detail: "Envie o modelo/ano do veículo e o sintoma que a equipe já orienta a previsão de atendimento.", tag: "Sem burocracia" }
    ], briefing, nicheProfile, waPhone);
  }

  if (nicheProfile === "gastronomia_praia_bar") {
    const revBlob = `${briefing.name || ""} ${(briefing.reviewsHighlights || []).join(" ")} ${(briefing.reviews || []).map((r) => r.text).join(" ")}`.toLowerCase();
    if (/coco|nevada|quiosque|batida/.test(revBlob)) {
      return enrichOfferingsList([
        {
          name: "Nevada Clássica de Coco",
          detail: "Água de coco e polpa fresca tiradas na hora, batidas com bastante gelo e leite condensado até ficar bem cremosa.",
          tag: "Clássico da Casa",
          group: "Sabores de Coco"
        },
        {
          name: "Combinações com Frutas Frescas",
          detail: "Opções batidas com frutas escolhidas na hora (morango, maracujá e sazonais) mantendo a base cremosa de coco.",
          tag: "Frutas",
          group: "Frutas & Combinações"
        },
        {
          name: "Versão 100% Sem Álcool",
          detail: "Receita completa aproveitada por crianças, famílias e quem prefere refrescância pura à beira-mar.",
          tag: "Para Família",
          group: "Com ou Sem Álcool"
        },
        {
          name: "Drinks com Dose Alcoólica Opcional",
          detail: "Para quem quer brindar no passeio noturno pela orla, a batida pode receber destilado à escolha.",
          tag: "Opcional",
          group: "Com ou Sem Álcool"
        },
        {
          name: "Porção Generosa + Chorinho",
          detail: "Clientes no Google destacam o rendimento farto — servida bem gelada para compartilhar na orla do Cabo Branco.",
          tag: "Rendimento",
          group: "Experiência & Porção"
        },
        {
          name: "Atendimento Ágil na Orla",
          detail: `${briefing.hours ? `Referência no local: ${briefing.hours}. ` : ""}Mesmo nos horários movimentados, a equipe mantém o preparo rápido e acolhedor.`,
          tag: "Ponto Tradicional",
          group: "Experiência & Porção"
        }
      ], briefing, nicheProfile, waPhone);
    }

    return enrichOfferingsList([
      { name: "Pratos e Especialidades da Casa", detail: briefing.reviewsHighlights?.[0] || `Preparo fresco focado no que quem frequenta ${briefing.name} mais recomenda no Google.`, tag: "Mais pedido", group: "Destaques" },
      { name: "Opções para Compartilhar", detail: "Porções e combinações ideais para curtir com família ou amigos em um ambiente acolhedor.", tag: "Para dividir", group: "Destaques" },
      { name: "Bebidas, Sucos e Sobremesas", detail: "Acompanhamentos gelados preparados na hora para completar o seu pedido.", tag: "Combinações", group: "Bebidas" },
      { name: "Ambiente Verificado no Google Maps", detail: `${briefing.hours || "Confira os horários da semana abaixo."} Confira fotos reais e trace sua rota.`, tag: "Como chegar", group: "Experiência" }
    ], briefing, nicheProfile, waPhone);
  }

  if (fallbackMode === "showcase-then-action") {
    return enrichOfferingsList([
      { name: `Especialidades ${briefing.name}`, detail: briefing.reviewsHighlights?.[0] || `Atendimento em ${briefing.category} com foco na satisfação real dos clientes.`, tag: "Principal" },
      { name: "Experiência Presencial", detail: briefing.hours ? `Horário informado: ${briefing.hours}. Confira estrutura e endereço completo.` : "Atendimento presencial organizado e prático.", tag: "Estrutura" },
      { name: "Avaliações Verificadas", detail: briefing.reviewsCount ? `${briefing.reviewsCount.toLocaleString("pt-BR")} avaliações reais registradas no Google Maps.` : "Reconhecimento real de clientes da região.", tag: "Reputação" }
    ], briefing, nicheProfile, waPhone);
  }

  return enrichOfferingsList([
    { name: `Atendimento Especializado em ${briefing.category}`, detail: briefing.reviewsHighlights?.[0] || "Diagnóstico transparente e condução clara em cada etapa.", tag: "Principal" },
    { name: "Contato Sem Formulários", detail: "Você escolhe o serviço, tira dúvidas direto pelo WhatsApp e já combina o melhor horário.", tag: "Agilidade" },
    { name: "Localização Verificada", detail: briefing.address || "Endereço confirmado no Google Maps com rota direta.", tag: "Localização" }
  ], briefing, nicheProfile, waPhone);
}

function buildNicheSignatureSection(briefing, nicheProfile, waPhone, primaryContactUrl) {
  if (nicheProfile === "odontologia_saude") {
    const smileHref = waPhone
      ? buildWaUrl(waPhone, `Olá! Vi os casos clínicos e transformações reais no site da ${briefing.name} e quero meu novo sorriso!`)
      : primaryContactUrl;
    return {
      id: "transformacoes",
      kind: "clinical_showcase",
      eyebrow: "Casos Clínicos & Transformações Reais",
      title: "Transformamos sorrisos com planejamento claro — antes e depois reais",
      subtitle: "Mais do que estética: ortodontia e reabilitação explicadas etapa por etapa, com foco em saúde bucal, harmonia e confiança para sorrir.",
      ctaLabel: "Quero meu novo sorriso",
      ctaHref: smileHref,
      highlights: [
        "Sorriso alinhado e harmônico",
        "Mais autoestima e confiança",
        "Saúde bucal em dia",
        "Planejamento personalizado"
      ],
      visualCaption: `Caso clínico real divulgado pela ${briefing.name}`
    };
  }

  if (nicheProfile === "mecanica_automotiva") {
    const baseHref = waPhone
      ? buildWaUrl(waPhone, `Olá! Preciso de avaliação na ${briefing.name}. Meu carro está apresentando o seguinte sintoma:`)
      : primaryContactUrl;
    return {
      id: "triagem",
      kind: "symptom_triage",
      eyebrow: "Diagnóstico Rápido Sem Enrolação",
      title: "Selecione o sintoma do carro e já envie pronto no WhatsApp",
      subtitle: "Nada de formulário pedindo e-mail: escolha o que você percebeu no veículo e fale direto com quem entende do serviço.",
      ctaLabel: "Enviar sintoma no WhatsApp",
      ctaHref: baseHref,
      symptoms: [
        "Barulho ou chiado ao frear",
        "Revisão periódica / Troca de óleo",
        "Luz da injeção ou falha no motor",
        "Vibração, direção ou suspensão",
        "Bateria, partida ou parte elétrica",
        "Ar-condicionado ou arrefecimento"
      ],
      protocolSteps: [
        { step: "01", title: "Você conta o sintoma", desc: "Clique no problema parecido ou mande foto/áudio pelo WhatsApp." },
        { step: "02", title: "Avaliação transparente", desc: "A oficina explica o que realmente precisa fazer antes de executar." },
        { step: "03", title: "Entrega com segurança", desc: "Serviço acompanhado de perto, sem surpresas na retirada." }
      ]
    };
  }

  if (nicheProfile === "gastronomia_praia_bar") {
    const isDrinkOrCoast = /bar|quiosque|praia|coco|acai|sorvet|suco|bebida|nevada/i.test(`${briefing.category} ${briefing.name} ${briefing.visualContext?.visualAtmosphere || ""}`);
    if (isDrinkOrCoast) {
      return {
        id: "preparo",
        kind: "recipe_ritual",
        eyebrow: "O Segredo que Gera Fila na Orla",
        title: "Preparado na hora com polpa de coco fresca e porção generosa",
        subtitle: "Cada pedido é batido na hora na frente do cliente, garantindo textura cremosa, refrescância e o famoso rendimento com chorinho.",
        ctaLabel: waPhone ? "Tirar dúvida no WhatsApp" : `Acompanhar no ${briefing.social?.instagram || "Instagram"}`,
        ctaHref: waPhone ? buildWaUrl(waPhone, `Olá! Vi o site da ${briefing.name} e gostaria de informações sobre sabores e horários.`) : primaryContactUrl,
        highlights: [
          "Água e carne de coco tiradas na hora",
          "Batida com gelo e leite condensado cremoso",
          "Opções tradicionais, com frutas e versão sem álcool",
          "Porções fartas elogiadas nas avaliações do Google"
        ],
        practicalTips: [
          { title: "Sem álcool para todos", desc: "Versão tradicional e de frutas 100% sem álcool para família e crianças — doses são opcionais." },
          { title: "Atendimento ágil na orla", desc: "Mesmo nos horários de pico, o preparo contínuo mantém a fila andando rapidamente." },
          { title: "Funcionamento estendido", desc: briefing.hours ? `Referência no local: ${briefing.hours}. Consulte os dias da semana abaixo.` : "Aberto ao longo da semana em ponto de fácil acesso." }
        ]
      };
    }
    return {
      id: "experiencia",
      kind: "culinary_story",
      eyebrow: "Mesa, Sabor & Experiência Local",
      title: `Por que quem visita ${briefing.name} volta e recomenda`,
      subtitle: briefing.reviewsHighlights?.[0] || "Pratos servidos no ponto certo, clima acolhedor e caminho direto para tirar dúvidas ou reservar sua mesa.",
      ctaLabel: waPhone ? "Reservar ou tirar dúvida no WhatsApp" : "Ver localização e horários",
      ctaHref: waPhone ? buildWaUrl(waPhone, `Olá! Gostaria de consultar disponibilidade/cardápio no ${briefing.name}.`) : primaryContactUrl,
      highlights: [
        "Pratos e combinações avaliados positivamente no Google Maps",
        "Ambiente pensado para ir a dois, em família ou com amigos",
        "Acesso direto a horários e rota atualizada sem sair do celular"
      ]
    };
  }

  return {
    id: "processo",
    kind: "service_protocol",
    eyebrow: "Como Funciona na Prática",
    title: `Do primeiro clique ao atendimento em ${briefing.name}`,
    subtitle: "Sem cadastros longos nem espera no e-mail: você visualiza os serviços, tira sua dúvida e segue direto pelo canal oficial.",
    ctaLabel: waPhone ? "Chamar no WhatsApp agora" : "Abrir no Google Maps",
    ctaHref: waPhone ? buildWaUrl(waPhone, `Olá! Vi o site da ${briefing.name} e gostaria de atendimento.`) : primaryContactUrl,
    highlights: [
      "Canais e horários reais verificados no Google Maps",
      "Atendimento direto e objetivo para resolver sua demanda",
      "Rota rápida e acessibilidade informadas com clareza"
    ]
  };
}

function buildRichFaqs(briefing, nicheProfile, hasVerifiedWhatsApp) {
  const list = [];
  if (nicheProfile === "odontologia_saude") {
    list.push({
      q: "Como agendar minha avaliação sem precisar preencher formulários?",
      a: hasVerifiedWhatsApp
        ? "Basta clicar em qualquer botão de WhatsApp (ou no tratamento desejado) que uma mensagem pronta já abre direto para escolher o melhor horário."
        : "Use o botão oficial do perfil abaixo para falar com a clínica e verificar horários disponíveis."
    });
    list.push({
      q: "Tenho receio ou medo de procedimentos odontológicos — como é o atendimento?",
      a: "Nos comentários reais de pacientes no Google Maps, o ponto mais elogiado é justamente a calma, a ética e a explicação detalhada de cada etapa antes de iniciar qualquer procedimento."
    });
    if ((briefing.amenities || []).some((a) => /cadeira de rodas|acessibilidade/i.test(a))) {
      list.push({
        q: "O consultório possui acessibilidade para cadeirantes e acompanhantes?",
        a: "Sim. De acordo com a ficha oficial no Google Maps, a clínica conta com entrada, banheiro e estacionamento com acessibilidade para pessoas em cadeira de rodas."
      });
    }
    list.push({
      q: "Quais especialidades são atendidas no local?",
      a: "Clínica Geral, Odontopediatria, Ortodontia, Harmonização Orofacial, Próteses/Implantes, Endodontia (canal), Periodontia e Atendimento Particular."
    });
  } else if (nicheProfile === "mecanica_automotiva") {
    list.push({
      q: "Preciso ir até a oficina só para pedir uma primeira orientação?",
      a: "Não. Use os chips de sintoma no site para enviar o comportamento do carro direto no WhatsApp e combinar sua passagem pela oficina."
    });
    list.push({
      q: "O orçamento é explicado antes de aprovar o serviço?",
      a: "Sim. A prioridade é mostrar o diagnóstico de forma transparente para que você aprove cada item com tranquilidade."
    });
  } else if (nicheProfile === "gastronomia_praia_bar") {
    list.push({
      q: "O preparo tem opções sem álcool ou para crianças?",
      a: "Sim, as opções clássicas e de frutas podem ser servidas 100% sem álcool — ingredientes alcoólicos são opcionais conforme o pedido."
    });
    list.push({
      q: "Em horários mais movimentados o atendimento demora?",
      a: "O preparo contínuo em equipe mantém o fluxo rápido, e os clientes costumam destacar nas avaliações que o resultado e o rendimento valem a espera."
    });
  }

  list.push({
    q: "Onde fica e como chego rápido pelo GPS?",
    a: briefing.address
      ? `Fica em ${briefing.address}. O botão "Abrir no Google Maps" traça sua rota instantaneamente no celular.`
      : "Use o botão oficial do Google Maps nesta página para abrir a rota no seu aplicativo de navegação."
  });

  list.push({
    q: "Qual o horário de funcionamento atualizado?",
    a: briefing.weeklyHours?.length
      ? briefing.weeklyHours.slice(0, 4).join(" · ")
      : (briefing.hours || "Confira a referência de horários atualizada na ficha do Google Maps.")
  });

  return list.slice(0, 5);
}

function resolvePhotoRoles(briefing, nicheProfile) {
  const photos = briefing.photos || [];
  const total = photos.length;
  const pickIdx = (oneBased) => (Number.isInteger(oneBased) && oneBased >= 1 && oneBased <= total ? oneBased - 1 : -1);

  let heroIndex = pickIdx(briefing.visualContext?.heroRecommendedIndex);
  let clinicalShowcaseIndex = pickIdx(briefing.visualContext?.clinicalOrShowcaseIndex);
  let teamIndex = pickIdx(briefing.visualContext?.teamPhotoIndex);

  if (heroIndex === -1) {
    // Heurística por nicho quando não há dica explícita do Vision:
    // Em Odonto com >=2 fotos, photo-2 costuma ser consultório/interior mais limpo que fachada com lojas vizinhas;
    // Em Gastronomia/Bar com >=2 fotos, photo-2 costuma ser foto de produto em destaque se photo-1 for fachada/quiosque.
    heroIndex = total >= 2 && (nicheProfile === "odontologia_saude" || nicheProfile === "gastronomia_praia_bar") ? 1 : 0;
  }
  if (clinicalShowcaseIndex === -1 && nicheProfile === "odontologia_saude" && total >= 5) {
    clinicalShowcaseIndex = 4; // photo-5 card Antes/Depois real em Manaíra Odonto
  } else if (clinicalShowcaseIndex === -1 && nicheProfile === "gastronomia_praia_bar" && total >= 2) {
    clinicalShowcaseIndex = heroIndex === 1 ? 0 : 1; // quiosque/preparo
  }
  if (teamIndex === -1 && nicheProfile === "odontologia_saude" && total >= 3) {
    teamIndex = 2; // photo-3 bag Dra. Ávilla
  }

  return { heroIndex, clinicalShowcaseIndex, teamIndex };
}

export async function createStrategy(briefing) {
  const nicheProfile = classifyNicheProfile(
    briefing.category || "",
    `${briefing.name || ""} ${briefing.visualContext?.visualAtmosphere || ""} ${briefing.fieldNotes || ""}`
  );
  const tokens = recommendDesignTokens(
    briefing.category || "",
    `${briefing.name || ""} ${briefing.visualContext?.visualAtmosphere || ""} ${briefing.fieldNotes || ""}`
  );
  const fallbackMode = detectConversionMode(briefing);
  const ownerToken = crypto.randomBytes(4).toString("hex");

  const hasVerifiedWhatsApp = Boolean(briefing.whatsapp);
  const waMsg = encodeURIComponent(`Olá! Vi o site da ${briefing.name} e gostaria de saber mais.`);
  const whatsappUrl = hasVerifiedWhatsApp ? `https://wa.me/${briefing.whatsapp}?text=${waMsg}` : "";
  const instagramUrl = briefing.social?.instagramUrl || "";
  const primaryContactUrl = whatsappUrl || instagramUrl || briefing.mapsUrl || "#unidades";

  const reviewTexts = (briefing.reviews && briefing.reviews.length
    ? briefing.reviews.map((r) => r.text)
    : briefing.reviewsHighlights || []
  ).filter(Boolean);

  const reviewSnippet = reviewTexts[0] ? sanitizeText(reviewTexts[0], 115) : "";
  const proofCountLabel = briefing.reviewsCount
    ? `${briefing.reviewsCount.toLocaleString("pt-BR")} avaliações`
    : "avaliações reais no Maps";

  const proofMetrics = [];
  if (briefing.rating) {
    proofMetrics.push({
      label: "Nota no Google",
      value: briefing.reviewsCount
        ? `${briefing.rating.toFixed(1).replace(".", ",")} ★ (${briefing.reviewsCount.toLocaleString("pt-BR")})`
        : `${briefing.rating.toFixed(1).replace(".", ",")} ★`
    });
  }
  if (briefing.instagramProfile?.followers) {
    proofMetrics.push({
      label: briefing.social?.instagram || "Instagram",
      value: `${sanitizeText(briefing.instagramProfile.followers, 20)} seguidores`
    });
  }
  if (briefing.hours) {
    proofMetrics.push({
      label: "Funcionamento",
      value: sanitizeText(briefing.hours.replace(/Outros horários/i, "").trim(), 48)
    });
  } else if (briefing.address) {
    proofMetrics.push({
      label: "Localização",
      value: sanitizeText(briefing.address.split(",")[0], 42)
    });
  }

  const defaultOfferings = buildFallbackOfferings(briefing, fallbackMode, nicheProfile, briefing.whatsapp);
  if (nicheProfile === "odontologia_saude" && defaultOfferings.length >= 6 && !proofMetrics.some((m) => /especialidade/i.test(m.label))) {
    proofMetrics.splice(1, 0, { label: "Especialidades no local", value: `${defaultOfferings.length} áreas completas` });
  }

  const defaultLocations = (briefing.visualContext?.locationsFromData?.length
    ? briefing.visualContext.locationsFromData
    : [{
        label: briefing.name,
        address: briefing.address || "Endereço verificado no Google Maps",
        hours: briefing.hours ? briefing.hours.replace(/Outros horários/i, "").trim() : (briefing.weeklyHours?.[0] || "Consulte horários atualizados"),
        note: (briefing.amenities || []).some((a) => /acessibilidade/i.test(a))
          ? "Acessibilidade para cadeira de rodas no local."
          : ""
      }]
  );

  const verifiedTeam = extractVerifiedTeam(briefing);
  const photoRoles = resolvePhotoRoles(briefing, nicheProfile);
  const nicheSignatureSection = buildNicheSignatureSection(briefing, nicheProfile, briefing.whatsapp, primaryContactUrl);
  const richFaqs = buildRichFaqs(briefing, nicheProfile, hasVerifiedWhatsApp);

  const defaultHeadline =
    nicheProfile === "odontologia_saude"
      ? `${briefing.name}: odontologia cuidadosa e transparente para sorrir com confiança`
      : nicheProfile === "mecanica_automotiva"
        ? `${briefing.name}: diagnóstico claro e orçamento rápido direto no WhatsApp`
        : nicheProfile === "gastronomia_praia_bar"
          ? `${briefing.name}: sabor marcante e atendimento que conquista quem passa por perto`
          : `${briefing.name}: ${briefing.category} com atendimento rápido e sem burocracia`;

  const defaultSubheadline =
    nicheProfile === "odontologia_saude"
      ? "Do check-up preventivo à ortodontia, próteses e harmonização facial — equipe ética que explica cada etapa antes de começar."
      : reviewSnippet
        ? `${briefing.address ? `${briefing.address}. ` : ""}Clientes elogiam: "${reviewSnippet}"`
        : `${briefing.category}${briefing.address ? ` em ${briefing.address}` : ""}. Informações reais, estrutura do local e canal direto.`;

  const fallbackPlan = {
    slug: briefing.slug,
    ownerToken,
    nicheProfile,
    conversionMode: fallbackMode,
    hasVerifiedWhatsApp,
    whatsappUrl,
    instagramUrl,
    primaryContactUrl,
    photoRoles,
    verifiedTeam,
    nicheSignatureSection,
    eightSecondHook: {
      badge: briefing.rating
        ? `${briefing.rating.toFixed(1).replace(".", ",")} ★ no Google · ${proofCountLabel}`
        : `${briefing.category} · Verificado`,
      headline: defaultHeadline,
      subheadline: defaultSubheadline,
      primaryCtaLabel:
        fallbackMode === "showcase-then-action"
          ? "Explorar sabores e fotos"
          : (hasVerifiedWhatsApp ? "Agendar pelo WhatsApp agora" : "Abrir rota no Google Maps"),
      primaryCtaHref: fallbackMode === "showcase-then-action" ? "#destaques" : primaryContactUrl,
      secondaryCtaLabel:
        nicheProfile === "odontologia_saude" && photoRoles.clinicalShowcaseIndex !== -1
          ? "Ver transformações reais"
          : (hasVerifiedWhatsApp ? "Falar direto no WhatsApp" : (briefing.social?.instagram ? `Ver ${briefing.social.instagram}` : "Como chegar no Maps")),
      secondaryCtaHref:
        nicheProfile === "odontologia_saude" && photoRoles.clinicalShowcaseIndex !== -1
          ? "#transformacoes"
          : (fallbackMode === "showcase-then-action" ? primaryContactUrl : (briefing.mapsUrl || "#unidades")),
      proofMetrics
    },
    offeringsTitle:
      nicheProfile === "odontologia_saude"
        ? `Especialidades da ${briefing.name}`
        : fallbackMode === "showcase-then-action"
          ? "Destaques & Cardápio"
          : "Serviços e Especialidades",
    offeringsSubtitle:
      nicheProfile === "odontologia_saude"
        ? "Filtre pela área que você procura e já chame a equipe no WhatsApp com sua dúvida pronta."
        : (briefing.visualContext?.visualAtmosphere || "Tudo o que clientes reais encontram ao visitar."),
    sections: [
      {
        id: "destaques",
        title:
          nicheProfile === "odontologia_saude"
            ? `Especialidades da ${briefing.name}`
            : (fallbackMode === "showcase-then-action" ? "O que faz o movimento valer a pena" : "Serviços realizados no local"),
        items: defaultOfferings
      }
    ],
    locations: defaultLocations,
    socialProof: briefing.reviews?.length
      ? briefing.reviews.slice(0, 6)
      : (briefing.reviewsHighlights || []).slice(0, 6).map((t) => ({ author: "Cliente Google", stars: "5 estrelas", text: t })),
    faq: richFaqs,
    ownerProposal: {
      diagnosisSummary: briefing.opportunity?.reasons?.length
        ? briefing.opportunity.reasons
        : ["Site profissional completo com identidade exclusiva do nicho e foco nos primeiros 8 segundos."],
      missingChannelNote: hasVerifiedWhatsApp
        ? ""
        : "WhatsApp oficial não estava visível no Google Maps — basta o dono informar o número para ativar os botões de atendimento direto com mensagem pronta.",
      simulatorDisclaimer: "Simulação demonstrativa configurável na hora — ajuste seus itens e valores reais com o dono.",
      suggestedTools:
        fallbackMode === "showcase-then-action"
          ? ["Cardápio/sabores editável pelo celular", "Botão direto de encomenda e rota por unidade", "Vitrine integrada com avaliações do Maps"]
          : ["Agendamento/triagem com mensagem pronta por especialidade", "Vitrine de casos e depoimentos reais", "Área exclusiva com calculadora configurável"]
    },
    designTokens: tokens,
    aiEngine: { used: false, model: "deterministic" }
  };

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.includes("coloque_sua_chave")) {
    const outPath = path.join(LEADS_DIR, briefing.slug, "strategy.json");
    fs.writeFileSync(outPath, JSON.stringify(fallbackPlan, null, 2), "utf8");
    return fallbackPlan;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const copyRules = loadCopyRules();
    const minItemsWanted = Math.max(4, Math.min(8, briefing.visualContext?.visibleOfferings?.length || 6));
    const prompt = `Você é um Diretor de Estratégia, Branding e Conversão Local criando o plano de um site ÚNICO, COMPLETO e AUTÊNTICO para uma empresa REAL do Google Maps (nicho detectado: "${nicheProfile}").

Dados reais coletados (FONTE DA VERDADE — NUNCA invente telefones, preços, pratos, especialidades ou médicos fora destes fatos):
${JSON.stringify({
  name: briefing.name,
  category: briefing.category,
  nicheProfile,
  address: briefing.address,
  phone: briefing.phone,
  hasVerifiedWhatsApp,
  rating: briefing.rating,
  reviewsCount: briefing.reviewsCount,
  hours: briefing.hours,
  weeklyHours: briefing.weeklyHours,
  amenities: briefing.amenities,
  social: briefing.social,
  instagramProfile: briefing.instagramProfile,
  reviews: briefing.reviews?.slice(0, 6),
  visualContext: briefing.visualContext,
  verifiedTeamFromData: verifiedTeam,
  fieldNotes: briefing.fieldNotes,
  desiredGoalOverride: briefing.desiredGoalOverride,
  photosCount: briefing.photos?.length || 0
}, null, 2)}

Regras obrigatórias Anti-Slop PT-BR:
${copyRules}

REGRAS CRÍTICAS ANTI-RESUMO & ANTI-TEMPLATE:
- PROIBIDO resumir os serviços/sabores em apenas 4 caixinhas genéricas! Se houver 8 especialidades reais visíveis (ex: Clínica Geral, Odontopediatria, Ortodontia, Harmonização Orofacial, Próteses, Endodontia, Periodontia, Atendimento Particular), inclua TODAS elas em "items" (${minItemsWanted} a 8 itens), cada uma com descrição específica de paciente/cliente real.
- PROIBIDO frases genéricas: "resolva seu atendimento direto", "Atendimento Direto", "Localização Fácil", "Avaliação Real", "Soluções inovadoras", "Eleve sua experiência", "Excelência em cada detalhe".
- NUNCA invente nomes de médicos/profissionais, horários de funcionamento (se \`hours\` estiver vazio, deixe \`hours: ""\`) ou URLs \`.com.br\` inexistentes!
- Paleta base ui-ux-pro-max recomendada: ${JSON.stringify({ palette: tokens.palette, typography: tokens.typography })}

Retorne APENAS JSON válido:
{
  "conversionMode": "showcase-then-action" | "direct-whatsapp" | "self-service-tool",
  "brandAngle": "posicionamento em 1 frase forte capturando a alma real deste nicho específico",
  "customPalette": {
    "primary": "#hex",
    "cta": "#hex",
    "background": "#hex",
    "surface": "#hex",
    "text": "#hex",
    "accent": "#hex"
  },
  "eightSecondHook": {
    "badge": "dado curto factual sem clichês (ex: 5,0 ★ no Google · 52 avaliações reais)",
    "headline": "headline magnética e humana (máx 11 palavras) específica para o nicho",
    "subheadline": "1 frase clara que prende em 8 segundos mostrando especialidades/diferencial real",
    "primaryCtaLabel": "em direct-whatsapp: ex Agendar pelo WhatsApp agora; em showcase-then-action: Ver Sabores e Fotos",
    "secondaryCtaLabel": "rótulo coerente com o segundo passo (ex: Ver casos clínicos / Como chegar / WhatsApp)"
  },
  "offeringsTitle": "título específico do nicho (ex: Especialidades da Manaíra Odonto)",
  "offeringsSubtitle": "subtítulo concreto citando ambiente, benefícios ou ingredientes reais",
  "items": [
    { "title": "Nome específico", "desc": "descrição concreta e útil sem preço inventado", "tag": "categoria/badge curta", "group": "grupo para filtro" }
  ],
  "nicheSignature": {
    "eyebrow": "título de seção assinatura do nicho (ex: Casos Clínicos & Transformações Reais)",
    "title": "título persuasivo factual",
    "subtitle": "subtítulo humano sem promessa falsa",
    "ctaLabel": "CTA forte do bloco (para dentista com transformação: Quero meu novo sorriso)"
  },
  "locations": [
    { "label": "Nome da unidade", "address": "endereço completo real", "hours": "horário real", "note": "dica prática real ex acessibilidade ou referência" }
  ],
  "faq": [
    { "q": "pergunta real 1", "a": "resposta honesta 1" },
    { "q": "pergunta real 2", "a": "resposta honesta 2" },
    { "q": "pergunta real 3", "a": "resposta honesta 3" },
    { "q": "pergunta real 4", "a": "resposta honesta 4" }
  ],
  "diagnosisSummary": ["diagnóstico real 1 para o dono", "diagnóstico 2", "diagnóstico 3"]
}`;

    const resp = await generateContentSafe(ai, {
      models: [process.env.GEMINI_MODEL_FAST, "gemini-3.8-flash", "gemini-3-flash-preview", "gemini-3.6-flash"],
      contents: prompt,
      config: { responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "medium" } }
    });
    const parsed = parseJsonSafe(resp.text);
    const chosenMode = parsed.conversionMode || fallbackPlan.conversionMode;

    // Merge refined palette if valid hexes returned + recompute strict WCAG AA contrast inks
    const mergedPalette = { ...tokens.palette };
    if (parsed.customPalette) {
      if (isValidHex(parsed.customPalette.primary)) mergedPalette.primary = parsed.customPalette.primary;
      if (isValidHex(parsed.customPalette.cta)) mergedPalette.cta = parsed.customPalette.cta;
      if (isValidHex(parsed.customPalette.background)) mergedPalette.background = parsed.customPalette.background;
      if (isValidHex(parsed.customPalette.surface)) mergedPalette.surface = parsed.customPalette.surface;
      if (isValidHex(parsed.customPalette.text)) mergedPalette.text = parsed.customPalette.text;
      if (isValidHex(parsed.customPalette.accent)) mergedPalette.accent = parsed.customPalette.accent;
    }
    mergedPalette.surface = isValidHex(mergedPalette.surface) ? mergedPalette.surface : "#FFFFFF";
    mergedPalette.onPrimary = getReadableInk(mergedPalette.primary);
    mergedPalette.onCta = getReadableInk(mergedPalette.cta);
    mergedPalette.onSecondary = getReadableInk(mergedPalette.secondary || "#1E293B");
    mergedPalette.onAccent = getReadableInk(mergedPalette.accent || mergedPalette.cta);
    mergedPalette.onSurface = getReadableInk(mergedPalette.surface);
    if (getContrastRatio(mergedPalette.text, mergedPalette.background) < 4.5) {
      mergedPalette.text = getReadableInk(mergedPalette.background);
    }

    const parsedHook = parsed.eightSecondHook || {};
    if (chosenMode === "showcase-then-action" && /como chegar|rota/i.test(parsedHook.primaryCtaLabel || "")) {
      parsedHook.primaryCtaLabel = "Ver Cardápio e Sabores";
    }

    const aiItems = Array.isArray(parsed.items) && parsed.items.length
      ? enrichOfferingsList(parsed.items, briefing, nicheProfile, briefing.whatsapp)
      : [];
    // Garanta que o LLM nunca encolha 8 especialidades reais visíveis para menos itens do que o coletor leu
    const mergedItems = aiItems.length >= fallbackPlan.sections[0].items.length
      ? aiItems
      : fallbackPlan.sections[0].items;

    const mergedSignature = {
      ...fallbackPlan.nicheSignatureSection,
      ...(parsed.nicheSignature?.title ? {
        eyebrow: sanitizeText(parsed.nicheSignature.eyebrow || fallbackPlan.nicheSignatureSection.eyebrow, 70),
        title: sanitizeText(parsed.nicheSignature.title, 120),
        subtitle: sanitizeText(parsed.nicheSignature.subtitle || fallbackPlan.nicheSignatureSection.subtitle, 220),
        ctaLabel: sanitizeText(parsed.nicheSignature.ctaLabel || fallbackPlan.nicheSignatureSection.ctaLabel, 50)
      } : {})
    };
    if (nicheProfile === "odontologia_saude") {
      mergedSignature.ctaLabel = "Quero meu novo sorriso";
      mergedSignature.ctaHref = fallbackPlan.nicheSignatureSection.ctaHref;
    }

    const realHoursKnown = Boolean(briefing.hours || (briefing.weeklyHours && briefing.weeklyHours.length));
    const mergedLocations = Array.isArray(parsed.locations) && parsed.locations.length
      ? parsed.locations.map((loc, idx) => ({
          ...loc,
          address: sanitizeText(loc.address || briefing.address, 220),
          hours: realHoursKnown
            ? sanitizeText(loc.hours || fallbackPlan.locations[idx]?.hours || briefing.hours, 120)
            : ""
        }))
      : fallbackPlan.locations;

    const merged = {
      ...fallbackPlan,
      conversionMode: chosenMode,
      brandAngle: sanitizeText(parsed.brandAngle || "", 180),
      eightSecondHook: {
        ...fallbackPlan.eightSecondHook,
        ...parsedHook,
        primaryCtaHref: chosenMode === "showcase-then-action" ? "#destaques" : primaryContactUrl,
        secondaryCtaHref:
          nicheProfile === "odontologia_saude" && photoRoles.clinicalShowcaseIndex !== -1
            ? "#transformacoes"
            : (chosenMode === "showcase-then-action" ? primaryContactUrl : (briefing.mapsUrl || instagramUrl || "#destaques"))
      },
      offeringsTitle: sanitizeText(parsed.offeringsTitle || fallbackPlan.offeringsTitle, 80),
      offeringsSubtitle: sanitizeText(parsed.offeringsSubtitle || fallbackPlan.offeringsSubtitle, 200),
      sections: [
        {
          id: "destaques",
          title: sanitizeText(parsed.offeringsTitle || fallbackPlan.offeringsTitle, 80),
          items: mergedItems
        }
      ],
      nicheSignatureSection: mergedSignature,
      locations: mergedLocations,
      faq: Array.isArray(parsed.faq) && parsed.faq.length >= 3 ? parsed.faq.slice(0, 5) : fallbackPlan.faq,
      ownerProposal: {
        ...fallbackPlan.ownerProposal,
        diagnosisSummary:
          Array.isArray(parsed.diagnosisSummary) && parsed.diagnosisSummary.length
            ? parsed.diagnosisSummary
            : fallbackPlan.ownerProposal.diagnosisSummary
      },
      designTokens: {
        ...tokens,
        palette: mergedPalette
      },
      aiEngine: { used: true, model: resp._usedModel || "gemini-3-flash-preview" }
    };

    const outPath = path.join(LEADS_DIR, briefing.slug, "strategy.json");
    fs.writeFileSync(outPath, JSON.stringify(merged, null, 2), "utf8");
    return merged;
  } catch (err) {
    fallbackPlan.aiNote = `Estratégia determinística de nicho (${err.message})`;
    fallbackPlan.aiEngine = { used: false, model: "deterministic", error: err.message };
    const outPath = path.join(LEADS_DIR, briefing.slug, "strategy.json");
    fs.writeFileSync(outPath, JSON.stringify(fallbackPlan, null, 2), "utf8");
    return fallbackPlan;
  }
}
