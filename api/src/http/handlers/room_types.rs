use laravel::http::Created;
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::validation::{Rule, Rules};
use schemars::JsonSchema;

use crate::http::handlers::Restored;
use crate::http::middleware::Current;
use crate::models::{Entry, Member, RoomType, Tenant, new_key};

#[laravel::input(fills = RoomType)]
#[derive(JsonSchema)]
#[validate(authenticated)]
pub struct RoomTypeInput {
    #[validate(required, max_length(60))]
    pub name: String,
    #[validate(required, max_length(40))]
    pub icon: String,
    #[serde(default)]
    pub position: i32,
}

pub async fn index(Current(member): Current<Member>) -> laravel::Result<Json<Vec<Entry<RoomType>>>> {
    Ok(Json(RoomType::visible_to(&member.tenant).await?))
}

pub async fn store(
    Current(member): Current<Member>,
    Valid(input): Valid<RoomTypeInput>,
) -> laravel::Result<Created<Entry<RoomType>>> {
    let room_type = create!(RoomType {
        tenant_id: member.tenant.id,
        key: new_key(),
        ..input
    })
    .await?;

    Ok(Created(room_type.into_entry().await?))
}

/// Changing a shared room type makes the tenant's own version of it, which takes its place.
pub async fn update(
    Current(member): Current<Member>,
    room_type: RoomType,
    Valid(input): Valid<RoomTypeInput>,
) -> laravel::Result<Json<Entry<RoomType>>> {
    member.ensure_sees(&room_type)?;

    let key = room_type.key.clone();
    let room_type = match room_type.version_of(&member.tenant).await? {
        Some(mut version) => {
            update!(version { ..input }).await?;
            version
        }
        None => {
            create!(RoomType {
                tenant_id: member.tenant.id,
                key,
                ..input
            })
            .await?
        }
    };

    Ok(Json(room_type.into_entry().await?))
}

/// Deleting the tenant's version of a shared room type brings the shared one back.
pub async fn destroy(
    Current(member): Current<Member>,
    room_type: RoomType,
) -> laravel::Result<Json<Restored<Entry<RoomType>>>> {
    member.ensure_sees(&room_type)?;
    if room_type.tenant_id.is_none() {
        laravel::abort!(409, "Os tipos de cômodo que vêm prontos não podem ser excluídos.");
    }
    if room_type.original().await?.is_none() {
        room_type.ensure_unused().await?;
    }

    Ok(Json(Restored {
        restored: room_type.discard().await?,
    }))
}

/// Limits so many `rooms` to the types a tenant sees or, without one, to the shared ones.
pub(super) fn only_known_rooms(rules: Rules, tenant: Option<&Tenant>, rooms: usize) -> Rules {
    (0..rooms).fold(rules, |rules, index| {
        let known = match tenant {
            Some(tenant) => RoomType::owned_by(tenant) | RoomType::is_shared(),
            None => RoomType::is_shared(),
        };

        rules.field(format!("rooms.{index}"), [Rule::exists(RoomType::key).filter(known)])
    })
}
