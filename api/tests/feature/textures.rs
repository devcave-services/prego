use crate::support;
use app::models::Material;
use laravel::http::client::Attachment;
use laravel::testing::prelude::*;
use serde_json::Value;

fn material(texture: Value) -> Value {
    json!({
        "name": "MDF Freijó 18mm", "kind": "sheet", "family": "mdf", "unit": "sheet",
        "length_mm": 2750, "width_mm": 1830, "thickness_mm": 18,
        "unit_price": "389.90", "stock_quantity": 3, "color": "#b0835a", "texture": texture,
    })
}

#[laravel::test]
async fn a_material_keeps_its_texture(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.post("/api/materials")
        .acting_as(&member.user)
        .json(material(
            json!({ "preset": "teak", "image": null, "width_mm": null, "rotated": true, "gloss": 0.4 }),
        ))
        .await
        .assert_created()
        .assert_json(json!({ "texture": { "preset": "teak", "rotated": true, "gloss": 0.4, "tint": false } }));

    let saved = Material::query().first().await?.expect("saved");
    app.put(format!("/api/materials/{}", saved.id))
        .acting_as(&member.user)
        .json(material(Value::Null))
        .await
        .assert_ok()
        .assert_json(json!({ "texture": null }));

    Ok(())
}

#[laravel::test]
async fn a_texture_must_be_valid(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    for (texture, field) in [
        (json!({ "preset": "chocolate" }), "texture.preset"),
        (json!({ "image": "../../.env" }), "texture.image"),
        (json!({ "preset": "oak", "gloss": 2 }), "texture.gloss"),
        (json!({ "preset": "oak", "width_mm": 1 }), "texture.width_mm"),
    ] {
        app.post("/api/materials")
            .acting_as(&member.user)
            .json(material(texture))
            .await
            .assert_unprocessable()
            .assert_invalid(&[field]);
    }

    Ok(())
}

#[laravel::test]
async fn an_uploaded_image_becomes_a_texture(app: Application) -> laravel::Result<()> {
    let _storage = laravel::storage::fake("local");
    let member = support::member().await?;

    let response = app
        .post("/api/textures")
        .acting_as(&member.user)
        .attach("image", Attachment::fake_image("minha foto.png", 64, 64))
        .await;
    response.assert_created();
    let body: Value = serde_json::from_str(&response.text()).expect("json");
    let image = body["image"].as_str().expect("a name").to_owned();

    // Without a token: `<img>` and WebGL can't send one...
    app.get(format!("/api/textures/{image}"))
        .await
        .assert_ok()
        .assert_header("content-type", "image/png");
    app.post("/api/materials")
        .acting_as(&member.user)
        .json(material(json!({ "image": image, "width_mm": 600 })))
        .await
        .assert_created();

    Ok(())
}

#[laravel::test]
async fn only_images_are_taken_and_served(app: Application) -> laravel::Result<()> {
    let _storage = laravel::storage::fake("local");
    let member = support::member().await?;

    app.post("/api/textures")
        .acting_as(&member.user)
        .attach("image", Attachment::from_data("<svg onload=alert(1)>", "x.png"))
        .await
        .assert_invalid(&["image"]);
    app.get("/api/textures/..%2F..%2F.env").await.assert_not_found();
    app.get("/api/textures/nada.png").await.assert_not_found();

    Ok(())
}
