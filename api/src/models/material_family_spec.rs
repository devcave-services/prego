use laravel::model::model;
use laravel::time::Timestamp;
use schemars::JsonSchema;

use crate::models::MaterialFamily;

/// Usual physical properties of a family of materials: catalogue figures, not certified data for a product.
#[model(table = "material_families")]
#[derive(JsonSchema)]
pub struct MaterialFamilySpec {
    pub id: i64,
    pub family: MaterialFamily,
    pub label: String,
    pub density_kg_m3: f64,
    /// Modulus of elasticity.
    pub elasticity_mpa: f64,
    /// Bending strength of wood, panels and glass; yield strength of metals.
    pub strength_mpa: f64,
    /// Long-term creep factor (Eurocode 5, service class 1): MDF and MDP creep a lot, metals don't.
    pub creep: f64,
    /// Screw holding compared to MDF, which is 1; 0 where wood screws don't apply.
    pub screw_holding: f64,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}
