# Martellus — API

API JSON do Martellus, feita com [Laravel for Rust](https://laravel.com/rust/docs) (`laravel-rust` 0.4, beta) e PostgreSQL.

## Rodando

Pré-requisitos: Rust ≥ 1.99, Node.js (só para o `nodemon`/`concurrently` do modo dev), o CLI `laravel` e o PostgreSQL do `docker-compose.yml` na raiz do repositório.

```bash
# na raiz do repositório
docker compose up -d

# dentro de api/
cp .env.example .env          # só na primeira vez
laravel key:generate          # só se APP_KEY estiver vazio
npm install
laravel migrate:fresh --seed  # cria as tabelas + dados de exemplo
laravel dev                   # http://127.0.0.1:8000 (recompila ao salvar)
```

O seeder cria o usuário **`demo@martellus.test`** com senha **`password`**, a empresa dele e uma marcenaria de exemplo. Empresas novas começam só com o catálogo compartilhado; o front pode chamar `POST /api/sample-data` para adicionar o mesmo exemplo à empresa atual.

Quem edita o catálogo compartilhado é um administrador: `laravel user:admin <e-mail>` (`--revoke` desfaz).

O assistente de projeto precisa de `MISTRAL_API_KEY` no `.env` (veja [Assistente](#assistente)); sem ela, as rotas do assistente respondem `503` e o resto funciona.

Sem o CLI `laravel`, use `cargo run -- <comando>` (ex.: `cargo run -- migrate`) e `npm run dev`.

## Autenticação

A API é stateless e usa **token Bearer** (o front roda em outra origem, então não usamos cookie de sessão):

1. `POST /api/auth/register` (`name`, `email`, `password`, `password_confirmation`) ou `POST /api/auth/login` (`email`, `password`) devolvem `{ token, user, tenants, invitations }`. O cadastro abre uma empresa para a pessoa (`tenant_name`, opcional; sem ele, o nome dela).
2. As demais chamadas enviam `Authorization: Bearer <token>`. Sem token válido a resposta é `401`.
3. Quem está em mais de uma empresa diz com qual trabalha no cabeçalho `X-Tenant: <id>`; sem ele, vale a primeira. O token de uma conexão MCP já é de uma empresa só.
4. `POST /api/auth/logout` revoga o token usado na requisição.

Os tokens ficam na tabela `api_tokens` apenas como **hash SHA-256** (o texto puro só aparece na resposta do login/cadastro). O guard está em `src/http/guards.rs`. Login e cadastro têm limite de 10 requisições por minuto por IP. Um login com e-mail inexistente leva o mesmo tempo que uma senha errada, para não revelar quais e-mails estão cadastrados.

**Senha esquecida:** `POST /api/auth/password-resets` (`email`) manda um link que vale 60 minutos e uma vez, e responde `204` exista ou não a conta. `PUT` na mesma rota (`token`, `email`, `password`, `password_confirmation`) troca a senha e encerra todos os logins; as conexões MCP continuam.

## E-mails

As mensagens estão em `src/mail.rs` e os textos em `resources/views/mail/`. Vão para a fila, então precisam do worker (`laravel dev` já o inicia; em produção, o `docker-entrypoint.sh`).

| Variável | Para quê |
| --- | --- |
| `MAIL_MAILER` | `resend` envia; `log` (padrão) só escreve no log |
| `RESEND_API_KEY` | Chave do Resend |
| `MAIL_FROM_ADDRESS` | Remetente, de um domínio verificado no Resend |
| `CONTACT_ADDRESS` | Quem recebe as mensagens do site |
| `FRONT_URL` | Endereço do front, para os links. Sem ele, vale o `APP_URL` |

`laravel mail:test <e-mail>` envia na hora, sem fila, e mostra o erro.

## Endpoints

Tudo fica sob `/api` e responde JSON. Validação falha com `422 { message, errors }`. Só as rotas `/api/auth/register`, `/api/auth/login`, `/api/auth/password-resets`, `/api/mail`, `/api/contact-messages`, `GET /api/textures/{image}` e `GET /api/model-files/{file}` são públicas.

Tudo pertence a uma **empresa** (`tenant`), e todas as pessoas dela veem e mudam os mesmos registros: as listas trazem só o que é da empresa atual, o `tenant_id` vem sempre de quem pede (nunca do corpo) e um registro de outra responde `404`, como se não existisse. Peças, acessórios e modelos só aceitam materiais da empresa, e as plantas só aceitam móveis dela (`422` no campo).

| Método | Rota | O que faz |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Cria conta e empresa; devolve `{ token, user, tenants, invitations }` (`201`) |
| `POST` | `/api/auth/login` | Devolve o mesmo |
| `GET` | `/api/auth/me` | `{ user, tenants, invitations }` do token |
| `POST` | `/api/auth/logout` | Revoga o token atual (`204`) |
| `POST` `PUT` | `/api/auth/password-resets` | Pede o link para trocar a senha · troca (`204`) |
| `POST` | `/api/contact-messages` | O formulário de contato do site (`204`); `503` sem `CONTACT_ADDRESS` ou sem envio de e-mails; até 10 por hora por IP |
| `GET` | `/api/mail` | `{ configured }`: se os e-mails saem de verdade |
| `POST` | `/api/tenants` | Abre outra empresa, com quem pede como responsável |
| `GET` `PUT` `DELETE` | `/api/tenant` | A empresa atual: mostra, renomeia, fecha (`409` enquanto tiver móveis, plantas ou materiais) |
| `GET` · `PUT` `DELETE` | `/api/tenant/memberships` · `/{id}` | Pessoas: lista, muda o papel, tira (ou sai). O último responsável não sai (`409`) |
| `GET` `POST` · `DELETE` | `/api/tenant/invitations` · `/{id}` | Convites por e-mail (só responsáveis). A pessoa recebe um e-mail com o link; até 30 convites por hora |
| `PUT` `DELETE` | `/api/received-invitations/{id}` | Aceita ou recusa um convite recebido |
| `GET` | `/api/materials?kind=sheet` | Lista materiais (filtro opcional por tipo) |
| `POST` | `/api/materials` | Cadastra material |
| `GET` `PUT` `DELETE` | `/api/materials/{id}` | Mostra, atualiza, remove (`409` se algum móvel ou módulo usa o material) |
| `POST` | `/api/material-imports` | Lê materiais de `url`, `text` e/ou `files[]` (até 10 arquivos de 15 MB, 40 MB no total) e responde em SSE: `step`, `step_done`, `materials`, `warning`, `error`, `done`. Não salva nada; `503` sem chave da Mistral |
| `POST` | `/api/textures` | Recebe a foto de um material (campo `image`) e devolve o nome dela |
| `GET` | `/api/textures/{image}` | A foto. Pública, para o 3D poder carregá-la; o nome é aleatório |
| `GET` `POST` | `/api/furniture` | Lista / cadastra móveis (com `parts`, `mechanisms`, `accessories`, `fastening` e `joint_overrides`) |
| `GET` `PUT` `DELETE` | `/api/furniture/{id}` | Mostra, atualiza, remove |
| `GET` `POST` | `/api/part-templates` | Lista / cadastra peças da paleta |
| `GET` `PUT` `DELETE` | `/api/part-templates/{id}` | Mostra, atualiza (uma compartilhada ganha a versão da empresa), remove (volta a original) |
| `GET` `POST` | `/api/furniture-modules` | Lista módulos, já montados com os materiais da empresa / cadastra |
| `GET` `PUT` `DELETE` | `/api/furniture-modules/{id}` | Como nas peças. Os móveis que usaram o módulo não mudam |
| `GET` | `/api/module-summaries` | Só o que é cada módulo e o que dá para escolher (é o `list_modules` do MCP) |
| `GET` `POST` · `PUT` `DELETE` | `/api/room-types` · `/{id}` | Cômodos dos filtros; idem. `409` ao excluir um que está em uso |
| `POST` | `/api/builds` | Monta módulos, peças ou receitas em qualquer medida, sem salvar (`{ orders }`, até 60) |
| `GET` | `/api/standards` | Resistência dos materiais e capacidade das ferragens usadas nos cálculos |
| | `/api/shared/…` | O catálogo compartilhado, só para administradores: `furniture-modules`, `part-templates`, `room-types`, `hardware-specs` (CRUD) e `material-families/{id}` (`PUT`) |
| `GET` `POST` | `/api/houses` | Lista / cadastra plantas (com `rooms`, suas `openings`, `walls` soltas, `lights` e `placements`) |
| `GET` `PUT` `DELETE` | `/api/houses/{id}` | Mostra, atualiza, remove |
| `GET` `POST` | `/api/api-tokens` | Lista as conexões (sem os logins do front) / cria uma com `{ name }` e devolve `{ token }`, que não aparece de novo |
| `DELETE` | `/api/api-tokens/{id}` | Revoga |
| `GET` `POST` | `/api/scene-models` | Lista / guarda modelos 3D (GLB de até 60 MB, sem arquivos externos) |
| `PUT` `DELETE` | `/api/scene-models/{id}` | Renomeia, remove (`409` se algum móvel, módulo ou planta usa) |
| `GET` | `/api/model-files/{file}` | O GLB. Público, com nome aleatório |
| `GET` | `/api/model-library` · `/api/model-library/{model}` | Catálogo de interiores da Poly Haven e os arquivos de um modelo (guardados por um dia) |
| `GET` `PUT` | `/api/settings` | Configurações da empresa (criadas com os padrões na primeira leitura) |
| `POST` | `/api/sample-data` | Adiciona a marcenaria de exemplo à empresa (`201` com `{ materials, furniture, part_templates, houses }` = quantos criou) |
| `GET` | `/api/assistant` | `{ configured, model }`: se o assistente tem chave da Mistral |
| `GET` | `/api/furniture/{id}/assistant` | `{ configured, model, messages }`: a conversa do móvel, com o que o assistente fez em cada resposta |
| `POST` | `/api/furniture/{id}/assistant` | Manda `{ message, furniture, issues }` e recebe a resposta em **Server-Sent Events** (20 por minuto) |
| `DELETE` | `/api/furniture/{id}/assistant` | Apaga a conversa (`204`); o móvel não muda |
| `POST` | `/api/mcp` | Servidor MCP (veja [MCP](#mcp)); não aparece no `route:list`, porque é atendido antes do roteamento |

`laravel route:list` mostra a lista completa.

## Modelo de dados

- **Unidades**: comprimentos em milímetros (`*_mm`); dinheiro em `Decimal`, serializado como string (`"289.90"`).
- **Empresa** (`tenants`, `memberships`, `invitations`): `materials`, `furniture`, `houses`, `scene_models` e `settings` têm `tenant_id`. Uma pessoa pode estar em várias empresas, com o papel `owner` (responsável: cuida das pessoas e do nome) ou `member`. Cada empresa tem uma única linha de `settings`.
- **Catálogo compartilhado** (`part_templates`, `furniture_modules`, `room_types`): linhas sem `tenant_id` são de todos. Quando uma empresa muda uma delas, é criada uma linha dela com a mesma `key`, que esconde a original; apagar essa linha traz a original de volta. A resposta diz de quem é a versão em `origin`: `shared`, `customized` ou `own`. Aponte sempre pela `key`: o `id` muda quando a empresa cria a versão dela.
- **Padrões de cálculo** (`material_family_specs`, `hardware_specs`): densidade, rigidez e resistência por família, medidas e cargas de cada ferragem. Só administradores mudam.
- **Material** (`materials`): `kind` = `sheet` (chapa), `lumber` (madeira maciça), `tube` (metalon/tubo quadrado, retangular ou redondo), `profile` (cantoneira, barra chata, perfil U), `hardware` (ferragem), `finish` (acabamento), `other`; `unit` = `sheet`, `piece`, `meter`, `square_meter`, `liter`, `unit`. `length_mm` / `width_mm` / `thickness_mm` descrevem **uma peça do estoque** (ex.: chapa 2750×1830×15). `family` (obrigatória em `sheet`, `lumber`, `tube` e `profile`) = `mdf`, `mdp`, `plywood`, `osb`, `solid_wood`, `steel`, `stainless_steel`, `aluminum`, `glass`, `other`. Em `tube`/`profile`, `length_mm` é o comprimento da barra (ex.: 6000), `width_mm` a largura (ou o diâmetro) da seção, `section_height_mm` a altura da seção (`null` = igual à largura) e `thickness_mm` a parede; `section` (`square`, `rectangular`, `round`, `angle`, `flat`, `channel`) é obrigatória nesses dois tipos e proibida nos demais. `edge_band_mm` (0,1–5, só em `sheet` e `lumber`) é a espessura da fita de borda e `edge_band_material_id` a fita que entra no orçamento (um material `finish` da empresa). Ferragens (`hardware`) têm `hardware_kind` (`screw`, `bolt`, `nut`, `nail`, `rivet`, `dowel`, `minifix`, `pin`, `hinge`, `slide`, `bracket`, `wall_anchor`, `stay`, `weld`, `handle`, `other`), `diameter_mm`, `capacity_kg` e `pack_quantity` (quantas vêm pelo preço: 100 no cento, 2 no par). Nada é deduzido do nome.
- **Móvel** (`furniture`): `parts` é uma lista de caixas (`width/height/depth_mm` nos eixos X/Y/Z, posicionadas pelo canto mínimo `x/y/z_mm`; a frente do móvel aponta para +Z), cada uma com uma função (`role`: `structure`, `shelf`, `adjustable_shelf`, `back`, `door`, `drawer_front`, `drawer`; padrão `structure`), `module` (`{ uid, name }` do módulo de onde veio, ou `null`) e `banded_edges`, as bordas com fita (até 4 de `left`, `right`, `top`, `bottom`, `back`, `front`; as medidas da peça já incluem a fita). `accessories` são itens sem geometria (`material_id` + `quantity`). `mounting` (`floor`, `wall`, `floor_wall`; padrão `floor`) e `load_profile` (`light`, `medium`, `heavy`; padrão `medium`) alimentam a análise estrutural do front.
- **Corte** (`parts[].cuts`, até 6): `{ end, long_side, angle_deg }`, com `angle_deg` de 1 a 80 graus a partir do corte reto.
- **Giro** (`parts[].rotation`): `{ x_deg, y_deg, z_deg }`, de -180 a 180 (padrão 0), em torno dos eixos do móvel, primeiro X, depois Y, depois Z, pelo centro da caixa da peça. Medidas, posição, `cuts`, `banded_edges` e `fasteners` são os da peça antes de girar. Para giros de 90°, troque as medidas de eixo.
- **Fixação manual** (`parts[].fasteners`, até 100): um ponto numa face da peça, com tipo, diâmetro e comprimento (`null` = o front decide).
- **Modelo 3D** (`scene_models`) e onde ele aparece: `furniture.decorations` (até 100) e `houses.objects` (até 500), com `model_id` da empresa, posição (centro da base), giro e medidas. Só visual.
- **Fixação** (`furniture.fastening`): `{ wood_method, metal_method, screw_spacing_mm, edge_distance_mm, nail_spacing_mm }` — `wood_method` = `screws` | `minifix` | `dowels`, `metal_method` = `weld` | `bolts`, espaçamentos de 50–1000, 10–200 e 30–500 mm. Campos ausentes assumem `screws`, `weld`, `150`, `40`, `100`, e a resposta sempre traz os cinco.
- **Junta personalizada** (`furniture.joint_overrides`, até 1000): `{ key, method, count, diameter_mm, length_mm }`. `key` = `"<uidA>|<uidB>"`, duas peças diferentes do móvel em ordem crescente (comparação de strings), sem repetir no móvel; `method` (`screws`, `nails`, `dowels`, `minifix`, `groove`, `brackets`, `weld`, `bolts`, `glue`, `none`), `count` (0–500), `diameter_mm` (1–30) e `length_mm` (5–400) são opcionais (`null` = o front decide). Erros saem em `joint_overrides.N.key`.
- **Mecanismo** (`furniture.mechanisms`): `{ uid, kind, part_uids, anchor_uid, edge, limit, count, clearance_mm }`. `kind` = `hinge` (gira em torno da borda `edge` da primeira peça: `left`, `right`, `top`, `bottom`, `back`, `front`; `limit` em graus) ou `slide` (corre para +Z; `limit` em mm). `anchor_uid` é a peça fixa que recebe as ferragens; `count` (1–12) força o número de dobradiças; `clearance_mm` (0–40, `null` = 12,7) é a folga de cada lado da corrediça. A API recusa (`422`) peças que não existem no móvel, peça em dois mecanismos e mecanismo preso numa peça que ele mesmo move.
- **Peça da paleta** (`part_templates`): `role`, `placement` (onde entra: `side`, `divider`, `horizontal`, `shelf`, `back`, `front`, `gap`, `bay`…), `category` (grupo na paleta), `material_id` e medidas opcionais (`null` = do móvel), `behavior` (`none`, `hinge`, `slide`), `hinge_edge`, `limit` e `clearance_mm`. As que têm várias partes (par de portas, porta-garrafas, pés…) têm uma `recipe`. Apagar um material deixa `material_id` nulo nas peças que o usavam.
- **Módulo** (`furniture_modules`): `section` = `base` | `wall` | `tall` | `standalone`, `rooms` (chaves de `room_types`; vazia = todos) e **uma receita** (`recipe`, com `material_id`/`back_material_id` opcionais) **ou peças fixas**, com os mesmos campos e regras do móvel. `settings.hidden_modules` guarda as chaves dos que a empresa escondeu do designer.
- **Planta** (`houses`): `rooms` são retângulos no plano XZ (canto mínimo + largura/profundidade + pé-direito), cada um com o seu uso (`purpose`: `kitchen`, `bedroom`, `bathroom`…, que define a luz recomendada); `placements` posicionam móveis pelo **centro** da sua projeção no piso, com `rotation_deg` em torno de Y e `elevation_mm` (0–3000, padrão 0) = altura da base do móvel em relação ao piso (móveis suspensos).
- **Abertura** (`rooms[].openings`, até 50 por cômodo): `{ uid, kind, wall, offset_mm, width_mm, height_mm, sill_mm, hinge, swing }`. `kind` = `door`, `window`, `passage`; `wall` na planta (X → direita, Z → baixo): `top` = parede de Z mínimo, `bottom` = Z máximo, `left` = X mínimo, `right` = X máximo. `offset_mm` vai do início da parede (X mínimo em `top`/`bottom`, Z mínimo em `left`/`right`) até a borda da abertura; `width_mm` 200–6000, `height_mm` 200–3500, `sill_mm` (peitoril) 0–3000; `hinge` = `start` | `end` (padrão `start`), `swing` = `inward` | `outward` (padrão `inward`). A abertura precisa caber na parede (`offset_mm + width_mm` ≤ comprimento da parede → erro em `width_mm`) e abaixo do teto (`sill_mm + height_mm` ≤ pé-direito → erro em `height_mm`); `uid` não se repete no cômodo.
- **Parede solta** (`walls`, até 300): `{ uid, x1_mm, z1_mm, x2_mm, z2_mm, height_mm }`, com 120 mm de espessura centrados na linha, em qualquer ângulo. É a que não fecha um cômodo; não recebe aberturas.
- **Luminária** (`lights`, até 500): `{ uid, kind, x_mm, z_mm, height_mm, rotation_deg, length_mm, lumens, kelvin, on }`, com `kind` = `ceiling`, `spot`, `pendant`, `wall`, `floor` ou `strip`. `height_mm` é de onde sai a luz; `length_mm` só vale para `strip`.
- **Usuário / token** (`users`, `api_tokens`): cada login gera um token novo (um por dispositivo, nome em `device_name`).
- **Configurações** (`settings`, uma por empresa): `oversize_policy` = `alert` (avisa quando uma peça é maior que a peça de estoque) ou `add_piece` (soma peças extras de estoque); `waste_percentage` (perda de corte), `saw_kerf_mm` (espessura da serra) e `currency` (código ISO 4217 de 3 letras maiúsculas, padrão `EUR`; só muda a exibição e o que o assistente diz, os preços não são convertidos); `door_gap_mm` (padrão 3) e `edge_gap_mm` (padrão 1,5), de 0 a 20, são as folgas entre portas/frentes e na borda do móvel; `light_load_kg_m2`, `medium_load_kg_m2` e `heavy_load_kg_m2` são as cargas de `load_profile`.

## Marcenaria: receitas

`src/services/carpentry/` é o único lugar que monta caixas, gavetas e peças. O designer, o gerador, o assistente (`add_module`) e o MCP (`build_modules`) passam por ele.

- **`Recipe`**: o que montar, em JSON. `steps` são caixas (`cabinet`, com colunas e fileiras de portas, gavetas e nichos), peças (`board`), gavetas (`drawer`) e porta-garrafas (`bottles`). Tem ainda `params` (o que a pessoa escolhe, como o número de prateleiras), `variables`, `checks` (o que precisa ser verdade, com a mensagem) e `needs` (tubo ou vidro).
- **`Formula`**: um número ou uma conta sobre as medidas: `"W - 2 * t"`, `"has_tube < 1"`. Os nomes que existem estão no comentário de `Recipe`.
- **`Kit`**: os materiais da empresa para aquela montagem: chapa, fundo, madeira, tubo, vidro e folgas.
- **`Carpenter`**: junta receita, kit e medida (`Order`) e devolve um `Assembly` com peças, mecanismos e juntas.

O front só acha o lugar da peça no móvel e pede a montagem. Receitas são testadas antes de salvar: fórmula errada responde `422` em `recipe`. O catálogo inicial fica em `database/catalog/*.json` e entra no banco pela migração.

## Contrato com o front

```bash
laravel front:contract   # depois de mudar um model, uma entrada, uma regra ou o catálogo
```

Escreve `front/src/types/api.ts` (tipos TypeScript de tudo o que a API recebe e devolve), `front/src/engine/rules.ts` (as constantes de `src/support/rules.rs`: a tolerância de contato, os limites dos campos, a fixação padrão) e os dados dos testes do front. `tests/feature/front_contract.rs` falha enquanto eles estiverem desatualizados.

## Assistente

`src/services/assistant/` é um agente do [Strands para Rust](https://docs.rs/strands) (`strands` 0.1, prévia) com o modelo da Mistral:

- `Assistant` (singleton do container) monta o modelo a partir de `config::services::Mistral`: `MISTRAL_API_KEY`, `MISTRAL_MODEL` (padrão `mistral-large-latest`), `MISTRAL_MAX_TOKENS` (32768, inclui o raciocínio), `MISTRAL_REASONING_EFFORT` (`low`) e `MISTRAL_BASE_URL`. A Mistral é chamada pela API compatível com OpenAI do Strands, sem `stream_options` e com `max_tokens`. Limite de uso (429) e erro de rede são tentados 3 vezes, com 2 s e 4 s de espera.
- O agente não mexe no banco: ele muda um `Workbench` com o rascunho que o front mandou (`draft.rs`) pelas ferramentas de `tools.rs` (`list_materials`, `list_modules`, `add_module`, `get_furniture`, `update_furniture`, `add_parts`, `update_parts`, `remove_parts`, `add_mechanism`, `remove_mechanisms`, `check_furniture`). `inspection.rs` confere material, estoque, chão, parede, sobreposição e apoio.
- `POST` responde em SSE com os eventos `text {delta}`, `action {id, name, label}`, `action_done {id, ok}`, `draft {furniture}`, e no fim `done` ou `error {message}`. Só uma resposta completa é gravada em `assistant_conversations` (uma linha por móvel, com as mensagens no formato do Strands); `transcript.rs` as transforma no chat que o `GET` devolve.
- O prompt (`prompt.rs`) traz as convenções de eixos e de montagem, o resumo do móvel aberto e os problemas que a análise do front mandou em `issues`.
- Nos testes, `Assistant::fake(MockModel)` troca a Mistral por respostas roteirizadas (`app.swap(..)`), e `MISTRAL_API_KEY` fica vazia, para nunca chamar a API de verdade.

## Importar materiais

`src/services/material_import/` lê as fontes e as entrega a um agente do Strands, que devolve os materiais pela ferramenta `propose_materials`:

- **Link** (`pages.rs`): só endereços públicos, conferidos a cada redirecionamento, até 15 MB. O agente pode abrir até 5 outras páginas do mesmo site (`read_page`). Site que recusa vira `warning` com `blocked: true`.
- **Imagem**: vai direto ao modelo (visão). **PDF e Word**: OCR da Mistral (`MISTRAL_OCR_MODEL`, padrão `mistral-ocr-latest`). **Planilha**: lida aqui (`calamine`), em blocos de 40 linhas, até 1000.
- O conteúdo lido é tratado como dado: o agente só tem essas duas ferramentas e nenhuma grava no banco.
- `MaterialImporter::fake(..)` troca o modelo nos testes.

As fotos enviadas para textura ficam no storage e não são apagadas quando o material muda.

## MCP

`POST /api/mcp` é um servidor [MCP](https://modelcontextprotocol.io) (Streamable HTTP) com as ações do Martellus. Usa o mesmo token Bearer da API, e o cliente só vê os dados da empresa em que a conexão foi criada.

O jeito mais fácil de conectar é a seção **Conectar via MCP** das Configurações do front (`/configuracoes/mcp`): ela gera o token e mostra a configuração pronta para Claude Code, Cursor, VS Code e outros. Os tokens não têm prazo; a mesma seção os revoga. Pelo terminal:

```bash
claude mcp add --scope user --transport http martellus http://127.0.0.1:8000/api/mcp --header "Authorization: Bearer <token>"
```

**Expor um handler** é anotar com `#[mcp::tool]`. O comentário de documentação vira a descrição que o modelo lê:

```rust
/// Creates a house: its rooms, their doors and windows, and where furniture stands in them.
#[mcp::tool(name = "create_house")]
pub async fn store(user: Authenticated<User>, Valid(input): Valid<HouseInput>) -> laravel::Result<Created<House>> { .. }
```

- Os argumentos saem da assinatura: campos de `Valid<T>`/`Json<T>` e `Query<T>` (o tipo deriva `schemars::JsonSchema`) e, para um model da rota, `<model>_id`.
- `index`, `show`, `store`, `update` e `destroy` já implicam o verbo HTTP; outro nome de função pede `method = "POST"`.
- Sem `name`, a ferramenta se chama `<módulo>_<função>`. Nomes repetidos impedem a API de subir.
- A chamada vira uma requisição interna para a rota do handler: middleware e validação valem igual. Um `422` volta para o modelo com os erros de cada campo.

O pacote fica em `crates/laravel-mcp` (macro em `crates/laravel-mcp-macros`, protocolo pelo SDK oficial `rmcp`) e é ligado em `src/app.rs` com o `McpServiceProvider`. `src/mcp.md` traz as instruções gerais que o modelo recebe (eixos, folgas, cômodos). Fora do localhost, o host aceito é o do `APP_URL`.

## Testes

```bash
cargo test                        # precisa do Postgres rodando
cargo clippy --workspace --all-targets -- -D warnings
cargo fmt --all --check
```

Cada teste roda numa cópia isolada do banco (`designeron_1`, `designeron_2`, …) criada automaticamente pelo framework.

## Estrutura

```
src/
  app.rs                  # rotas, migrations, auth
  routes/api.rs           # /auth (público, com throttle) + recursos protegidos por Authenticate::via::<ApiTokens>()
  http/guards.rs          # ApiTokens: autentica pelo header Authorization: Bearer
  http/middleware/        # identify_member (de que empresa é o pedido), Visible<T> (404 para registro de outra) e admins_only
  http/handlers/          # um módulo por recurso (index/store/show/update/destroy); shared/ é o catálogo de todos
  http/contract/          # o que o front leva daqui (front:contract)
  console/                # front:contract, user:admin e mail:test
  models/                 # um arquivo por model, com seus enums; tenant.rs (Tenant, Membership, Member, Invitation) e catalog.rs (compartilhado × da empresa)
  services/carpentry/     # receitas, fórmulas, kit de materiais e a montagem de módulos e peças
  services/material_import/ # importação: páginas, documentos, planilhas e o agente que acha os materiais
  services/mistral.rs     # modelo, novas tentativas e mensagens de erro usados pelos dois agentes
  services/assistant/     # agente Strands + Mistral: ferramentas, rascunho, inspeção, prompt e transcrição do chat
crates/
  laravel-mcp/            # pacote: #[mcp::tool] + McpServiceProvider
  laravel-mcp-macros/     # a macro
database/
  catalog/                # módulos, peças, cômodos, ferragens e famílias que vêm prontos (JSON)
  migrations/             # migrations em Rust (só para frente, sem down)
  seeders/                # database (usuário demo) + workshop(&tenant) (dados de exemplo, também usado por /api/sample-data)
tests/feature/            # testes HTTP de feature, num binário só (main.rs)
```

`AGENTS.md` e `.agents/skills/` trazem as convenções do framework para agentes de IA. A documentação do `laravel-rust` na versão exata instalada fica em `node .agents/skills/writing-laravel-rust-apps/scripts/docs-path.mjs`.
