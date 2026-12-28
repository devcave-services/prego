mod support;

use app::models::{FurnitureModule, Member, PartTemplate, RoomType, User};
use laravel::model::update;
use laravel::testing::prelude::*;
use serde_json::Value;

async fn admin() -> laravel::Result<Member> {
    let mut member = support::member().await?;
    update!(member.user { is_admin: true }).await?;

    Ok(member)
}

async fn shared_module(key: &str) -> laravel::Result<FurnitureModule> {
    FurnitureModule::query()
        .filter(FurnitureModule::is_shared())
        .filter(FurnitureModule::key.eq(key))
        .first_or_fail()
        .await
}

/// The module as its form would send it back.
async fn form_of(app: &Application, user: &User, id: i64) -> Value {
    app.get(format!("/api/furniture-modules/{id}"))
        .acting_as(user)
        .await
        .assert_ok()
        .json()
}

async fn modules_named(app: &Application, user: &User, key: &str) -> Vec<Value> {
    let modules: Value = app
        .get("/api/furniture-modules")
        .acting_as(user)
        .await
        .assert_ok()
        .json();

    let modules = modules.as_array().unwrap();

    modules.iter().filter(|module| module["key"] == key).cloned().collect()
}

#[laravel::test]
async fn everybody_sees_the_shared_modules_in_their_own_materials(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    let [module] = <[Value; 1]>::try_from(modules_named(&app, &member.user, "base-door").await).unwrap();

    assert_eq!(module["origin"], "shared");
    assert_eq!(module["unavailable"], Value::Null);
    assert_eq!(module["parts"][0]["material_id"], mdf.id);

    Ok(())
}

#[laravel::test]
async fn modules_missing_a_material_say_so_and_still_have_a_picture(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    let [module] = <[Value; 1]>::try_from(modules_named(&app, &member.user, "base-door").await).unwrap();

    assert!(
        module["unavailable"]
            .as_str()
            .is_some_and(|reason| reason.contains("Cadastre"))
    );
    assert!(!module["parts"].as_array().unwrap().is_empty());

    Ok(())
}

#[laravel::test]
async fn changing_a_shared_module_makes_a_copy_and_removing_it_brings_the_original_back(
    app: Application,
) -> laravel::Result<()> {
    let member = support::member().await?;
    let other = support::member().await?;
    let shared = shared_module("base-door").await?;
    let uri = format!("/api/furniture-modules/{}", shared.id);
    let mut form = form_of(&app, &member.user, shared.id).await;
    form["name"] = json!("Inferior da casa");
    form["width_mm"] = json!(450);

    let copy: Value = app
        .put(&uri)
        .acting_as(&member.user)
        .json(form.clone())
        .await
        .assert_ok()
        .json();
    assert_eq!(copy["origin"], "customized");
    assert_eq!(copy["key"], "base-door");
    assert_eq!(copy["width_mm"], 450.0);
    assert_ne!(copy["id"], shared.id);
    assert!(copy["recipe"].is_object(), "it still builds at any size");

    // Changing the shared one again changes the same copy...
    form["width_mm"] = json!(500);
    let again: Value = app
        .put(&uri)
        .acting_as(&member.user)
        .json(form)
        .await
        .assert_ok()
        .json();
    assert_eq!(again["id"], copy["id"]);

    let mine = modules_named(&app, &member.user, "base-door").await;
    assert_eq!(mine.len(), 1);
    assert_eq!(mine[0]["name"], "Inferior da casa");
    let theirs = modules_named(&app, &other.user, "base-door").await;
    assert_eq!(theirs[0]["id"], shared.id);

    app.delete(format!("/api/furniture-modules/{}", copy["id"]))
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json(json!({ "restored": { "id": shared.id, "origin": "shared", "name": shared.name } }));
    assert_eq!(modules_named(&app, &member.user, "base-door").await[0]["id"], shared.id);

    Ok(())
}

#[laravel::test]
async fn tenants_cannot_delete_what_everybody_uses(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let module = shared_module("base-door").await?;
    let piece = PartTemplate::first_where(PartTemplate::is_shared()).await?.unwrap();
    let room_type = RoomType::first_where(RoomType::is_shared()).await?.unwrap();

    for uri in [
        format!("/api/furniture-modules/{}", module.id),
        format!("/api/part-templates/{}", piece.id),
        format!("/api/room-types/{}", room_type.id),
    ] {
        app.delete(uri).acting_as(&member.user).await.assert_status(409);
    }

    Ok(())
}

