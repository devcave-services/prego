use laravel::db::Json;
use laravel::model::{create, model};
use laravel::prelude::*;
use laravel::time::Timestamp;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::models::{Tenant, tenant_owned};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum OversizePolicy {
    Alert,
    AddPiece,
}

#[model]
#[derive(JsonSchema)]
pub struct Setting {
    pub id: i64,
    pub tenant_id: i64,
    #[default]
    pub currency: String,
    #[default]
    pub oversize_policy: OversizePolicy,
    #[default]
    pub waste_percentage: f64,
    #[default]
    pub saw_kerf_mm: f64,
    /// Gap between a door or drawer front and whatever is beside it.
    #[default]
    pub door_gap_mm: f64,
    /// Gap from a door or drawer front to the furniture's own outline.
    #[default]
    pub edge_gap_mm: f64,
    /// Weight each kind of load profile puts on a square metre of shelf.
    #[default]
    pub light_load_kg_m2: f64,
    #[default]
    pub medium_load_kg_m2: f64,
    #[default]
    pub heavy_load_kg_m2: f64,
    /// Keys of the shared modules the tenant took off the palette.
    #[default]
    #[schemars(with = "Vec<String>")]
    pub hidden_modules: Json<Vec<String>>,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}

tenant_owned!(Setting);

impl Setting {
    /// Each tenant has one settings row, created with the column defaults on first read.
    pub async fn of(tenant: &Tenant) -> laravel::Result<Self> {
        Self::first_or_create(Self::tenant_id.eq(tenant.id), create!(Setting { .. })).await
    }
}
