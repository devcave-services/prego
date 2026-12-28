use laravel::http::{Created, NoContent};
use laravel::model::{create, update};
use laravel::prelude::*;

use super::ensure_shared;
use crate::http::handlers::room_types::RoomTypeInput;
use crate::models::{RoomType, new_key};

pub async fn index() -> laravel::Result<Json<Vec<RoomType>>> {
    Ok(Json(RoomType::shared().await?))
}

pub async fn store(Valid(input): Valid<RoomTypeInput>) -> laravel::Result<Created<RoomType>> {
    let room_type = create!(RoomType {
        key: new_key(),
        ..input
    })
    .await?;

    Ok(Created(room_type))
}

pub async fn update(mut room_type: RoomType, Valid(input): Valid<RoomTypeInput>) -> laravel::Result<Json<RoomType>> {
    ensure_shared(&room_type)?;

    update!(room_type { ..input }).await?;

    Ok(Json(room_type))
}

pub async fn destroy(room_type: RoomType) -> laravel::Result<NoContent> {
    ensure_shared(&room_type)?;
    room_type.ensure_unused().await?;

    room_type.delete().await?;

    Ok(NoContent)
}
