use crate::support;
use laravel::db;
use laravel::testing::prelude::*;

#[laravel::test]
async fn houses_can_be_created_with_rooms_and_placements(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let bed = support::bed(&member).await?;

    app.post("/api/houses")
        .acting_as(&member.user)
        .json(json!({
            "name": "Apartamento",
            "rooms": [
                { "uid": "quarto", "name": "Quarto", "x_mm": 0, "z_mm": 0, "width_mm": 3200, "depth_mm": 3000, "height_mm": 2700, "floor_color": "#c8a27a" },
            ],
            "placements": [
                { "uid": "p1", "furniture_id": bed.id, "room_uid": "quarto", "x_mm": 900, "z_mm": 100, "rotation_deg": 90 },
            ],
        }))
        .await
        .assert_created()
        .assert_json(json!({
            "name": "Apartamento",
            "rooms": [{ "uid": "quarto", "width_mm": 3200.0 }],
            "placements": [{ "furniture_id": bed.id, "rotation_deg": 90.0 }],
        }));

    Ok(())
}

#[laravel::test]
async fn placements_must_reference_existing_furniture(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.post("/api/houses")
        .acting_as(&member.user)
        .json(json!({
            "name": "Apartamento",
            "placements": [{ "uid": "p1", "furniture_id": 999_999, "room_uid": null, "x_mm": 0, "z_mm": 0, "rotation_deg": 0 }],
        }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["placements.0.furniture_id"]);

    Ok(())
}

fn living_room(openings: serde_json::Value) -> serde_json::Value {
    json!({
        "uid": "sala",
        "name": "Sala",
        "x_mm": 0,
        "z_mm": 0,
        "width_mm": 4000,
        "depth_mm": 3000,
        "height_mm": 2700,
        "floor_color": "#d9c3a5",
        "openings": openings,
    })
}

#[laravel::test]
async fn rooms_keep_their_openings_and_placements_their_elevation(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let bed = support::bed(&member).await?;

    app.post("/api/houses")
        .acting_as(&member.user)
        .json(json!({
            "name": "Apartamento",
            "rooms": [living_room(json!([
                { "uid": "porta", "kind": "door", "wall": "left", "offset_mm": 2100, "width_mm": 900, "height_mm": 2100, "sill_mm": 0 },
                { "uid": "janela", "kind": "window", "wall": "top", "offset_mm": 2800, "width_mm": 1200, "height_mm": 1200, "sill_mm": 1000, "hinge": "end", "swing": "outward" },
            ]))],
            "placements": [
                { "uid": "p1", "furniture_id": bed.id, "room_uid": "sala", "x_mm": 900, "z_mm": 100, "rotation_deg": 0 },
                { "uid": "p2", "furniture_id": bed.id, "room_uid": "sala", "x_mm": 900, "z_mm": 100, "rotation_deg": 0, "elevation_mm": 1500 },
            ],
        }))
        .await
        .assert_created()
        .assert_json(json!({
            "rooms": [{ "openings": [
                { "uid": "porta", "kind": "door", "wall": "left", "offset_mm": 2100.0, "width_mm": 900.0, "height_mm": 2100.0, "sill_mm": 0.0, "hinge": "start", "swing": "inward" },
                { "uid": "janela", "kind": "window", "wall": "top", "sill_mm": 1000.0, "hinge": "end", "swing": "outward" },
            ] }],
            "placements": [{ "elevation_mm": 0.0 }, { "elevation_mm": 1500.0 }],
        }));

    Ok(())
}

#[laravel::test]
async fn openings_must_fit_in_their_wall_and_under_the_ceiling(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.post("/api/houses")
        .acting_as(&member.user)
        .json(json!({
            "name": "Apartamento",
            "rooms": [living_room(json!([
                { "uid": "a", "kind": "window", "wall": "top", "offset_mm": 3000, "width_mm": 1000, "height_mm": 1200, "sill_mm": 1000 },
                { "uid": "b", "kind": "window", "wall": "left", "offset_mm": 2000, "width_mm": 1001, "height_mm": 1200, "sill_mm": 1600 },
                { "uid": "a", "kind": "door", "wall": "bottom", "offset_mm": 0, "width_mm": 900, "height_mm": 2100, "sill_mm": 0 },
            ]))],
        }))
        .await
        .assert_unprocessable()
        .assert_invalid(&[
            "rooms.0.openings.1.width_mm",
            "rooms.0.openings.1.height_mm",
            "rooms.0.openings.2.uid",
        ])
        .assert_valid(&["rooms.0.openings.0.width_mm", "rooms.0.openings.0.height_mm"]);

    Ok(())
}

#[laravel::test]
async fn openings_and_elevations_reject_unknown_values(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let bed = support::bed(&member).await?;

    app.post("/api/houses")
        .acting_as(&member.user)
        .json(json!({
            "name": "Apartamento",
            "rooms": [living_room(json!([
                { "uid": "a", "kind": "skylight", "wall": "ceiling", "offset_mm": -1, "width_mm": 100, "height_mm": 4000, "sill_mm": 3500, "hinge": "middle", "swing": "sideways" },
            ]))],
            "placements": [
                { "uid": "p1", "furniture_id": bed.id, "x_mm": 0, "z_mm": 0, "rotation_deg": 0, "elevation_mm": 3001 },
            ],
        }))
        .await
        .assert_unprocessable()
        .assert_invalid(&[
            "rooms.0.openings.0.kind",
            "rooms.0.openings.0.wall",
            "rooms.0.openings.0.offset_mm",
            "rooms.0.openings.0.width_mm",
            "rooms.0.openings.0.height_mm",
            "rooms.0.openings.0.sill_mm",
            "rooms.0.openings.0.hinge",
            "rooms.0.openings.0.swing",
            "placements.0.elevation_mm",
        ]);

    Ok(())
}

#[laravel::test]
async fn houses_saved_before_openings_still_load(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let bed = support::bed(&member).await?;
    let owner = member.tenant.id as i64;
    let rooms = json!([{ "uid": "sala", "name": "Sala", "x_mm": 0, "z_mm": 0, "width_mm": 4000, "depth_mm": 3000, "height_mm": 2700, "floor_color": "#d9c3a5" }]).to_string();
    let placements =
        json!([{ "uid": "p1", "furniture_id": bed.id, "room_uid": "sala", "x_mm": 0, "z_mm": 0, "rotation_deg": 0 }])
            .to_string();

    db::query!(
        "INSERT INTO houses (tenant_id, name, rooms, placements, created_at, updated_at)
         VALUES ({owner}, 'Antiga', CAST({rooms} AS jsonb), CAST({placements} AS jsonb), now(), now())"
    )
    .insert()
    .await?;

    app.get("/api/houses")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json(json!([{ "rooms": [{ "openings": [] }], "placements": [{ "elevation_mm": 0.0 }] }]));

    Ok(())
}

#[laravel::test]
async fn houses_keep_their_loose_walls(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let wall = json!({ "uid": "w1", "x1_mm": 0, "z1_mm": 0, "x2_mm": 1500, "z2_mm": 1500, "height_mm": 1100 });

    app.post("/api/houses")
        .acting_as(&member.user)
        .json(json!({ "name": "Loft", "walls": [wall] }))
        .await
        .assert_created()
        .assert_json(json!({ "walls": [{ "uid": "w1", "x2_mm": 1500.0, "height_mm": 1100.0 }] }));

    for (change, field) in [
        (json!({ "x2_mm": 50, "z2_mm": 0 }), "walls.0.x2_mm"),
        (json!({ "height_mm": 0 }), "walls.0.height_mm"),
    ] {
        let mut wall = wall.clone();
        wall.as_object_mut()
            .unwrap()
            .extend(change.as_object().unwrap().clone());

        app.post("/api/houses")
            .acting_as(&member.user)
            .json(json!({ "name": "Loft", "walls": [wall] }))
            .await
            .assert_unprocessable()
            .assert_invalid(&[field]);
    }

    Ok(())
}

#[laravel::test]
async fn houses_keep_their_lights(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let light = json!({ "uid": "l1", "kind": "pendant", "x_mm": 1500, "z_mm": 900, "height_mm": 1700, "lumens": 800, "kelvin": 2700 });

    app.post("/api/houses")
        .acting_as(&member.user)
        .json(json!({ "name": "Loft", "lights": [light] }))
        .await
        .assert_created()
        .assert_json(
            json!({ "lights": [{ "uid": "l1", "kind": "pendant", "lumens": 800.0, "rotation_deg": 0.0, "on": true }] }),
        );

    for (change, field) in [
        (json!({ "lumens": 0 }), "lights.0.lumens"),
        (json!({ "kelvin": 100 }), "lights.0.kelvin"),
        (json!({ "height_mm": 9000 }), "lights.0.height_mm"),
    ] {
        let mut light = light.clone();
        light
            .as_object_mut()
            .unwrap()
            .extend(change.as_object().unwrap().clone());

        app.post("/api/houses")
            .acting_as(&member.user)
            .json(json!({ "name": "Loft", "lights": [light] }))
            .await
            .assert_unprocessable()
            .assert_invalid(&[field]);
    }

    Ok(())
}
