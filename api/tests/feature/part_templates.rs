use crate::support;
use app::models::{HingeEdge, PartRole, PartTemplate, TemplateBehavior, TemplatePlacement, new_key};
use laravel::model::create;
use laravel::testing::prelude::*;

#[laravel::test]
async fn part_templates_can_be_created_with_a_behavior(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;

    app.post("/api/part-templates")
        .acting_as(&member.user)
        .json(json!({
            "name": "Porta basculante",
            "role": "door",
            "placement": "front",
            "material_id": mdf.id,
            "width_mm": null,
            "height_mm": 400,
            "behavior": "hinge",
            "hinge_edge": "top",
            "limit": 100,
        }))
        .await
        .assert_created()
        .assert_json(json!({
            "name": "Porta basculante",
            "role": "door",
            "placement": "front",
            "material_id": mdf.id,
            "width_mm": null,
            "height_mm": 400.0,
            "behavior": "hinge",
            "hinge_edge": "top",
            "limit": 100.0,
        }));

    Ok(())
}

#[laravel::test]
async fn part_templates_default_to_a_free_structural_part(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.post("/api/part-templates")
        .acting_as(&member.user)
        .json(json!({ "name": "Peça avulsa" }))
        .await
        .assert_created()
        .assert_json(json!({
            "role": "structure",
            "placement": "free",
            "behavior": "none",
            "material_id": null,
            "hinge_edge": null,
            "limit": null,
        }));

    Ok(())
}

#[laravel::test]
async fn part_templates_reject_unknown_values_and_materials(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.post("/api/part-templates")
        .acting_as(&member.user)
        .json(json!({
            "name": "",
            "material_id": 999_999,
            "depth_mm": 0,
            "hinge_edge": "middle",
        }))
        .await
        .assert_unprocessable();

    app.post("/api/part-templates")
        .acting_as(&member.user)
        .json(json!({ "name": "Prateleira", "material_id": 999_999, "depth_mm": 0 }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["material_id", "depth_mm"]);

    Ok(())
}

#[laravel::test]
async fn part_templates_can_be_listed_updated_and_deleted(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let template = create!(PartTemplate {
        tenant_id: member.tenant.id,
        key: new_key(),
        name: "Tampa de baú",
        role: PartRole::Door,
        placement: TemplatePlacement::Horizontal,
        behavior: TemplateBehavior::Hinge,
        hinge_edge: HingeEdge::Back,
        limit: 95.0,
    })
    .await?;

    app.get(format!("/api/part-templates/{}", template.id))
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json(json!({ "name": "Tampa de baú", "origin": "own" }));

    app.put(format!("/api/part-templates/{}", template.id))
        .acting_as(&member.user)
        .json(json!({ "name": "Prateleira estreita", "role": "shelf", "placement": "shelf", "depth_mm": 200 }))
        .await
        .assert_ok()
        .assert_json(
            json!({ "name": "Prateleira estreita", "behavior": "none", "hinge_edge": null, "depth_mm": 200.0 }),
        );

    app.delete(format!("/api/part-templates/{}", template.id))
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_exact_json(json!({ "restored": null }));

    app.assert_model_missing(&template).await;

    Ok(())
}

#[laravel::test]
async fn deleting_a_material_clears_it_from_templates(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let mdf = support::mdf_sheet(&member).await?;
    let template = create!(PartTemplate {
        tenant_id: member.tenant.id,
        key: new_key(),
        name: "Lateral",
        material_id: mdf.id
    })
    .await?;

    app.delete(format!("/api/materials/{}", mdf.id))
        .acting_as(&member.user)
        .await
        .assert_no_content();

    app.get(format!("/api/part-templates/{}", template.id))
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json(json!({ "material_id": null }));

    Ok(())
}

#[laravel::test]
async fn part_templates_require_authentication(app: Application) -> laravel::Result<()> {
    app.get("/api/part-templates").await.assert_unauthorized();

    Ok(())
}

#[laravel::test]
async fn slide_templates_keep_their_clearance(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let template = |clearance: f64| json!({ "name": "Gaveta oculta", "role": "drawer", "behavior": "slide", "clearance_mm": clearance });

    app.post("/api/part-templates")
        .acting_as(&member.user)
        .json(template(5.0))
        .await
        .assert_created()
        .assert_json(json!({ "clearance_mm": 5.0 }));

    app.post("/api/part-templates")
        .acting_as(&member.user)
        .json(template(41.0))
        .await
        .assert_unprocessable()
        .assert_invalid(&["clearance_mm"]);

    Ok(())
}

#[laravel::test]
async fn a_recipe_that_cannot_be_followed_is_refused(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let piece = |width: &str| {
        json!({
            "name": "Prateleira dupla",
            "recipe": { "steps": [{
                "kind": "board",
                "name": "Prateleira {n}",
                "role": "shelf",
                "material": "main",
                "at": [0, "i * 200", 0],
                "size": [width, "t", "D"],
                "repeat": 2,
            }] },
        })
    };

    app.post("/api/part-templates")
        .acting_as(&member.user)
        .json(piece("largura"))
        .await
        .assert_unprocessable()
        .assert_invalid(&["recipe"]);
    app.post("/api/part-templates")
        .acting_as(&member.user)
        .json(piece("W"))
        .await
        .assert_created();

    Ok(())
}
