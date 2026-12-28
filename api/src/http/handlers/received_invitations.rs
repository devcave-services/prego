//! The invitations sent to whoever is signed in, listed with their account.

use laravel::http::NoContent;
use laravel::prelude::*;

use super::current_user::Account;
use crate::models::{Invitation, User};

/// Accepts the invitation.
pub async fn update(
    Authenticated(user): Authenticated<User>,
    invitation: Invitation,
) -> laravel::Result<Json<Account>> {
    invitation.ensure_sent_to(&user)?;

    invitation.accept(&user).await?;

    Ok(Json(Account::of(user).await?))
}

/// Turns the invitation down.
pub async fn destroy(Authenticated(user): Authenticated<User>, invitation: Invitation) -> laravel::Result<NoContent> {
    invitation.ensure_sent_to(&user)?;

    invitation.delete().await?;

    Ok(NoContent)
}
