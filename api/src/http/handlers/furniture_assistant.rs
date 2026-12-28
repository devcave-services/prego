use laravel::http::NoContent;
use laravel::http::sse::EventStream;
use laravel::prelude::*;
use serde_json::{Value, json};

use crate::http::middleware::Current;
use crate::models::{AssistantConversation, Furniture, FurnitureModule, Member, Setting};
use crate::services::assistant::{self, Assistant, FurnitureDraft, Turn};
use crate::services::carpentry::Supplies;

/// A chat message to the design assistant, with the draft the editor holds and the problems its analysis found.
#[laravel::input]
#[validate(authenticated)]
pub struct AssistantMessage {
    #[validate(required, max_length(4000))]
    pub message: String,
    #[validate(required)]
    pub furniture: Value,
    #[serde(default)]
    #[validate(max_items(60), each(max_length(400)))]
    pub issues: Vec<String>,
}

pub async fn show(
    Current(member): Current<Member>,
    furniture: Furniture,
    assistant: Inject<Assistant>,
) -> laravel::Result<Json<Value>> {
    member.ensure_owns(&furniture)?;

    let messages = AssistantConversation::find_for(&furniture)
        .await?
        .map(|conversation| assistant::transcript(&conversation))
        .unwrap_or_default();

    Ok(Json(json!({
        "configured": assistant.is_configured(),
        "model": assistant.model_name(),
        "messages": messages,
    })))
}

pub async fn store(
    Current(member): Current<Member>,
    furniture: Furniture,
    assistant: Inject<Assistant>,
    Valid(input): Valid<AssistantMessage>,
) -> laravel::Result<EventStream> {
    member.ensure_owns(&furniture)?;
    if !assistant.is_configured() {
        return Err(laravel::abort_with(
            503,
            "O assistente não está configurado: defina MISTRAL_API_KEY na API.",
        ));
    }

    let draft: FurnitureDraft = serde_json::from_value(input.furniture)
        .map_err(|error| laravel::abort_with(422, format!("O rascunho do móvel é inválido: {error}")))?;
    let turn = Turn {
        message: input.message,
        draft,
        editor_issues: input.issues,
        supplies: Supplies::of(&member.tenant).await?,
        modules: FurnitureModule::visible_to(&member.tenant).await?,
        currency: Setting::of(&member.tenant).await?.currency,
    };
    let conversation = AssistantConversation::of(&furniture).await?;

    Ok(EventStream::channel(async move |sender| {
        assistant.respond(conversation, turn, &sender).await
    }))
}

pub async fn destroy(Current(member): Current<Member>, furniture: Furniture) -> laravel::Result<NoContent> {
    member.ensure_owns(&furniture)?;

    if let Some(conversation) = AssistantConversation::find_for(&furniture).await? {
        conversation.delete().await?;
    }

    Ok(NoContent)
}
