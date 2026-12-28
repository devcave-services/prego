use laravel::hash::{self, Password};
use laravel::http::NoContent;
use laravel::prelude::*;
use laravel::validation::invalid;
use serde::Serialize;

use super::current_user::Account;
use crate::models::{ApiToken, User};

/// What a login is called when the program that asked for it doesn't say what it is.
const UNNAMED_DEVICE: &str = "Navegador";

#[laravel::input]
#[validate(anyone)]
pub struct Credentials {
    #[transform(lowercase)]
    #[validate(required.message("Informe seu e-mail."), email.message("Informe um e-mail válido."))]
    email: String,
    #[validate(required.message("Informe sua senha."))]
    password: Password,
    #[validate(max_length(100))]
    device_name: Option<String>,
}

#[derive(Serialize)]
pub struct IssuedToken {
    pub token: String,
    #[serde(flatten)]
    pub account: Account,
}

impl IssuedToken {
    pub async fn log_in(user: User, device_name: Option<&str>) -> laravel::Result<Self> {
        let token = ApiToken::log_in(&user, device_name.unwrap_or(UNNAMED_DEVICE)).await?;
        let account = Account::of(user).await?;

        Ok(Self { token, account })
    }
}

pub async fn store(Valid(credentials): Valid<Credentials>) -> laravel::Result<Json<IssuedToken>> {
    let Some(user) = authenticate(&credentials).await? else {
        invalid!(email => "E-mail ou senha incorretos.");
    };

    Ok(Json(
        IssuedToken::log_in(user, credentials.device_name.as_deref()).await?,
    ))
}

pub async fn destroy(request: Request) -> laravel::Result<NoContent> {
    if let Some(plain_text) = request.bearer_token() {
        ApiToken::revoke(plain_text).await?;
    }

    Ok(NoContent)
}

async fn authenticate(credentials: &Credentials) -> laravel::Result<Option<User>> {
    let Some(user) = User::first_where(User::email.eq(credentials.email.as_str())).await? else {
        // Hash anyway so a missing account takes as long to reject as a wrong password...
        hash::make(&credentials.password).await?;

        return Ok(None);
    };

    Ok(hash::check(&credentials.password, &user.password).await.then_some(user))
}
