use crate::support;
use app::models::{Member, SceneModel};
use laravel::http::client::{self, Attachment};
use laravel::model::create;
use laravel::testing::prelude::*;
use serde_json::Value;

fn glb(json: &str) -> Vec<u8> {
    let mut json = json.as_bytes().to_vec();
    json.resize(json.len().next_multiple_of(4), b' ');
    let word = |value: usize| u32::try_from(value).expect("small").to_le_bytes();

    let mut bytes = b"glTF".to_vec();
    bytes.extend(word(2));
    bytes.extend(word(20 + json.len()));
    bytes.extend(word(json.len()));
    bytes.extend(b"JSON");
    bytes.extend(json);
    bytes
}

async fn vase(owner: &Member) -> laravel::Result<SceneModel> {
    create!(SceneModel {
        tenant_id: owner.tenant.id,
        name: "Vaso",
        file: "aaaaaaaaaaaaaaaaaaaaaaaa.glb",
        size_bytes: 100,
        width_mm: 200.0,
        height_mm: 300.0,
        depth_mm: 200.0,
    })
    .await
}

fn object(model_id: i64) -> Value {
    json!({ "uid": "o1", "model_id": model_id, "name": "Vaso", "x_mm": 700, "y_mm": 450, "z_mm": 300,
        "rotation_deg": 30, "width_mm": 200, "height_mm": 300, "depth_mm": 200 })
}

fn bed(decorations: Value) -> Value {
    json!({ "name": "Cama", "category": "bed", "width_mm": 1400, "height_mm": 450, "depth_mm": 1900, "decorations": decorations })
}

