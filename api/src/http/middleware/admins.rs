use laravel::http::{Next, middleware};
use laravel::prelude::*;

use crate::models::User;

/// Keeps the shared catalog for the administrators of the system.
#[middleware]
pub async fn admins_only(
    Authenticated(user): Authenticated<User>,
    request: Request,
    next: Next,
) -> laravel::Result<Response> {
    if !user.is_admin {
        laravel::abort!(403, "Só administradores podem mudar o catálogo compartilhado.");
    }

    Ok(next.run(request).await)
}
