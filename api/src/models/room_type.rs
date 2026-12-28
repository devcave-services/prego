use laravel::model::model;
use laravel::time::Timestamp;
use schemars::JsonSchema;
use serde_json::json;

use crate::models::{FurnitureModule, PartTemplate, shared_catalog};

/// A kind of room modules and pieces are meant for; the designer's palette is filtered by it. They refer to it by `key`.
#[model]
#[derive(JsonSchema)]
pub struct RoomType {
    pub id: i64,
    #[default]
    pub tenant_id: Option<i64>,
    pub key: String,
    pub name: String,
    /// Name of the icon, among the ones the front-end has.
    #[default]
    pub icon: String,
    #[default]
    pub position: i32,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}

shared_catalog!(RoomType);

impl RoomType {
    /// Fails with a `409` while something in the catalog, shared or of a tenant, is meant for it.
    pub async fn ensure_unused(&self) -> laravel::Result<()> {
        let usage = json!([self.key]);
        let modules = FurnitureModule::query()
            .filter(FurnitureModule::rooms.json_contains(usage.clone()))
            .count()
            .await?;
        let pieces = PartTemplate::query()
            .filter(PartTemplate::rooms.json_contains(usage))
            .count()
            .await?;

        if modules + pieces > 0 {
            laravel::abort!(409, "Há módulos ou peças em \"{}\". Tire-os de lá antes.", self.name);
        }

        Ok(())
    }
}
