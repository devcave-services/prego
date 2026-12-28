//! The tenant the request is for.

use laravel::http::NoContent;
use laravel::model::update;
use laravel::prelude::*;

use super::current_user::TenantOption;
use super::tenants::TenantInput;
use crate::http::middleware::Current;
use crate::models::Member;

pub async fn show(Current(member): Current<Member>) -> Json<TenantOption> {
    Json(member.into())
}

pub async fn update(
    Current(mut member): Current<Member>,
    Valid(input): Valid<TenantInput>,
) -> laravel::Result<Json<TenantOption>> {
    member.ensure_manages()?;

    update!(member.tenant { name: input.name }).await?;

    Ok(Json(member.into()))
}

/// Closes a tenant that has nothing in it, so nobody loses work by mistake.
pub async fn destroy(Current(member): Current<Member>) -> laravel::Result<NoContent> {
    member.ensure_manages()?;
    if member.tenant.has_records().await? {
        laravel::abort!(
            409,
            "A empresa ainda tem móveis, casas ou materiais. Exclua tudo antes de fechá-la."
        );
    }

    member.tenant.delete().await?;

    Ok(NoContent)
}
