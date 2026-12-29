# Martellus

**Martellus** é um montador de móveis e plantas para a web. A ideia é que qualquer pessoa — marceneiro, arquiteto ou curioso — consiga:

1. **Cadastrar os materiais que tem à mão** (chapas de MDF, madeira maciça, tubos e perfis de metal, vidro, ferragens, acabamentos), com o tamanho de cada peça de estoque, preço e quantidade disponível.
2. **Desenhar móveis** peça por peça em 3D usando esses materiais — ou **gerá-los automaticamente** a partir de alguns parâmetros (estante, armário, mesa…).
3. **Saber na hora quanto custa e o que falta**: lista de materiais, número de chapas, perda de corte e alertas quando uma peça é maior do que a peça de estoque (ou, conforme a configuração, somar automaticamente uma nova peça).
4. **Montar a planta da casa** com cômodos, portas e janelas e posicionar os móveis, com restrições (não atravessar paredes, não bater em outro móvel, não bloquear portas) e visualização 2D (planta) e 3D.
5. **Pedir um móvel ao assistente** ("estante de 80 × 180 × 30 cm com 4 prateleiras") e acompanhar no 3D enquanto ele monta as peças com os materiais cadastrados.

> Status: **fundação do projeto**. A API tem autenticação por token, empresas com várias pessoas e CRUD real com banco e testes. **Todas as telas do front usam a API**, e módulos, peças, cômodos e padrões de cálculo ficam no banco.

## Stack

