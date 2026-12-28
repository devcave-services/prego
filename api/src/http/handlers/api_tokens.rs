use laravel::http::{Created, NoContent};
use laravel::prelude::*;
use serde::Serialize;

use crate::http::middleware::Current;
use crate::models::{ApiToken, Member};

#[laravel::input]
#[validate(authenticated)]
pub struct ApiTokenInput {
    #[validate(
        required.message("Dê um nome à conexão."),
        max_length(100).message("O nome pode ter no máximo :max caracteres.")
    )]
    pub name: String,
}

#[derive(Serialize)]
pub struct NewToken {
    pub token: String,
}

/// The programs the member connected to the tenant.
pub async fn index(Current(member): Current<Member>) -> laravel::Result<Json<Vec<ApiToken>>> {
    let tokens = ApiToken::query()
        .filter(ApiToken::connections_of(&member))
        .order_by(ApiToken::id)
        .get()
        .await?;

    Ok(Json(tokens))
}

/// Issues a token. This is the only time its text is shown.
pub async fn store(
    Current(member): Current<Member>,
    Valid(input): Valid<ApiTokenInput>,
) -> laravel::Result<Created<NewToken>> {
    let token = ApiToken::connect(&member, &input.name).await?;

    Ok(Created(NewToken { token }))
}

pub async fn destroy(Current(member): Current<Member>, api_token: ApiToken) -> laravel::Result<NoContent> {
    if api_token.user_id != member.user.id {
        laravel::abort!(404);
    }

    api_token.delete().await?;

    Ok(NoContent)
}
