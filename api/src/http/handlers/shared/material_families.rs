use laravel::model::update;
use laravel::prelude::*;
use schemars::JsonSchema;

use crate::models::MaterialFamilySpec;

/// The families themselves are fixed, since the analysis treats some of them apart; their figures aren't.
#[laravel::input(fills = MaterialFamilySpec)]
#[derive(JsonSchema)]
#[validate(authenticated)]
pub struct MaterialFamilyInput {
    #[validate(required, max_length(60))]
    pub label: String,
    #[validate(required, between(1.0, 30000.0))]
    pub density_kg_m3: f64,
    #[validate(required, between(1.0, 1000000.0))]
    pub elasticity_mpa: f64,
    #[validate(required, between(0.1, 10000.0))]
    pub strength_mpa: f64,
    #[validate(required, between(0.0, 10.0))]
    pub creep: f64,
    #[validate(required, between(0.0, 10.0))]
    pub screw_holding: f64,
}

pub async fn update(
    mut material_family_spec: MaterialFamilySpec,
    Valid(input): Valid<MaterialFamilyInput>,
) -> laravel::Result<Json<MaterialFamilySpec>> {
    update!(material_family_spec { ..input }).await?;

    Ok(Json(material_family_spec))
}
