use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};

use crate::support;
use laravel::db;
use laravel::testing::prelude::*;

#[laravel::test]
async fn furniture_can_be_created_with_parts_and_accessories(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(json!({
            "name": "Nicho",
            "category": "shelf",
            "width_mm": 600,
            "height_mm": 300,
            "depth_mm": 250,
            "parts": [
                { "uid": "base", "name": "Base", "material_id": mdf.id, "width_mm": 600, "height_mm": 15, "depth_mm": 250, "x_mm": 0, "y_mm": 0, "z_mm": 0 },
                { "uid": "top", "name": "Tampo", "material_id": mdf.id, "width_mm": 600, "height_mm": 15, "depth_mm": 250, "x_mm": 0, "y_mm": 285, "z_mm": 0 },
            ],
            "accessories": [{ "material_id": mdf.id, "quantity": 2 }],
        }))
        .await
        .assert_created()
        .assert_json(json!({
            "name": "Nicho",
            "parts": [{ "uid": "base", "material_id": mdf.id }, { "uid": "top", "y_mm": 285.0 }],
            "accessories": [{ "quantity": 2.0 }],
        }));

    Ok(())
}

#[laravel::test]
async fn parts_must_use_an_existing_material(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(json!({
            "name": "Nicho",
            "category": "shelf",
            "width_mm": 600,
            "height_mm": 300,
            "depth_mm": 250,
            "parts": [
                { "uid": "base", "name": "Base", "material_id": 999_999, "width_mm": 600, "height_mm": 15, "depth_mm": 250, "x_mm": 0, "y_mm": 0, "z_mm": 0 },
            ],
        }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["parts.0.material_id"]);

    Ok(())
}

#[laravel::test]
async fn missing_furniture_returns_not_found(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.get("/api/furniture/999999")
        .acting_as(&member.user)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn furniture_keeps_mounting_load_profile_and_part_roles(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(json!({
            "name": "Prateleira suspensa",
            "category": "shelf",
            "width_mm": 800,
            "height_mm": 300,
            "depth_mm": 250,
            "mounting": "wall",
            "load_profile": "heavy",
            "parts": [
                { "uid": "fundo", "name": "Fundo", "role": "back", "material_id": mdf.id, "width_mm": 800, "height_mm": 300, "depth_mm": 6, "x_mm": 0, "y_mm": 0, "z_mm": 0 },
                { "uid": "prateleira", "name": "Prateleira", "role": "adjustable_shelf", "material_id": mdf.id, "width_mm": 770, "height_mm": 15, "depth_mm": 240, "x_mm": 15, "y_mm": 150, "z_mm": 6 },
                { "uid": "lateral", "name": "Lateral", "material_id": mdf.id, "width_mm": 15, "height_mm": 300, "depth_mm": 244, "x_mm": 0, "y_mm": 0, "z_mm": 6 },
            ],
        }))
        .await
        .assert_created()
        .assert_json(json!({
            "mounting": "wall",
            "load_profile": "heavy",
            "parts": [{ "role": "back" }, { "role": "adjustable_shelf" }, { "role": "structure" }],
        }));

    Ok(())
}

#[laravel::test]
async fn mounting_defaults_to_the_floor_and_rejects_unknown_values(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let base = json!({ "name": "Caixa", "category": "other", "width_mm": 400, "height_mm": 400, "depth_mm": 400 });

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(base.clone())
        .await
        .assert_created()
        .assert_json(json!({ "mounting": "floor", "load_profile": "medium" }));

    let mut invalid = base;
    invalid["mounting"] = json!("ceiling");

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(invalid)
        .await
        .assert_unprocessable();

    Ok(())
}

fn wardrobe(material_id: i64, mechanisms: serde_json::Value) -> serde_json::Value {
    json!({
        "name": "Armário",
        "category": "wardrobe",
        "width_mm": 900,
        "height_mm": 2100,
        "depth_mm": 552,
        "parts": [
            { "uid": "lateral-esq", "name": "Lateral esquerda", "material_id": material_id, "width_mm": 15, "height_mm": 2100, "depth_mm": 530, "x_mm": 0, "y_mm": 0, "z_mm": 6 },
            { "uid": "porta", "name": "Porta", "role": "door", "material_id": material_id, "width_mm": 448, "height_mm": 2010, "depth_mm": 15, "x_mm": 1, "y_mm": 82, "z_mm": 537 },
            { "uid": "puxador", "name": "Puxador", "material_id": material_id, "width_mm": 20, "height_mm": 200, "depth_mm": 30, "x_mm": 400, "y_mm": 1000, "z_mm": 552 },
        ],
        "mechanisms": mechanisms,
    })
}

#[laravel::test]
async fn furniture_keeps_its_mechanisms(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(wardrobe(
            mdf.id,
            json!([{
                "uid": "dobradica",
                "kind": "hinge",
                "part_uids": ["porta", "puxador"],
                "anchor_uid": "lateral-esq",
                "edge": "left",
                "limit": 110,
                "count": 4,
            }]),
        ))
        .await
        .assert_created()
        .assert_json(json!({
            "mechanisms": [{
                "kind": "hinge",
                "part_uids": ["porta", "puxador"],
                "anchor_uid": "lateral-esq",
                "edge": "left",
                "limit": 110.0,
                "count": 4,
            }],
        }));

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(json!({ "name": "Caixa", "category": "other", "width_mm": 400, "height_mm": 400, "depth_mm": 400 }))
        .await
        .assert_created()
        .assert_json(json!({ "mechanisms": [] }));

    Ok(())
}

#[laravel::test]
async fn mechanisms_must_move_parts_of_the_same_furniture(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(wardrobe(
            mdf.id,
            json!([
                { "uid": "a", "kind": "hinge", "part_uids": ["porta", "gaveta"], "anchor_uid": "porta", "limit": 110 },
                { "uid": "b", "kind": "slide", "part_uids": ["porta"], "limit": 350 },
                { "uid": "c", "kind": "hinge", "part_uids": [], "edge": "middle", "limit": -1, "count": 0 },
            ]),
        ))
        .await
        .assert_unprocessable()
        .assert_invalid(&[
            "mechanisms.2.part_uids",
            "mechanisms.2.edge",
            "mechanisms.2.limit",
            "mechanisms.2.count",
        ]);

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(wardrobe(
            mdf.id,
            json!([
                { "uid": "a", "kind": "hinge", "part_uids": ["porta", "gaveta"], "anchor_uid": "porta", "limit": 110 },
                { "uid": "b", "kind": "slide", "part_uids": ["porta"], "anchor_uid": "fantasma", "limit": 350 },
            ]),
        ))
        .await
        .assert_unprocessable()
        .assert_invalid(&[
            "mechanisms.0.part_uids.1",
            "mechanisms.0.anchor_uid",
            "mechanisms.1.part_uids.0",
            "mechanisms.1.anchor_uid",
        ]);

    Ok(())
}

fn frame(material_id: i64, extra: serde_json::Value) -> serde_json::Value {
    let mut input = json!({
        "name": "Mesa",
        "category": "table",
        "width_mm": 1200,
        "height_mm": 750,
        "depth_mm": 700,
        "parts": [
            { "uid": "perna", "name": "Perna", "material_id": material_id, "width_mm": 30, "height_mm": 732, "depth_mm": 30, "x_mm": 0, "y_mm": 0, "z_mm": 0 },
            { "uid": "tampo", "name": "Tampo", "material_id": material_id, "width_mm": 1200, "height_mm": 18, "depth_mm": 700, "x_mm": 0, "y_mm": 732, "z_mm": 0 },
            { "uid": "travessa", "name": "Travessa", "material_id": material_id, "width_mm": 1140, "height_mm": 30, "depth_mm": 30, "x_mm": 30, "y_mm": 702, "z_mm": 0 },
        ],
    });
    input
        .as_object_mut()
        .unwrap()
        .extend(extra.as_object().unwrap().clone());
    input
}

#[laravel::test]
async fn fastening_defaults_to_screws_and_welds(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let defaults = json!({
        "wood_method": "screws",
        "metal_method": "weld",
        "screw_spacing_mm": 150.0,
        "edge_distance_mm": 40.0,
        "nail_spacing_mm": 100.0,
    });

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(frame(mdf.id, json!({})))
        .await
        .assert_created()
        .assert_json(json!({ "fastening": defaults, "joint_overrides": [] }));

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(frame(
            mdf.id,
            json!({ "fastening": { "wood_method": "minifix", "screw_spacing_mm": 200 } }),
        ))
        .await
        .assert_created()
        .assert_json(json!({ "fastening": {
            "wood_method": "minifix",
            "metal_method": "weld",
            "screw_spacing_mm": 200.0,
            "edge_distance_mm": 40.0,
            "nail_spacing_mm": 100.0,
        } }));

    let saved_before_fastening = support::bed(&member).await?;

    app.get(format!("/api/furniture/{}", saved_before_fastening.id))
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json(json!({ "fastening": defaults, "joint_overrides": [] }));

    Ok(())
}

#[laravel::test]
async fn fastening_must_use_known_methods_and_sensible_distances(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(frame(
            mdf.id,
            json!({ "fastening": {
                "wood_method": "glue",
                "metal_method": "rivets",
                "screw_spacing_mm": 49,
                "edge_distance_mm": 201,
                "nail_spacing_mm": 29,
            } }),
        ))
        .await
        .assert_unprocessable()
        .assert_invalid(&[
            "fastening.wood_method",
            "fastening.metal_method",
            "fastening.screw_spacing_mm",
            "fastening.edge_distance_mm",
            "fastening.nail_spacing_mm",
        ]);

    Ok(())
}

#[laravel::test]
async fn furniture_keeps_its_joint_overrides(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(frame(
            mdf.id,
            json!({ "joint_overrides": [
                { "key": "perna|tampo", "method": "bolts", "count": 4, "diameter_mm": 8, "length_mm": 60 },
                { "key": "tampo|travessa", "method": null, "count": null, "diameter_mm": null, "length_mm": null },
                { "key": "perna|travessa", "method": "none" },
            ] }),
        ))
        .await
        .assert_created()
        .assert_json(json!({ "joint_overrides": [
            { "key": "perna|tampo", "method": "bolts", "count": 4, "diameter_mm": 8.0, "length_mm": 60.0 },
            { "key": "tampo|travessa", "method": null, "count": null, "diameter_mm": null, "length_mm": null },
            { "key": "perna|travessa", "method": "none", "count": null },
        ] }));

    Ok(())
}

#[laravel::test]
async fn joint_overrides_must_name_two_sorted_parts_once(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(frame(
            mdf.id,
            json!({ "joint_overrides": [
                { "key": "perna|tampo", "method": "screws" },
                { "key": "perna" },
                { "key": "perna|tampo|travessa" },
                { "key": "perna|gaveta" },
                { "key": "tampo|perna" },
                { "key": "perna|perna" },
                { "key": "perna|tampo", "method": "dowels" },
            ] }),
        ))
        .await
        .assert_unprocessable()
        .assert_invalid(&[
            "joint_overrides.1.key",
            "joint_overrides.2.key",
            "joint_overrides.3.key",
            "joint_overrides.4.key",
            "joint_overrides.5.key",
            "joint_overrides.6.key",
        ])
        .assert_valid(&["joint_overrides.0.key"]);

    Ok(())
}

#[laravel::test]
async fn joint_override_values_must_be_in_range(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(frame(
            mdf.id,
            json!({ "joint_overrides": [
                { "key": "", "method": "staples", "count": 501, "diameter_mm": 0.5, "length_mm": 401 },
            ] }),
        ))
        .await
        .assert_unprocessable()
        .assert_invalid(&[
            "joint_overrides.0.key",
            "joint_overrides.0.method",
            "joint_overrides.0.count",
            "joint_overrides.0.diameter_mm",
            "joint_overrides.0.length_mm",
        ]);

    Ok(())
}

/// Two equal tubes meeting in a mitred corner, the rail with these extra fields.
fn mitred_corner(material_id: i64, cuts: serde_json::Value, fasteners: serde_json::Value) -> serde_json::Value {
    json!({
        "name": "Quadro",
        "category": "other",
        "width_mm": 600,
        "height_mm": 800,
        "depth_mm": 30,
        "parts": [
            { "uid": "rail", "name": "Travessa", "material_id": material_id, "width_mm": 600, "height_mm": 30, "depth_mm": 30, "x_mm": 0, "y_mm": 770, "z_mm": 0, "cuts": cuts, "fasteners": fasteners },
            { "uid": "post", "name": "Montante", "material_id": material_id, "width_mm": 30, "height_mm": 800, "depth_mm": 30, "x_mm": 570, "y_mm": 0, "z_mm": 0, "cuts": [{ "end": "top", "long_side": "right", "angle_deg": 45 }] },
        ],
    })
}

#[laravel::test]
async fn parts_keep_their_angled_cuts_and_manual_fasteners(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let cuts = json!([{ "end": "right", "long_side": "top", "angle_deg": 45.0 }]);
    let fasteners = json!([{ "uid": "f1", "kind": "bolt", "face": "top", "u_mm": 100.0, "v_mm": 15.0, "diameter_mm": 6.0, "length_mm": null }]);

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(mitred_corner(mdf.id, cuts.clone(), fasteners.clone()))
        .await
        .assert_created()
        .assert_json(
            json!({ "parts": [{ "cuts": cuts, "fasteners": fasteners }, { "uid": "post", "fasteners": [] }] }),
        );

    Ok(())
}

#[laravel::test]
async fn parts_can_be_turned_to_any_angle(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let turned = |rotation: serde_json::Value| {
        let mut furniture = mitred_corner(mdf.id, json!([]), json!([]));
        furniture["parts"][0]["rotation"] = rotation;
        app.post("/api/furniture").acting_as(&member.user).json(furniture)
    };

    turned(json!({ "z_deg": 37.5 }))
        .await
        .assert_created()
        .assert_json(json!({ "parts": [
            { "rotation": { "x_deg": 0.0, "y_deg": 0.0, "z_deg": 37.5 } },
            { "rotation": { "x_deg": 0.0, "y_deg": 0.0, "z_deg": 0.0 } },
        ] }));
    turned(json!({ "x_deg": 270 }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["parts.0.rotation.x_deg"]);

    Ok(())
}

#[laravel::test]
async fn cuts_must_make_sense_on_the_part(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let cases = [
        (
            json!([{ "end": "right", "long_side": "left", "angle_deg": 45 }]),
            "parts.0.cuts.0.long_side",
        ),
        (
            json!([{ "end": "right", "long_side": "top", "angle_deg": 45 }, { "end": "right", "long_side": "front", "angle_deg": 30 }]),
            "parts.0.cuts.1.long_side",
        ),
        (
            json!([{ "end": "right", "long_side": "top", "angle_deg": 90 }]),
            "parts.0.cuts.0.angle_deg",
        ),
    ];

    for (cuts, field) in cases {
        app.post("/api/furniture")
            .acting_as(&member.user)
            .json(mitred_corner(mdf.id, cuts, json!([])))
            .await
            .assert_unprocessable()
            .assert_invalid(&[field]);
    }

    Ok(())
}

/// The materials are looked up together, not once for each part.
#[laravel::test]
async fn saving_many_parts_takes_no_more_queries(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let queries = Arc::new(AtomicUsize::new(0));
    db::listen({
        let queries = queries.clone();
        move |_| {
            queries.fetch_add(1, Ordering::Relaxed);
        }
    });

    let mut counts = Vec::new();
    for amount in [1, 80] {
        let parts: Vec<_> = (0..amount)
            .map(|index| json!({ "uid": format!("p{index}"), "name": "Base", "material_id": mdf.id, "width_mm": 600, "height_mm": 15, "depth_mm": 250, "x_mm": 0, "y_mm": 0, "z_mm": 0 }))
            .collect();
        queries.store(0, Ordering::Relaxed);
        app.post("/api/furniture")
            .acting_as(&member.user)
            .json(json!({ "name": "Pilha", "category": "other", "width_mm": 600, "height_mm": 1200, "depth_mm": 250, "parts": parts }))
            .await
            .assert_created();
        counts.push(queries.load(Ordering::Relaxed));
    }

    assert!(counts[0] > 0);
    assert_eq!(counts[0], counts[1]);

    Ok(())
}