#[laravel::test]
async fn pieces_and_room_types_are_copied_the_same_way(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let piece = PartTemplate::first_where(PartTemplate::is_shared() & PartTemplate::key.eq("drawer"))
        .await?
        .unwrap();
    let kitchen = RoomType::first_where(RoomType::is_shared() & RoomType::key.eq("kitchen"))
        .await?
        .unwrap();

    let mut form: Value = app
        .get(format!("/api/part-templates/{}", piece.id))
        .acting_as(&member.user)
        .await
        .assert_ok()
        .json();
    form["clearance_mm"] = json!(5);
    app.put(format!("/api/part-templates/{}", piece.id))
        .acting_as(&member.user)
        .json(form)
        .await
        .assert_ok()
        .assert_json(
            json!({ "origin": "customized", "key": "drawer", "clearance_mm": 5.0, "tenant_id": member.tenant.id }),
        );

    app.put(format!("/api/room-types/{}", kitchen.id))
        .acting_as(&member.user)
        .json(json!({ "name": "Copa e cozinha", "icon": "cooking-pot", "position": 1 }))
        .await
        .assert_ok()
        .assert_json(json!({ "origin": "customized", "key": "kitchen" }));
    let room_types: Value = app
        .get("/api/room-types")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .json();
    let names: Vec<_> = room_types
        .as_array()
        .unwrap()
        .iter()
        .map(|room_type| &room_type["name"])
        .collect();
    assert_eq!(names[0], "Copa e cozinha");
    assert_eq!(names.len(), 7);

    Ok(())
}

#[laravel::test]
async fn only_administrators_change_the_shared_catalog(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let module = shared_module("base-door").await?;

    app.get("/api/shared/furniture-modules")
        .acting_as(&member.user)
        .await
        .assert_forbidden();
    app.delete(format!("/api/shared/furniture-modules/{}", module.id))
        .acting_as(&member.user)
        .await
        .assert_forbidden();
    app.assert_model_exists(&module).await;

    Ok(())
}

#[laravel::test]
async fn a_change_by_an_administrator_reaches_every_tenant(app: Application) -> laravel::Result<()> {
    let admin = admin().await?;
    let member = support::member().await?;
    let module = shared_module("base-door").await?;
    let mut form = form_of(&app, &admin.user, module.id).await;
    form["name"] = json!("Inferior de uma porta");

    app.put(format!("/api/shared/furniture-modules/{}", module.id))
        .acting_as(&admin.user)
        .json(form.clone())
        .await
        .assert_ok()
        .assert_json(json!({ "id": module.id, "origin": "shared" }));
    let seen = modules_named(&app, &member.user, "base-door").await;
    assert_eq!(seen[0]["name"], "Inferior de uma porta");

    form["recipe"]["steps"][0]["columns"][0]["share"] = json!("largura / 2");
    app.put(format!("/api/shared/furniture-modules/{}", module.id))
        .acting_as(&admin.user)
        .json(form)
        .await
        .assert_unprocessable()
        .assert_invalid(&["recipe"]);

    Ok(())
}

#[laravel::test]
async fn administrators_only_touch_shared_records(app: Application) -> laravel::Result<()> {
    let admin = admin().await?;
    let member = support::member().await?;
    let own: Value = app
        .post("/api/room-types")
        .acting_as(&member.user)
        .json(json!({ "name": "Adega", "icon": "wine" }))
        .await
        .assert_created()
        .json();

    app.delete(format!("/api/shared/room-types/{}", own["id"]))
        .acting_as(&admin.user)
        .await
        .assert_not_found();

    let kitchen = RoomType::first_where(RoomType::is_shared() & RoomType::key.eq("kitchen"))
        .await?
        .unwrap();
    app.delete(format!("/api/shared/room-types/{}", kitchen.id))
        .acting_as(&admin.user)
        .await
        .assert_status(409);

    Ok(())
}

#[laravel::test]
async fn a_room_type_in_use_cannot_be_deleted(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let cellar: Value = app
        .post("/api/room-types")
        .acting_as(&member.user)
        .json(json!({ "name": "Adega", "icon": "wine" }))
        .await
        .assert_created()
        .json();
    let piece: Value = app
        .post("/api/part-templates")
        .acting_as(&member.user)
        .json(json!({ "name": "Suporte de taça", "rooms": [cellar["key"]] }))
        .await
        .assert_created()
        .json();

    app.delete(format!("/api/room-types/{}", cellar["id"]))
        .acting_as(&member.user)
        .await
        .assert_status(409);
    app.delete(format!("/api/part-templates/{}", piece["id"]))
        .acting_as(&member.user)
        .await
        .assert_ok();
    app.delete(format!("/api/room-types/{}", cellar["id"]))
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json(json!({ "restored": null }));

    Ok(())
}

#[laravel::test]
async fn standards_come_from_the_database(app: Application) -> laravel::Result<()> {
    let admin = admin().await?;
    let standards: Value = app
        .get("/api/standards")
        .acting_as(&admin.user)
        .await
        .assert_ok()
        .json();
    let mdf = &standards["families"][0];
    assert_eq!((&mdf["family"], &mdf["density_kg_m3"]), (&json!("mdf"), &json!(720.0)));

    let mut form = mdf.clone();
    form["density_kg_m3"] = json!(700);
    app.put(format!("/api/shared/material-families/{}", mdf["id"]))
        .acting_as(&admin.user)
        .json(form)
        .await
        .assert_ok();
    app.get("/api/standards")
        .acting_as(&support::member().await?.user)
        .await
        .assert_json(json!({ "families": [{ "density_kg_m3": 700.0 }] }));

    Ok(())
}
