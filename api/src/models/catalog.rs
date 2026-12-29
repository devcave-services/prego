use std::collections::HashSet;

use laravel::prelude::*;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::models::TenantRecord;

/// Whose version of a catalog record someone is looking at.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Origin {
    /// Everybody's, kept by the administrators.
    Shared,
    /// The tenant's version of a shared one, which it hides.
    Customized,
    /// Made by the tenant.
    Own,
}

/// A record every tenant sees until it makes its own version. The `key` says which shared record a version is of.
pub trait CatalogRecord: TenantRecord {
    fn key(&self) -> &str;
}

/// A catalog record along with whose version it is.
#[derive(Clone, Debug, Serialize, JsonSchema)]
#[schemars(rename = "{T}Entry")]
pub struct Entry<T> {
    #[serde(flatten)]
    pub record: T,
    pub origin: Origin,
}

impl<T: CatalogRecord> Entry<T> {
    /// What a tenant sees, out of the shared records and its own: its version instead of the shared one it hides.
    pub fn visible(records: Vec<T>) -> Vec<Self> {
        let keys_of = |shared: bool| -> HashSet<String> {
            records
                .iter()
                .filter(|record| record.tenant_id().is_none() == shared)
                .map(|record| record.key().to_owned())
                .collect()
        };
        let (shared, own) = (keys_of(true), keys_of(false));

        records
            .into_iter()
            .filter(|record| record.tenant_id().is_some() || !own.contains(record.key()))
            .map(|record| Self {
                origin: Origin::of(&record, shared.contains(record.key())),
                record,
            })
            .collect()
    }
}

impl Origin {
    fn of(record: &impl CatalogRecord, has_shared: bool) -> Self {
        match (record.tenant_id(), has_shared) {
            (None, _) => Self::Shared,
            (Some(_), true) => Self::Customized,
            (Some(_), false) => Self::Own,
        }
    }
}

/// Makes a model part of the shared catalog: its rows without a tenant are everybody's.
macro_rules! shared_catalog {
    ($($model:ident),+ $(,)?) => {
        $(
            impl $crate::models::TenantRecord for $model {
                fn tenant_id(&self) -> Option<i64> {
                    self.tenant_id
                }
            }

            impl $crate::models::CatalogRecord for $model {
                fn key(&self) -> &str {
                    &self.key
                }
            }

            impl $model {
                pub fn owned_by(tenant: &$crate::models::Tenant) -> laravel::db::Condition {
                    $model::tenant_id.eq(tenant.id)
                }

                pub fn is_shared() -> laravel::db::Condition {
                    $model::tenant_id.is_null()
                }

                /// The records the tenant sees, in the order of the catalog, its own last.
                pub async fn visible_to(
                    tenant: &$crate::models::Tenant,
                ) -> laravel::Result<Vec<$crate::models::Entry<Self>>> {
                    let records = Self::query()
                        .filter(Self::owned_by(tenant) | Self::is_shared())
                        .order_by($model::position)
                        .order_by($model::name)
                        .order_by($model::id)
                        .get()
                        .await?;

                    Ok($crate::models::Entry::visible(records))
                }

                /// The shared records alone, for the administrators.
                pub async fn shared() -> laravel::Result<Vec<Self>> {
                    Self::query()
                        .filter(Self::is_shared())
                        .order_by($model::position)
                        .order_by($model::name)
                        .order_by($model::id)
                        .get()
                        .await
                }

                /// The record with whose version it is.
                pub async fn into_entry(self) -> laravel::Result<$crate::models::Entry<Self>> {
                    let origin = match self.tenant_id {
                        None => $crate::models::Origin::Shared,
                        Some(_) if self.original().await?.is_some() => $crate::models::Origin::Customized,
                        Some(_) => $crate::models::Origin::Own,
                    };

                    Ok($crate::models::Entry { record: self, origin })
                }

                /// The shared record this one is a version of.
                pub async fn original(&self) -> laravel::Result<Option<Self>> {
                    Self::first_where(Self::is_shared() & $model::key.eq(self.key.as_str())).await
                }

                /// The record to change on behalf of a tenant: this one when it's theirs, or else their version of it,
                /// which starts as a copy.
                pub async fn version_of(self, tenant: &$crate::models::Tenant) -> laravel::Result<Self> {
                    if self.tenant_id.is_some() {
                        return Ok(self);
                    }

                    let version = Self::owned_by(tenant) & $model::key.eq(self.key.as_str());
                    if let Some(version) = Self::first_where(version).await? {
                        return Ok(version);
                    }

                    laravel::model::create!($model {
                        tenant_id: tenant.id,
                        ..self.replicate()
                    })
                    .await
                }

                /// Deletes the tenant's version and gives back the shared record it was hiding.
                pub async fn discard(self) -> laravel::Result<Option<$crate::models::Entry<Self>>> {
                    let original = self.original().await?;
                    self.delete().await?;

                    Ok(original.map(|record| $crate::models::Entry {
                        record,
                        origin: $crate::models::Origin::Shared,
                    }))
                }
            }
        )+
    };
}

pub(crate) use shared_catalog;

/// A key for something that isn't a version of a shared record.
pub fn new_key() -> String {
    laravel::str::random(32).to_lowercase()
}
