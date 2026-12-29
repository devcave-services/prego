use laravel::prelude::*;
use serde_json::{Value, json};

/// Whether e-mails really go out, so the SPA doesn't promise one that only reaches the log.
pub async fn show() -> Json<Value> {
    Json(json!({ "configured": laravel::config().mail.default != "log" }))
}
