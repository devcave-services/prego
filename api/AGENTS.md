# Laravel for Rust Application

This is the JSON API of Martellus, a Laravel for Rust application. It has no frontend of its own: the Vue SPA in `../front` consumes the routes in `src/routes/api.rs` (all under `/api`).

## Project Layout

- `src/app.rs` — Application configuration (`Application::configure()`), migrations, auth, routing, and middleware.
- `src/routes/` — Route definitions (`web.rs`, `api.rs`).
- `src/http/handlers/` — Request handlers organized by resource.
- `src/http/middleware/` — `identify_member` finds the tenant a request is for (`Current<Member>` in handlers); `Visible<T>` is a route's record, checked to be one that tenant sees; `admins_only` guards `/shared`.
- `src/http/contract/` — What the front-end takes from here, written by `laravel front:contract`.
- `src/models/` — Database models, their tenant scopes, and factories. JSON columns (`parts`, `mechanisms`, `accessories`, `fastening`, `joint_overrides`, `rooms`, `placements`) are typed structs validated with `#[laravel::input]`.
- `src/config/` — Application configuration structs.
- `src/services/` — Container services and API clients (`assistant/`: the Strands agent that designs furniture with Mistral; `carpentry/`: builds modules and pieces from recipes).
- `database/catalog/` — The shared catalog a new database starts with, as JSON.
- `src/mcp.md` — What MCP clients tell the model about the whole application.
- `crates/laravel-mcp/` — The `#[mcp::tool]` attribute and `McpServiceProvider`; it knows nothing about Martellus.
- `src/mail.rs` — The messages the API sends, queued; their text is in `resources/views/mail/`. Links into the front come from `Front::link` (`FRONT_URL`), never from `APP_URL` directly.
- `src/console/` — Console commands.
- `database/migrations/` — Database migrations.
- `database/seeders/` — Seeders (`database` creates the demo user; `workshop(&tenant)` adds the example materials, furniture, part templates and house to a tenant, and also backs `POST /api/sample-data`).
- `tests/feature/` — Feature and direct component tests (`#[laravel::test]`), one binary: a new file needs its `mod` line in `main.rs`. Shared helpers are in `support.rs`.

## Commands

- Run tests: `cargo test` (filter by name, e.g. `cargo test posts`)
- Run app commands: `laravel <command>` (e.g. `laravel route:list`, `laravel list`, `laravel migrate`), or `cargo run -- <command>` if the `laravel` CLI is not installed
- Lint Rust: `cargo clippy --all-targets`
- Format Rust: `cargo fmt`
- Start the API (server + queue, auto-reload): `laravel dev` or `npm run dev`
- Reset and seed the database: `laravel migrate:fresh --seed`
- Write the front-end's types, rules and fixtures again, after changing a model, an input, a rule or the catalog: `laravel front:contract` (`tests/feature/front_contract.rs` fails until you do)
- Let someone edit the shared catalog: `laravel user:admin <email> [--revoke]`
- Check the e-mail settings with a real message: `laravel mail:test <email>`
- Tests need the PostgreSQL from `../docker-compose.yml` running (`docker compose up -d` at the repository root)

## Conventions

- Check the installed framework docs first. Never guess Laravel for Rust APIs from Laravel PHP or other Rust frameworks—use the `writing-laravel-rust-apps` skill to locate and read the exact Markdown docs for the installed `laravel-rust` version.
- Check sibling files before adding new code and match the application's existing patterns. Be disciplined about creating new folders—organize cleanly by domain, keep a model's factory and policy in the same file as the model, and group small sets of events or listeners together rather than splitting every type into its own file.
- Keep handlers lean and resource-oriented, using standard CRUD actions (`index`, `show`, `create`, `store`, `edit`, `update`, `destroy`). When an operation doesn't fit those verbs, create a focused sub-resource handler module rather than adding custom verb functions to an existing resource.
- Write expressive, direct, idiomatic Rust. Favor clear domain names, short cohesive functions, and shallow structure over layers of indirection (no speculative repositories or abstract wrappers). Use comments sparingly—only for a non-obvious *why*, never to narrate what the code does.
- Keep tests straightforward and focused on app behavior. Write HTTP feature tests (`app.get`, `app.post`, etc.) with subsystem fakes (`queue::fake`, `mail::fake`, etc.), and test jobs, listeners, and scheduled logic directly in their own modules under `tests/feature/`. Verify changes with real tests rather than throwaway scripts, and do not test framework behavior itself.

