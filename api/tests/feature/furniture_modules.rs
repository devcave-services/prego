use crate::support;
use laravel::testing::prelude::*;
use serde_json::Value;

/// A base cabinet of two sides and a door hung on the left one.
fn base_cabinet(material_id: i64) -> Value {
    let part = |uid: &str, x: f64, width: f64, depth: f64, z: f64| {
        json!({
            "uid": uid, "name": uid, "material_id": material_id,
            "width_mm": width, "height_mm": 720, "depth_mm": depth, "x_mm": x, "y_mm": 0, "z_mm": z,
        })
    };

    json!({
        "name": "Módulo inferior 1 porta",
        "description": "Para a pia",
        "section": "base",
        "rooms": ["kitchen", "american_kitchen"],
        "width_mm": 400,
        "height_mm": 720,
        "depth_mm": 550,
        "mounting": "floor_wall",
        "parts": [
            part("lateral-esq", 0.0, 15.0, 535.0, 0.0),
            part("lateral-dir", 385.0, 15.0, 535.0, 0.0),
            part("porta", 1.5, 397.0, 15.0, 535.0),
        ],
        "mechanisms": [{
            "uid": "m1", "kind": "hinge", "part_uids": ["porta"], "anchor_uid": "lateral-esq", "edge": "left", "limit": 110,
        }],
    })
}

fn with(mut module: Value, field: &str, value: Value) -> Value {
    module[field] = value;
    module
}

#[laravel::test]
async fn a_module_is_created_changed_and_deleted(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    let created: Value = app
        .post("/api/furniture-modules")
        .acting_as(&member.user)
        .json(base_cabinet(mdf.id))
        .await
        .assert_created()
        .assert_json(json!({
            "tenant_id": member.tenant.id,
            "section": "base",
            "rooms": ["kitchen", "american_kitchen"],
            "mounting": "floor_wall",
            "load_profile": "medium",
            "parts": [{ "uid": "lateral-esq" }, { "uid": "lateral-dir" }, { "uid": "porta" }],
            "mechanisms": [{ "kind": "hinge", "anchor_uid": "lateral-esq" }],
        }))
        .json();
    let uri = format!("/api/furniture-modules/{}", created["id"]);

    app.put(&uri)
        .acting_as(&member.user)
        .json(with(base_cabinet(mdf.id), "rooms", json!([])))
        .await
        .assert_ok()
        .assert_json(json!({ "id": created["id"], "rooms": [] }));
    app.get(&uri)
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json(json!({ "rooms": [], "name": "Módulo inferior 1 porta" }));

    app.delete(&uri)
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_exact_json(json!({ "restored": null }));
    app.get(&uri).acting_as(&member.user).await.assert_not_found();

    Ok(())
}

#[laravel::test]
async fn sections_and_rooms_must_be_known_and_rooms_named_once(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    for (field, value) in [
        ("section", json!("ceiling")),
        ("section", json!(null)),
        ("rooms", json!(["garage"])),
        ("rooms", json!(["kitchen", "kitchen"])),
        ("name", json!("")),
        ("width_mm", json!(0)),
    ] {
        let errors: Value = app
            .post("/api/furniture-modules")
            .acting_as(&member.user)
            .json(with(base_cabinet(mdf.id), field, value))
            .await
            .assert_unprocessable()
            .json();

        assert!(
            errors["errors"]
                .as_object()
                .is_some_and(|errors| errors.keys().all(|key| key.starts_with(field))),
            "{field}: {errors}"
        );
    }

    Ok(())
}

#[laravel::test]
async fn mechanisms_must_move_parts_of_the_same_module(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let mut module = base_cabinet(mdf.id);
    module["mechanisms"][0]["part_uids"] = json!(["gaveta"]);

    app.post("/api/furniture-modules")
        .acting_as(&member.user)
        .json(module)
        .await
        .assert_unprocessable()
        .assert_invalid(&["mechanisms.0.part_uids.0"]);

    Ok(())
}

#[laravel::test]
async fn materials_used_by_a_module_cannot_be_deleted(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    app.post("/api/furniture-modules")
        .acting_as(&member.user)
        .json(base_cabinet(mdf.id))
        .await
        .assert_created();

    app.delete(format!("/api/materials/{}", mdf.id))
        .acting_as(&member.user)
        .await
        .assert_status(409);
    app.assert_model_exists(&mdf).await;

    Ok(())
}
