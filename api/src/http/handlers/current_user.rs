use laravel::prelude::*;
use schemars::JsonSchema;
use serde::Serialize;

use crate::models::{Invitation, Member, MemberRole, Tenant, User};

/// Who is signed in, the tenants they may act for and the ones that asked them to join.
#[derive(Serialize, JsonSchema)]
pub struct Account {
    pub user: User,
    pub tenants: Vec<TenantOption>,
    pub invitations: Vec<ReceivedInvitation>,
}

#[derive(Serialize, JsonSchema)]
pub struct TenantOption {
    pub id: i64,
    pub name: String,
    pub role: MemberRole,
}

#[derive(Serialize, JsonSchema)]
pub struct ReceivedInvitation {
    pub id: i64,
    pub tenant: String,
    pub role: MemberRole,
}

impl Account {
    pub async fn of(user: User) -> laravel::Result<Self> {
        let tenants = Member::all_of(&user)
            .await?
            .into_iter()
            .map(TenantOption::from)
            .collect();
        let invitations = Invitation::waiting_for(&user).await?;
        let ids: Vec<i64> = invitations.iter().map(|invitation| invitation.tenant_id).collect();
        let inviting = Tenant::query().filter(Tenant::id.is_in(&ids)).get().await?;

        Ok(Self {
            user,
            tenants,
            invitations: invitations
                .into_iter()
                .filter_map(|invitation| {
                    let tenant = inviting.iter().find(|tenant| tenant.id == invitation.tenant_id)?;

                    Some(ReceivedInvitation {
                        id: invitation.id,
                        tenant: tenant.name.clone(),
                        role: invitation.role,
                    })
                })
                .collect(),
        })
    }
}

impl From<Member> for TenantOption {
    fn from(member: Member) -> Self {
        Self {
            id: member.tenant.id,
            name: member.tenant.name,
            role: member.role,
        }
    }
}

pub async fn show(Authenticated(user): Authenticated<User>) -> laravel::Result<Json<Account>> {
    Ok(Json(Account::of(user).await?))
}
