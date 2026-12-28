mod support;

use app::models::{Furniture, House, Part, User};
use app::seeders::{self, Workshop};
use laravel::testing::prelude::*;

#[laravel::test]
async fn the_workshop_creates_a_complete_example_for_the_user(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let other = support::member().await?;

    let workshop = seeders::workshop(&member.tenant).await?;

    assert_eq!(
        workshop,
        Workshop {
            materials: 12,
            furniture: 5,
            part_templates: 1,
            houses: 1
        }
    );
    app.get("/api/materials?kind=tube")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json_count(2)
        .assert_json(json!([
            { "name": "Metalon 20×40 chapa 18", "family": "steel", "section": "rectangular", "section_height_mm": 20.0 },
            { "name": "Metalon 30×30 chapa 18", "family": "steel", "section": "square", "width_mm": 30.0 },
        ]));
    app.get("/api/furniture")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json_count(5)
        .assert_json(json!([
            { "name": "Mesa industrial", "category": "table", "mounting": "floor", "fastening": { "metal_method": "weld" } },
            { "name": "Painel de TV", "mechanisms": [] },
            { "name": "Armário 2 portas", "mechanisms": [
                { "part_uids": ["porta-esq"], "anchor_uid": "lateral-esq", "edge": "left" },
                { "part_uids": ["porta-dir"], "anchor_uid": "lateral-dir", "edge": "right" },
            ] },
        ]));
    app.get("/api/houses")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json_count(1)
        .assert_json_count_at("0.rooms", 4)
        .assert_json_count_at("0.rooms.0.openings", 2)
        .assert_json_count_at("0.placements", 5)
        .assert_json(json!([{ "placements": [{ "uid": "p-tv", "elevation_mm": 400.0 }] }]));
    app.get("/api/materials")
        .acting_as(&other.user)
        .await
        .assert_json_count(0);

    Ok(())
}

#[laravel::test]
async fn the_example_furniture_parts_touch_without_overlapping(_app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    seeders::workshop(&member.tenant).await?;

    for furniture in Furniture::query()
        .filter(Furniture::owned_by(&member.tenant))
        .get()
        .await?
    {
        for (index, part) in furniture.parts.iter().enumerate() {
            for other in &furniture.parts[index + 1..] {
                assert!(
                    !overlaps(part, other),
                    "{}: \"{}\" overlaps \"{}\"",
                    furniture.name,
                    part.uid,
                    other.uid
                );
            }
        }
    }

    Ok(())
}

#[laravel::test]
async fn the_example_house_is_valid_input(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    seeders::workshop(&member.tenant).await?;
    let house = House::query()
        .filter(House::owned_by(&member.tenant))
        .first_or_fail()
        .await?;

    app.put(format!("/api/houses/{}", house.id))
        .acting_as(&member.user)
        .json(json!({ "name": house.name, "rooms": house.rooms, "placements": house.placements }))
        .await
        .assert_ok();

    Ok(())
}

#[laravel::test]
async fn the_database_seeder_gives_the_demo_user_the_workshop(app: Application) -> laravel::Result<()> {
    app.seed(seeders::database).await;

    let demo = User::first_where(User::email.eq("demo@prego.test"))
        .await?
        .unwrap();

    app.get("/api/materials")
        .acting_as(&demo)
        .await
        .assert_ok()
        .assert_json_count(12);

    Ok(())
}

fn overlaps(a: &Part, b: &Part) -> bool {
    let apart = |a_min: f64, a_size: f64, b_min: f64, b_size: f64| a_min + a_size <= b_min || b_min + b_size <= a_min;

    !(apart(a.x_mm, a.width_mm, b.x_mm, b.width_mm)
        || apart(a.y_mm, a.height_mm, b.y_mm, b.height_mm)
        || apart(a.z_mm, a.depth_mm, b.z_mm, b.depth_mm))
}
