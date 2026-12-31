# Martellus — Front

SPA do Martellus em **Vue 3 + TypeScript + Vite**, com **Tailwind CSS v4**, **shadcn-vue** (sobre reka-ui), **Pinia**, **Vue Router** e **three.js**.

## Rodando

```bash
cp .env.example .env   # VITE_API_URL=http://127.0.0.1:8000/api
npm install
npm run dev            # http://localhost:5173
npm run build          # type-check (vue-tsc) + build de produção
npm test               # testes (vitest): motor de análise, domínio, orçamento e as sessões dos editores (happy-dom)
npm run preview        # serve o build
```

A API (`../api`) precisa estar rodando: **todas as telas usam a API**. Em modo dev, a tela de login oferece o botão **"Usar conta de demonstração"** (`demo@martellus.test` / `password`, criada pelo seeder da API).

## Dados e API

- Tudo pertence à **empresa** em que se trabalha (`stores/auth.ts`): `ApiClient` manda `X-Tenant` em cada pedido, e trocar de empresa esvazia as coleções e remonta a tela (`layouts/WorkspaceGate.vue`). A empresa fica guardada por aba do navegador, para uma aba nunca gravar na empresa aberta em outra.
- Uma empresa nova só tem o catálogo compartilhado; o painel e **Configurações** têm **Adicionar dados de exemplo** (`POST /api/sample-data`).
- **Os tipos vêm da API:** `src/types/api.ts`, `src/engine/rules.ts` e os JSON de `src/test/fixtures/` são escritos por `laravel front:contract` (em `../api`). Não edite à mão.
- `src/api/` é o cliente HTTP:
  - `ApiClient`: fetch com token Bearer, JSON e erros. Um `401` desloga e manda para `/login?redirect=…`.
  - `ResourceClient<T, Input>`: o CRUD de um recurso; `CatalogClient`, o do catálogo compartilhado (mudar um registro de todos cria a versão da empresa).
  - `BuildClient`: pede à API a montagem de módulos e peças.
  - `AssistantClient`: o assistente de projeto. A resposta vem em streaming (Server-Sent Events) por `ApiClient.stream()`, com `fetch`, porque o `EventSource` não manda o token nem corpo de POST (`src/api/eventStream.ts` lê os eventos).
  - `ApiError`: erro de rede, de validação (422) ou do servidor, com `describe()` para os toasts.
  - `StoredValue`: onde ficam o token (`localStorage`, chave `designeron:token`) e a empresa atual.
- `src/stores/` usa `ResourceCollection<T, Input>`: carrega a lista uma vez e a mantém igual ao que a API responde a cada criação, edição e exclusão. `CatalogCollection` faz o mesmo com os registros compartilhados, pela `key`. As páginas esperam os dados com `useLoader` + `<LoadGate>` (carregando, ou erro com "tentar de novo").
- Os editores trabalham num **rascunho** (`DocumentEditor<T>`): cópia do documento com desfazer/refazer, estado "não salvo", salvar pela API com toast de erro, descartar e aviso ao sair com alterações pendentes.

## Estrutura

