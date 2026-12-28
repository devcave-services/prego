use laravel::http::NoContent;
use laravel::model::update;
use laravel::prelude::*;
use schemars::JsonSchema;
use serde::Serialize;

use crate::http::middleware::Current;
use crate::models::{Member, MemberRole, Membership, User};

#[laravel::input]
#[validate(authenticated)]
pub struct MembershipInput {
    #[validate(required)]
    pub role: MemberRole,
}

/// A person of the tenant, as the others see them.
#[derive(Serialize, JsonSchema)]
pub struct Person {
    pub id: i64,
    pub user_id: u64,
    pub name: String,
    pub email: String,
    pub role: MemberRole,
}

impl Person {
    fn new(membership: &Membership, user: User) -> Self {
        Self {
            id: membership.id,
            user_id: user.id,
            name: user.name,
            email: user.email,
            role: membership.role,
        }
    }
}

pub async fn index(Current(member): Current<Member>) -> laravel::Result<Json<Vec<Person>>> {
    let memberships = Membership::query()
        .filter(Membership::owned_by(&member.tenant))
        .order_by(Membership::id)
        .get()
        .await?;
    let ids: Vec<u64> = memberships.iter().map(|membership| membership.user_id).collect();
    let users = User::query().filter(User::id.is_in(&ids)).get().await?;

    let people = memberships
        .iter()
        .filter_map(|membership| {
            let user = users.iter().find(|user| user.id == membership.user_id)?;

            Some(Person::new(membership, user.clone()))
        })
        .collect();

    Ok(Json(people))
}

pub async fn update(
    Current(member): Current<Member>,
    mut membership: Membership,
    Valid(input): Valid<MembershipInput>,
) -> laravel::Result<Json<Person>> {
    member.ensure_manages()?;
    member.ensure_owns(&membership)?;
    if input.role != MemberRole::Owner {
        ensure_someone_manages_without(&membership).await?;
    }

    update!(membership { role: input.role }).await?;

    let user = User::find_or_fail(membership.user_id).await?;

    Ok(Json(Person::new(&membership, user)))
}

/// Takes someone out of the tenant. Anyone may leave; only owners may remove others.
pub async fn destroy(Current(member): Current<Member>, membership: Membership) -> laravel::Result<NoContent> {
    member.ensure_owns(&membership)?;
    if membership.user_id != member.user.id {
        member.ensure_manages()?;
    }
    ensure_someone_manages_without(&membership).await?;

    membership.end().await?;

    Ok(NoContent)
}

async fn ensure_someone_manages_without(membership: &Membership) -> laravel::Result<()> {
    if membership.is_last_owner().await? {
        laravel::abort!(
            409,
            "A empresa precisa de pelo menos um responsável. Escolha outro antes."
        );
    }

    Ok(())
}
