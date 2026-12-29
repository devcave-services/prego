use laravel::http::Created;
use laravel::model::{create, update};
use laravel::prelude::*;
use schemars::JsonSchema;

use crate::http::handlers::Restored;
use crate::http::middleware::{Current, Visible};
use crate::models::{Entry, Member, RoomType, new_key};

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
    Visible(room_type): Visible<RoomType>,
    Valid(input): Valid<RoomTypeInput>,
) -> laravel::Result<Json<Entry<RoomType>>> {
    let mut room_type = room_type.version_of(&member.tenant).await?;
    update!(room_type { ..input }).await?;

    Ok(Json(room_type.into_entry().await?))
}

/// Deleting the tenant's version of a shared room type brings the shared one back.
pub async fn destroy(Visible(room_type): Visible<RoomType>) -> laravel::Result<Json<Restored<Entry<RoomType>>>> {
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
