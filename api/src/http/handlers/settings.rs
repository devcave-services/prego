use laravel::model::update;
use laravel::prelude::*;
use schemars::JsonSchema;

use crate::http::middleware::Current;
use crate::models::{Member, OversizePolicy, Setting};

#[laravel::input(fills = Setting)]
#[derive(JsonSchema)]
#[validate(authenticated)]
pub struct SettingsInput {
    #[validate(required, min_length(3), max_length(3), uppercase)]
    pub currency: String,
    #[validate(required)]
    pub oversize_policy: OversizePolicy,
    #[validate(required, between(0.0, 100.0))]
    pub waste_percentage: f64,
    #[validate(required, between(0.0, 20.0))]
    pub saw_kerf_mm: f64,
    #[validate(required, between(0.0, 20.0))]
    pub door_gap_mm: f64,
    #[validate(required, between(0.0, 20.0))]
    pub edge_gap_mm: f64,
    #[validate(required, between(1.0, 1000.0))]
    pub light_load_kg_m2: f64,
    #[validate(required, between(1.0, 1000.0))]
    pub medium_load_kg_m2: f64,
    #[validate(required, between(1.0, 1000.0))]
    pub heavy_load_kg_m2: f64,
    #[serde(default)]
    #[validate(max_items(200), distinct, each(required, max_length(60)))]
    pub hidden_modules: Vec<String>,
}

/// Shows the workshop's settings: the currency prices are in, waste, saw kerf, the gaps doors need, shelf loads and the oversize policy.
#[mcp::tool(name = "get_settings")]
pub async fn show(Current(member): Current<Member>) -> laravel::Result<Json<Setting>> {
    Ok(Json(Setting::of(&member.tenant).await?))
}

pub async fn update(
    Current(member): Current<Member>,
    Valid(input): Valid<SettingsInput>,
) -> laravel::Result<Json<Setting>> {
    let mut setting = Setting::of(&member.tenant).await?;

    update!(setting { ..input }).await?;

    Ok(Json(setting))
}
