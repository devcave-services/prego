use laravel::http::{Created, NoContent};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::validation::Rules;
use schemars::JsonSchema;

use super::ensure_shared;
use crate::http::handlers::recipes;
use crate::http::handlers::room_types::only_known_rooms;
use crate::http::middleware::Current;
use crate::models::{Entry, FurnitureModule, LoadProfile, Member, ModuleSection, Mounting, Origin, new_key};
use crate::services::carpentry::{BuiltModule, Recipe, Supplies};

/// Shared modules are always recipes, since every tenant builds them with its own materials.
#[laravel::input(fills = FurnitureModule)]
#[derive(JsonSchema)]
#[validate(authenticated, rules = Self::rules)]
pub struct SharedModuleInput {
    #[validate(required, max_length(120))]
    pub name: String,
    #[validate(max_length(2000))]
    pub description: Option<String>,
    #[validate(required)]
    pub section: ModuleSection,
    #[serde(default)]
    #[validate(max_items(50), distinct)]
    pub rooms: Vec<String>,
    #[serde(default)]
    pub position: i32,
    #[validate(required, between(1.0, 20000.0))]
    pub width_mm: f64,
    #[validate(required, between(1.0, 20000.0))]
    pub height_mm: f64,
    #[validate(required, between(1.0, 20000.0))]
    pub depth_mm: f64,
    #[serde(default)]
    pub mounting: Mounting,
    #[serde(default)]
    pub load_profile: LoadProfile,
    #[validate(required)]
    pub recipe: Recipe,
}

impl SharedModuleInput {
    #[expect(clippy::unused_async, reason = "rules hooks are async")]
    async fn rules(&self, _: &Request, rules: Rules) -> laravel::Result<Rules> {
        Ok(only_known_rooms(rules, None, self.rooms.len()))
    }

    fn check(&self, supplies: &Supplies) -> laravel::Result<()> {
        recipes::check_module(&self.recipe, [self.width_mm, self.height_mm, self.depth_mm], supplies)
    }
}

pub async fn index(Current(member): Current<Member>) -> laravel::Result<Json<Vec<BuiltModule>>> {
    let supplies = Supplies::of(&member.tenant).await?;
    let modules = FurnitureModule::shared()
        .await?
        .into_iter()
        .map(|module| built(module, &supplies))
        .collect();

    Ok(Json(modules))
}

pub async fn store(
    Current(member): Current<Member>,
    Valid(input): Valid<SharedModuleInput>,
) -> laravel::Result<Created<BuiltModule>> {
    let supplies = Supplies::of(&member.tenant).await?;
    input.check(&supplies)?;

    let module = create!(FurnitureModule {
        key: new_key(),
        ..input
    })
    .await?;

    Ok(Created(built(module, &supplies)))
}

pub async fn update(
    Current(member): Current<Member>,
    mut furniture_module: FurnitureModule,
    Valid(input): Valid<SharedModuleInput>,
) -> laravel::Result<Json<BuiltModule>> {
    ensure_shared(&furniture_module)?;
    let supplies = Supplies::of(&member.tenant).await?;
    input.check(&supplies)?;

    update!(furniture_module { ..input }).await?;

    Ok(Json(built(furniture_module, &supplies)))
}

/// Tenants that made their own version keep it.
pub async fn destroy(furniture_module: FurnitureModule) -> laravel::Result<NoContent> {
    ensure_shared(&furniture_module)?;

    furniture_module.delete().await?;

    Ok(NoContent)
}

fn built(record: FurnitureModule, supplies: &Supplies) -> BuiltModule {
    let entry = Entry {
        record,
        origin: Origin::Shared,
    };

    BuiltModule::new(entry, supplies)
}
