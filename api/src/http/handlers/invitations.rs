use laravel::http::{Created, NoContent};
use laravel::model::create;
use laravel::prelude::*;
use laravel::validation::invalid;
use schemars::JsonSchema;

use crate::http::middleware::Current;
use crate::models::{Invitation, Member, MemberRole, Membership, User};

#[laravel::input]
#[derive(JsonSchema)]
#[validate(authenticated)]
pub struct InvitationInput {
    #[transform(lowercase)]
    #[validate(
        required.message("Informe o e-mail da pessoa."),
        email.message("Informe um e-mail válido."),
        max_length(255).message("O e-mail pode ter no máximo :max caracteres.")
    )]
    pub email: String,
    #[serde(default)]
    pub role: MemberRole,
}

pub async fn index(Current(member): Current<Member>) -> laravel::Result<Json<Vec<Invitation>>> {
    member.ensure_manages()?;

    let invitations = Invitation::query()
        .filter(Invitation::owned_by(&member.tenant))
        .order_by(Invitation::id)
        .get()
        .await?;

    Ok(Json(invitations))
}

/// Invites an address. The answer is the same whether or not it has an account, so nobody can use it to find out.
pub async fn store(
    Current(member): Current<Member>,
    Valid(input): Valid<InvitationInput>,
) -> laravel::Result<Created<Invitation>> {
    member.ensure_manages()?;
    if is_already_in(&member, &input.email).await? {
        invalid!(email => "Esta pessoa já participa da empresa.");
    }

    let sent = Invitation::owned_by(&member.tenant) & Invitation::email.eq(input.email.as_str());
    if Invitation::first_where(sent).await?.is_some() {
        invalid!(email => "Esta pessoa já foi convidada.");
    }

    let invitation = create!(Invitation {
        tenant_id: member.tenant.id,
        email: input.email,
        role: input.role,
    })
    .await?;

    Ok(Created(invitation))
}

pub async fn destroy(Current(member): Current<Member>, invitation: Invitation) -> laravel::Result<NoContent> {
    member.ensure_owns(&invitation)?;
    member.ensure_manages()?;

    invitation.delete().await?;

    Ok(NoContent)
}

async fn is_already_in(member: &Member, email: &str) -> laravel::Result<bool> {
    let Some(user) = User::first_where(User::email.eq(email)).await? else {
        return Ok(false);
    };

    Ok(Membership::between(&user, member.tenant.id).await?.is_some())
}
