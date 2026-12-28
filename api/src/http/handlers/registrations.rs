use laravel::auth::events::Registered;
use laravel::hash::Password;
use laravel::http::Created;
use laravel::model::create;
use laravel::prelude::*;

use crate::http::handlers::sessions::IssuedToken;
use crate::models::{Tenant, User};

#[laravel::input]
#[validate(anyone)]
pub struct Registration {
    #[validate(
        required.message("Informe seu nome."),
        max_length(255).message("O nome pode ter no máximo :max caracteres.")
    )]
    name: String,
    #[transform(lowercase)]
    #[validate(
        required.message("Informe seu e-mail."),
        email.message("Informe um e-mail válido."),
        max_length(255).message("O e-mail pode ter no máximo :max caracteres."),
        unique(User::email).message("Este e-mail já está cadastrado.")
    )]
    email: String,
    #[validate(
        required.message("Informe uma senha."),
        password.message("A senha precisa ter pelo menos 8 caracteres."),
        confirmed.message("A confirmação não confere com a senha.")
    )]
    password: Password,
    /// Name of the tenant opened for them; their own name without one.
    #[validate(max_length(120).message("O nome da empresa pode ter no máximo :max caracteres."))]
    tenant_name: Option<String>,
    #[validate(max_length(100))]
    device_name: Option<String>,
}

pub async fn store(Valid(registration): Valid<Registration>) -> laravel::Result<Created<IssuedToken>> {
    let user = create!(User {
        name: &registration.name,
        email: &registration.email,
        password: &registration.password,
    })
    .await?;

    let tenant_name = registration.tenant_name.as_deref().unwrap_or(&registration.name);
    Tenant::open(tenant_name, &user).await?;

    laravel::event::dispatch(Registered { user: user.clone() }).await?;

    Ok(Created(
        IssuedToken::log_in(user, registration.device_name.as_deref()).await?,
    ))
}
