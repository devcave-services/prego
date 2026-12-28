use laravel::http::{Created, NoContent};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::validation::Rules;
use schemars::JsonSchema;

use super::ensure_shared;
use crate::http::handlers::recipes;
use crate::http::handlers::room_types::only_known_rooms;
use crate::http::middleware::Current;
use crate::models::{
    HingeEdge, Member, PartRole, PartTemplate, PieceCategory, TemplateBehavior, TemplatePlacement, new_key,
};
use crate::services::carpentry::{MaterialSlot, Recipe, Supplies};

/// A shared piece says which kind of material it takes, not which material: each tenant has its own.
#[laravel::input(fills = PartTemplate)]
#[derive(JsonSchema)]
#[validate(authenticated, rules = Self::rules)]
pub struct SharedPieceInput {
    #[validate(required, max_length(120))]
    pub name: String,
    #[validate(max_length(120))]
    pub part_name: Option<String>,
    #[validate(max_length(2000))]
    pub description: Option<String>,
    #[serde(default)]
    pub category: PieceCategory,
    #[serde(default)]
    pub position: i32,
    #[serde(default)]
    pub role: PartRole,
    #[serde(default)]
    pub placement: TemplatePlacement,
    #[serde(default)]
    pub material_slot: MaterialSlot,
    #[serde(default)]
    #[validate(max_items(50), distinct)]
    pub rooms: Vec<String>,
    #[validate(min_value(1))]
    pub width_mm: Option<f64>,
    #[validate(min_value(1))]
    pub height_mm: Option<f64>,
    #[validate(min_value(1))]
    pub depth_mm: Option<f64>,
    #[serde(default)]
    pub behavior: TemplateBehavior,
    pub hinge_edge: Option<HingeEdge>,
    #[validate(min_value(0), max_value(3000))]
    pub limit: Option<f64>,
    #[validate(between(0.0, 40.0))]
    pub clearance_mm: Option<f64>,
    pub recipe: Option<Recipe>,
}

impl SharedPieceInput {
    #[expect(clippy::unused_async, reason = "rules hooks are async")]
    async fn rules(&self, _: &Request, rules: Rules) -> laravel::Result<Rules> {
        Ok(only_known_rooms(rules, None, self.rooms.len()))
    }
}

pub async fn index() -> laravel::Result<Json<Vec<PartTemplate>>> {
    Ok(Json(PartTemplate::shared().await?))
}

pub async fn store(
    Current(member): Current<Member>,
    Valid(input): Valid<SharedPieceInput>,
) -> laravel::Result<Created<PartTemplate>> {
    recipes::check_piece(input.recipe.as_ref(), &Supplies::of(&member.tenant).await?)?;

    let template = create!(PartTemplate {
        key: new_key(),
        ..input
    })
    .await?;

    Ok(Created(template))
}

pub async fn update(
    Current(member): Current<Member>,
    mut part_template: PartTemplate,
    Valid(input): Valid<SharedPieceInput>,
) -> laravel::Result<Json<PartTemplate>> {
    ensure_shared(&part_template)?;
    recipes::check_piece(input.recipe.as_ref(), &Supplies::of(&member.tenant).await?)?;

    update!(part_template { ..input }).await?;

    Ok(Json(part_template))
}

/// Tenants that made their own version keep it.
pub async fn destroy(part_template: PartTemplate) -> laravel::Result<NoContent> {
    ensure_shared(&part_template)?;

    part_template.delete().await?;

    Ok(NoContent)
}
