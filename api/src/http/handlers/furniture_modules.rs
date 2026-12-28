use laravel::http::Created;
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::validation::Rules;
use schemars::JsonSchema;

use crate::http::handlers::Restored;
use crate::http::handlers::furniture::{check_part_references, only_own_material, only_own_records};
use crate::http::handlers::recipes;
use crate::http::handlers::room_types::only_known_rooms;
use crate::http::middleware::Current;
use crate::models::{
    Accessory, Fastening, FurnitureModule, JointOverride, LoadProfile, Mechanism, Member, ModuleSection, Mounting,
    Part, SceneObject, new_key,
};
use crate::services::carpentry::{BuiltModule, Recipe, Supplies};

#[laravel::input(fills = FurnitureModule)]
#[derive(JsonSchema)]
#[validate(authenticated, rules = Self::rules)]
pub struct FurnitureModuleInput {
    #[validate(required, max_length(120))]
    pub name: String,
    #[validate(max_length(2000))]
    pub description: Option<String>,
    #[validate(required)]
    pub section: ModuleSection,
    /// Keys of room types; empty shows the module in every room.
    #[serde(default)]
    #[validate(max_items(50), distinct)]
    pub rooms: Vec<String>,
    #[validate(required, min_value(1))]
    pub width_mm: f64,
    #[validate(required, min_value(1))]
    pub height_mm: f64,
    #[validate(required, min_value(1))]
    pub depth_mm: f64,
    #[serde(default)]
    pub mounting: Mounting,
    #[serde(default)]
    pub load_profile: LoadProfile,
    /// How to build it at any size. The parts, mechanisms and joints sent along with it are left out: it makes its own.
    pub recipe: Option<Recipe>,
    /// Sheet the recipe is built with; the tenant's usual one without it.
    pub material_id: Option<i64>,
    pub back_material_id: Option<i64>,
    #[serde(default)]
    #[validate(max_items(500))]
    pub parts: Vec<Part>,
    #[serde(default)]
    #[validate(max_items(200))]
    pub mechanisms: Vec<Mechanism>,
    #[serde(default)]
    #[validate(max_items(200))]
    pub accessories: Vec<Accessory>,
    #[serde(default)]
    pub fastening: Fastening,
    #[serde(default)]
    #[validate(max_items(1000))]
    pub joint_overrides: Vec<JointOverride>,
    #[serde(default)]
    #[validate(max_items(100))]
    pub decorations: Vec<SceneObject>,
}

impl FurnitureModuleInput {
    async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
        let member = Current::of(request)?;
        let tenant = &member.tenant;
        // A recipe makes its own parts, so the ones sent along don't matter...
        let parts = if self.recipe.is_some() { 0 } else { self.parts.len() };
        let rules = only_own_records(rules, tenant, parts, self.accessories.len(), self.decorations.len());
        let rules = ["material_id", "back_material_id"]
            .into_iter()
            .fold(rules, |rules, field| only_own_material(rules, tenant, field));

        Ok(only_known_rooms(rules, Some(tenant), self.rooms.len()))
    }

    /// Makes sure a recipe works and fixed parts belong together. A module is one or the other.
    fn settle(&mut self, supplies: &Supplies) -> laravel::Result<()> {
        if let Some(recipe) = &self.recipe {
            recipes::check_module(recipe, [self.width_mm, self.height_mm, self.depth_mm], supplies)?;
            self.parts.clear();
            self.mechanisms.clear();
            self.joint_overrides.clear();
        }

        check_part_references(&self.parts, &self.mechanisms, &self.joint_overrides)
    }
}

pub async fn index(Current(member): Current<Member>) -> laravel::Result<Json<Vec<BuiltModule>>> {
    let supplies = Supplies::of(&member.tenant).await?;
    let modules = FurnitureModule::visible_to(&member.tenant)
        .await?
        .into_iter()
        .map(|entry| BuiltModule::new(entry, &supplies))
        .collect();

    Ok(Json(modules))
}

pub async fn store(
    Current(member): Current<Member>,
    Valid(mut input): Valid<FurnitureModuleInput>,
) -> laravel::Result<Created<BuiltModule>> {
    let supplies = Supplies::of(&member.tenant).await?;
    input.settle(&supplies)?;

    let module = create!(FurnitureModule {
        tenant_id: member.tenant.id,
        key: new_key(),
        ..input
    })
    .await?;

    Ok(Created(BuiltModule::new(module.into_entry().await?, &supplies)))
}

pub async fn show(
    Current(member): Current<Member>,
    furniture_module: FurnitureModule,
) -> laravel::Result<Json<BuiltModule>> {
    member.ensure_sees(&furniture_module)?;

    let supplies = Supplies::of(&member.tenant).await?;

    Ok(Json(BuiltModule::new(furniture_module.into_entry().await?, &supplies)))
}

/// Changing a shared module makes the tenant's own version of it, which takes its place.
pub async fn update(
    Current(member): Current<Member>,
    furniture_module: FurnitureModule,
    Valid(mut input): Valid<FurnitureModuleInput>,
) -> laravel::Result<Json<BuiltModule>> {
    member.ensure_sees(&furniture_module)?;
    let supplies = Supplies::of(&member.tenant).await?;
    input.settle(&supplies)?;

    let (key, position) = (furniture_module.key.clone(), furniture_module.position);
    let module = match furniture_module.version_of(&member.tenant).await? {
        Some(mut version) => {
            update!(version { ..input }).await?;
            version
        }
        None => {
            create!(FurnitureModule {
                tenant_id: member.tenant.id,
                key,
                position,
                ..input
            })
            .await?
        }
    };

    Ok(Json(BuiltModule::new(module.into_entry().await?, &supplies)))
}

/// Deleting the tenant's version of a shared module brings the shared one back.
pub async fn destroy(
    Current(member): Current<Member>,
    furniture_module: FurnitureModule,
) -> laravel::Result<Json<Restored<BuiltModule>>> {
    member.ensure_sees(&furniture_module)?;
    if furniture_module.tenant_id.is_none() {
        laravel::abort!(
            409,
            "Os módulos que vêm prontos não podem ser excluídos, só escondidos."
        );
    }

    let restored = match furniture_module.discard().await? {
        Some(entry) => Some(BuiltModule::new(entry, &Supplies::of(&member.tenant).await?)),
        None => None,
    };

    Ok(Json(Restored { restored }))
}
