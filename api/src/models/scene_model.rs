use laravel::model::model;
use laravel::prelude::*;
use laravel::time::Timestamp;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::models::tenant_owned;

/// Where a 3D model came from.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum ModelSource {
    #[default]
    Upload,
    PolyHaven,
}

/// A 3D model the user imported, kept as one GLB file. It only decorates: it has no materials, cost or structure.
#[model]
#[derive(JsonSchema)]
pub struct SceneModel {
    pub id: i64,
    pub tenant_id: i64,
    pub name: String,
    #[default]
    pub source: ModelSource,
    /// The model's id in the library it came from.
    pub source_id: Option<String>,
    /// Random name of the file, served without a token.
    pub file: String,
    pub size_bytes: i64,
    /// Size it is inserted with; each object made from it keeps its own.
    pub width_mm: f64,
    pub height_mm: f64,
    pub depth_mm: f64,
    /// Small picture, as a data URL.
    pub thumbnail: Option<String>,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}

tenant_owned!(SceneModel);

/// One of the user's 3D models standing in a house or on a piece of furniture, only for looks: it is never cut, priced or
/// checked for collisions. x/z is the centre of its footprint and `y_mm` its bottom. In a house those are house
/// coordinates; in furniture, the same ones its parts use.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
pub struct SceneObject {
    #[validate(required, max_length(64))]
    pub uid: String,
    /// From `list_models`.
    #[validate(required)]
    pub model_id: i64,
    #[validate(required, max_length(120))]
    pub name: String,
    #[validate(required)]
    pub x_mm: f64,
    #[validate(required, between(0.0, 10000.0))]
    pub y_mm: f64,
    #[validate(required)]
    pub z_mm: f64,
    /// Turn about the vertical.
    #[serde(default)]
    #[validate(between(-360.0, 360.0))]
    pub rotation_deg: f64,
    /// Size before turning. Keep the model's own proportions.
    #[validate(required, between(1.0, 20000.0))]
    pub width_mm: f64,
    #[validate(required, between(1.0, 20000.0))]
    pub height_mm: f64,
    #[validate(required, between(1.0, 20000.0))]
    pub depth_mm: f64,
}
