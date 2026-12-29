//! Choosing another password through a link sent by e-mail.

use laravel::auth::Passwords;
use laravel::hash::Password;
use laravel::http::NoContent;
use laravel::mail;
use laravel::prelude::*;
use laravel::validation::invalid;

use crate::mail::PasswordResetLink;
use crate::models::{ApiToken, User};

#[laravel::input]
#[validate(anyone)]
pub struct ForgottenPassword {
    #[transform(lowercase)]
    #[validate(required.message("Informe seu e-mail."), email.message("Informe um e-mail válido."))]
    email: String,
}

#[laravel::input]
#[validate(anyone)]
pub struct NewPassword {
    #[validate(required.message("O link está incompleto. Abra-o de novo pelo e-mail."))]
    token: String,
    #[transform(lowercase)]
    #[validate(required.message("Informe seu e-mail."), email.message("Informe um e-mail válido."))]
    email: String,
    #[validate(
        required.message("Informe uma senha."),
        password.message("A senha precisa ter pelo menos 8 caracteres."),
        confirmed.message("A confirmação não confere com a senha.")
    )]
    password: Password,
}

/// Sends the link. The answer is the same whether or not the address has an account, so nobody can use it to find out.
pub async fn store(passwords: Passwords<User>, Valid(input): Valid<ForgottenPassword>) -> laravel::Result<NoContent> {
    passwords
        .send_reset_link_with(&input.email, async |user, token| {
            let link = PasswordResetLink::new(&user, &input.email, &token)?;

            mail::to(&user).queue(link).await
        })
        .await?;

    Ok(NoContent)
}

/// Changes the password and signs the person out everywhere. Programs they connected go on working.
pub async fn update(passwords: Passwords<User>, Valid(input): Valid<NewPassword>) -> laravel::Result<NoContent> {
    if passwords.validate(&input.email, &input.token).await?.is_none() {
        invalid!(email => "Este link expirou ou já foi usado. Peça outro.");
    }

    let user = passwords.reset(&input.email, &input.token, &input.password).await?;
    ApiToken::log_out_everywhere(&user).await?;

    Ok(NoContent)
}