#[laravel::test]
async fn a_model_is_uploaded_served_and_deleted(app: Application) -> laravel::Result<()> {
    let _storage = laravel::storage::fake("local");
    let member = support::member().await?;
    let bytes = glb(r#"{"asset":{"version":"2.0"}}"#);

    let response = app
        .post("/api/scene-models")
        .acting_as(&member.user)
        .attach("file", Attachment::from_data(bytes.clone(), "vaso.glb"))
        .form([
            ("name", "Vaso"),
            ("source", "poly_haven"),
            ("source_id", "vase_01"),
            ("width_mm", "200"),
            ("height_mm", "300.5"),
            ("depth_mm", "200"),
            ("thumbnail", "data:image/webp;base64,AAAA"),
        ])
        .await;
    response.assert_created();
    let model: Value = serde_json::from_str(&response.text()).expect("json");
    assert_eq!(model["source"], "poly_haven");
    assert_eq!(model["size_bytes"], bytes.len());

    // Without a token: the 3D loader can't send one...
    app.get(format!("/api/model-files/{}", model["file"].as_str().expect("file")))
        .await
        .assert_ok();
    app.put(format!("/api/scene-models/{}", model["id"]))
        .acting_as(&member.user)
        .json(json!({ "name": "Vaso azul" }))
        .await
        .assert_ok()
        .assert_json(json!({ "name": "Vaso azul" }));
    app.delete(format!("/api/scene-models/{}", model["id"]))
        .acting_as(&member.user)
        .await
        .assert_no_content();
    app.get(format!("/api/model-files/{}", model["file"].as_str().expect("file")))
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn only_complete_models_are_kept(app: Application) -> laravel::Result<()> {
    let _storage = laravel::storage::fake("local");
    let member = support::member().await?;

    for bytes in [
        b"<html></html>".to_vec(),
        glb(r#"{"images":[{"uri":"https://x.test/a.png"}]}"#),
    ] {
        app.post("/api/scene-models")
            .acting_as(&member.user)
            .attach("file", Attachment::from_data(bytes, "x.glb"))
            .form([("name", "X"), ("width_mm", "1"), ("height_mm", "1"), ("depth_mm", "1")])
            .await
            .assert_invalid(&["file"]);
    }
    app.get("/api/model-files/..%2F..%2F.env").await.assert_not_found();

    Ok(())
}

#[laravel::test]
async fn models_decorate_furniture_and_houses(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let vase = vase(&member).await?;

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(bed(json!([object(vase.id)])))
        .await
        .assert_created()
        .assert_json(json!({ "decorations": [{ "model_id": vase.id, "y_mm": 450.0, "rotation_deg": 30.0 }] }));
    app.post("/api/houses")
        .acting_as(&member.user)
        .json(json!({ "name": "Casa", "objects": [object(vase.id)] }))
        .await
        .assert_created()
        .assert_json(json!({ "objects": [{ "model_id": vase.id }] }));

    // Taking it away would leave holes in both...
    app.delete(format!("/api/scene-models/{}", vase.id))
        .acting_as(&member.user)
        .await
        .assert_status(409);

    Ok(())
}

#[laravel::test]
async fn models_shown_in_a_module_cannot_be_deleted(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let vase = vase(&member).await?;

    app.post("/api/furniture-modules")
        .acting_as(&member.user)
        .json(json!({
            "name": "Nicho", "section": "wall", "width_mm": 600, "height_mm": 300, "depth_mm": 250,
            "decorations": [object(vase.id)],
        }))
        .await
        .assert_created();

    app.delete(format!("/api/scene-models/{}", vase.id))
        .acting_as(&member.user)
        .await
        .assert_status(409);

    Ok(())
}

#[laravel::test]
async fn models_belong_to_their_user(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let theirs = vase(&support::member().await?).await?;

    app.post("/api/furniture")
        .acting_as(&member.user)
        .json(bed(json!([object(theirs.id)])))
        .await
        .assert_invalid(&["decorations.0.model_id"]);
    app.post("/api/houses")
        .acting_as(&member.user)
        .json(json!({ "name": "Casa", "objects": [object(theirs.id)] }))
        .await
        .assert_invalid(&["objects.0.model_id"]);
    app.get("/api/scene-models")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json(json!([]));
    app.delete(format!("/api/scene-models/{}", theirs.id))
        .acting_as(&member.user)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn the_library_lists_what_fits_indoors_and_where_to_download_it(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let file = |url: &str| json!({ "url": url, "size": 10, "md5": "x" });
    let http = client::fake()
        .with(
            "api.polyhaven.com/assets*",
            client::response().json(json!({
                "chair": { "name": "Chair", "categories": ["furniture", "collection: x"], "authors": { "Ana": "All" },
                    "dimensions": [800.0, 700.0, 1000.0], "download_count": 5, "thumbnail_url": "https://cdn.polyhaven.com/a.png" },
                "sofa": { "name": "Sofa", "categories": ["seating"], "download_count": 9, "thumbnail_url": "https://evil.test/a.png" },
                "cliff": { "name": "Cliff", "categories": ["rocks"], "download_count": 99 },
            })),
        )
        .with(
            "api.polyhaven.com/files/chair",
            client::response().json(json!({ "gltf": { "1k": { "gltf": {
                "url": "https://dl.polyhaven.org/c.gltf", "size": 5,
                "include": { "c.bin": file("https://dl.polyhaven.org/c.bin") },
            } } } })),
        )
        .with(
            "api.polyhaven.com/files/odd",
            client::response().json(json!({ "gltf": { "1k": { "gltf": { "url": "https://evil.test/c.gltf", "size": 5 } } } })),
        );

    let response = app.get("/api/model-library").acting_as(&member.user).await;
    response.assert_ok();
    let models: Value = serde_json::from_str(&response.text()).expect("json");
    assert_eq!(models.as_array().map(Vec::len), Some(2));
    assert_eq!(models[0]["id"], "sofa");
    assert_eq!(models[0]["thumbnail_url"], Value::Null);
    assert_eq!(models[1]["height_mm"], 1000.0);
    assert_eq!(models[1]["categories"], json!(["furniture"]));

    app.get("/api/model-library").acting_as(&member.user).await.assert_ok();
    http.assert_sent_count(1);

    app.get("/api/model-library/chair")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json(json!({ "size_bytes": 15, "include": { "c.bin": "https://dl.polyhaven.org/c.bin" } }));
    app.get("/api/model-library/odd")
        .acting_as(&member.user)
        .await
        .assert_status(502);
    app.get("/api/model-library/chair").await.assert_unauthorized();

    Ok(())
}