```
src/
  modules/                  # uma pasta por funcionalidade
    auth/                   # LoginPage, RegisterPage, ForgotPasswordPage, ResetPasswordPage, useAuthForm + components/
    dashboard/              # DashboardPage
    tenant/                 # TenantSection e PeopleSection (seções das Configurações), NoTenantPage, useTenantActions + components/ (pessoas, convites)
    materials/              # MaterialsPage, MaterialDraft (regras do formulário), MaterialImport + components/ (MaterialFormDialog, TextureFields, ImportMaterialsDialog)
    furniture/              # FurniturePage, FurnitureDesignerPage, ModuleDesignerPage (/modulos/:key), AssistantChat
      designer/             # o que o designer faz, em classes (ver Designer de móvel)
      components/           # FurnitureDesigner, DesignerHeader/Sidebar/Canvas/Inspector/Dialogs, AddPalette, AssistantPanel…
    catalog/                # CatalogPage (/modulos): os módulos da empresa e os que vêm prontos + components/
    admin/                  # AdminPage (/administracao): o catálogo de todas as empresas + components/
    house/                  # HousePage, HouseAssemblyPage
      editor/               # o que o editor da casa faz, em classes (ver Montagem da casa)
      components/           # HouseEditor, HouseHeader/Sidebar/Inspector/Dialogs, HouseViewport, inspetores…
    mcp/                    # McpSection (seção das Configurações): gera o token e mostra a configuração de cada cliente MCP (clients.ts)
    settings/               # SettingsPage (/configuracoes), sections.ts (as seções, de onde saem o menu e as rotas), useSettingsForm + sections/ e components/
    errors/                 # NotFoundPage
  layouts/                  # AppLayout, WorkspaceGate + components/ (AppSidebar, TenantMenu, UserMenu)
  components/               # SÓ o que é usado por mais de um módulo
    editor/                 # a base dos dois editores (ver Base dos editores): tela, cabeçalho, abas, barra de ferramentas, seções, diálogos de opções, cartões de problema
    catalog/                # filtro e lista de cômodos, campos e medidas de módulo e de peça
    ui/                     # componentes do shadcn-vue
  domain/                   # regras do negócio em classes, sem Vue nem three.js
    material/               # MaterialSpec, o que cada tipo exige (requirements) e seções (CrossSection: chapa, tubo, cantoneira…)
    standards/              # Standards e HardwareCatalog: resistência das famílias e cargas das ferragens, vindas da API
    furniture/              # FurnitureDocument (operações no rascunho do móvel), geometry (girar, inclinar, esticar uma face), GroupStretch (esticar várias peças), MaterialRefit (trocar o material), EndTrim (pontas de peça inclinada) e normalização para a API
    pieces/                 # onde cada peça entra: FurnitureSpace (os vãos do móvel), anchors (uma estratégia por lugar), PiecePlacer
    modules/                # encaixe de um módulo num móvel (insertion) e conversão móvel ↔ módulo (details)
    house/                  # FloorPlan, Wall, WallOpening, Footprint, regras (HouseRule), HouseAnalyzer, PlacementConstraints, HouseDocument
    production/             # CutPlan, SheetNester (chapas), BarCutter (barras), BillOfMaterials, EdgeBanding (fita de borda) e exportação CSV
  engine/                   # análise do móvel: juntas (JointDesigner + estratégias), apoio, estrutura, quadros metálicos, cinemática
  physics/                  # física em tempo real com Rapier (WASM, carregado sob demanda)
  composables/              # DocumentEditor, EditorView, ObjectActions, useShortcuts (base dos editores), useLoader, useAttempt (salvar/excluir com aviso de erro), useMoney, useModuleBuild (um módulo sendo ajustado), desenhos da paleta, useTheme
  api/                      # cliente HTTP (ver acima)
  stores/                   # Pinia: auth (pessoa e empresa) + coleções da API
  lib/                      # orçamento (estimate), desenhos dos ícones (shapes), opções com ícones, formatação, contas comuns (numbers: arredondar a 0,1 mm, limitar) e o pior problema de cada peça (problems)
  three/                    # cena, paleta clara/escura, móvel → Group, casa → Group, miniaturas, ObjectLayer (modelos 3D nos dois editores), useThreeViewport
  test/fixtures/            # dados de exemplo usados nos testes
  types/                    # api.ts (gerado pela API) e o pouco que é só do front
  router/                   # rotas + guard de autenticação
```

**Regra dos componentes:** cada página fica em `modules/<módulo>/<Módulo>Page.vue`, e os componentes usados só por esse módulo ficam em `modules/<módulo>/components/`. Um componente só sobe para `src/components/` quando um segundo módulo passa a usá-lo (ex.: `EstimatePanel`, `IssueCard` e `EditorHeader` servem ao designer de móvel e à montagem da casa; `SearchField` é o campo de busca de todas as listas).

**Inspetores:** escolhas com poucas opções são botões com ícone (`IconToggleGroup`, com o nome no tooltip). Quando há muitas, o campo vira um botão que abre um diálogo com cartões agrupados (`OptionPicker` / `OptionGrid`; materiais em `MaterialPicker`, com busca). Os catálogos de opções ficam em `src/lib/options.ts`.

**Campos de número** (`NumberField`): o valor só vale ao sair do campo, com `Enter` ou nas setas, nunca a cada dígito: digitar 4200 não pode passar por 4 e encolher as portas. Clicar no 3D também sai do campo, antes de mudar a seleção.

**Moeda:** escolhida em Configurações entre todas as moedas ISO 4217 que o navegador conhece (`src/lib/currency.ts`, nomes e símbolos pelo `Intl`). Nos componentes, todo valor passa por `useMoney()`, que já sabe a moeda; trocar a moeda não converte preços.