## Skills

Load the relevant skill under `.agents/skills/` when working on these areas:

- `writing-laravel-rust-apps` — Locating version-matched framework docs, application structure, resource handlers, action functions, and Rust style.
- `database-and-models` — Models, typed queries, relationships, forward-only migrations, schema builder, and factories.
- `validation-and-input` — Typed request bodies (`Valid<T>`), query structs (`Query<T>`), authorization hooks, and custom rules.
- `auth-and-authorization` — Session/request authentication, auth pages, `#[policy]` structs, and permission checks.
- `queues-and-workflows` — Queued jobs, durable workflows, events, listeners, and scheduled tasks.
- `testing-laravel-rust-apps` — Writing feature tests, database/factory/seeder setup, faking subsystems, and testing jobs and scheduled code directly.
- `upgrading-laravel-rust` — Upgrading `laravel-rust` to the latest release and applying applicable changes from the bundled `docs/upgrade.md`.

## Domain conventions

- People work in tenants ("empresa" in the UI): `tenants`, `memberships` (role `owner` or `member`; one user may be in several) and `invitations`. Every workshop record (`materials`, `furniture`, `houses`, `scene_models`, `settings`) belongs to a tenant through `tenant_id`, never to a user. Handlers take `Current(member): Current<Member>`; `index` filters with the model's `owned_by(&member.tenant)`, `store` sets `tenant_id` from it, and `show`/`update`/`destroy` take the record as `Visible<T>` instead of `Bound<T>`: another tenant's record answers `404` before the body is even read (`tests/feature/ownership.rs` tries every route). A request is for the tenant of its token (MCP connections), else the `X-Tenant` header, else the user's first one. Inputs that reference other records (`material_id` in parts, accessories and part templates, `furniture_id` in placements) check them in their `rules` hook with `src/http/handlers/references.rs`, since nested structs can't see the request: one query per table, however many parts there are.
- The catalog (`furniture_modules`, `part_templates`, `room_types`) is shared with copy-on-write (`src/models/catalog.rs`): rows without a tenant are everybody's, and a tenant's row with the same `key` hides the shared one. Updating a shared record through the tenant's routes creates that row; deleting it brings the shared one back. `Entry<T>` adds the `origin` (`shared`, `customized`, `own`). Point to catalog records by `key`, never by id: the id changes when a tenant makes its version. Administrators (`users.is_admin`) edit the shared rows under `/api/shared`, along with `hardware_specs` and `material_family_specs`, which tenants can't change.
- Nothing is recognised by its name. What code needs to tell apart gets a typed column (`hardware_kind`, `family`, `PartRole::DrawerFront`, `Room.purpose`, `Part.module`).
- All lengths are millimetres (`*_mm`, `f64`); money is `Decimal` (serialized as a string such as `"289.90"`).
- Materials have a `kind`. What parts are cut from (`sheet`, `lumber`, `tube`, `profile`) must have a `family`, and `hardware` a `hardware_kind`, with `diameter_mm`, `capacity_kg` and `pack_quantity` where they apply. `tube` and `profile` materials are bars: `length_mm` is the bar length, `width_mm`/`section_height_mm` the section (`null` height = square) and `thickness_mm` the wall; their `section` shape is required, and other kinds must leave it `null`.
- Furniture parts are boxes sized along X/Y/Z and positioned by their minimum corner; the furniture's front faces +Z. Each part has a `role` (`PartRole`), and each furniture a `mounting` (floor at Y = 0, wall at Z = 0) and a `load_profile`; the joint/fastener/structural analysis that uses them lives in `../front/src/engine`, with the figures of `GET /api/standards`.
- A part's `rotation` tilts it about the centre of its own box, in degrees about the furniture's X, then Y, then Z. Sizes, position, `cuts`, `banded_edges` and `fasteners` stay in the untilted frame (`Bounds::unturned`); `Bounds::of` is the box around the part as it stands, and `collide`/`meet` compare the real shapes (`src/support/geometry.rs`). Quarter turns aren't kept as an angle: the front-end swaps the sizes.
- `fastening` is the furniture's default joinery (`wood_method`, `metal_method` and spacings); missing fields take their defaults and the output always has all five. `joint_overrides` force the fastening of one joint, keyed `"<uidA>|<uidB>"` with two different part uids in ascending string order; the furniture handler rejects malformed, unknown, unsorted or repeated keys.
- `mechanisms` make parts move: a `hinge` swings `part_uids` around an `edge` of the first part (`limit` in degrees), a `slide` pulls them out along +Z (`limit` in mm). The furniture handler rejects mechanisms that reference missing parts, share a part, or anchor to a part they move. Kinematics, collisions and the Rapier (WASM) physics live in `../front/src/engine/kinematics.ts` and `../front/src/physics`.
- `src/services/carpentry/` is the only place that builds cabinets, drawers and pieces. A `Recipe` (JSON, with formulas over the size) goes with a `Kit` of the tenant's materials to a `Carpenter`, which returns an `Assembly` of parts, mechanisms and joints. The designer, the generator, the assistant's `add_module` and MCP's `build_modules` all go through it; the front-end only finds where the result goes (`POST /api/builds`). Recipes are tried before they're saved (`src/http/handlers/recipes.rs`).
- `part_templates` are the pieces of the designer's palette; `null` sizes/material mean "take them from the furniture", and the ones made of several parts have a `recipe`.
- `furniture_modules` are ready-made parts of furniture: a `section`, `rooms` (keys of room types; empty = all) and either a `recipe` or fixed parts. Fixed ones share the furniture handler's checks (`check_part_references`, `references.rs`), and count as users of a material or 3D model when it is deleted. Adding one to a furniture copies its parts, so nothing links back; the parts only remember its name in `module`. `settings.hidden_modules` holds the keys kept off the palette.
- Numbers both sides need (contact tolerance, gap limits, slide sizes…) are constants in `src/support/rules.rs`, exported to `front/src/engine/rules.ts` as `RULES`, `LIMITS` (the ranges the forms repeat) and `DEFAULT_FASTENING`. Never type one in the front-end. `#[validate]` only takes literals, so `tests/feature/limits.rs` holds the validators to `LIMITS`.
- Rooms are positioned by their minimum corner on the house's XZ plane; placements by the centre of the furniture footprint, rotated about Y and lifted `elevation_mm` off the floor. Room `openings` sit on a named wall (`top` = min Z, `bottom` = max Z, `left` = min X, `right` = max X) at `offset_mm` from the wall's start; the house handler rejects openings that overrun their wall or the ceiling and repeated uids within a room.
- `Setting::of(&tenant)` returns the tenant's settings row, creating it from the column defaults on first read.
- The design assistant (`src/services/assistant/`) is a Strands agent (`strands` crate, OpenAI-compatible provider pointed at Mistral, configured by `config::services::Mistral`). Its tools change a `Workbench` holding the editor's unsaved draft, never the database; the handler streams SSE events (`text`, `action`, `action_done`, `draft`, `done`/`error`) and saves the agent's messages per furniture in `assistant_conversations` only after a complete turn. Tests swap in `Assistant::fake(MockModel)`; `MISTRAL_API_KEY` is blank in tests so nothing calls Mistral. Keep Strands as the library and Mistral as the provider unless the user decides otherwise.
- The material importer (`src/services/material_import/`) is a second Strands agent that only proposes materials; it never saves. Anything it reads is untrusted: page addresses go through `PageReader`, which refuses non-public hosts. Strands runs tools outside the Laravel context, so `read_page` asks a `laravel::task::spawn` worker through `PageRequests`.
- A material's `texture` holds either a `preset` from `TexturePreset` (files in `front/public/textures`) or an uploaded `image` name.
- `#[mcp::tool(name = "..")]` on a handler exposes it at `POST /api/mcp`. Its doc comment is the tool's description, and its `Valid`/`Query` types derive `JsonSchema`, so their doc comments reach the model too: write both for a model to read. Calls go through the handler's own route. `tests/feature/mcp.rs` lists every tool; update it when you expose one. Deletes are deliberately not exposed.
