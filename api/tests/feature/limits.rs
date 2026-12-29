use crate::support;
use app::support::rules::{LIMITS, MAX_MECHANISMS, MAX_PARTS};
use laravel::testing::prelude::*;
use serde_json::Value;

/// The limits the front-end is given are the ones the inputs check, whose attributes can't read a constant.
#[laravel::test]
async fn the_inputs_stop_at_the_exported_limits(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let house = json!({
        "name": "Casa",
        "rooms": [{
            "uid": "sala", "name": "Sala", "x_mm": 0, "z_mm": 0, "width_mm": 9000, "depth_mm": 9000, "height_mm": 9000,
            "floor_color": "#ccaa88",
            "openings": [{ "uid": "porta", "kind": "door", "wall": "top", "offset_mm": 0, "width_mm": 800, "height_mm": 2100, "sill_mm": 0 }],
        }],
        "lights": [{ "uid": "luz", "kind": "strip", "x_mm": 0, "z_mm": 0, "height_mm": 2000, "length_mm": 1000, "lumens": 800, "kelvin": 3000 }],
        "placements": [{ "uid": "cama", "furniture_id": 0, "x_mm": 0, "z_mm": 0, "rotation_deg": 0, "elevation_mm": 0 }],
        "objects": [{ "uid": "vaso", "model_id": 0, "name": "Vaso", "x_mm": 0, "y_mm": 0, "z_mm": 0, "width_mm": 100, "height_mm": 100, "depth_mm": 100 }],
    });
    let furniture = json!({
        "name": "Quadro", "category": "other", "width_mm": 600, "height_mm": 600, "depth_mm": 18,
        "parts": [{
            "uid": "lado", "name": "Lado", "material_id": 0, "width_mm": 600, "height_mm": 60, "depth_mm": 18, "x_mm": 0, "y_mm": 0, "z_mm": 0,
            "cuts": [{ "end": "left", "long_side": "top", "angle_deg": 45 }],
        }],
    });

    let checks = [
        (
            "/api/houses",
            &house,
            "rooms.0.openings.0.width_mm",
            LIMITS.opening_min_mm,
            LIMITS.opening_max_width_mm,
        ),
        (
            "/api/houses",
            &house,
            "rooms.0.openings.0.height_mm",
            LIMITS.opening_min_mm,
            LIMITS.opening_max_height_mm,
        ),
        (
            "/api/houses",
            &house,
            "rooms.0.openings.0.sill_mm",
            0.0,
            LIMITS.opening_max_sill_mm,
        ),
        (
            "/api/houses",
            &house,
            "lights.0.height_mm",
            0.0,
            LIMITS.light_max_height_mm,
        ),
        (
            "/api/houses",
            &house,
            "lights.0.length_mm",
            LIMITS.light_min_length_mm,
            LIMITS.light_max_length_mm,
        ),
        (
            "/api/houses",
            &house,
            "lights.0.lumens",
            LIMITS.light_min_lumens,
            LIMITS.light_max_lumens,
        ),
        (
            "/api/houses",
            &house,
            "lights.0.kelvin",
            LIMITS.light_min_kelvin,
            LIMITS.light_max_kelvin,
        ),
        (
            "/api/houses",
            &house,
            "placements.0.elevation_mm",
            0.0,
            LIMITS.furniture_max_elevation_mm,
        ),
        (
            "/api/houses",
            &house,
            "objects.0.y_mm",
            0.0,
            LIMITS.object_max_elevation_mm,
        ),
        (
            "/api/furniture",
            &furniture,
            "parts.0.cuts.0.angle_deg",
            LIMITS.cut_min_deg,
            LIMITS.cut_max_deg,
        ),
    ];
    for (uri, input, field, min, max) in checks {
        for (value, fits) in [(min, true), (max, true), (min - 0.5, false), (max + 0.5, false)] {
            let mut input: Value = input.clone();
            *input.pointer_mut(&format!("/{}", field.replace('.', "/"))).unwrap() = json!(value);
            // Always refused, since the furniture, model and material don't exist...
            let response = app.post(uri).acting_as(&member.user).json(input).await;
            response.assert_unprocessable();
            if fits {
                response.assert_valid(&[field]);
            } else {
                response.assert_invalid(&[field]);
            }
        }
    }

    for (list, max) in [("parts", MAX_PARTS), ("mechanisms", MAX_MECHANISMS)] {
        for (amount, fits) in [(max, true), (max + 1, false)] {
            let mut input = furniture.clone();
            input[list] = json!(vec![json!({}); amount]);
            let response = app.post("/api/furniture").acting_as(&member.user).json(input).await;
            response.assert_unprocessable();
            if fits {
                response.assert_valid(&[list]);
            } else {
                response.assert_invalid(&[list]);
            }
        }
    }

    Ok(())
}