**Marca:** as cinco cores do `DESIGN.md` estão no alto de `src/style.css` (`--brand-…`), e as outras cores da interface são misturas delas (`color-mix`): trocar uma das cinco muda o app todo. Ficam de fora, e são trocados à mão, o 3D (`src/three/theme.ts`, que inclui o laranja da seleção), o `public/favicon.svg` e o `theme-color` do `index.html`. A cor primária exata (`brand-primary`) vai no logo e nos ícones; `primary`, que leva texto em cima, é um tom mais escuro, e em texto, ícone e borda ela escurece no tema claro e clareia no escuro, sempre para dar leitura. `cream` é o quase branco que vai por cima das cores da marca; `selected` é o que está escolhido (lista, opção, ferramenta em uso); `secondary` e `brand-tertiary` são os tons de apoio (etiquetas, `IconTile`). O logo é o martelo do `AppLogo` (o mesmo desenho de `public/favicon.svg` e do site); o `NailIcon` é só para pregos de verdade. O fundo do 3D é mais neutro que o da página, para não mudar a cor da madeira.

**Cantos:** levemente arredondados, e todos saem do `--radius` (0,5rem) de `src/style.css`: `rounded-md` em etiquetas e botões pequenos, `rounded-lg` em botões, campos e itens de menu, `rounded-xl` em cartões, diálogos e painéis. `rounded-full` é só para o que é mesmo redondo: bolinhas de cor, chave, controle deslizante e opção de rádio.

**Tema:** claro, escuro ou do sistema (`useTheme`; botão no cabeçalho dos editores e no menu lateral). O 3D tem uma paleta para cada tema (`src/three/theme.ts`): fundo, grade, luz, paredes, cotas, rótulos e arestas das peças.

## Base dos editores

O designer de móvel e a montagem da casa são a mesma tela com conteúdo diferente. O que é igual existe uma vez só:

| Peça | Cuida de |
| --- | --- |
| `DocumentEditor` | rascunho, desfazer/refazer, salvar, descartar, aviso ao sair; um arraste inteiro (`gesture`) é um passo só |
| `EditorView` | vista, abas, diálogo aberto, painéis e se os avisos colorem o 3D (`problems`, guardado no navegador; os contadores do cabeçalho ficam) (`DesignerView` e `HouseView` acrescentam o que é de cada um) |
| `ObjectActions` | inserir, mudar, clonar, girar e remover os modelos 3D importados |
| `useShortcuts` | teclas simples e com `Ctrl`, caladas enquanto se digita |
| `EditorLayout` · `EditorHeader` · `EditorTabs` · `ToolBar` / `ToolButton` · `EditorContextMenu` | a tela: painéis que mudam de largura, cabeçalho com o menu ⋮, abas, ferramentas e botão direito |
| `useThreeViewport` · `ObjectLayer` | a cena, a câmera e os modelos 3D nela |

Cada editor tem uma **sessão** com as classes dele, que a tela cria e os componentes pegam com `useDesigner()` ou `useHouseSession()`. Por isso os painéis não recebem o rascunho por props nem devolvem mudanças por eventos.

Ficam separados, porque as regras são mesmo outras: a seleção (várias peças, ligações e fixações de um lado; um móvel, cômodo, abertura ou luz do outro), o encaixe ao arrastar (faces das peças em três eixos; paredes e passagens no plano), as ferramentas (fixar e esticar; construir) e as análises (`engine/`; `domain/house/`).

## Designer de móvel

Abre em tela cheia, sem o menu lateral (`meta.layout: 'editor'` na rota). À esquerda, três abas: **Peças** e **Módulos**, com o que dá para adicionar, e **Lista**, com as peças do móvel agrupadas por função. No centro, o 3D. À direita, o inspetor com as abas **Peça · Móvel · Fixação · Análise · Custo**. Embaixo, uma barra de status.

`FurnitureDesigner.vue` só junta as áreas da tela; o que elas fazem está em classes, em `modules/furniture/designer/`:

| Classe | Cuida de |
| --- | --- |
| `Designer` | a sessão: rascunho, salvar, descartar; reúne as outras (`useDesigner()` nos componentes) |
| `FurnitureSubject` / `ModuleSubject` | o que está sendo editado, um móvel ou um módulo do catálogo, e como se salva |
| `DesignSelection` | peças, modelo 3D, ligação ou fixação selecionada |
| `DesignAnalysis` | análise, orçamento, alertas e marcas de ferragem do rascunho |
| `DesignerView` | a `EditorView` com a ferramenta e as camadas do móvel |
| `PartActions` | o que se faz com as peças (com os modelos 3D, `ObjectActions`) |
| `PaletteActions` | adicionar peças e módulos, um clique de cada vez |
| `CatalogActions` | guardar peças do móvel como módulo ou como peça da paleta |

