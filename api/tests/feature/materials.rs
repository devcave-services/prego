use crate::support;
use app::models::{
    Furniture, FurnitureCategory, Material, MaterialKind, MaterialUnit, Member, Part, PartRole, PartRotation,
};
use laravel::model::create;
use laravel::testing::prelude::*;

#[laravel::test]
async fn materials_can_be_created(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.post("/api/materials")
        .acting_as(&member.user)
        .json(json!({
            "name": "MDF Freijó 18mm",
            "kind": "sheet",
            "family": "mdf",
            "unit": "sheet",
            "length_mm": 2750,
            "width_mm": 1830,
            "thickness_mm": 18,
            "unit_price": "389.90",
            "stock_quantity": 3,
            "color": "#b0835a",
        }))
        .await
        .assert_created()
        .assert_json(json!({ "name": "MDF Freijó 18mm", "kind": "sheet", "thickness_mm": 18.0 }));

    app.assert_database_has(
        "materials",
        json!({ "name": "MDF Freijó 18mm", "unit_price": "389.90" }),
    )
    .await;

    Ok(())
}

#[laravel::test]
async fn materials_require_a_name_a_known_kind_and_a_color(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.post("/api/materials")
        .acting_as(&member.user)
        .json(json!({ "kind": "plastic", "unit": "sheet", "unit_price": 10, "stock_quantity": 1, "color": "blue" }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["name", "kind", "color"]);

    Ok(())
}

#[laravel::test]
async fn materials_can_be_filtered_by_kind(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    support::mdf_sheet(&member).await?;

    app.get("/api/materials?kind=sheet")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json_count(1);
    app.get("/api/materials?kind=hardware")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json_count(0);

    Ok(())
}

#[laravel::test]
async fn materials_can_be_updated(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let material = support::mdf_sheet(&member).await?;

    app.put(format!("/api/materials/{}", material.id))
        .acting_as(&member.user)
        .json(json!({
            "name": "MDF Branco TX 15mm",
            "kind": "sheet",
            "family": "mdf",
            "unit": "sheet",
            "length_mm": 2750,
            "width_mm": 1850,
            "thickness_mm": 15,
            "unit_price": "299.00",
            "stock_quantity": 10,
            "color": "#f5f5f0",
        }))
        .await
        .assert_ok()
        .assert_json(json!({ "name": "MDF Branco TX 15mm", "width_mm": 1850.0, "stock_quantity": 10.0 }));

    Ok(())
}

#[laravel::test]
async fn unused_materials_can_be_deleted(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let material = support::mdf_sheet(&member).await?;

    app.delete(format!("/api/materials/{}", material.id))
        .acting_as(&member.user)
        .await
        .assert_no_content();

    app.assert_model_missing(&material).await;

    Ok(())
}

#[laravel::test]
async fn materials_used_by_furniture_cannot_be_deleted(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let material = support::mdf_sheet(&member).await?;

    create!(Furniture {
        tenant_id: member.tenant.id,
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
        .assert_status(409);

    app.assert_model_exists(&material).await;

    Ok(())
}

fn metal(kind: &str, section: serde_json::Value) -> serde_json::Value {
    json!({
        "name": "Metalon 20×40 chapa 18",
        "kind": kind,
        "family": "steel",
        "unit": "piece",
        "length_mm": 6000,
        "width_mm": 40,
        "section": section,
        "section_height_mm": 20,
        "thickness_mm": 1.2,
        "unit_price": "94.90",
        "stock_quantity": 4,
        "color": "#52525b",
    })
}

#[laravel::test]
async fn tubes_and_profiles_keep_their_section(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.post("/api/materials")
        .acting_as(&member.user)
        .json(metal("tube", json!("rectangular")))
        .await
        .assert_created()
        .assert_json(json!({
            "kind": "tube",
            "family": "steel",
            "section": "rectangular",
            "length_mm": 6000.0,
            "width_mm": 40.0,
            "section_height_mm": 20.0,
            "thickness_mm": 1.2,
        }));

    let mut angle = metal("profile", json!("angle"));
    angle["section_height_mm"] = json!(null);

    app.post("/api/materials")
        .acting_as(&member.user)
        .json(angle)
        .await
        .assert_created()
        .assert_json(json!({ "kind": "profile", "section": "angle", "section_height_mm": null }));

    app.get("/api/materials?kind=tube")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json_count(1);
    app.get("/api/materials?kind=profile")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json_count(1);

    Ok(())
}

#[laravel::test]
async fn tubes_and_profiles_require_a_section(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    for kind in ["tube", "profile"] {
        app.post("/api/materials")
            .acting_as(&member.user)
            .json(metal(kind, json!(null)))
            .await
            .assert_unprocessable()
            .assert_invalid(&["section"]);
    }

    Ok(())
}

#[laravel::test]
async fn only_tubes_and_profiles_have_a_section(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    for kind in ["sheet", "lumber", "hardware", "finish", "other"] {
        app.post("/api/materials")
            .acting_as(&member.user)
            .json(metal(kind, json!("square")))
            .await
            .assert_unprocessable()
            .assert_invalid(&["section"]);
    }

    app.post("/api/materials")
        .acting_as(&member.user)
        .json(metal("sheet", json!(null)))
        .await
        .assert_created()
        .assert_json(json!({ "family": "steel", "section": null }));

    Ok(())
}

#[laravel::test]
async fn what_a_material_is_never_comes_from_its_name(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mut sheet = metal("sheet", json!(null));
    sheet["family"] = json!(null);
    let screws = |kind: serde_json::Value| {
        json!({
            "name": "Parafuso 4,0 × 40 (cento)", "kind": "hardware", "hardware_kind": kind, "unit": "unit",
            "diameter_mm": 4, "length_mm": 40, "pack_quantity": 100,
            "unit_price": "18.90", "stock_quantity": 2, "color": "#9ca3af",
        })
    };

    app.post("/api/materials")
        .acting_as(&member.user)
        .json(sheet)
        .await
        .assert_unprocessable()
        .assert_invalid(&["family"]);
    app.post("/api/materials")
        .acting_as(&member.user)
        .json(screws(json!(null)))
        .await
        .assert_unprocessable()
        .assert_invalid(&["hardware_kind"]);
    app.post("/api/materials")
        .acting_as(&member.user)
        .json(screws(json!("screw")))
        .await
        .assert_created()
        .assert_json(json!({ "hardware_kind": "screw", "diameter_mm": 4.0, "pack_quantity": 100 }));

    Ok(())
}

#[laravel::test]
async fn families_sections_and_section_heights_must_be_known(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mut input = metal("tube", json!("hexagonal"));
    input["family"] = json!("bronze");
    input["section_height_mm"] = json!(0);

    app.post("/api/materials")
        .acting_as(&member.user)
        .json(input)
        .await
        .assert_unprocessable()
        .assert_invalid(&["family", "section", "section_height_mm"]);

    Ok(())
}

#[laravel::test]
async fn a_sheet_can_name_its_edge_tape(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let other = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let tape = async |owner: &Member| {
        create!(Material {
            tenant_id: owner.tenant.id,
            name: "Fita branca",
            kind: MaterialKind::Finish,
            unit: MaterialUnit::Meter,
            thickness_mm: 1.0,
            color: "#ffffff",
        })
        .await
    };
    let own = tape(&member).await?;
    let foreign = tape(&other).await?;
    let sheet = |tape_id: i64| {
        json!({
            "name": "MDF 15", "kind": "sheet", "family": "mdf", "unit": "sheet", "length_mm": 2750, "width_mm": 1830,
            "thickness_mm": 15, "unit_price": "100.00", "stock_quantity": 1, "color": "#ffffff",
            "edge_band_mm": 1, "edge_band_material_id": tape_id,
        })
    };

    app.put(format!("/api/materials/{}", mdf.id))
        .acting_as(&member.user)
        .json(sheet(own.id))
        .await
        .assert_ok()
        .assert_json(json!({ "edge_band_mm": 1.0, "edge_band_material_id": own.id }));

    for refused in [foreign.id, mdf.id] {
        app.put(format!("/api/materials/{}", mdf.id))
            .acting_as(&member.user)
            .json(sheet(refused))
            .await
            .assert_unprocessable()
            .assert_invalid(&["edge_band_material_id"]);
    }

    app.delete(format!("/api/materials/{}", own.id))
        .acting_as(&member.user)
        .await
        .assert_no_content();
    app.get(format!("/api/materials/{}", mdf.id))
        .acting_as(&member.user)
        .await
        .assert_json(json!({ "edge_band_mm": 1.0, "edge_band_material_id": null }));

    Ok(())
}
