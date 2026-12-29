use crate::support;
use laravel::testing::prelude::*;

#[laravel::test]
async fn settings_start_with_defaults(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.get("/api/settings").acting_as(&member.user).await.assert_ok().assert_json(
        json!({ "currency": "EUR", "oversize_policy": "alert", "waste_percentage": 10.0, "saw_kerf_mm": 3.0, "door_gap_mm": 3.0, "edge_gap_mm": 1.5, "light_load_kg_m2": 20.0, "medium_load_kg_m2": 50.0, "heavy_load_kg_m2": 120.0, "hidden_modules": [] }),
    );

    Ok(())
}

#[laravel::test]
async fn settings_can_be_updated(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.put("/api/settings")
        .acting_as(&member.user)
        .json(json!({ "currency": "EUR", "oversize_policy": "add_piece", "waste_percentage": 15, "saw_kerf_mm": 4, "door_gap_mm": 3, "edge_gap_mm": 1.5, "light_load_kg_m2": 20, "medium_load_kg_m2": 50, "heavy_load_kg_m2": 120 }))
        .await
        .assert_ok()
        .assert_json(json!({ "oversize_policy": "add_piece", "waste_percentage": 15.0 }));

    app.get("/api/settings")
        .acting_as(&member.user)
        .await
        .assert_json(json!({ "oversize_policy": "add_piece" }));

    Ok(())
}

#[laravel::test]
async fn the_oversize_policy_must_be_known(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.put("/api/settings")
        .acting_as(&member.user)
        .json(json!({ "currency": "EUR", "oversize_policy": "ignore", "waste_percentage": 10, "saw_kerf_mm": 3, "door_gap_mm": 3, "edge_gap_mm": 1.5, "light_load_kg_m2": 20, "medium_load_kg_m2": 50, "heavy_load_kg_m2": 120 }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["oversize_policy"]);

    Ok(())
}

#[laravel::test]
async fn door_gaps_are_part_of_the_settings(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let settings = |door_gap: f64| {
        json!({
            "currency": "EUR", "oversize_policy": "alert", "waste_percentage": 10, "saw_kerf_mm": 3,
            "door_gap_mm": door_gap, "edge_gap_mm": 2,
            "light_load_kg_m2": 20, "medium_load_kg_m2": 50, "heavy_load_kg_m2": 120,
        })
    };

    app.put("/api/settings")
        .acting_as(&member.user)
        .json(settings(2.5))
        .await
        .assert_ok()
        .assert_json(json!({ "door_gap_mm": 2.5, "edge_gap_mm": 2.0 }));

    app.put("/api/settings")
        .acting_as(&member.user)
        .json(settings(-1.0))
        .await
        .assert_unprocessable()
        .assert_invalid(&["door_gap_mm"]);

    Ok(())
}

#[laravel::test]
async fn ready_made_modules_can_be_hidden(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let settings = |hidden: serde_json::Value| {
        json!({
            "currency": "EUR", "oversize_policy": "alert", "waste_percentage": 10, "saw_kerf_mm": 3,
            "door_gap_mm": 3, "edge_gap_mm": 1.5, "hidden_modules": hidden,
            "light_load_kg_m2": 20, "medium_load_kg_m2": 50, "heavy_load_kg_m2": 120,
        })
    };

    app.put("/api/settings")
        .acting_as(&member.user)
        .json(settings(json!(["base-doors", "wall-niche"])))
        .await
        .assert_ok()
        .assert_json(json!({ "hidden_modules": ["base-doors", "wall-niche"] }));

    app.put("/api/settings")
        .acting_as(&member.user)
        .json(settings(json!(["base-doors", "base-doors"])))
        .await
        .assert_unprocessable();

    Ok(())
}