| Atalho | Ação |
| --- | --- |
| `1` `2` `3` `4` | Vista 3D, frente, lado, topo |
| `G` · `E` · `S` | Mover · girar (anéis, de 15° em 15° com o ímã e de 1° em 1° sem ele) · esticar (setas nas faces) |
| `R` / `Shift+R` | Girar a peça 90° em torno do eixo vertical / do eixo X |
| `F` `C` `X` `A` `M` | Liga/desliga fixações, cotas, raio-X, avisos (peças com problema coloridas) e ímã (encaixa nas faces ao arrastar) |
| `Home` | Enquadrar |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Desfazer / refazer |
| `Ctrl`/`Shift` + clique · `Ctrl+A` | Somar ou tirar uma peça da seleção · selecionar todas |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | Copiar, recortar e colar peças, também em outro móvel |
| `Ctrl+Shift+V` | Colar exatamente onde a peça copiada estava, sem o deslocamento de 50 mm |
| `Ctrl+D` · `Delete` · `Esc` | Clonar · excluir · tirar a seleção |
| Botão direito numa peça | Menu com copiar, recortar, colar, clonar, girar nos 3 eixos, selecionar iguais, salvar como modelo e excluir |
| Botão direito no vazio | Colar, selecionar tudo, enquadrar, BOM e renderizar |
| `[` · `]` | Esconder/mostrar o painel esquerdo · direito |
| `Ctrl+S` | Salvar |
| `T` | Entrar/sair do modo Testar (`Esc` também sai) |

Os painéis laterais mudam de largura arrastando a borda (com mínimo) e se escondem pela aba no meio da borda. O tamanho fica salvo no navegador, por editor (`components/editor/EditorLayout.vue`, usado também na planta). O menu **⋮**, no canto superior direito, reúne BOM e plano de corte, exportar, salvar como módulo, peças da paleta e os painéis. O **assistente** é o ícone flutuante no canto inferior direito do 3D (veja abaixo).

### Exportar e importar

Em `/moveis`, **Importar / exportar** lê um arquivo ou exporta todos os móveis; o menu de cada cartão e o **⋮** do designer exportam um só (no designer, como está na tela, salvo ou não).

- O arquivo `.martellus` (`modules/furniture/FurnitureFile.ts`) é um ZIP com `moveis.json` (móveis, materiais, fitas de borda e modelos 3D que eles usam), as fotos dos materiais e os GLB. Serve para outra empresa ou outra instalação. O estoque não vai junto; o preço vai.
- Na importação (`FurnitureImport.ts`), um material com o mesmo nome e as mesmas medidas é o da empresa, com o preço dela. Só o que falta é criado, e a tela mostra o quê antes de começar. Se parar no meio, **Importar** continua de onde parou.
- Mudou o formato de um jeito que versões antigas não leem? Aumente `VERSION`: elas avisam em vez de importar errado.

### Várias peças de uma vez

Com mais de uma peça selecionada (`PartSelection`), mover, girar, esticar, clonar e excluir valem para o conjunto, e o inspetor mostra o que elas têm em comum (medidas, posição, material, função). Cada arraste é um único passo de desfazer.

- **Esticar o conjunto** (`domain/furniture/GroupStretch.ts`): espessura de chapa e seção de tubo não mudam; quem estica é o vão entre elas. Alargar um armário inteiro leva a lateral junto e aumenta prateleiras, base e tampo.
- **Digitar uma medida** no inspetor deixa todas iguais, pulando as peças em que aquela medida é a espessura ou a seção.
- **Clonar** leva junto a dobradiça ou a corrediça quando todas as peças dela foram selecionadas.

### Folgas e fita de borda

- **Portas e frentes** (`engine/gaps.ts`): a folga entre frentes (padrão 3 mm) e na borda do móvel (1,5 mm) vem das Configurações e vale para as peças e os módulos adicionados, o gerador, a análise e o assistente. Porta sem folga vira alerta com o botão **Ajustar folga**.
- **Corrediças** (`engine/drawers.ts`): a **folga mínima horizontal** é de cada peça da paleta ou mecanismo (vazio = 12,7 mm por lado). Fora dela, a análise oferece **Ajustar caixa às corrediças**. O trilho aparece no 3D e corre com a gaveta.
- **Fita de borda** (`domain/production/EdgeBanding.ts`): a espessura da fita fica no material, e as bordas com fita em cada peça. A medida da peça é a final; o corte desconta a fita, e os metros de fita entram no orçamento.

### Girar e esticar peças

Uma peça gira em **qualquer ângulo**, em torno do próprio centro e sem descer abaixo do chão. O ângulo fica em `rotation` (X, depois Y, depois Z), e medidas, posição, cortes, fita e fixações continuam os da peça reta. Giro de 90° não vira ângulo: as medidas trocam de eixo.

