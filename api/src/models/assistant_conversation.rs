use laravel::db::Json;
use laravel::model::{create, model};
use laravel::time::Timestamp;
use serde_json::Value;

use crate::models::Furniture;

/// The design assistant's chat about one furniture, kept as the agent's own message history.
#[model]
pub struct AssistantConversation {
    pub id: i64,
    pub furniture_id: i64,
    #[default]
    pub messages: Json<Vec<Value>>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

impl AssistantConversation {
    /// Each furniture has one conversation, created empty on first use.
    pub async fn of(furniture: &Furniture) -> laravel::Result<Self> {
        Self::first_or_create(
            Self::furniture_id.eq(furniture.id),
            create!(AssistantConversation { .. }),
        )
        .await
    }

    pub async fn find_for(furniture: &Furniture) -> laravel::Result<Option<Self>> {
        Self::query().filter(Self::furniture_id.eq(furniture.id)).first().await
    }
}
