use laravel::http::{Created, NoContent};
use laravel::model::{create, update};
use laravel::prelude::*;
use schemars::JsonSchema;

use crate::models::{HardwareKind, HardwareSpec, HardwareUse};

#[laravel::input(fills = HardwareSpec)]
#[derive(JsonSchema)]
#[validate(authenticated)]
pub struct HardwareSpecInput {
    #[validate(required)]
    pub kind: HardwareKind,
    #[serde(default)]
    pub r#use: HardwareUse,
    #[validate(between(0.5, 100.0))]
    pub diameter_mm: Option<f64>,
    #[validate(between(1.0, 5000.0))]
    pub length_mm: Option<f64>,
    #[validate(between(0.0, 1000000.0))]
    pub shear_n: Option<f64>,
    #[validate(between(0.0, 1000000.0))]
    pub tension_n: Option<f64>,
    #[validate(between(0.0, 100000.0))]
    pub force_n: Option<f64>,
    #[validate(between(0.0, 5000.0))]
    pub capacity_kg: Option<f64>,
}

pub async fn index() -> laravel::Result<Json<Vec<HardwareSpec>>> {
    Ok(Json(HardwareSpec::catalog().await?))
}

pub async fn store(Valid(input): Valid<HardwareSpecInput>) -> laravel::Result<Created<HardwareSpec>> {
    Ok(Created(create!(HardwareSpec { ..input }).await?))
}

pub async fn update(
    mut hardware_spec: HardwareSpec,
    Valid(input): Valid<HardwareSpecInput>,
) -> laravel::Result<Json<HardwareSpec>> {
    update!(hardware_spec { ..input }).await?;

    Ok(Json(hardware_spec))
}

pub async fn destroy(hardware_spec: HardwareSpec) -> laravel::Result<NoContent> {
    hardware_spec.delete().await?;

    Ok(NoContent)
}