- **Girar:** gizmo de anéis (`E`), tecla `R` / `Shift+R`, ou na aba **Peça → Medidas**. Ali, barras (metalon, perfil) têm **Direção da barra** (na largura, em pé, na profundidade) e chapas têm **Posição da chapa** (de lado, deitada, de frente), além da seção **Giro e inclinação**: passo de 15°, 30°, 45° ou 90° para os dois lados de cada eixo, os ângulos digitados e **Endireitar**.
- **Pontas de peça inclinada** (`domain/furniture/EndTrim.ts`): **Ajustar pontas às vizinhas** corta e estica as pontas até encostarem rente na peça mais próxima (até 400 mm) ou no chão. Uma ponta que encontra uma face inclinada em duas direções não sai com um corte só e fica como está.
- **Esticar:** com `S`, cada face que pode mudar ganha uma seta. Arrastar a seta move só aquela face, e a face oposta fica onde está. Com o ímã ligado, a face encaixa nas faces das outras peças, no chão e na parede (10 mm). Um rótulo no topo mostra a medida enquanto arrasta.
- **Que faces esticam:** numa barra, só as pontas (o comprimento; a seção vem do material). Numa chapa, a largura e o comprimento, nunca a espessura. Peça sem material estica nos três eixos.
- A regra fica em `src/domain/furniture/geometry.ts` (`rotated`, `tilted`, `oriented`, `withFaceAt`, `stretchableAxes`), e a conta dos ângulos em `src/engine/rotation.ts`. `partBox` é a caixa em volta da peça como ela está; `ownBox`, a da peça reta. As setas são desenhadas por `src/three/ResizeHandles.ts`.

### Trocar o material

Trocar o material de uma peça, de uma seleção ou do móvel inteiro (aba **Móvel → Materiais das peças**) reajusta o móvel (`domain/furniture/MaterialRefit.ts`): a peça fica com a espessura ou a seção nova e as vizinhas encurtam, crescem ou andam para nada ficar solto nem por cima.

- As medidas de fora, as folgas de portas e corrediças e as faces alinhadas continuam iguais. Só portas e frentes mais grossas avançam.
- Divisórias e prateleiras engrossam pelo meio; o que está apoiado em outra peça engrossa para cima, e o rodapé fica com a altura que tinha.
- Cantos em 45° e pontas de peças inclinadas são cortados de novo.
- Cada eixo é resolvido por mínimos quadrados sobre uma lista de desejos com pesos (`WEIGHT`). Uma regra nova é mais um desejo.

### BOM e plano de corte

O item **BOM e plano de corte** do menu **⋮** (ou **BOM e plano de corte** na aba Custo) abre um diálogo com duas abas:

- **Lista de materiais:** peças iguais agrupadas em uma linha com código (`P1`, `P2`…), material, medidas e quantidade; materiais para comprar (chapas, barras, m², m) com o aproveitamento; ferragens previstas pela análise, com o que já está ou falta no orçamento (**Levar para o orçamento** acrescenta o que falta); acessórios e totais. Clicar numa peça fecha o diálogo e seleciona a peça no editor.
- **Plano de corte:** cada chapa desenhada com as peças no lugar (código e medida), refilo, aproveitamento e maior sobra; cada barra com a sequência de cortes e a sobra.
- **Exportar CSV** (lista de materiais ou plano de corte, com `;` e vírgula decimal, abre direto no Excel/LibreOffice) e **Imprimir / PDF** (A4, sempre no tema claro, lista e plano em páginas separadas).

Como o plano é feito (`src/domain/production/`):

- **Chapas:** `SheetNester` encaixa as peças com MaxRects, testando várias regras de posição e ordens (área, maior lado, perímetro…) e ficando com o resultado que usa menos chapas. Considera a **largura da serra** (Configurações, padrão 3 mm) entre as peças e **10 mm de refilo** em cada borda (`DEFAULT_TRIM_MM`). As peças podem girar, porque o modelo ainda não tem sentido do veio.
- **Barras:** `BarCutter` corta do maior para o menor, na primeira barra em que cabe, com a largura da serra entre os cortes.
- **Peça maior que o estoque:** vira pedaços (chapas emendadas ou barras soldadas) que entram no plano. Com a política **Alertar**, os pedaços ficam marcados e o orçamento mostra o alerta; com **Adicionar peça**, só um aviso.
- **O orçamento usa o plano:** o número de chapas e barras cobradas é o do plano de corte, então o custo e o desenho sempre batem. A **perda** das Configurações só entra no que é vendido por m² ou por metro e nos materiais sem medida de estoque. Vidro e outros materiais vendidos por m² são cobrados pela área, não pela chapa inteira.
- Com fita de borda, a lista mostra a medida de corte e a final, e o plano usa a de corte.
- Ainda não há sentido do veio; o refilo não é configurável na tela.

### Assistente

