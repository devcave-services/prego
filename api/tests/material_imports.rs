mod support;

use std::sync::Arc;

use app::config::services::Mistral;
use app::services::material_import::MaterialImporter;
use laravel::http::client::{self, Attachment};
use laravel::testing::prelude::*;
use serde_json::Value;
use strands::testing::{MockModel, MockTurn};
use strands::types::{ContentBlock, ToolUseBlock};

fn tool(name: &str, id: &str, input: Value) -> MockTurn {
    MockTurn::content([ContentBlock::ToolUse(ToolUseBlock::new(name, id, input))])
}

fn mdf(name: &str) -> Value {
    json!({
        "name": name, "kind": "sheet", "family": "mdf", "unit": "sheet",
        "length_mm": 2750, "width_mm": 1850, "thickness_mm": 15, "unit_price": 289.9, "color": "#F2F0EB",
    })
}

fn install(app: &Application, model: &Arc<MockModel>) {
    let config = Mistral {
        api_key: Some("key".to_owned()),
        model: "fake".to_owned(),
        ocr_model: "mistral-ocr-latest".to_owned(),
        base_url: "https://mistral.test/v1".to_owned(),
        max_tokens: 1000,
        reasoning_effort: String::new(),
    };
    app.swap(MaterialImporter::fake(model.clone(), &config));
}

fn events(body: &str) -> Vec<(String, Value)> {
    body.split("\n\n")
        .filter_map(|chunk| {
            let name = chunk.lines().find_map(|line| line.strip_prefix("event:"))?.trim();
            let data = chunk.lines().find_map(|line| line.strip_prefix("data:"))?.trim();

            Some((name.to_owned(), serde_json::from_str(data).unwrap_or(Value::Null)))
        })
        .collect()
}

fn found(events: &[(String, Value)]) -> Vec<&str> {
    events
        .iter()
        .filter(|(name, _)| name == "materials")
        .filter_map(|(_, data)| data["materials"].as_array())
        .flatten()
        .filter_map(|material| material["name"].as_str())
        .collect()
}

fn warnings(events: &[(String, Value)]) -> Vec<&Value> {
    events
        .iter()
        .filter(|(name, _)| name == "warning")
        .map(|(_, data)| data)
        .collect()
}

/// Everything the model was sent, as text.
fn prompts(model: &MockModel) -> String {
    model
        .requests()
        .iter()
        .map(|request| serde_json::to_string(&request.messages).unwrap_or_default())
        .collect()
}

#[laravel::test]
async fn materials_are_proposed_from_a_link_and_its_site(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let page = |body: &str| {
        client::response()
            .header("content-type", "text/html")
            .body(body.to_owned())
    };
    let http = client::fake()
        .with(
            "loja.test/mdf-branco",
            page("<title>MDF Branco</title><p>R$ 289,90</p>"),
        )
        .with("loja.test/medidas", page("<p>2,75 x 1,85 m</p>"));
    let model = Arc::new(
        MockModel::new()
            .with_turn(tool(
                "read_page",
                "t1",
                json!({ "url": "https://www.loja.test/medidas" }),
            ))
            .with_turn(tool("read_page", "t2", json!({ "url": "https://outra.test/x" })))
            .with_turn(tool(
                "propose_materials",
                "t3",
                json!({ "materials": [mdf("MDF Branco 15mm")] }),
            ))
            .with_turn(MockTurn::text("ok")),
    );
    install(&app, &model);

    let response = app
        .post("/api/material-imports")
        .acting_as(&member.user)
        .form([("url", "https://loja.test/mdf-branco")])
        .await;
    response.assert_ok();
    let events = events(&response.text());

    assert_eq!(found(&events), ["MDF Branco 15mm"]);
    assert!(warnings(&events).is_empty(), "{events:?}");
    assert!(events.iter().any(|(name, _)| name == "done"));
    // The other site was refused by the tool, so it was never requested...
    http.assert_sent_count(2);
    assert!(prompts(&model).contains("R$ 289,90"));
    assert_eq!(app::models::Material::query().count().await?, 0, "nothing is saved");

    Ok(())
}

