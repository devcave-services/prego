mod support;

use std::sync::Arc;

use app::models::{Furniture, FurnitureModule, Material, Member};
use app::services::assistant::Assistant;
use laravel::testing::prelude::*;
use serde_json::Value;
use strands::testing::{MockModel, MockTurn};
use strands::types::{ContentBlock, ToolUseBlock};

fn tool(name: &str, id: &str, input: Value) -> MockTurn {
    MockTurn::content([ContentBlock::ToolUse(ToolUseBlock::new(name, id, input))])
}

/// A 600 × 300 × 250 niche of 15 mm sheet: base, top and two sides between them.
fn niche_parts(mdf: &Material) -> Value {
    let part = |name: &str, size: [f64; 3], position: [f64; 3]| {
        json!({
            "name": name, "material_id": mdf.id,
            "width_mm": size[0], "height_mm": size[1], "depth_mm": size[2],
            "x_mm": position[0], "y_mm": position[1], "z_mm": position[2],
        })
    };
    json!([
        part("Base", [600.0, 15.0, 250.0], [0.0, 0.0, 0.0]),
        part("Tampo", [600.0, 15.0, 250.0], [0.0, 285.0, 0.0]),
        part("Lateral esquerda", [15.0, 270.0, 250.0], [0.0, 15.0, 0.0]),
        part("Lateral direita", [15.0, 270.0, 250.0], [585.0, 15.0, 0.0]),
    ])
}

fn message(text: &str, furniture: &Furniture) -> Value {
    json!({
        "message": text,
        "furniture": {
            "name": furniture.name, "category": furniture.category,
            "width_mm": furniture.width_mm, "height_mm": furniture.height_mm, "depth_mm": furniture.depth_mm,
            "parts": [],
        },
        "issues": ["Sem peças"],
    })
}

/// The `(event, data)` pairs of a server-sent events body.
fn events(body: &str) -> Vec<(String, Value)> {
    body.split("\n\n")
        .filter_map(|chunk| {
            let name = chunk
                .lines()
                .find_map(|line| line.strip_prefix("event:"))?
                .trim()
                .to_owned();
            let data = chunk.lines().find_map(|line| line.strip_prefix("data:"))?.trim();
            Some((
                name,
                serde_json::from_str(data).unwrap_or(Value::String(data.to_owned())),
            ))
        })
        .collect()
}

async fn bed_of(member: &Member) -> laravel::Result<Furniture> {
    support::bed(member).await
}