Um chat que monta e ajusta o móvel aberto. Dá para começar pelo botão **Assistente** no cabeçalho do designer ou por **Criar com assistente** em `/moveis`: esse diálogo pergunta o que construir, cria um móvel vazio e abre o designer com o pedido já enviado.

- Enquanto o assistente trabalha, o chat mostra cada passo ("Consultou os materiais", "Adicionou 4 peças"…), e o 3D muda a cada novo rascunho que chega.
- A resposta inteira vira **um passo** de desfazer: `Ctrl+Z` volta o móvel para antes da mensagem. Nada vai para o banco até você salvar.
- **Parar** interrompe o assistente; o que ele já fez fica no rascunho. **Nova conversa** apaga o histórico, não o móvel.
- A cada mensagem, o front manda o rascunho atual e os problemas da análise e do orçamento, e o assistente corrige o que for pedido.
- A conversa é guardada por móvel, então um móvel novo precisa ser salvo antes; o painel oferece **Salvar móvel**. Um móvel sem peças salva com 1 × 1 × 1 mm, porque a API exige um tamanho.
- Sem `MISTRAL_API_KEY` na API, o painel e o diálogo explicam o que configurar.
- Arquivos: `modules/furniture/AssistantChat.ts` (estado do chat e leitura dos eventos de cada resposta), `components/AssistantPanel.vue`, `components/AssistantRequestDialog.vue`, e `chatText.ts` + `ChatText.vue` (o pouco de Markdown das respostas, montado como elementos, nunca como HTML).

### Cortes em ângulo

- **Peça → Cortes em ângulo**: cada ponta pode ser reta, 45° ou outro ângulo, com o lado que fica inteiro.
- **Unir em 45°** (duas ou mais peças selecionadas): leva as pontas até o canto de fora e corta as duas. Vale para tubos, sarrafos e chapas.
- O corte aparece no 3D, no BOM e no plano de corte. O plano reserva o comprimento maior e não encaixa uma ponta inclinada na outra. A colisão de portas e gavetas e a física ainda usam a caixa inteira.

### Fixações manuais

A ferramenta **Fixar** (`P`, `useFastenTool.ts`) prende onde você clica: parafuso, parafuso com porca, rebite, solda, prego ou cavilha, com diâmetro e comprimento automáticos ou escolhidos. Arraste para mudar o lugar e `Del` para excluir. O ponto fica na peça clicada (`fasteners`).

### Modelos 3D (decoração)

- `components/models/ModelDialog.vue` serve ao móvel e à planta. `three/importing/` lê os arquivos (`ModelBundle`, `ModelImporter`), converte a unidade e empacota tudo num GLB; `three/models.ts` carrega e guarda os modelos na memória.
- O tamanho é proporcional: mudar uma medida muda as outras. `G` move, `E` gira, `S` muda o tamanho, `R` gira 90°, `Ctrl+D` clona e `Del` remove.
- As regras ficam em `domain/scene/`. Os modelos somem no modo Testar e não passam pela análise.

### Fixação configurável

- **Aba Móvel → Fixação padrão**: método para madeira (parafusos, minifix ou cavilhas) e para metal (solda ou parafuso com porca), espaçamento dos parafusos e dos pregos e distância das pontas.
- **Cada ligação** (aba Peça → Ligações, ou aba Fixação) tem um botão de edição que abre o **diálogo da ligação**: método, quantidade, diâmetro e comprimento. O resultado (ferragem, furação, avisos) é recalculado na hora. A ligação ganha o selo "personalizada", e **Voltar ao automático** desfaz.
- As escolhas ficam no móvel (`fastening` e `joint_overrides`) e são salvas na API.

### Metal

- Materiais podem ser **tubo/metalon** ou **perfil** (cantoneira, barra chata, U), com seção, medidas e espessura da parede. Chapas e vidro também têm família (aço, inox, alumínio, vidro…), que define densidade e resistência.
- O orçamento corta as barras pelo comprimento (barras de 6 m, com a perda da serra; ver **BOM e plano de corte**) e cobra por barra ou por metro.
- Ligações metal com metal saem soldadas (ou parafusadas / com cantoneira, conforme a fixação padrão). Tampo de madeira sobre quadro de metal é parafusado por baixo. A análise confere a flecha e a tensão das travessas e a flambagem das pernas.
- **Peças → Metal**: pés de metalon, quadro soldado e tubo avulso. O gerador automático faz mesas com estrutura de metalon.

### Adicionar peças

A aba **Peças** mostra um ícone com o formato de cada peça, com a parte que entra em laranja (`src/lib/shapes.ts`, desenhada das próprias caixas). São as que vêm prontas e as da empresa, criadas em **Criar peça** ou com **Salvar na paleta de peças** (aba Peça ou botão direito). **Gerenciar** edita todas: mudar uma pronta cria a versão da empresa, e **Restaurar** traz a original de volta. Medidas e material vazios vêm do móvel. Se tem comportamento (dobradiça ou corrediça), a peça já entra com o mecanismo.

