use laravel::db::Json;
use laravel::model::model;
use laravel::prelude::*;
use laravel::time::Timestamp;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::models::{
    Accessory, Fastening, JointOverride, LoadProfile, Mechanism, Mounting, Part, SceneObject, shared_catalog,
};
use crate::services::carpentry::Recipe;

/// Where a module goes: on the floor, hung above it, from the floor to the top, or on its own (tables, benches, islands).
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ModuleSection {
    Base,
    Wall,
    Tall,
    #[default]
    Standalone,
}

/// A ready-made piece the user drops into any furniture: a base cabinet, a chest of drawers, a whole bench.
#[model]
#[derive(JsonSchema)]
pub struct FurnitureModule {
    pub id: i64,
    #[default]
    pub tenant_id: Option<i64>,
    pub key: String,
    #[default]
    pub position: i32,
    pub name: String,
    pub description: Option<String>,
    #[default]
    pub section: ModuleSection,
    /// Keys of the room types it's for; empty for all.
    #[default]
    #[schemars(with = "Vec<String>")]
    pub rooms: Json<Vec<String>>,
    pub width_mm: f64,
    pub height_mm: f64,
    pub depth_mm: f64,
    #[default]
    pub mounting: Mounting,
    #[default]
    pub load_profile: LoadProfile,
    /// How to build it at any size. Without one it's the fixed parts below.
    #[schemars(with = "Option<Recipe>")]
    pub recipe: Option<Json<Recipe>>,
    /// What the recipe is built with; the tenant's usual sheet when nothing is chosen.
    pub material_id: Option<i64>,
    pub back_material_id: Option<i64>,
    #[default]
    #[schemars(with = "Vec<Part>")]
    pub parts: Json<Vec<Part>>,
    #[default]
    #[schemars(with = "Vec<Mechanism>")]
    pub mechanisms: Json<Vec<Mechanism>>,
    #[default]
    #[schemars(with = "Vec<Accessory>")]
    pub accessories: Json<Vec<Accessory>>,
    #[default]
    #[schemars(with = "Fastening")]
    pub fastening: Json<Fastening>,
    #[default]
    #[schemars(with = "Vec<JointOverride>")]
    pub joint_overrides: Json<Vec<JointOverride>>,
    #[default]
    #[schemars(with = "Vec<SceneObject>")]
    pub decorations: Json<Vec<SceneObject>>,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}

shared_catalog!(FurnitureModule);