#[laravel::test]
async fn the_assistant_builds_the_draft_with_tools_and_streams_it(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let furniture = bed_of(&member).await?;
    let model = Arc::new(
        MockModel::new()
            .with_turn(tool("list_materials", "t1", json!({})))
            .with_turn(tool("add_parts", "t2", json!({ "parts": niche_parts(&mdf) })))
            .with_turn(tool(
                "update_furniture",
                "t3",
                json!({ "name": "Nicho", "mounting": "wall" }),
            ))
            .with_turn(tool("check_furniture", "t4", json!({})))
            .with_turn(MockTurn::text("Montei um nicho de 600 × 300 × 250 mm.")),
    );
    app.swap(Assistant::fake(model.clone()));

    let response = app
        .post(format!("/api/furniture/{}/assistant", furniture.id))
        .acting_as(&member.user)
        .json(message("Faça um nicho", &furniture))
        .await;
    response.assert_ok();
    let events = events(&response.text());

    let actions: Vec<&str> = events
        .iter()
        .filter(|(name, _)| name == "action")
        .filter_map(|(_, data)| data["label"].as_str())
        .collect();
    assert_eq!(
        actions,
        [
            "Consultou os materiais",
            "Adicionou 4 peças",
            "Atualizou os dados do móvel",
            "Conferiu o móvel"
        ]
    );

    let (_, last_draft) = events.iter().rfind(|(name, _)| name == "draft").expect("a draft event");
    let draft = &last_draft["furniture"];
    assert_eq!(draft["name"], "Nicho");
    assert_eq!(draft["mounting"], "wall");
    assert_eq!(draft["parts"].as_array().map(Vec::len), Some(4));
    assert_eq!(
        [&draft["width_mm"], &draft["height_mm"], &draft["depth_mm"]],
        [&json!(600.0), &json!(300.0), &json!(250.0)]
    );

    let text: String = events
        .iter()
        .filter(|(name, _)| name == "text")
        .filter_map(|(_, data)| data["delta"].as_str())
        .collect();
    assert_eq!(text, "Montei um nicho de 600 × 300 × 250 mm.");
    assert!(events.iter().any(|(name, _)| name == "done"));

    let requests = model.requests();
    let checked = serde_json::to_string(&requests.last().expect("model was called").messages).unwrap_or_default();
    assert!(
        checked.contains(r#""errors":0"#),
        "the niche on the wall has no errors: {checked}"
    );
    let prompt = serde_json::to_string(&requests[0].system_prompt).unwrap_or_default();
    assert!(prompt.contains("Sem peças"), "the editor's issues reach the model");
    assert!(prompt.contains("estão em BRL"), "the model knows the prices' currency");

    app.get(format!("/api/furniture/{}/assistant", furniture.id))
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json(json!({
            "configured": true,
            "messages": [
                { "role": "user", "text": "Faça um nicho" },
                {
                    "role": "assistant",
                    "text": "Montei um nicho de 600 × 300 × 250 mm.",
                    "actions": ["Consultou os materiais", "Adicionou 4 peças", "Atualizou os dados do móvel", "Conferiu o móvel"],
                },
            ],
        }));

    Ok(())
}

#[laravel::test]
async fn tool_errors_go_back_to_the_model_without_changing_the_draft(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let furniture = bed_of(&member).await?;
    let missing_material = json!([{
        "name": "Base", "material_id": 999_999,
        "width_mm": 600, "height_mm": 15, "depth_mm": 250, "x_mm": 0, "y_mm": 0, "z_mm": 0,
    }]);
    let model = Arc::new(
        MockModel::new()
            .with_turn(tool("add_parts", "t1", json!({ "parts": missing_material })))
            .with_turn(MockTurn::text("Não há esse material.")),
    );
    app.swap(Assistant::fake(model.clone()));

    let response = app
        .post(format!("/api/furniture/{}/assistant", furniture.id))
        .acting_as(&member.user)
        .json(message("Faça uma base", &furniture))
        .await;
    let events = events(&response.text());

    assert!(
        events
            .iter()
            .any(|(name, data)| name == "action_done" && data["ok"] == false)
    );
    assert!(!events.iter().any(|(name, _)| name == "draft"));
    let answered = serde_json::to_string(&model.requests()[1].messages).unwrap_or_default();
    assert!(answered.contains("não existe"), "the model reads why: {answered}");

    Ok(())
}

#[laravel::test]
async fn a_rate_limited_model_is_explained_in_the_chat(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let furniture = bed_of(&member).await?;
    app.swap(Assistant::fake(Arc::new(
        MockModel::new().with_turn(MockTurn::throttled("Requests rate limit exceeded")),
    )));

    let response = app
        .post(format!("/api/furniture/{}/assistant", furniture.id))
        .acting_as(&member.user)
        .json(message("Uma estante", &furniture))
        .await;
    let events = events(&response.text());
    let error = events.iter().find(|(name, _)| name == "error").expect("an error event");

    assert!(
        error.1["message"]
            .as_str()
            .unwrap_or_default()
            .contains("limite de uso")
    );
    assert!(!events.iter().any(|(name, _)| name == "done"));

    Ok(())
}

#[laravel::test]
async fn the_conversation_continues_and_can_be_cleared(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let furniture = bed_of(&member).await?;
    let model = Arc::new(
        MockModel::new()
            .with_turn(MockTurn::text("Olá!"))
            .with_turn(MockTurn::text("De novo.")),
    );
    app.swap(Assistant::fake(model.clone()));
    let url = format!("/api/furniture/{}/assistant", furniture.id);

    app.post(&url)
        .acting_as(&member.user)
        .json(message("Oi", &furniture))
        .await
        .assert_ok();
    app.post(&url)
        .acting_as(&member.user)
        .json(message("Oi de novo", &furniture))
        .await
        .assert_ok();

    let second = serde_json::to_string(&model.requests()[1].messages).unwrap_or_default();
    assert!(
        second.contains("Olá!") && second.contains("Oi de novo"),
        "the second turn sees the first: {second}"
    );

    app.delete(&url).acting_as(&member.user).await.assert_no_content();
    app.get(&url)
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json(json!({ "messages": [] }));

    Ok(())
}

#[laravel::test]
async fn the_assistant_answers_503_until_mistral_is_configured(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let furniture = bed_of(&member).await?;
    let url = format!("/api/furniture/{}/assistant", furniture.id);

    app.get(&url)
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json(json!({ "configured": false, "model": "mistral-large-latest", "messages": [] }));
    app.get("/api/assistant")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json(json!({ "configured": false, "model": "mistral-large-latest" }));
    app.post(&url)
        .acting_as(&member.user)
        .json(message("Oi", &furniture))
        .await
        .assert_status(503);

    Ok(())
}

#[laravel::test]
async fn only_the_owner_talks_about_their_furniture(app: Application) -> laravel::Result<()> {
    let owner = support::member().await?;
    let stranger = support::member().await?;
    let furniture = bed_of(&owner).await?;
    app.swap(Assistant::fake(Arc::new(
        MockModel::new().with_turn(MockTurn::text("Oi")),
    )));
    let url = format!("/api/furniture/{}/assistant", furniture.id);

    app.get(&url).acting_as(&stranger.user).await.assert_not_found();
    app.post(&url)
        .acting_as(&stranger.user)
        .json(message("Oi", &furniture))
        .await
        .assert_not_found();
    app.delete(&url).acting_as(&stranger.user).await.assert_not_found();
    app.get(&url).await.assert_unauthorized();

    Ok(())
}

#[laravel::test]
async fn a_message_needs_text_and_a_draft(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let furniture = bed_of(&member).await?;
    app.swap(Assistant::fake(Arc::new(MockModel::new())));

    app.post(format!("/api/furniture/{}/assistant", furniture.id))
        .acting_as(&member.user)
        .json(json!({ "message": "" }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["message", "furniture"]);

    Ok(())
}

/// Runs a turn on `parts` (the first two are the sides) where the model only checks the furniture, and returns what
/// the check told it.
async fn check_of(app: &Application, member: &Member, parts: Value, mechanisms: Value) -> laravel::Result<String> {
    let furniture = bed_of(member).await?;
    let model = Arc::new(
        MockModel::new()
            .with_turn(tool("check_furniture", "t1", json!({})))
            .with_turn(MockTurn::text("Conferido.")),
    );
    app.swap(Assistant::fake(model.clone()));

    let mut body = message("Confira", &furniture);
    body["furniture"]["parts"] = parts;
    body["furniture"]["mechanisms"] = mechanisms;
    app.post(format!("/api/furniture/{}/assistant", furniture.id))
        .acting_as(&member.user)
        .json(body)
        .await
        .assert_ok();

    let requests = model.requests();
    Ok(serde_json::to_string(&requests.last().expect("model was called").messages).unwrap_or_default())
}

fn cabinet(mdf: &Material, extra: &[(&str, &str, [f64; 3], [f64; 3])]) -> Value {
    let carcass = [
        ("esq", "structure", [15.0, 600.0, 400.0], [0.0, 0.0, 0.0]),
        ("dir", "structure", [15.0, 600.0, 400.0], [585.0, 0.0, 0.0]),
        ("base", "structure", [570.0, 15.0, 400.0], [15.0, 0.0, 0.0]),
    ];
    carcass
        .iter()
        .chain(extra)
        .map(|(uid, role, size, at)| {
            json!({
                "uid": uid, "name": uid, "role": role, "material_id": mdf.id,
                "width_mm": size[0], "height_mm": size[1], "depth_mm": size[2],
                "x_mm": at[0], "y_mm": at[1], "z_mm": at[2],
            })
        })
        .collect()
}

#[laravel::test]
async fn the_check_reports_doors_without_the_users_gaps(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let doors = |gap: f64, edge: f64| {
        let width = (600.0 - gap - 2.0 * edge) / 2.0;
        cabinet(
            &mdf,
            &[
                ("porta-1", "door", [width, 590.0, 15.0], [edge, 5.0, 400.0]),
                (
                    "porta-2",
                    "door",
                    [width, 590.0, 15.0],
                    [edge + width + gap, 5.0, 400.0],
                ),
            ],
        )
    };

    let tight = check_of(&app, &member, doors(1.0, 0.0), json!([])).await?;
    assert!(tight.contains("está a 1.0 mm de"), "{tight}");
    assert!(tight.contains("fica a 0.0 mm da borda do móvel"), "{tight}");

    let loose = check_of(&app, &member, doors(3.0, 1.5), json!([])).await?;
    assert!(loose.contains(r#""warnings":0"#), "{loose}");

    Ok(())
}

#[laravel::test]
async fn the_check_uses_the_clearance_of_each_slide(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let drawer = |clearance: f64| {
        cabinet(
            &mdf,
            &[
                (
                    "gaveta",
                    "drawer",
                    [570.0 - 2.0 * clearance, 100.0, 350.0],
                    [15.0 + clearance, 50.0, 50.0],
                ),
                ("frente", "drawer", [564.0, 200.0, 15.0], [18.0, 18.0, 400.0]),
            ],
        )
    };
    let slide = |clearance: Value| json!([{ "uid": "s", "kind": "slide", "part_uids": ["frente", "gaveta"], "limit": 350, "clearance_mm": clearance }]);

    let tight = check_of(&app, &member, drawer(6.0), slide(Value::Null)).await?;
    assert!(tight.contains("deixa só 6.0 mm para a corrediça"), "{tight}");
    assert!(!tight.contains("Peças soltas"), "the slide holds the drawer: {tight}");

    let concealed = check_of(&app, &member, drawer(6.0), slide(json!(5.0))).await?;
    assert!(!concealed.contains("para a corrediça"), "{concealed}");

    Ok(())
}

#[laravel::test]
async fn the_check_knows_that_a_mitred_corner_does_not_overlap(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let corner = |cut: bool| {
        let mut parts = json!([
            { "uid": "esq", "name": "Lateral", "material_id": mdf.id, "width_mm": 15, "height_mm": 600, "depth_mm": 400, "x_mm": 0, "y_mm": 0, "z_mm": 0 },
            { "uid": "dir", "name": "Tampo", "material_id": mdf.id, "width_mm": 600, "height_mm": 15, "depth_mm": 400, "x_mm": 0, "y_mm": 585, "z_mm": 0 },
        ]);
        if cut {
            parts[0]["cuts"] = json!([{ "end": "top", "long_side": "left", "angle_deg": 45 }]);
            parts[1]["cuts"] = json!([{ "end": "left", "long_side": "top", "angle_deg": 45 }]);
        }
        parts
    };

    let square = check_of(&app, &member, corner(false), json!([])).await?;
    let mitred = check_of(&app, &member, corner(true), json!([])).await?;

    assert!(square.contains("ocupam o mesmo espaço"), "{square}");
    assert!(!mitred.contains("ocupam o mesmo espaço"), "{mitred}");

    Ok(())
}

#[laravel::test]
async fn the_check_goes_by_where_a_turned_part_really_is(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    // A brace at 45° from the side up to the top, whose boxes overlap however well it fits...
    let braced = |cuts: serde_json::Value, x: f64| {
        json!([
            { "uid": "side", "name": "Lateral", "material_id": mdf.id, "width_mm": 15, "height_mm": 700, "depth_mm": 400, "x_mm": 0, "y_mm": 0, "z_mm": 0 },
            { "uid": "top", "name": "Tampo", "material_id": mdf.id, "width_mm": 600, "height_mm": 15, "depth_mm": 400, "x_mm": 0, "y_mm": 700, "z_mm": 0 },
            { "uid": "brace", "name": "Mão-francesa", "material_id": mdf.id, "width_mm": 454.3, "height_mm": 30, "depth_mm": 15, "x_mm": x, "y_mm": 535, "z_mm": 100, "rotation": { "z_deg": 45 }, "cuts": cuts },
        ])
    };
    let ends = json!([
        { "end": "left", "long_side": "bottom", "angle_deg": 45 },
        { "end": "right", "long_side": "bottom", "angle_deg": 45 },
    ]);

    let square = check_of(&app, &member, braced(json!([]), -62.1), json!([])).await?;
    let flush = check_of(&app, &member, braced(ends.clone(), -62.1), json!([])).await?;
    let away = check_of(&app, &member, braced(ends, 400.0), json!([])).await?;

    assert!(square.contains("ocupam o mesmo espaço"), "{square}");
    assert!(
        !flush.contains("ocupam o mesmo espaço") && !flush.contains("soltas"),
        "{flush}"
    );
    assert!(away.contains("Peças soltas"), "{away}");

    Ok(())
}

#[laravel::test]
async fn the_assistant_builds_ready_made_modules(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let furniture = bed_of(&member).await?;
    let module = FurnitureModule::query()
        .filter(FurnitureModule::is_shared() & FurnitureModule::key.eq("base-door"))
        .first_or_fail()
        .await?;
    let place =
        |x: i32, module_id: i64| json!({ "module_id": module_id, "x_mm": x, "y_mm": 0, "z_mm": 0, "width_mm": 450 });
    let model = Arc::new(
        MockModel::new()
            .with_turn(tool("list_modules", "t1", json!({ "section": "base" })))
            .with_turn(tool("add_module", "t2", place(0, module.id)))
            .with_turn(tool("add_module", "t3", place(450, module.id)))
            .with_turn(tool("add_module", "t4", place(900, 999_999)))
            .with_turn(tool("check_furniture", "t5", json!({})))
            .with_turn(MockTurn::text("Pronto.")),
    );
    app.swap(Assistant::fake(model.clone()));

    let response = app
        .post(format!("/api/furniture/{}/assistant", furniture.id))
        .acting_as(&member.user)
        .json(message("Dois módulos inferiores", &furniture))
        .await;
    response.assert_ok();
    let events = events(&response.text());

    let (_, last_draft) = events.iter().rfind(|(name, _)| name == "draft").expect("a draft event");
    let draft = &last_draft["furniture"];
    assert_eq!(draft["width_mm"], 900.0);
    assert_eq!(draft["mechanisms"].as_array().map(Vec::len), Some(2));
    let parts = draft["parts"].as_array().expect("parts");
    assert!(parts.iter().all(|part| part["module"]["name"] == module.name));
    assert!(parts.iter().any(|part| part["material_id"] == mdf.id));

    let requests = model.requests();
    let messages = serde_json::to_string(&requests.last().expect("model was called").messages).unwrap_or_default();
    assert!(messages.contains("O módulo 999999 não existe"), "{messages}");
    assert!(
        messages.contains(r#""errors":0"#),
        "the modules fit side by side: {messages}"
    );

    Ok(())
}
