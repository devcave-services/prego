use laravel::prelude::*;
use serde_json::{Value, json};

use crate::services::assistant::Assistant;

/// Whether the design assistant can answer, so the SPA can say so before creating anything.
pub async fn show(assistant: Inject<Assistant>) -> Json<Value> {
    Json(json!({
        "configured": assistant.is_configured(),
        "model": assistant.model_name(),
    }))
}
