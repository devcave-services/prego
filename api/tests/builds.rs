mod support;

use app::models::{FurnitureModule, PartTemplate};
use laravel::testing::prelude::*;
use serde_json::Value;

async fn base_door() -> laravel::Result<FurnitureModule> {
    FurnitureModule::query()
        .filter(FurnitureModule::is_shared() & FurnitureModule::key.eq("base-door"))
        .first_or_fail()
        .await
}

async fn piece(key: &str) -> laravel::Result<PartTemplate> {
    PartTemplate::query()
        .filter(PartTemplate::is_shared() & PartTemplate::key.eq(key))
        .first_or_fail()
        .await
}

#[laravel::test]
async fn a_module_is_built_at_any_size(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let module = base_door().await?;

    let builds: Value = app
        .post("/api/builds")
        .acting_as(&member.user)
        .json(json!({ "orders": [
            { "module_id": module.id, "width_mm": 450, "height_mm": 700, "depth_mm": 500 },
            {
                "module_id": module.id, "piece_id": null, "recipe": null, "width_mm": 20, "height_mm": 700, "depth_mm": 500,
                "params": {}, "material_id": null, "back_material_id": null, "tube_material_id": null,
                "clearance_mm": null, "host_uid": null, "sketch": false,
            },
        ] }))
        .await
        .assert_ok()
        .json();

    let parts = builds[0]["parts"].as_array().unwrap();
    let right_side = parts.iter().find(|part| part["name"] == "Lateral direita").unwrap();
    assert_eq!(right_side["x_mm"], 435.0);
    assert_eq!(right_side["material_id"], mdf.id);
    assert!(parts.iter().any(|part| part["role"] == "door"));
    assert_eq!(builds[0]["mechanisms"][0]["kind"], "hinge");
    assert!(
        builds[1]["error"]
            .as_str()
            .is_some_and(|error| error.contains("não cabe")),
        "{}",
        builds[1]
    );

    Ok(())
}

#[laravel::test]
async fn a_recipe_that_is_not_saved_can_be_tried(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let recipe = |size: &str| {
        json!({
            "params": [{ "key": "shelves", "label": "Prateleiras", "default": 2, "min": 0, "max": 8 }],
            "steps": [{
                "kind": "board", "name": "Prateleira {n}", "role": "shelf", "repeat": "shelves",
                "at": [0, "H / (shelves + 1) * n", 0], "size": [size, "t", "D"],
            }],
        })
    };
    let order = |recipe: Value, params: Value| json!({ "recipe": recipe, "params": params, "width_mm": 600, "height_mm": 900, "depth_mm": 300, "sketch": true });

    let builds: Value = app
        .post("/api/builds")
        .acting_as(&member.user)
        .json(json!({ "orders": [order(recipe("W"), json!({})), order(recipe("W"), json!({ "shelves": 3 })), order(recipe("largura"), json!({}))] }))
        .await
        .assert_ok()
        .json();

    assert_eq!(builds[0]["parts"].as_array().unwrap().len(), 2);
    assert_eq!(builds[1]["parts"][2]["y_mm"], 675.0);
    assert!(builds[2]["error"].as_str().unwrap().contains("largura"));

    Ok(())
}

#[laravel::test]
async fn orders_only_use_what_the_tenant_sees(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let other = support::member().await?;
    let theirs = support::mdf_sheet(&other).await?;
    let module = base_door().await?;

    app.post("/api/builds")
        .acting_as(&member.user)
        .json(json!({ "orders": [{ "module_id": module.id, "material_id": theirs.id, "width_mm": 450, "height_mm": 700, "depth_mm": 500 }] }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["orders.0.material_id"]);
    app.post("/api/builds")
        .acting_as(&member.user)
        .json(json!({ "orders": [{ "module_id": 999_999, "width_mm": 450, "height_mm": 700, "depth_mm": 500 }] }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["orders.0.module_id"]);

    Ok(())
}

#[laravel::test]
async fn a_piece_fills_the_space_the_designer_found(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let order = |piece: &PartTemplate, params: Value| json!({ "piece_id": piece.id, "params": params, "width_mm": 400, "height_mm": 700, "depth_mm": 500 });
    let (door, shelf, drawer) = (
        piece("door").await?,
        piece("adjustable_shelf").await?,
        piece("deep_drawer").await?,
    );

    let builds: Value = app
        .post("/api/builds")
        .acting_as(&member.user)
        .json(json!({ "orders": [
            order(&door, json!({})),
            order(&door, json!({ "beside_left": 1 })),
            order(&shelf, json!({})),
            order(&drawer, json!({})),
        ] }))
        .await
        .assert_ok()
        .json();

    let (alone, beside) = (&builds[0], &builds[1]);
    assert_eq!(alone["parts"][0]["width_mm"], 397.0);
    assert_eq!(alone["parts"][0]["height_mm"], 695.5);
    assert_eq!(alone["parts"][0]["material_id"], mdf.id);
    assert_eq!(alone["mechanisms"][0]["edge"], "left");
    assert_eq!(beside["parts"][0]["x_mm"], 1.5);
    assert_eq!(beside["parts"][0]["width_mm"], 397.0);
    assert_eq!(beside["mechanisms"][0]["edge"], "right");
    assert_eq!(builds[2]["parts"][0]["name"], "Prateleira");
    assert_eq!(builds[2]["parts"][0]["depth_mm"], 480.0);
    assert_eq!(builds[3]["parts"].as_array().unwrap().len(), 5);
    assert_eq!(builds[3]["parts"][0]["height_mm"], 320.0);

    Ok(())
}

#[laravel::test]
async fn a_piece_takes_its_own_measures_and_material(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    support::mdf_sheet(&member).await?;
    let tube = support::tube(&member).await?;
    let post: Value = app
        .post("/api/part-templates")
        .acting_as(&member.user)
        .json(json!({ "name": "Montante", "part_name": "Poste", "placement": "side", "material_id": tube.id, "height_mm": 1500 }))
        .await
        .assert_created()
        .json();

    let builds: Value = app
        .post("/api/builds")
        .acting_as(&member.user)
        .json(json!({ "orders": [{ "piece_id": post["id"], "width_mm": 400, "height_mm": 700, "depth_mm": 500 }] }))
        .await
        .assert_ok()
        .json();

    let part = &builds[0]["parts"][0];
    assert_eq!(part["name"], "Poste");
    assert_eq!(part["material_id"], tube.id);
    assert_eq!(
        [&part["width_mm"], &part["height_mm"], &part["depth_mm"]],
        [30.0, 1500.0, 30.0]
    );

    Ok(())
}

#[laravel::test]
async fn who_only_has_tubes_can_still_use_them(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    support::tube(&member).await?;
    let (legs, side) = (piece("legs").await?, piece("side").await?);
    let order =
        |piece: &PartTemplate| json!({ "piece_id": piece.id, "width_mm": 400, "height_mm": 150, "depth_mm": 500 });

    let builds: Value = app
        .post("/api/builds")
        .acting_as(&member.user)
        .json(json!({ "orders": [order(&legs), order(&side)] }))
        .await
        .assert_ok()
        .json();

    assert_eq!(builds[0]["parts"].as_array().unwrap().len(), 4);
    assert!(builds[1]["error"].as_str().unwrap().contains("Cadastre uma chapa"));

    Ok(())
}
