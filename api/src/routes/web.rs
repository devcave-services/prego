use laravel::prelude::*;
use serde_json::json;

pub fn routes(route: &mut Router) {
    route.get("/", async || {
        Json(json!({
            "name": laravel::config().app.name.clone(),
            "api": "/api",
            "health": "/up",
        }))
    });

    route.fallback(async || laravel::abort(404));
}