#[laravel::test]
async fn a_site_that_refuses_readers_is_reported_as_blocked(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let _http = client::fake().with("*", 403);
    let model = Arc::new(MockModel::new());
    install(&app, &model);

    let response = app
        .post("/api/material-imports")
        .acting_as(&member.user)
        .form([("url", "https://loja.test/mdf")])
        .await;
    let events = events(&response.text());

    let warnings = warnings(&events);
    assert_eq!(warnings.len(), 1);
    assert_eq!(warnings[0]["blocked"], true);
    assert!(model.requests().is_empty());

    Ok(())
}

#[laravel::test]
async fn redirects_into_the_private_network_are_not_followed(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let http = client::fake().with(
        "*",
        client::response()
            .status(302)
            .header("location", "http://169.254.169.254/latest/"),
    );
    install(&app, &Arc::new(MockModel::new()));

    let response = app
        .post("/api/material-imports")
        .acting_as(&member.user)
        .form([("url", "https://loja.test/mdf")])
        .await;
    let events = events(&response.text());

    assert!(
        warnings(&events)[0]["message"]
            .as_str()
            .is_some_and(|text| text.contains("não é público"))
    );
    http.assert_sent_count(1);

    Ok(())
}

#[laravel::test]
async fn long_lists_are_read_in_parts(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mut csv = "Nome;Espessura;Preço\n".to_owned();
    for n in 1..=79 {
        csv.push_str(&format!("Chapa {n};15;{n},90\n"));
    }
    let model = Arc::new(
        MockModel::new()
            .with_turn(tool("propose_materials", "t1", json!({ "materials": [mdf("A")] })))
            .with_turn(tool("propose_materials", "t2", json!({ "materials": [mdf("B")] })))
            .with_turn(MockTurn::text("ok"))
            .with_turn(MockTurn::text("ok")),
    );
    install(&app, &model);

    let response = app
        .post("/api/material-imports")
        .acting_as(&member.user)
        .attach("files[]", Attachment::from_data(csv, "lista.csv"))
        .await;
    response.assert_ok();
    let events = events(&response.text());

    assert_eq!(found(&events).len(), 2, "{events:?}");
    let sent = prompts(&model);
    assert!(sent.contains("Chapa 1;") && sent.contains("Chapa 79;"));

    Ok(())
}

#[laravel::test]
async fn photos_reach_the_model_and_documents_go_through_ocr(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let http = client::fake().with(
        "mistral.test/v1/ocr",
        json!({ "pages": [{ "index": 0, "markdown": "| Compensado 18mm | 199,00 |" }] }),
    );
    let model = Arc::new(
        MockModel::new()
            .with_turn(MockTurn::text("ok"))
            .with_turn(MockTurn::text("ok")),
    );
    install(&app, &model);

    app.post("/api/material-imports")
        .acting_as(&member.user)
        .attach("files[]", Attachment::fake_image("print.png", 40, 40))
        .attach("files[]", Attachment::from_data("%PDF-1.4\n1 0 obj\n", "catalogo.pdf"))
        .await
        .assert_ok();

    http.assert_sent_count(1);
    let sent = prompts(&model);
    assert!(sent.contains("Compensado 18mm"), "{sent}");
    assert!(sent.contains("image"));

    Ok(())
}

#[laravel::test]
async fn unreadable_files_are_warned_about(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    install(&app, &Arc::new(MockModel::new()));

    let response = app
        .post("/api/material-imports")
        .acting_as(&member.user)
        .attach("files[]", Attachment::from_data("nada", "arquivo.bin"))
        .attach("files[]", Attachment::from_data("nada", "planilha.xlsx"))
        .await;

    assert_eq!(warnings(&events(&response.text())).len(), 2);

    Ok(())
}

#[laravel::test]
async fn an_import_needs_a_source_a_key_and_a_login(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.post("/api/material-imports")
        .form([("text", "MDF")])
        .await
        .assert_unauthorized();
    install(&app, &Arc::new(MockModel::new()));
    app.post("/api/material-imports")
        .acting_as(&member.user)
        .form([("url", " ")])
        .await
        .assert_unprocessable();

    Ok(())
}