Quem monta a peça é a API (`POST /api/builds`). O front decide **onde**: `FurnitureSpace` acha os vãos do móvel, cada `placement` tem a sua estratégia em `domain/pieces/anchors.ts`, e o `PiecePlacer` põe no lugar o que veio pronto.

Com um módulo selecionado, portas, gavetas, prateleiras e divisórias entram **nele**, e ele continua selecionado. Tampo, rodapé e pés seguem o móvel inteiro.

### Módulos

Partes de móveis já montadas, em quatro seções (**inferiores**, **aéreos**, **torres** e **móveis prontos**) e filtradas por cômodo (os sete que vêm prontos e os que a empresa criar em Configurações).

- **No designer**, a aba **Módulos** encosta o módulo no que já existe, à direita; os aéreos vão para a altura deles na parede. Cada peça guarda de que módulo veio (`module`, mostrado na lista, no BOM e no CSV), e um único desfazer tira tudo. Lado com lado de dois armários é parafusado.
- **Salvar como módulo**: no botão direito, no painel de várias peças (a seleção) ou no menu ⋮ (o móvel inteiro).
- **`/modulos`**: os **da empresa** podem ser abertos no designer (`/modulos/:key`), editados, duplicados, usados num móvel novo e excluídos. Mudar um dos **que vêm prontos** (medidas e opções, nome, ou as próprias peças no designer) cria a versão da empresa, com o selo **Personalizado**; **Restaurar original** a apaga. Qualquer um pode ser escondido do designer (`settings.hidden_modules`).
- Um módulo com **receita** continua ajustável a outras medidas e materiais. Mexer nas peças dele no designer o transforma em peças fixas.
- **Gerar automaticamente**, em `/moveis`, parte de qualquer módulo com receita.
- **Novo módulo para todos:** em `/administracao`, com o desenho do resultado ao lado da receita. O formato está em [`../api/README.md`](../api/README.md#marcenaria-receitas); `modules.test.ts` confere os que vêm de fábrica (sem erro estrutural, sem peça sobreposta e com as portas abrindo).

### Movimento e modo Testar

Na aba **Peça → Movimento** dá para pôr uma dobradiça ou uma corrediça na peça, escolher o lado das dobradiças, o ângulo máximo ou o curso e quantas dobradiças. **Testar** (`T`) deixa arrastar portas e gavetas, presas ao eixo ou ao trilho e parando ao bater em outra peça, com **Física em tempo real** (Rapier/WASM) opcional.

## Montagem da casa

`/montagem/:id` abre o editor da planta em tela cheia. `HouseEditor.vue` só junta as áreas da tela; o que elas fazem está em `modules/house/editor/`:

| Classe | Cuida de |
| --- | --- |
| `HouseSession` | a sessão: rascunho da planta e as outras classes (`useHouseSession()` nos componentes) |
| `HouseSelection` | móvel, cômodo, parede, abertura, luz ou modelo 3D selecionado |
| `HouseReport` | problemas da planta e orçamento de todos os móveis |
| `HouseView` | a `EditorView` com a ferramenta, a noite e as paredes inteiras |
| `PlacementActions` · `BuildActions` · `LightActions` | o que se faz com os móveis, com a construção e com as luzes |

A tela:

- **Esquerda**: catálogo de móveis (por categoria, com busca), modelos 3D e lista de cômodos (**+ Cômodo**).
- **Centro**: 3D ou planta (`1` / `2`). No 3D, as paredes são cortadas a 1,10 m para ver dentro; **paredes inteiras** (`W`) mostra a altura real, com portas e janelas. Na planta, portas aparecem com a folha e o arco de abertura, e janelas como vão na parede.
- **Direita**, aba **Seleção**:
  - **móvel**: posição, frente virada para (4 direções), ângulo livre, ±15°, altura do chão, **Encostar na parede mais próxima**, duplicar, abrir no designer e as restrições dele;
  - **cômodo**: nome, cor do piso, medidas, pé-direito, **+ Porta / + Janela / + Vão livre** e a lista de móveis;
  - **porta, janela ou vão**: tipo, parede, distância do canto, largura, altura, peitoril, lado da dobradiça e para onde abre.
- Abas **Restrições** (todos os problemas, com atalho para o móvel ou a abertura) e **Resumo** (números da planta e orçamento de todos os móveis juntos).
- **Construir** (barra embaixo, `buildTools.ts` / `useBuildTools.ts` sobre `PlanBuilder` e `PlanSnapper`): arraste para desenhar cômodos e paredes, clique na parede para pôr porta, janela ou vão, e **Demolir** abre ou fecha. Uma parede de um lado ao outro divide o cômodo; paredes que fecham um retângulo criam um; as outras ficam soltas. No cômodo selecionado, os pontos azuis arrastam as paredes, junto com o cômodo vizinho. `Shift` solta da grade.
- **Iluminação** (`domain/house/Lighting.ts`, `three/lights.ts`): a ferramenta **Luz** (`I`) põe a luminária onde você clica; no cômodo, **Auto** distribui plafons ou spots até o nível usual (300 lux em cozinha, banheiro, lavanderia e escritório; 150 nos outros). Arandelas vão para a parede mais próxima. **Noite** (`N`, só no 3D) mostra a casa iluminada só por elas. O lux é uma estimativa média. No editor e no modo Rápido, só as 16 fontes mais fortes iluminam, e as 8 primeiras fazem sombra; o Realista usa todas.
- **BOM e plano de corte** (menu ⋮, aba Resumo ou botão direito): junta todos os móveis da planta, ou só os marcados na lista por cômodo, num corte só (`ProductionBatch`). A lista diz de qual móvel é cada peça, também no CSV.

**Restrições** (`src/domain/house/rules.ts`, uma classe por regra):

| Regra | Nível |
| --- | --- |
| Fora dos cômodos · entra na parede · móveis se sobrepõem (na mesma altura) · não cabe no pé-direito | erro |
| Móvel de parede sem parede atrás · móvel de chão no ar · a porta bate no móvel · atrapalha a passagem · cobre a janela · sem espaço na frente para abrir portas e gavetas | alerta |

Com o **ímã** ligado (`M`), o móvel arrastado não atravessa paredes e gruda nelas a menos de 12 cm (`PlacementConstraints.constrain`). Ao **inserir** ou **duplicar**, ele vai para o lugar livre mais próximo (`freeSpot`): móveis de parede só ao longo das paredes, de frente para o cômodo; os de chão em qualquer ponto. Se não houver lugar, o editor avisa.

| Atalho | Ação |
| --- | --- |
| `1` / `2` | 3D / planta |
| `G` / `E` | Mover / girar (anel de 15° em 15°) |
| `R` / `Shift+R` | Girar 90° / voltar 90° |
| `M` · `W` · `A` · `Home` | Ímã · paredes inteiras · avisos (móveis e aberturas com restrição coloridos) · enquadrar |
| `Delete` · `Esc` | Remover móvel ou abertura · voltar / tirar a seleção |
| `V` `C` `P` `O` `J` `L` `I` `X` | Selecionar · cômodo · parede · porta · janela · vão · luz · demolir |
| `N` | Noite: só as luminárias iluminam |
| `Ctrl+C` / `Ctrl+V` | Copiar e colar um móvel (no cômodo selecionado, ou em outra planta) |
| `Ctrl+D` · `Ctrl+Z` / `Ctrl+Y` · `Ctrl+S` | Duplicar · desfazer / refazer · salvar |

## Texturas e renderização

- Catálogo em `domain/material/textures.ts`; arquivos em `public/textures/<nome>/` (cor, normal, rugosidade e miniatura), sempre com o veio na horizontal da imagem.
- `three/surfaces.ts` carrega e guarda os mapas; `three/uv.ts` calcula as coordenadas em milímetros, então a textura não estica com a peça.
- `three/render/content.ts` monta a cena a partir do móvel ou da casa (sem linhas nem rótulos, com vidro de verdade e cantos levemente arredondados) e `SceneRenderer.ts` desenha em modo rápido ou realista. O realista usa `three-gpu-pathtracer`, baixado só quando é escolhido e fixado na 0.0.28, a última com WebGL.

## 3D

- 1 unidade do three.js = 1 metro (as medidas vêm em mm e são divididas por 1000).
- Cada peça de um móvel é uma caixa posicionada pelo canto mínimo, e a frente do móvel aponta para +Z.
- Na planta, o móvel é posicionado pelo **centro** da sua projeção no piso, girado em torno de Y (0° = frente para baixo na planta) e erguido por `elevation_mm`.
- As paredes têm 60 mm e ficam por dentro do retângulo de cada cômodo. Uma abertura declarada num cômodo também fura a parede do vizinho encostado.
- `useThreeViewport` cuida do renderer, do resize (ResizeObserver), do loop de render, da troca de paleta do tema e do `dispose` ao desmontar. Na planta (câmera ortográfica, de cima) as sombras ficam desligadas.

Versões atuais: Vue 3.5, Vite 8, Tailwind 4.3, three 0.188, Pinia 4, Vue Router 5, TypeScript 6.
