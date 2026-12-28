use laravel::http::Created;
use laravel::prelude::*;

use super::current_user::TenantOption;
use crate::models::{Tenant, User};

#[laravel::input]
#[validate(authenticated)]
pub struct TenantInput {
    #[validate(
        required.message("Dê um nome à empresa."),
        max_length(120).message("O nome pode ter no máximo :max caracteres.")
    )]
    pub name: String,
}

/// Opens another tenant, owned by whoever asked for it.
pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<TenantInput>,
) -> laravel::Result<Created<TenantOption>> {
    let owner = Tenant::open(&input.name, &user).await?;

    Ok(Created(owner.into()))
}
