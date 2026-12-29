use crate::support;
use std::collections::{HashMap, HashSet};

use app::models::{
    ApiToken, Furniture, FurnitureCategory, FurnitureModule, House, Invitation, Material, Member, Membership, Part,
    PartRole, PartRotation, PartTemplate, RoomType, SceneModel, new_key,
};
use laravel::model::create;
use laravel::testing::prelude::*;

struct Workshop {
    material: Material,
    furniture: Furniture,
    furniture_module: FurnitureModule,
    part_template: PartTemplate,
    house: House,
}

async fn workshop(owner: &Member) -> laravel::Result<Workshop> {
    let material = support::mdf_sheet(owner).await?;
    let furniture = support::bed(owner).await?;
    let furniture_module = create!(FurnitureModule {
        tenant_id: owner.tenant.id,
        key: new_key(),
        name: "Módulo inferior",
        width_mm: 600.0,
        height_mm: 720.0,
        depth_mm: 550.0,
    })
    .await?;
    let part_template = create!(PartTemplate {
        tenant_id: owner.tenant.id,
        key: new_key(),
        name: "Prateleira estreita"
    })
    .await?;
    let house = create!(House {
        tenant_id: owner.tenant.id,
        name: "Apartamento"
    })
    .await?;

    Ok(Workshop {
        material,
        furniture,
        furniture_module,
        part_template,
        house,
    })
}

#[laravel::test]
async fn users_only_list_their_own_records(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let other = support::member().await?;
    let mine = workshop(&member).await?;
    workshop(&other).await?;

    for (uri, id) in [
        ("/api/materials", mine.material.id),
        ("/api/furniture", mine.furniture.id),
        ("/api/houses", mine.house.id),
    ] {
        app.get(uri)
            .acting_as(&member.user)
            .await
            .assert_ok()
            .assert_json_count(1)
            .assert_json(json!([{ "id": id, "tenant_id": member.tenant.id }]));
    }
    // The shared ones come along...
    for (uri, id) in [
        ("/api/furniture-modules", mine.furniture_module.id),
        ("/api/part-templates", mine.part_template.id),
    ] {
        let records: serde_json::Value = app.get(uri).acting_as(&member.user).await.assert_ok().json();
        let owned: Vec<_> = records
            .as_array()
            .unwrap()
            .iter()
            .filter(|record| !record["tenant_id"].is_null())
            .collect();

        assert_eq!(owned.len(), 1);
        assert_eq!(owned[0]["id"], id);
        assert_eq!(owned[0]["origin"], "own");
    }

    Ok(())
}

#[laravel::test]
async fn new_records_belong_to_the_user_who_creates_them(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let other = support::member().await?;

    app.post("/api/materials")
        .acting_as(&member.user)
        .json(json!({
            "tenant_id": other.tenant.id,
            "name": "MDF Cru 15mm",
            "kind": "sheet",
            "family": "mdf",
            "unit": "sheet",
            "unit_price": "199.90",
            "stock_quantity": 1,
            "color": "#c9a77c",
        }))
        .await
        .assert_created()
        .assert_json(json!({ "tenant_id": member.tenant.id }));
    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(json!({ "tenant_id": other.tenant.id, "name": "Caixa", "category": "other", "width_mm": 400, "height_mm": 400, "depth_mm": 400 }))
        .await
        .assert_created()
        .assert_json(json!({ "tenant_id": member.tenant.id }));
    app.post("/api/furniture-modules")
        .acting_as(&member.user)
        .json(json!({ "tenant_id": other.tenant.id, "name": "Módulo", "section": "base", "width_mm": 400, "height_mm": 400, "depth_mm": 400 }))
        .await
        .assert_created()
        .assert_json(json!({ "tenant_id": member.tenant.id }));
    app.post("/api/part-templates")
        .acting_as(&member.user)
        .json(json!({ "tenant_id": other.tenant.id, "name": "Peça avulsa" }))
        .await
        .assert_created()
        .assert_json(json!({ "tenant_id": member.tenant.id }));
    app.post("/api/houses")
        .acting_as(&member.user)
        .json(json!({ "tenant_id": other.tenant.id, "name": "Casa" }))
        .await
        .assert_created()
        .assert_json(json!({ "tenant_id": member.tenant.id }));

    app.get("/api/materials")
        .acting_as(&other.user)
        .await
        .assert_json_count(0);

    Ok(())
}

