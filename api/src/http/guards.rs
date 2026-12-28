use laravel::auth::RequestGuard;
use laravel::container::singleton;
use laravel::prelude::*;

use crate::models::{ApiToken, User};

/// Authenticates API requests by their `Authorization: Bearer <token>` header, and keeps the token with the request.
#[singleton]
pub struct ApiTokens;

impl RequestGuard for ApiTokens {
    type User = User;

    async fn user(&self, request: &mut Request) -> laravel::Result<Option<User>> {
        let Some(plain_text) = request.bearer_token() else {
            return Ok(None);
        };

        let Some(token) = ApiToken::find_by_plain_text(plain_text).await? else {
            return Ok(None);
        };

        let user = User::find(token.user_id).await?;
        request.extensions_mut().insert(token);

        Ok(user)
    }
}
