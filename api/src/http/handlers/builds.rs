use std::collections::BTreeMap;

use laravel::prelude::*;
use laravel::validation::{InvalidInput, Rules};
use schemars::JsonSchema;
use serde::Serialize;

use crate::http::handlers::furniture::only_own_material;
use crate::http::middleware::Current;
use crate::models::{FurnitureModule, Member, PartTemplate};
use crate::services::carpentry::{Assembly, CarpentryError, KitChoice, Order, Recipe, Supplies};

#[laravel::input]
#[derive(JsonSchema)]
#[validate(authenticated, rules = Self::rules)]
pub struct BuildInput {
    #[validate(required, max_items(60))]
    pub orders: Vec<BuildOrder>,
}

/// Something to build: a module of the catalog by its `module_id`, a piece of the designer's palette by its `piece_id`
/// (the size is the space it goes in), or a `recipe`.
#[laravel::input]
#[derive(Serialize, JsonSchema)]
pub struct BuildOrder {
    #[validate(required_without_all(piece_id, recipe), prohibits(piece_id, recipe))]
    pub module_id: Option<i64>,
    #[validate(prohibits(recipe))]
    pub piece_id: Option<i64>,
    pub recipe: Option<Recipe>,
    #[validate(required, between(1.0, 20000.0))]
    pub width_mm: f64,
    #[validate(required, between(1.0, 20000.0))]
    pub height_mm: f64,
    #[validate(required, between(1.0, 20000.0))]
    pub depth_mm: f64,
    /// Values for the `params` of the module or recipe; those left out take their defaults. A front takes `beside_left`
    /// and `beside_right`, 1 when there's another one on that side.
    #[serde(default)]
    pub params: BTreeMap<String, f64>,
    /// Sheet for the carcass, doors and drawers, instead of the usual one.
    pub material_id: Option<i64>,
    /// Sheet for backs and drawer bottoms, instead of the usual one.
    pub back_material_id: Option<i64>,
    /// Tube or profile, instead of the usual one.
    pub tube_material_id: Option<i64>,
    /// Room each drawer slide needs on its side, when it isn't the usual.
    #[validate(between(0.0, 40.0))]
    pub clearance_mm: Option<f64>,
    /// The existing part a piece goes on, for its joints.
    #[validate(max_length(64))]
    pub host_uid: Option<String>,
    /// Builds in made-up materials, for a picture.
    #[serde(default)]
    pub sketch: bool,
}

/// What came out of an order.
#[derive(Clone, Debug, Serialize, JsonSchema)]
#[serde(untagged)]
pub enum Build {
    Built(Assembly),
    Failed {
        /// Why it can't be built.
        error: String,
    },
}

/// The modules and pieces some orders are for.
struct Catalog {
    modules: Vec<FurnitureModule>,
    pieces: Vec<PartTemplate>,
}

impl Catalog {
    async fn named_in(orders: &[BuildOrder], member: &Member) -> laravel::Result<Self> {
        let module_ids: Vec<i64> = orders.iter().filter_map(|order| order.module_id).collect();
        let piece_ids: Vec<i64> = orders.iter().filter_map(|order| order.piece_id).collect();
        let catalog = Self {
            modules: FurnitureModule::query()
                .filter(FurnitureModule::owned_by(&member.tenant) | FurnitureModule::is_shared())
                .filter(FurnitureModule::id.is_in(&module_ids))
                .get()
                .await?,
            pieces: PartTemplate::query()
                .filter(PartTemplate::owned_by(&member.tenant) | PartTemplate::is_shared())
                .filter(PartTemplate::id.is_in(&piece_ids))
                .get()
                .await?,
        };

        let mut errors = InvalidInput::new();
        for (index, order) in orders.iter().enumerate() {
            if order
                .module_id
                .is_some_and(|id| catalog.modules.iter().all(|module| module.id != id))
            {
                errors.add(format!("orders.{index}.module_id"), "Este módulo não existe.");
            }
            if order
                .piece_id
                .is_some_and(|id| catalog.pieces.iter().all(|piece| piece.id != id))
            {
                errors.add(format!("orders.{index}.piece_id"), "Esta peça não existe.");
            }
        }

        if errors.is_empty() {
            Ok(catalog)
        } else {
            Err(errors.into())
        }
    }
}

impl BuildInput {
    async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
        let member = Current::of(request)?;

        Ok((0..self.orders.len()).fold(rules, |rules, index| {
            ["material_id", "back_material_id", "tube_material_id"]
                .into_iter()
                .map(|field| format!("orders.{index}.{field}"))
                .fold(rules, |rules, field| {
                    // Inside a list, a field isn't known to be an `Option`...
                    only_own_material(rules, &member.tenant, &field).nullable(field)
                })
        }))
    }
}

impl BuildOrder {
    fn build(&self, catalog: &Catalog, supplies: &Supplies) -> Result<Assembly, CarpentryError> {
        let order = Order {
            size: [self.width_mm, self.height_mm, self.depth_mm],
            host_uid: self.host_uid.clone(),
            params: self.params.clone(),
            clearance: self.clearance_mm,
            ..Order::default()
        };
        let choice = KitChoice {
            main: self.material_id,
            back: self.back_material_id,
            tube: self.tube_material_id,
        };

        if let Some(module) = catalog.modules.iter().find(|module| Some(module.id) == self.module_id) {
            return module.assemble(supplies, &order, choice);
        }
        if let Some(piece) = catalog.pieces.iter().find(|piece| Some(piece.id) == self.piece_id) {
            return if self.sketch {
                piece.sketch(supplies, &order)
            } else {
                piece.assemble(supplies, &order, choice)
            };
        }

        match &self.recipe {
            Some(recipe) if self.sketch => supplies.sketch(recipe, &order),
            Some(recipe) => supplies.build(recipe, &order, choice),
            None => Ok(Assembly::default()),
        }
    }
}

/// Builds modules at any size with the user's materials, without saving anything. Each result has the `parts`,
/// `mechanisms` and `joint_overrides` to put in `create_furniture`, or the `error` that says why it can't be built. The
/// parts start at the origin: add the same offset to `x_mm`, `y_mm` and `z_mm` of all of them to place it.
#[mcp::tool(name = "build_modules")]
pub async fn store(
    Current(member): Current<Member>,
    Valid(input): Valid<BuildInput>,
) -> laravel::Result<Json<Vec<Build>>> {
    let catalog = Catalog::named_in(&input.orders, &member).await?;
    let supplies = Supplies::of(&member.tenant).await?;

    let builds = input
        .orders
        .iter()
        .map(|order| match order.build(&catalog, &supplies) {
            Ok(assembly) => Build::Built(assembly),
            Err(error) => Build::Failed {
                error: error.to_string(),
            },
        })
        .collect();

    Ok(Json(builds))
}
