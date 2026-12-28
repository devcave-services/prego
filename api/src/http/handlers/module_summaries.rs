use laravel::prelude::*;

use crate::http::middleware::Current;
use crate::models::{FurnitureModule, Member};
use crate::services::carpentry::ModuleSummary;

/// Lists the ready-made modules (cabinets, drawers, benches): what each one is, its usual size and what can be chosen.
/// Build one with `build_modules`.
#[mcp::tool(name = "list_modules")]
pub async fn index(Current(member): Current<Member>) -> laravel::Result<Json<Vec<ModuleSummary>>> {
    let modules = FurnitureModule::visible_to(&member.tenant).await?;

    Ok(Json(modules.into_iter().map(ModuleSummary::from).collect()))
}
