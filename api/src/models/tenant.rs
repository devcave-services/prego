use laravel::db;
use laravel::model::{create, model};
use laravel::prelude::*;
use laravel::time::Timestamp;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::models::{ApiToken, Furniture, House, Material, User};

/// A company whose people share materials, furniture, houses and settings.
#[model]
#[derive(JsonSchema)]
pub struct Tenant {
    pub id: i64,
    pub name: String,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}

impl Tenant {
    /// Opens a tenant with the user as its owner.
    pub async fn open(name: &str, owner: &User) -> laravel::Result<Member> {
        db::transaction(async |_| {
            let tenant = create!(Tenant { name }).await?;
            let role = MemberRole::Owner;

            create!(Membership {
                tenant_id: tenant.id,
                user_id: owner.id,
                role,
            })
            .await?;

            Ok(Member {
                user: owner.clone(),
                tenant,
                role,
            })
        })
        .await
    }

    /// Whether there is anything people made in it.
    pub async fn has_records(&self) -> laravel::Result<bool> {
        let furniture = Furniture::query().filter(Furniture::owned_by(self)).count().await?;
        let houses = House::query().filter(House::owned_by(self)).count().await?;
        let materials = Material::query().filter(Material::owned_by(self)).count().await?;

        Ok(furniture + houses + materials > 0)
    }
}

/// What a person may do in a tenant: owners also manage its people and its name.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MemberRole {
    Owner,
    #[default]
    Member,
}

/// A person's place in a tenant. One person may be in several.
#[model]
#[derive(JsonSchema)]
pub struct Membership {
    pub id: i64,
    pub tenant_id: i64,
    pub user_id: u64,
    #[default]
    pub role: MemberRole,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}

impl Membership {
    pub async fn between(user: &User, tenant_id: i64) -> laravel::Result<Option<Self>> {
        Self::first_where(Self::user_id.eq(user.id) & Self::tenant_id.eq(tenant_id)).await
    }

    /// Someone has to be left to manage the tenant.
    pub async fn is_last_owner(&self) -> laravel::Result<bool> {
        if self.role != MemberRole::Owner {
            return Ok(false);
        }

        let others = Self::query()
            .filter(Self::tenant_id.eq(self.tenant_id))
            .filter(Self::role.eq(MemberRole::Owner))
            .filter(Self::id.ne(self.id))
            .count()
            .await?;

        Ok(others == 0)
    }

    /// Takes the person out of the tenant, along with the programs they connected to it.
    pub async fn end(self) -> laravel::Result<()> {
        db::transaction(async |_| {
            ApiToken::query()
                .filter(ApiToken::user_id.eq(self.user_id))
                .filter(ApiToken::tenant_id.eq(self.tenant_id))
                .delete()
                .await?;
            self.delete().await?;

            Ok(())
        })
        .await
    }
}

/// A user acting for one of their tenants: who a request comes from.
#[derive(Clone, Debug)]
pub struct Member {
    pub user: User,
    pub tenant: Tenant,
    pub role: MemberRole,
}

impl Member {
    pub fn is_owner(&self) -> bool {
        self.role == MemberRole::Owner
    }

    /// Every tenant the user is in, the oldest membership first.
    pub async fn all_of(user: &User) -> laravel::Result<Vec<Self>> {
        let memberships = Membership::query()
            .filter(Membership::user_id.eq(user.id))
            .order_by(Membership::id)
            .get()
            .await?;
        let ids: Vec<i64> = memberships.iter().map(|membership| membership.tenant_id).collect();
        let tenants = Tenant::query().filter(Tenant::id.is_in(&ids)).get().await?;

        Ok(memberships
            .into_iter()
            .filter_map(|membership| {
                let tenant = tenants.iter().find(|tenant| tenant.id == membership.tenant_id)?;

                Some(Self {
                    user: user.clone(),
                    tenant: tenant.clone(),
                    role: membership.role,
                })
            })
            .collect())
    }

    /// The user in the tenant they asked for or, without one, in their first.
    pub async fn acting_for(user: &User, tenant_id: Option<i64>) -> laravel::Result<Option<Self>> {
        let members = Self::all_of(user).await?;

        Ok(members
            .into_iter()
            .find(|member| tenant_id.is_none_or(|id| member.tenant.id == id)))
    }

    /// Fails with a `404` for another tenant's record, so nobody learns it exists.
    pub fn ensure_owns(&self, record: &impl TenantRecord) -> laravel::Result<()> {
        self.access_to(record.tenant_id() == Some(self.tenant.id))
    }

    /// The same, but shared records are for everyone to see.
    pub fn ensure_sees(&self, record: &impl TenantRecord) -> laravel::Result<()> {
        self.access_to(record.tenant_id().is_none_or(|id| id == self.tenant.id))
    }

    fn access_to(&self, allowed: bool) -> laravel::Result<()> {
        if !allowed {
            laravel::abort!(404);
        }

        Ok(())
    }

    /// Fails for people who don't manage the tenant.
    pub fn ensure_manages(&self) -> laravel::Result<()> {
        if !self.is_owner() {
            laravel::abort!(403, "Só os responsáveis pela empresa podem fazer isso.");
        }

        Ok(())
    }
}

/// A record that belongs to a tenant, or to nobody when it's shared by all of them.
pub trait TenantRecord {
    fn tenant_id(&self) -> Option<i64>;
}

/// Declares that a model's records always belong to one tenant.
macro_rules! tenant_owned {
    ($($model:ident),+ $(,)?) => {
        $(
            impl $crate::models::TenantRecord for $model {
                fn tenant_id(&self) -> Option<i64> {
                    Some(self.tenant_id)
                }
            }

            impl $model {
                pub fn owned_by(tenant: &$crate::models::Tenant) -> laravel::db::Condition {
                    $model::tenant_id.eq(tenant.id)
                }
            }
        )+
    };
}

pub(crate) use tenant_owned;

tenant_owned!(Membership, Invitation);

/// Asks a person, by e-mail, to join a tenant. It waits until someone signed in with that address answers.
#[model]
#[derive(JsonSchema)]
pub struct Invitation {
    pub id: i64,
    pub tenant_id: i64,
    pub email: String,
    #[default]
    pub role: MemberRole,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}

impl Invitation {
    pub async fn waiting_for(user: &User) -> laravel::Result<Vec<Self>> {
        Self::query()
            .filter(Self::email.eq(user.email.as_str()))
            .order_by(Self::id)
            .get()
            .await
    }

    /// Fails with a `404` unless it was sent to the user.
    pub fn ensure_sent_to(&self, user: &User) -> laravel::Result<()> {
        if self.email != user.email {
            laravel::abort!(404);
        }

        Ok(())
    }

    /// Puts the user in the tenant and removes the invitation.
    pub async fn accept(self, user: &User) -> laravel::Result<()> {
        db::transaction(async |_| {
            if Membership::between(user, self.tenant_id).await?.is_none() {
                create!(Membership {
                    tenant_id: self.tenant_id,
                    user_id: user.id,
                    role: self.role,
                })
                .await?;
            }

            self.delete().await?;

            Ok(())
        })
        .await
    }
}
