use laravel::prelude::*;
use schemars::JsonSchema;
use serde::Serialize;

use crate::models::{HardwareSpec, MaterialFamilySpec};

/// The figures the analysis works with: what materials and hardware withstand.
#[derive(Debug, Serialize, JsonSchema)]
pub struct Standards {
    pub families: Vec<MaterialFamilySpec>,
    pub hardware: Vec<HardwareSpec>,
}

pub async fn show() -> laravel::Result<Json<Standards>> {
    Ok(Json(Standards {
        families: MaterialFamilySpec::query()
            .order_by(MaterialFamilySpec::id)
            .get()
            .await?,
        hardware: HardwareSpec::catalog().await?,
    }))
}
