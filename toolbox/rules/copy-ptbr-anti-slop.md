# Copy Comercial PT-BR Anti-Slop (Baseado em `stop-slop` + Conversão Local)

O `hardikpandya/stop-slop` original elimina clichês de IA em prosa em inglês. Aqui está a adaptação obrigatória para **sites de comércio local no Brasil** que precisam prender atenção em 8 segundos e gerar clique no WhatsApp ou reserva.

## Palavras e Frases Banidas (Reprovação Automática pelo Juiz)
Nunca use na vitrine de um negócio local:
- *"No mundo digital de hoje..."*, *"Eleve sua experiência"*, *"Soluções inovadoras"*, *"Excelência e compromisso"*, *"Transforme sua jornada"*, *"Potencialize seus resultados"*
- *"Agende agora mesmo e descubra..."* sem dizer exatamente o quê
- Textos longos em 3 parágrafos antes de mostrar preço, cardápio, serviço ou botão de ação
- Depoimentos inventados ("João S. — Cliente satisfeito") — **use apenas provas reais do Google Maps ou destaque o que os clientes reais elogiaram nos reviews!**

## O que Funciona em 8 Segundos (Regras Obrigatórias)
1. **Headline concreta (quem + onde + benefício real):**
   - Ruim: *"Soluções automotivas de excelência para você."*
   - Bom: *"Revisão, freios e injeção eletrônica no Bairro X — orçamento rápido direto no WhatsApp."*
2. **Prova Real visível no topo:**
   - Ex.: *"4,9 ⭐ no Google (312 avaliações) · Atendimento até 18h"* (somente se os números vierem do `briefing.json`).
3. **Sem formulário de captura chato:**
   - Proibido pedir *"Deixe seu e-mail e telefone que entraremos em contato"*.
   - Sempre use link direto `https://wa.me/55...?text=...` com a mensagem já preenchida para a necessidade do cliente (ou cardápio/reserva se for restaurante).
