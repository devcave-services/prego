use laravel::http::Created;
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::validation::Rules;
use schemars::JsonSchema;

use crate::http::handlers::Restored;
use crate::http::handlers::furniture::only_own_material;
use crate::http::handlers::recipes;
use crate::http::handlers::room_types::only_known_rooms;
use crate::http::middleware::Current;
use crate::models::{
    Entry, HingeEdge, Member, PartRole, PartTemplate, PieceCategory, TemplateBehavior, TemplatePlacement, new_key,
};
use crate::services::carpentry::{MaterialSlot, Recipe, Supplies};

#[laravel::input(fills = PartTemplate)]
#[derive(JsonSchema)]
#[validate(authenticated, rules = Self::rules)]
pub struct PartTemplateInput {
    #[validate(required, max_length(120))]
    pub name: String,
    /// What the new part is called, when it isn't the name of the piece.
    #[validate(max_length(120))]
    pub part_name: Option<String>,
    #[validate(max_length(2000))]
    pub description: Option<String>,
    #[serde(default)]
    pub category: PieceCategory,
    #[serde(default)]
    pub role: PartRole,
    #[serde(default)]
    pub placement: TemplatePlacement,
    #[serde(default)]
    pub material_slot: MaterialSlot,
    pub material_id: Option<i64>,
    /// Keys of room types; empty shows the piece in every room.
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
    /// How to build a piece made of several parts, in the space its `placement` finds.
    pub recipe: Option<Recipe>,
}

impl PartTemplateInput {
    /// A piece may only use the tenant's own material and the room types it sees.
    async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
        let member = Current::of(request)?;
        let rules = only_own_material(rules, &member.tenant, "material_id");

        Ok(only_known_rooms(rules, Some(&member.tenant), self.rooms.len()))
    }
}

pub async fn index(Current(member): Current<Member>) -> laravel::Result<Json<Vec<Entry<PartTemplate>>>> {
    Ok(Json(PartTemplate::visible_to(&member.tenant).await?))
}

pub async fn store(
    Current(member): Current<Member>,
    Valid(input): Valid<PartTemplateInput>,
) -> laravel::Result<Created<Entry<PartTemplate>>> {
    recipes::check_piece(input.recipe.as_ref(), &Supplies::of(&member.tenant).await?)?;

    let template = create!(PartTemplate {
        tenant_id: member.tenant.id,
        key: new_key(),
        ..input
    })
    .await?;

    Ok(Created(template.into_entry().await?))
}

pub async fn show(
    Current(member): Current<Member>,
    part_template: PartTemplate,
) -> laravel::Result<Json<Entry<PartTemplate>>> {
    member.ensure_sees(&part_template)?;

    Ok(Json(part_template.into_entry().await?))
}

/// Changing a shared piece makes the tenant's own version of it, which takes its place.
pub async fn update(
    Current(member): Current<Member>,
    part_template: PartTemplate,
    Valid(input): Valid<PartTemplateInput>,
) -> laravel::Result<Json<Entry<PartTemplate>>> {
    member.ensure_sees(&part_template)?;
    recipes::check_piece(input.recipe.as_ref(), &Supplies::of(&member.tenant).await?)?;

    let (key, position) = (part_template.key.clone(), part_template.position);
    let template = match part_template.version_of(&member.tenant).await? {
        Some(mut version) => {
            update!(version { ..input }).await?;
            version
        }
        None => {
            create!(PartTemplate {
                tenant_id: member.tenant.id,
                key,
                position,
                ..input
            })
            .await?
        }
    };

    Ok(Json(template.into_entry().await?))
}

/// Deleting the tenant's version of a shared piece brings the shared one back.
pub async fn destroy(
    Current(member): Current<Member>,
    part_template: PartTemplate,
) -> laravel::Result<Json<Restored<Entry<PartTemplate>>>> {
    member.ensure_sees(&part_template)?;
    if part_template.tenant_id.is_none() {
        laravel::abort!(409, "As peças que vêm prontas não podem ser excluídas.");
    }

    Ok(Json(Restored {
        restored: part_template.discard().await?,
    }))
}