/// Even a body that wouldn't validate gets the answer of a record that doesn't exist, on every route that names one.
#[laravel::test]
async fn other_users_records_are_not_found(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let other = support::member().await?;
    let theirs = workshop(&other).await?;
    let room_type = create!(RoomType {
        tenant_id: other.tenant.id,
        key: new_key(),
        name: "Adega"
    })
    .await?;
    let scene_model = create!(SceneModel {
        tenant_id: other.tenant.id,
        name: "Vaso",
        file: "vaso.glb",
        size_bytes: 1,
        width_mm: 100.0,
        height_mm: 100.0,
        depth_mm: 100.0,
    })
    .await?;
    let invitation = create!(Invitation {
        tenant_id: other.tenant.id,
        email: "ana@example.com"
    })
    .await?;
    let membership = Membership::between(&other.user, other.tenant.id).await?.unwrap();
    ApiToken::connect(&other, "mcp").await?;
    let api_token = ApiToken::first_where(ApiToken::user_id.eq(other.user.id))
        .await?
        .unwrap();
    let ids = HashMap::from([
        ("material", theirs.material.id),
        ("furniture", theirs.furniture.id),
        ("furniture_module", theirs.furniture_module.id),
        ("part_template", theirs.part_template.id),
        ("house", theirs.house.id),
        ("room_type", room_type.id),
        ("scene_model", scene_model.id),
        ("invitation", invitation.id),
        ("membership", membership.id),
        ("api_token", api_token.id),
    ]);

    let mut seen = HashSet::new();
    for route in app.routes().iter() {
        let has = |name: &str| route.middleware.iter().any(|middleware| middleware.contains(name));
        let parameter = route.uri.split(['{', '}']).nth(1);
        let Some(parameter) = parameter.filter(|_| has("identify_member") && !has("admins_only")) else {
            continue;
        };
        // One of Poly Haven's, which are nobody's...
        if parameter == "model" {
            continue;
        }

        let id = ids
            .get(parameter)
            .unwrap_or_else(|| panic!("add a `{parameter}` to this test"));
        let uri = route.uri.replace(&format!("{{{parameter}}}"), &id.to_string());
        for method in &route.methods {
            let response = app
                .request(method.parse()?, &uri)
                .acting_as(&member.user)
                .json(json!({}))
                .await;
            assert_eq!(response.status(), 404, "{method} {uri}");
        }
        seen.insert(parameter);
    }
    assert_eq!(seen.len(), ids.len(), "{seen:?}");

    app.assert_model_exists(&theirs.material).await;
    app.assert_model_exists(&theirs.furniture).await;
    app.assert_model_exists(&theirs.furniture_module).await;
    app.assert_model_exists(&theirs.part_template).await;
    app.assert_model_exists(&theirs.house).await;

    Ok(())
}

