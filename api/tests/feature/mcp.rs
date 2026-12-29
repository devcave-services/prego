use crate::support;
use app::models::{ApiToken, Furniture, House, Member};
use laravel::testing::prelude::*;
use laravel::testing::{TestRequest, TestResponse};
use serde_json::Value;

fn mcp(app: &Application, token: &str, method: &str, params: Value) -> TestRequest {
    app.post("/api/mcp")
        .header("authorization", format!("Bearer {token}"))
        .header("mcp-protocol-version", "2025-11-25")
        .json(json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params }))
        .header("accept", "application/json, text/event-stream")
}

async fn call(app: &Application, member: &Member, tool: &str, arguments: Value) -> laravel::Result<TestResponse> {
    let token = ApiToken::connect(member, "mcp").await?;

    Ok(mcp(
        app,
        &token,
        "tools/call",
        json!({ "name": tool, "arguments": arguments }),
    )
    .await)
}

#[laravel::test]
async fn every_tool_has_a_route(app: Application) {
    assert_eq!(mcp::unrouted(app.routes()), Vec::<String>::new());
}

#[laravel::test]
async fn clients_need_a_token(app: Application) {
    mcp(&app, "wrong", "tools/list", json!({})).await.assert_unauthorized();
}

#[laravel::test]
async fn clients_discover_the_annotated_handlers(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let token = ApiToken::connect(&member, "mcp").await?;

    let initialized = mcp(
        &app,
        &token,
        "initialize",
        json!({ "protocolVersion": "2025-11-25", "capabilities": {}, "clientInfo": { "name": "test", "version": "1" } }),
    )
    .await;
    initialized.assert_ok();
    assert!(initialized.json()["result"]["instructions"].is_string());

    let listed = mcp(&app, &token, "tools/list", json!({})).await.json();
    let tools = listed["result"]["tools"].as_array().expect("a list of tools");
    let names: Vec<&str> = tools.iter().filter_map(|tool| tool["name"].as_str()).collect();
    assert_eq!(
        names,
        [
            "build_modules",
            "create_furniture",
            "create_house",
            "create_material",
            "get_furniture",
            "get_house",
            "get_settings",
            "list_furniture",
            "list_houses",
            "list_materials",
            "list_models",
            "list_modules",
            "update_furniture",
            "update_house",
        ]
    );

    let update = &tools[13];
    assert_eq!(update["inputSchema"]["properties"]["house_id"]["type"], "integer");
    assert_eq!(update["inputSchema"]["required"], json!(["house_id", "name"]));
    assert_eq!(
        update["inputSchema"]["properties"]["rooms"]["items"]["properties"]["openings"]["items"]["properties"]["wall"]
            ["enum"],
        json!(["top", "bottom", "left", "right"])
    );
    assert_eq!(tools[8]["annotations"]["readOnlyHint"], true);

    Ok(())
}

#[laravel::test]
async fn a_client_creates_furniture_and_places_it_in_a_house(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    let created = call(
        &app,
        &member,
        "create_furniture",
        json!({
            "name": "Nicho", "category": "shelf", "width_mm": 600, "height_mm": 15, "depth_mm": 250, "mounting": "wall",
            "parts": [{ "uid": "base", "name": "Base", "material_id": mdf.id, "width_mm": 600, "height_mm": 15, "depth_mm": 250, "x_mm": 0, "y_mm": 0, "z_mm": 0 }],
        }),
    )
    .await?
    .json();
    assert_eq!(created["result"]["isError"], false, "{created}");
    let furniture = &created["result"]["structuredContent"];
    assert_eq!(furniture["tenant_id"], member.tenant.id);

    let house = json!({
        "name": "Casa",
        "rooms": [{ "uid": "sala", "name": "Sala", "x_mm": 0, "z_mm": 0, "width_mm": 4000, "depth_mm": 3000, "height_mm": 2700, "floor_color": "#ccaa88" }],
        "placements": [{ "uid": "nicho", "furniture_id": furniture["id"], "room_uid": "sala", "x_mm": 2000, "z_mm": 125, "rotation_deg": 0, "elevation_mm": 1500 }],
    });
    let created = call(&app, &member, "create_house", house.clone()).await?.json();
    assert_eq!(created["result"]["isError"], false, "{created}");

    let mut renamed = house;
    renamed["name"] = json!("Casa nova");
    renamed["house_id"] = created["result"]["structuredContent"]["id"].clone();
    let updated = call(&app, &member, "update_house", renamed).await?.json();
    assert_eq!(updated["result"]["structuredContent"]["name"], "Casa nova", "{updated}");

    assert_eq!(Furniture::query().count().await?, 1);
    assert_eq!(House::query().count().await?, 1);

    Ok(())
}

#[laravel::test]
async fn query_filters_are_arguments(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    support::mdf_sheet(&member).await?;

    for (kind, text) in [("sheet", "MDF Branco 15mm"), ("tube", "[]")] {
        let listed = call(&app, &member, "list_materials", json!({ "kind": kind }))
            .await?
            .json();
        let content = listed["result"]["content"][0]["text"].as_str().unwrap_or_default();
        assert!(content.contains(text), "{listed}");
    }

    Ok(())
}

#[laravel::test]
async fn validation_errors_reach_the_model(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    let failed = call(&app, &member, "create_house", json!({ "name": "" })).await?.json();
    assert_eq!(failed["result"]["isError"], true, "{failed}");
    let problem = failed["result"]["content"][0]["text"].as_str().unwrap_or_default();
    assert!(problem.contains("422") && problem.contains("\"name\""), "{failed}");

    let unknown = call(&app, &member, "create_house", json!({ "name": "Casa", "color": "red" }))
        .await?
        .json();
    assert_eq!(unknown["result"]["isError"], true, "{unknown}");
    assert_eq!(House::query().count().await?, 0);

    Ok(())
}

#[laravel::test]
async fn policies_still_apply(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let other = support::member().await?;
    let bed = support::bed(&other).await?;

    let hidden = call(&app, &member, "get_furniture", json!({ "furniture_id": bed.id }))
        .await?
        .json();
    assert_eq!(hidden["result"]["isError"], true, "{hidden}");
    let problem = hidden["result"]["content"][0]["text"].as_str().unwrap_or_default();
    assert!(problem.contains("404"), "{hidden}");

    Ok(())
}

#[laravel::test]
async fn clients_of_the_stateless_protocol_are_served(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let token = ApiToken::connect(&member, "mcp").await?;
    let meta = json!({
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientCapabilities": {},
        "io.modelcontextprotocol/clientInfo": { "name": "test", "version": "1" },
    });

    app.post("/api/mcp")
        .header("authorization", format!("Bearer {token}"))
        .header("mcp-protocol-version", "2026-07-28")
        .header("mcp-method", "tools/call")
        .header("mcp-name", "get_settings")
        .json(json!({
            "jsonrpc": "2.0", "id": 1, "method": "tools/call",
            "params": { "name": "get_settings", "arguments": {}, "_meta": meta },
        }))
        .header("accept", "application/json, text/event-stream")
        .await
        .assert_ok()
        .assert_json(json!({ "result": { "isError": false, "structuredContent": { "currency": "EUR" } } }));

    Ok(())
}