| Camada | Tecnologia |
| --- | --- |
| API | [Laravel for Rust](https://laravel.com/rust/docs) 0.4 (beta) · Rust 2024 · PostgreSQL 17 |
| Front | Vue 3 + TypeScript + Vite · Tailwind CSS v4 · [shadcn-vue](https://www.shadcn-vue.com/) · Pinia · Vue Router |
| 3D | [three.js](https://threejs.org/) (OrbitControls / TransformControls) |
| Assistente | [Strands Agents para Rust](https://docs.rs/strands) (`strands` 0.1, prévia para desenvolvedores) · API da [Mistral](https://docs.mistral.ai) |
| Infra local | Docker Compose (Postgres) |

## Estrutura

```
designeron/
├── api/                 # API JSON em Laravel for Rust (ver api/README.md)
├── front/               # SPA em Vue + shadcn-vue + three.js (ver front/README.md)
├── site/                # Site de apresentação em Vue, pré-renderizado, com cenas em 3D (ver site/README.md)
├── docker-compose.yml   # PostgreSQL local
└── README.md
```

## Começando

Pré-requisitos: **Rust ≥ 1.99**, **Node.js 22.18+ ou 24+**, **Docker** e o CLI **`laravel`** (`curl -fsSL https://laravel.com/install.sh | sh`).

```bash
# 1. Banco de dados
docker compose up -d

# 2. API  →  http://127.0.0.1:8000
cd api
cp .env.example .env            # primeira vez
laravel key:generate            # primeira vez
npm install
laravel migrate:fresh --seed    # tabelas + dados de exemplo
laravel dev

# 3. Front  →  http://localhost:5173  (em outro terminal)
cd front
cp .env.example .env            # primeira vez
npm install
npm run dev
```

Entre com a conta de demonstração **`demo@martellus.test`** / **`password`** (criada pelo seeder) ou crie uma conta em `/cadastro`. Uma conta nova ganha a própria empresa, só com o catálogo que vem pronto: **Adicionar dados de exemplo** (no painel ou em Configurações) cria uma oficina de exemplo.

Para editar o catálogo que todas as empresas veem, torne-se administrador: `laravel user:admin <seu e-mail>`, em `api/`.

Para usar o **assistente**, crie uma chave no [console da Mistral](https://console.mistral.ai) e coloque em `api/.env` (`MISTRAL_API_KEY=...`); o `laravel dev` reinicia sozinho. Sem a chave, o resto do sistema funciona e o painel do assistente explica o que falta.

O Postgres sobe em `127.0.0.1:5432` (usuário, senha e banco `designeron`). Para usar outra porta: `DB_PORT=5433 docker compose up -d` e ajuste o `DATABASE_URL` em `api/.env`.

O site de apresentação é um projeto à parte: `cd site && npm install && npm run dev` abre em `http://127.0.0.1:5174`.

### E-mails

Os convites e a troca de senha saem pelo [Resend](https://resend.com). Sem configurar, nada é enviado: a mensagem vai para o log da API, e o convite continua a aparecer dentro do Martellus.

1. No Resend, verifique o domínio do remetente e crie uma chave.
2. Em `api/.env`: `MAIL_MAILER=resend`, `RESEND_API_KEY=re_…` e `MAIL_FROM_ADDRESS=ola@seu-dominio.com`. O `FRONT_URL` é o endereço do front, para onde os links apontam.
3. `CONTACT_ADDRESS` recebe as mensagens da página de contato do site.
4. Em `api/`: `laravel mail:test voce@exemplo.com` envia uma mensagem na hora e mostra o erro, se houver.

## Módulos

| Módulo | Front (tela) | API |
| --- | --- | --- |
| Autenticação | `/login`, `/cadastro` — **integrado à API** | `/api/auth/*` ✅ |
| Empresa | `/configuracoes/empresa` (nome, outras empresas) e `/configuracoes/pessoas` (pessoas, papéis, convites); a troca de empresa fica no alto do menu | `/api/tenant/*` ✅ · `/api/tenants` ✅ · `/api/received-invitations` ✅ |
| Cadastro de materiais | `/materiais` — tabela, filtros, cadastro/edição em diálogo com **textura**, e **Importar** (link, foto, planilha, documento) | `/api/materials` ✅ · `/api/textures` ✅ · `/api/material-imports` (SSE) ✅ |
| Cadastro de móveis | `/moveis` — catálogo + **gerar automaticamente** | `/api/furniture` ✅ |
| Designer de móvel | `/moveis/:id` — editor em tela cheia: peças em 3D (madeira e metal), modelos de peça, juntas e fixações automáticas e editáveis, dobradiças e corrediças que se movem, física em tempo real, análise estrutural, orçamento, **BOM e plano de corte** (CSV e impressão) | (usa `/api/furniture`) |
| Assistente de projeto | painel **Assistente** no designer e **Criar com assistente** em `/moveis` — chat que monta e ajusta o móvel | `/api/assistant` ✅ · `/api/furniture/{id}/assistant` (SSE) ✅ |
| Peças prontas | aba **Peças** do designer — ícones com o formato de cada peça: as que vêm prontas, as que a empresa mudou e as dela | `/api/part-templates` ✅ |
| Módulos | `/modulos` — partes de móveis já montadas (inferiores, aéreos, torres, móveis prontos), por cômodo; aba **Módulos** do designer | `/api/furniture-modules` ✅ · `/api/builds` ✅ |
| Catálogo compartilhado | `/administracao` — módulos, peças, cômodos, ferragens e famílias de material de todas as empresas (só administradores) | `/api/shared/*` ✅ |
| Modelos 3D | diálogo **Adicionar modelo 3D** nos dois editores — Poly Haven, arquivo próprio (GLB, glTF, OBJ, FBX, STL, ZIP) ou os já guardados | `/api/scene-models` ✅ · `/api/model-library` ✅ |
| Montagem da casa | `/montagem/:id` — editor em tela cheia: cômodos, portas, janelas e vãos, móveis girados e erguidos, restrições, planta 2D / 3D | `/api/houses` ✅ |
| Configurações | `/configuracoes/<seção>`, no pé do menu — seções na lateral: dados da empresa, pessoas e convites, corte e orçamento (peça maior que o estoque, perda, serra, moeda ISO 4217), folgas e cargas, cômodos, conectar via MCP, aparência | `/api/settings` ✅ · `/api/room-types` ✅ · `/api/sample-data` ✅ |

## Conceitos do domínio

- **Unidades**: tudo em **milímetros**; preços na moeda da empresa, euro por padrão (decimal exato na API).
- **Material**: tipo (`sheet` chapa, `lumber` madeira maciça, `tube` tubo/metalon, `profile` perfil, `hardware` ferragem, `finish` acabamento, `other`), **família** (`mdf`, `mdp`, `plywood`, `osb`, `solid_wood`, `steel`, `stainless_steel`, `aluminum`, `glass`, `other`; define densidade e resistência) nos que viram peça, **tipo de ferragem** (`hardware_kind`: parafuso, dobradiça, corrediça…) nas ferragens, unidade de venda, **tamanho de uma peça de estoque** (ex.: chapa 2750×1830×15; barra de 6000 mm), preço unitário, quantidade em estoque e uma cor para a renderização. Tubos e perfis têm **seção** (`square`, `rectangular`, `round`, `angle`, `flat`, `channel`), largura (`width_mm`), segunda medida (`section_height_mm`) e espessura da parede (`thickness_mm`).
- **Móvel**: conjunto de **peças** (caixas retangulares com largura/altura/profundidade nos eixos X/Y/Z, posicionadas pelo canto mínimo; a frente do móvel aponta para +Z) + **acessórios** (ferragens/acabamentos sem geometria, com quantidade).
- **Função da peça** (`role`): `structure` (laterais, base, tampo), `shelf` (prateleira fixa), `adjustable_shelf` (sobre pinos), `back` (fundo), `door` (porta), `drawer_front` (frente de gaveta), `drawer` (caixa da gaveta). Define a fixação usada.
- **Mecanismos** (`mechanisms`): peças que se movem juntas. `hinge` gira em torno de uma borda da primeira peça (`edge`: `left`, `right`, `top`, `bottom`, `back`, `front`), até `limit` graus; `slide` corre para a frente até `limit` mm. `anchor_uid` é a peça fixa onde ficam as ferragens e `count` força o número de dobradiças. Sem mecanismo explícito, portas e gavetas ganham um automático, pela função das peças.
- **Peça da paleta** (`part_templates`): o que a aba **Peças** do designer oferece — função, onde entra no móvel (`placement`), medidas e material opcionais (vazio = usa os do móvel) e um comportamento (`behavior`: `none`, `hinge`, `slide`). As que têm várias partes têm uma receita.
- **Módulo** (`furniture_modules`): parte de móvel já montada para somar a outros móveis. Tem **seção** (`base` inferior, `wall` aéreo, `tall` torre, `standalone` móvel pronto) e **cômodos** (nenhum = todos). É uma **receita**, que se monta em qualquer medida e material, ou **peças fixas**, desenhadas no designer. Um módulo colocado num móvel vira peças comuns: mudar o módulo depois não muda o móvel.
- **Receita** (`recipe`): as peças de um módulo descritas com fórmulas sobre a medida (`"W - 2 * t"`). Só a API monta receitas (`api/src/services/carpentry/`); designer, gerador, assistente e MCP usam o mesmo código.
- **Fixação padrão** (`fastening`): método para madeira (`screws`, `minifix`, `dowels`) e para metal (`weld`, `bolts`), espaçamentos de parafusos e pregos e distância das pontas. **Ligações personalizadas** (`joint_overrides`): para um par de peças (`key` = `uidA|uidB` em ordem), método, quantidade, diâmetro e comprimento.
- **Corte em ângulo** (`cuts` da peça): uma ponta ou borda (`end`) serrada a `angle_deg` do corte reto, com o lado `long_side` inteiro. **Unir em 45°** corta e encosta os cantos de um quadro.
- **Peça inclinada** (`rotation` da peça): graus em torno de X, depois Y, depois Z, pelo centro da caixa da peça. Medidas, posição, cortes, fita e fixações continuam os da peça reta. Giro de 90° não fica em `rotation`: as medidas trocam de eixo. **Ajustar pontas às vizinhas** corta as pontas de uma barra ou chapa inclinada para encostarem rente.
- **Troca de material**: a peça fica com a espessura ou a seção do material novo e as vizinhas acompanham; as medidas de fora e as folgas não mudam. Vale para uma peça, várias ou o móvel inteiro.
- **Fixação manual** (`fasteners` da peça): parafuso, parafuso com porca, rebite, solda, prego ou cavilha num ponto exato de uma face; acompanha a peça quando ela se move.
- **Modelo 3D** (`scene_models`): arquivo importado (guardado como GLB) para decorar. Entra num móvel (`decorations`) ou numa planta (`objects`) e é só visual: fica fora do custo, do BOM, da análise e das restrições.
- **Fixação do móvel** (`mounting`): `floor` (apoiado no chão, Y = 0), `wall` (suspenso na parede, Z = 0) ou `floor_wall` (chão + anti-tombamento). **Carga** (`load_profile`): `light` ~20, `medium` ~50, `heavy` ~120 kg/m² nas superfícies horizontais.
- **Orçamento**: a medida de corte de cada peça são as duas maiores dimensões; a menor é a espessura. Peças são comparadas com a peça de estoque do material (podendo girar). Somam-se perda de corte (%) e espessura da serra.
- **Peça maior que o estoque** (configurável em `oversize_policy`):
  - `alert` → exibe um alerta e destaca a peça em vermelho no 3D;
  - `add_piece` → adiciona automaticamente as peças de estoque extras necessárias (emenda) e avisa.
- **Estoque insuficiente**: quando o móvel precisa de mais unidades do que há em estoque, aparece um aviso com quanto falta.
- **Planta**: cômodos retangulares no plano XZ, com paredes de 60 mm por dentro do retângulo. Cada cômodo tem **aberturas** (`openings`): porta, janela ou vão, numa parede (`top`, `bottom`, `left`, `right`), com distância do início da parede, largura, altura, peitoril, lado da dobradiça e sentido de abertura. Cada móvel posicionado é referenciado pelo **centro** da sua projeção no piso, rotação em torno do eixo Y e altura do chão (`elevation_mm`, para móveis suspensos).
- **Parede solta** (`walls` da planta): parede que não fecha um cômodo (meia parede, divisória, parede inclinada).
- **Luminária** (`lights` da planta): plafon, spot, pendente, arandela, luminária de piso ou fita de LED, com posição, altura de onde sai a luz, fluxo (lm), temperatura de cor (K) e se está acesa.
- **Empresa** (`tenant`): materiais, móveis, plantas, modelos 3D e configurações são da empresa, e todas as pessoas dela veem e mudam os mesmos. Uma pessoa pode estar em várias. O papel **responsável** (`owner`) cuida das pessoas, dos convites e do nome; **membro** (`member`) só trabalha. Registro de outra empresa responde 404.
- **Catálogo compartilhado**: módulos, peças e cômodos que vêm prontos são de todas as empresas. Quando uma muda um deles, ganha uma versão própria no lugar; restaurar apaga a versão e traz o original de volta. Administradores (`is_admin`) mudam os originais.
- **Nada pelo nome**: o que o sistema precisa reconhecer (ferragem, material, frente de gaveta, uso do cômodo, módulo de origem) tem um campo próprio. O nome é só para as pessoas.
- **Autenticação**: token Bearer (guardado como hash SHA-256 na API, no `localStorage` no front). Todas as rotas da API, exceto login e cadastro, exigem token.

## Juntas, fixações e análise estrutural

O designer analisa o móvel a cada alteração (`front/src/engine/`, TypeScript puro, com testes):

- **Toda peça precisa estar presa.** Peças que se encostam viram juntas. Partindo do que toca o chão (Y = 0) ou a parede (Z = 0), conforme a fixação do móvel, tudo precisa estar ligado por juntas; o que sobra é marcado como **peça solta**. Sobreposições também são apontadas.
- **Fixação escolhida pela geometria e pela função da peça:**
  - face sobre borda: parafusos, a cada ~150 mm e a 40 mm das pontas. Bitola e comprimento vêm do catálogo de ferragens do banco (penetração ≈ 1,5× a espessura atravessada, sem varar a peça).
  - fundo fino: pregos/grampos.
  - borda fina em face: rasgo (canal).
  - topo a topo: cavilhas.
  - porta: dobradiças, pela altura e pelo peso, com a posição dos canecos.
  - prateleira regulável: 4 pinos.
  - gaveta: par de corrediças, com o comprimento e a folga mínima de cada lado (12,7 mm, ou a cadastrada na peça).
- **Folgas de portas e frentes**: conferidas pelas Configurações (3 mm entre frentes, 1,5 mm na borda), com botão para ajustar.
  - parede: buchas ou cantoneiras.
- **Metal**: tubo com tubo sai soldado ou, conforme a fixação padrão, com parafuso e porca ou cantoneira; tampo de madeira sobre quadro de metal é parafusado por baixo, atravessando o tubo; ponta aberta de tubo apoiada em outra peça conta só como apoio.
- **Tudo é ajustável**: a fixação padrão do móvel (método, espaçamentos) e, em cada ligação, o método, a quantidade, o diâmetro e o comprimento. O cálculo refaz a ferragem, a furação e os avisos na hora.
- **Posições em 3D**: cada parafuso, prego, dobradiça, solda etc. aparece no modelo; o raio-X deixa ver por dentro.
- **Cálculos ("vai funcionar?")**:
  - flecha das prateleiras ao longo do tempo (viga biapoiada com fluência do MDF; limite vão/250) e resistência à flexão;
  - carga em cada fixação;
  - peças em balanço presas só pela borda (arrancamento dos parafusos);
  - tombamento com empurrão no topo e com peso na gaveta ou porta aberta;
  - buchas na parede (tração e cisalhamento);
  - travamento sem fundo;
  - quadros de metal: flecha e tensão das travessas, flambagem das pernas (Euler) e esbeltez.
- **Ferragens no orçamento**: a lista prevista pode ser levada para os acessórios do móvel. Ela casa com os materiais cadastrados pelo tipo da ferragem e pelas medidas, e conta quantas vêm na embalagem.

## Montagem da casa: restrições

O editor da planta (`front/src/domain/house/`, classes TypeScript com testes) confere a cada alteração:

- **Erros**: móvel fora dos cômodos, entrando na parede, sobreposto a outro na mesma altura (um aéreo sobre um aparador pode) ou mais alto que o pé-direito.
- **Alertas**: móvel de parede sem parede atrás, móvel de chão no ar, porta que bate no móvel ao abrir, móvel na passagem de uma porta ou vão, móvel alto na frente de uma janela, falta de espaço na frente para abrir as portas e gavetas do próprio móvel.

Ao arrastar, o móvel fica dentro do cômodo e gruda na parede (ímã). Ao inserir ou duplicar, ele vai para o lugar livre mais próximo; móveis de parede já entram encostados e na altura de uso.

## Movimento: portas, gavetas e física

No designer, **Testar** (tecla `T`) deixa abrir portas e gavetas arrastando no 3D ou pelos controles deslizantes:

- **Cinemática e colisão** (`front/src/engine/kinematics.ts`, TypeScript): a porta só gira no eixo da dobradiça e a gaveta só corre no trilho, presas ao limite do mecanismo. O movimento para ao bater em outra peça, no chão ou na parede (teste de caixas orientadas, em passos de 2° / 5 mm).
- **Estática na posição atual**: tombamento com uma pessoa apoiada (22 kg) na porta ou gaveta aberta, força de arrancamento em cada dobradiça, carga em cada par de corrediças e tração nas fixações da parede.
- **Física em tempo real** (opcional, `front/src/physics/`): [Rapier](https://rapier.rs) compilado para **WebAssembly**. Cada mecanismo vira uma junta de rotação ou de deslizamento com limites, e a "mão" é um motor na junta. O móvel apoiado no chão pode escorregar e tombar de verdade (inclusive com um puxão de 5 kgf no topo). O módulo só é baixado quando a física é ligada (~4,3 MB, 1,7 MB com gzip).

A estática é instantânea e conservadora; a física mostra o que acontece de fato. Exemplo: no criado-mudo com as duas gavetas abertas, a estática diz que tomba com 22 kg, mas na física a gaveta de baixo encosta no chão e escora o móvel.

**O que dá e o que não dá:** tudo isso são estimativas de oficina, com propriedades médias por família de material (MDF, MDP, compensado, pinus…) e margem de segurança 3. Servem para comparar opções e achar pontos fracos. Não certificam o móvel: o resultado real depende da chapa, da umidade, da execução e da parede (as buchas consideram alvenaria maciça; drywall e tijolo furado seguram bem menos).

**E WebAssembly?** Hoje não é necessário: a análise de um móvel com centenas de peças roda em bem menos de 1 ms em TypeScript. WASM (Rust compilado) passa a valer quando houver:

1. o mesmo motor na API, para validar no servidor e gerar plano de corte e PDF sem duplicar regras;
2. otimização de plano de corte mais pesada (guilhotina, sentido do veio, lotes com muitos móveis). O encaixe atual (MaxRects, `front/src/domain/production/`) roda em TypeScript em menos de 10 ms para 400 peças;
3. física dinâmica para simular quedas e tombamentos — **já em uso**, com o Rapier (WASM) no modo Testar;
4. elementos finitos, que são possíveis, mas exigem malha e propriedades calibradas e hoje não compensam.

A interface do motor (`analyzeFurniture(input, materials)`, pura e síncrona) já foi pensada para ser trocada por um módulo WASM sem mudar as telas.

## Assistente de projeto (chatbot)

O assistente é um agente do [Strands](https://strandsagents.com) rodando **na API** (`api/src/services/assistant/`), com o modelo da Mistral (`mistral-large-latest` por padrão). Ele trabalha sobre o **rascunho aberto no editor**, não sobre o banco:

1. O front manda a mensagem, o rascunho atual e os problemas que a análise do editor encontrou (`POST /api/furniture/{id}/assistant`).
2. O agente decide sozinho quais ferramentas usar: `list_materials`, `list_modules`, `add_module` (monta um módulo pronto na medida pedida), `get_furniture`, `add_parts`, `update_parts`, `remove_parts`, `add_mechanism` (dobradiça/corrediça), `update_furniture` e `check_furniture`. As ferramentas validam tudo (material existe e é da empresa, medidas, peça cabe na chapa ou barra, peças que se atravessam, peças soltas sem ligação com o chão ou a parede) e devolvem os erros para o modelo corrigir.
3. A resposta volta em streaming (Server-Sent Events): o texto, cada ação ("Adicionou 4 peças") e o rascunho novo a cada mudança. O 3D acompanha em tempo real.
4. Nada é salvo sem você: a resposta inteira vira **um passo de desfazer** (`Ctrl+Z`) e o móvel só vai para o banco quando você salva. A conversa fica guardada por móvel (`assistant_conversations`); **Nova conversa** apaga o histórico, não o móvel.

Configuração em `api/.env`: `MISTRAL_API_KEY` (obrigatória), `MISTRAL_MODEL`, `MISTRAL_MAX_TOKENS`, `MISTRAL_REASONING_EFFORT` e `MISTRAL_BASE_URL`. O limite inclui o raciocínio do modelo, e o `mistral-large-latest` sempre raciocina antes de responder: por isso os padrões são 32768 tokens e raciocínio `low` (deixe `MISTRAL_REASONING_EFFORT=` vazio para modelos que não raciocinam). A Mistral é chamada pela API compatível com OpenAI do Strands; o Martellus tira o `stream_options` e manda `max_tokens`, que é o que a Mistral aceita. Quando a Mistral limita a chave (429) ou a rede falha, a API tenta mais 2 vezes, com 2 s e 4 s de espera, e então mostra o erro no chat.

**Limites:** o Strands para Rust ainda é uma prévia (0.1) e a API dele pode mudar. O agente confere geometria, estoque e apoio, mas a análise completa (fixações, flecha, tombamento) roda no front: ela chega ao agente como a lista de problemas do editor a cada mensagem.

## Texturas e renderização

- Cada material pode ter uma das 20 texturas do catálogo (madeiras, pedras, metal, tecido) ou uma foto do usuário, com largura real em mm, sentido do veio, tinta e brilho. No 3D a foto aparece sempre em escala real. O piso dos cômodos usa o mesmo catálogo.
- **Renderizar** (menu ⋮ do designer e cabeçalho da planta) abre a cena para fotografar: luz de estúdio, dia ou noite, ângulos prontos (na casa, também de dentro de cada cômodo) e saída em PNG. As **luminárias** da planta iluminam a cena; à noite, com elas acesas, quase não entra luz de fora. O modo **Rápido** é instantâneo; o **Realista** segue os raios de luz (path tracing) e precisa de uma placa de vídeo com WebGL 2.
- As texturas são CC0 (Poly Haven e ambientCG): origem de cada uma em `front/public/textures/CREDITS.md`.

## Modelos 3D

- **Poly Haven** vem integrado: a API lista o catálogo de interiores (guardado por um dia) e o navegador baixa o modelo direto de lá. Tudo é CC0.
- **Outros sites**, baixando o arquivo e enviando: [Kenney Furniture Kit](https://kenney.nl/assets/furniture-kit) (CC0), [KayKit Furniture Bits](https://kaylousberg.itch.io/furniture-bits) (CC0) e [Sketchfab](https://sketchfab.com) (exige conta; a licença muda por modelo).
- Limite de 60 MB por modelo. Texturas KTX2 não são aceitas.

## Importar materiais

Em **Materiais → Importar**, um agente do Strands lê um link, fotos e prints, planilhas (Excel, CSV, ODS), PDF, Word ou texto colado e devolve os materiais para revisão. Nada é salvo antes de o usuário conferir; o que já existe é reconhecido e atualizado.

- Lojas que bloqueiam leitura automática (a Leroy Merlin é uma delas) não são contornadas: a tela oferece colar o conteúdo da página ou mandar um print.
- Usa a mesma `MISTRAL_API_KEY` do assistente. PDF e Word passam pelo OCR da Mistral (`MISTRAL_OCR_MODEL`).

## MCP

A API também é um servidor MCP em `/api/mcp`: Claude Code e outros clientes MCP criam e editam móveis, materiais e plantas da empresa em que a conexão foi criada, e montam módulos prontos (`list_modules`, `build_modules`). Cada ferramenta é um handler anotado com `#[mcp::tool]`. A seção **Conectar via MCP** das Configurações (`/configuracoes/mcp`) gera o token e dá o passo a passo. Como expor mais ações: [`api/README.md`](api/README.md#mcp).

## Deploy

Cada push na `main` roda os testes no GitHub Actions (`.github/workflows/ci.yml`, também em pull requests). Se passarem, compila três imagens, publica-as no GHCR (`prego-api`, `prego-front` e `prego-site`) e chama o webhook do Dokploy (secret `DOKPLOY_WEBHOOK_URL`). O compose de produção é o [`docker-compose.production.yml`](docker-compose.production.yml).

- O domínio aponta para `prego-front`, porta 8080; o nginx encaminha `/api` para a API.
- Variáveis obrigatórias: `APP_KEY`, `APP_URL` e `DATABASE_URL` (PostgreSQL). Para o assistente, `MISTRAL_API_KEY`.
- O site tem o domínio dele, no serviço `prego-site`, porta 8080. Defina `SITE_URL` (o endereço do site); "Entrar" e "Criar conta" levam ao `APP_URL`. Sem `SITE_URL` o deploy para e avisa.
- Para enviar e-mails, defina `MAIL_MAILER=resend`, `RESEND_API_KEY` e `MAIL_FROM_ADDRESS`, e `CONTACT_ADDRESS` para o formulário de contato do site. O container da API também processa a fila; teste com `martellus-api mail:test <e-mail>`.
- O projeto se chamava Prego. Serviços, imagens e volume mantêm `prego-*`: as imagens seguem o nome do repositório no GitHub, e trocar o volume perderia os arquivos enviados.
- As migrations rodam quando a API inicia. Os seeders não: a conta de demonstração tem senha pública.
- Administrador do catálogo: no container da API, `martellus-api user:admin <e-mail>`.

## Próximos passos sugeridos

1. **Plano de corte no Rust** — o plano de corte (chapas e barras, com desenho, CSV e impressão) já existe no front; falta movê-lo com o orçamento para a API e evoluir para corte guilhotinado, e sentido do veio.
2. **Mais módulos** — cantos em L, guarda-roupa com portas de correr, estantes de metal; uma tela que monte a receita sem escrever JSON; furação.
3. **Editor de planta** — cômodos que não sejam retângulos, portas e janelas em paredes soltas, cotas na planta, arrastar portas e janelas direto no 3D, móveis de canto.
4. **Renderização** — textura nas paredes, luminárias dentro dos móveis (LED em armário) e renderização no servidor para quem não tem placa de vídeo.
5. **Contas** — confirmar o endereço de quem se cadastra; mensagens de validação em português em todos os formulários (hoje só login/cadastro).
6. **Exportações** — a lista de materiais e o plano de corte do móvel já saem em CSV e PDF (impressão); também da casa inteira ou dos móveis escolhidos; falta a exportação do modelo 3D (OBJ/GLB).
7. **Peças inclinadas** — já giram em qualquer ângulo; falta calcular a flecha de prateleiras inclinadas, guardar a inclinação ao salvar uma peça só na paleta e fazer o assistente reajustar o móvel ao trocar o material, como o designer faz.
8. **Motor de análise em Rust** — portar `front/src/engine` e `front/src/domain` para um crate compartilhado (API + WASM no front), junto com o plano de corte. Isso também deixa o assistente usar a análise estrutural completa como ferramenta.
9. **Assistente** — aceitar foto ou esboço do móvel (modelos de visão da Mistral), sugerir trocas de material pelo custo e montar a planta da casa por conversa.