#[laravel::test]
async fn furniture_cannot_use_another_users_materials(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mine = support::mdf_sheet(&member).await?;
    let theirs = support::mdf_sheet(&support::member().await?).await?;
    let part = |uid: &str, material_id: i64| json!({ "uid": uid, "name": "Base", "material_id": material_id, "width_mm": 600, "height_mm": 15, "depth_mm": 250, "x_mm": 0, "y_mm": 0, "z_mm": 0 });

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(json!({
            "name": "Nicho",
            "category": "shelf",
            "width_mm": 600,
            "height_mm": 300,
            "depth_mm": 250,
            "parts": [part("base", mine.id), part("tampo", theirs.id)],
            "accessories": [{ "material_id": mine.id, "quantity": 1 }, { "material_id": theirs.id, "quantity": 1 }],
        }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["parts.1.material_id", "accessories.1.material_id"])
        .assert_valid(&["parts.0.material_id", "accessories.0.material_id"]);

    Ok(())
}

#[laravel::test]
async fn modules_cannot_use_another_users_materials(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mine = support::mdf_sheet(&member).await?;
    let theirs = support::mdf_sheet(&support::member().await?).await?;
    let part = |uid: &str, material_id: i64| json!({ "uid": uid, "name": "Base", "material_id": material_id, "width_mm": 600, "height_mm": 15, "depth_mm": 250, "x_mm": 0, "y_mm": 0, "z_mm": 0 });

    app.post("/api/furniture-modules")
        .acting_as(&member.user)
        .json(json!({
            "name": "Nicho",
            "section": "wall",
            "width_mm": 600,
            "height_mm": 300,
            "depth_mm": 250,
            "parts": [part("base", mine.id), part("tampo", theirs.id)],
            "accessories": [{ "material_id": theirs.id, "quantity": 1 }],
        }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["parts.1.material_id", "accessories.0.material_id"])
        .assert_valid(&["parts.0.material_id"]);

    Ok(())
}

#[laravel::test]
async fn part_templates_cannot_use_another_users_materials(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let theirs = support::mdf_sheet(&support::member().await?).await?;

    app.post("/api/part-templates")
        .acting_as(&member.user)
        .json(json!({ "name": "Lateral", "material_id": theirs.id }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["material_id"]);

    Ok(())
}

#[laravel::test]
async fn houses_cannot_place_another_users_furniture(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mine = support::bed(&member).await?;
    let theirs = support::bed(&support::member().await?).await?;
    let placement = |uid: &str, furniture_id: i64| json!({ "uid": uid, "furniture_id": furniture_id, "x_mm": 0, "z_mm": 0, "rotation_deg": 0 });

    app.post("/api/houses")
        .acting_as(&member.user)
        .json(json!({ "name": "Casa", "placements": [placement("p1", mine.id), placement("p2", theirs.id)] }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["placements.1.furniture_id"])
        .assert_valid(&["placements.0.furniture_id"]);

    Ok(())
}

#[laravel::test]
async fn deleting_a_material_ignores_other_users_furniture(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let other = support::member().await?;
    let material = support::mdf_sheet(&member).await?;

    create!(Furniture {
        tenant_id: other.tenant.id,
        name: "Nicho",
        category: FurnitureCategory::Shelf,
        width_mm: 600.0,
        height_mm: 300.0,
        depth_mm: 250.0,
        parts: vec![Part {
            uid: "base".into(),
            name: "Base".into(),
            role: PartRole::Structure,
            material_id: material.id,
            width_mm: 600.0,
            height_mm: 15.0,
            depth_mm: 250.0,
            x_mm: 0.0,
            y_mm: 0.0,
            z_mm: 0.0,
            banded_edges: vec![],
            rotation: PartRotation::default(),
            cuts: vec![],
            fasteners: vec![],
            module: None,
        }],
    })
    .await?;

    app.delete(format!("/api/materials/{}", material.id))
        .acting_as(&member.user)
        .await
        .assert_no_content();

    Ok(())
}

#[laravel::test]
async fn each_user_has_their_own_settings(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let other = support::member().await?;

    app.put("/api/settings")
        .acting_as(&member.user)
        .json(json!({ "currency": "USD", "oversize_policy": "add_piece", "waste_percentage": 15, "saw_kerf_mm": 4, "door_gap_mm": 3, "edge_gap_mm": 1.5, "light_load_kg_m2": 20, "medium_load_kg_m2": 50, "heavy_load_kg_m2": 120 }))
        .await
        .assert_ok()
        .assert_json(json!({ "tenant_id": member.tenant.id, "currency": "USD" }));

    app.get("/api/settings")
        .acting_as(&other.user)
        .await
        .assert_ok()
        .assert_json(json!({ "tenant_id": other.tenant.id, "currency": "EUR", "oversize_policy": "alert" }));
    app.get("/api/settings")
        .acting_as(&member.user)
        .await
        .assert_json(json!({ "currency": "USD", "oversize_policy": "add_piece" }));

    app.assert_database_count("settings", 2).await;

    Ok(())
}
