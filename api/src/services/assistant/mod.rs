//! The furniture design assistant: a Strands agent that builds the editor's draft through tools, talking to Mistral.

mod draft;
mod inspection;
mod prompt;
mod tools;
mod transcript;

use std::sync::{Arc, Mutex};

use futures_util::StreamExt;
use laravel::config::Section;
use laravel::container::singleton;
use laravel::http::sse::{Event, Sender};
use laravel::model::update;
use laravel::prelude::*;
use serde_json::{Value, json};
use strands::conversation_manager::{SlidingWindowConversationManager, SlidingWindowConversationManagerConfig};
use strands::models::Model;
use strands::types::Message;
use strands::{Agent, AgentStreamEvent};

pub use self::draft::FurnitureDraft;
use self::draft::Workbench;
pub use self::inspection::{Finding, Severity};
use self::tools::DesignTools;
pub use self::transcript::ChatMessage;
use crate::config::services::Mistral;
use crate::models::{AssistantConversation, Entry, FurnitureModule};
use crate::services::carpentry::Supplies;
use crate::services::mistral;

/// Older messages drop out of the agent's context past this many; the saved chat keeps them all.
const CONTEXT_WINDOW_MESSAGES: usize = 80;

pub struct Assistant {
    model: Option<Arc<dyn Model>>,
    model_name: String,
    attempts: u32,
}

/// What one turn starts from: the user's message, the editor's draft and its analysis, and what there is to build with.
pub struct Turn {
    pub message: String,
    pub draft: FurnitureDraft,
    pub editor_issues: Vec<String>,
    pub supplies: Supplies,
    pub modules: Vec<Entry<FurnitureModule>>,
    /// ISO code of the user's currency, the one material prices are in.
    pub currency: String,
}

#[singleton]
async fn assistant(config: Section<Mistral>) -> laravel::Result<Assistant> {
    Assistant::mistral(&config)
}

impl Assistant {
    pub fn mistral(config: &Mistral) -> laravel::Result<Self> {
        Ok(Self {
            model: mistral::model(config)?,
            model_name: config.model.clone(),
            attempts: mistral::ATTEMPTS,
        })
    }

    /// An assistant on a scripted model, for tests.
    pub fn fake(model: Arc<dyn Model>) -> Self {
        Self {
            model: Some(model),
            model_name: "fake".to_owned(),
            attempts: 1,
        }
    }

    pub fn is_configured(&self) -> bool {
        self.model.is_some()
    }

    pub fn model_name(&self) -> &str {
        &self.model_name
    }

    /// Runs one turn, streaming `text`, `action`, `action_done`, `draft` and finally `done` or `error` events, and
    /// saves the conversation when the turn completes.
    pub async fn respond(
        &self,
        mut conversation: AssistantConversation,
        turn: Turn,
        sender: &Sender,
    ) -> laravel::Result<()> {
        let Some(model) = self.model.clone() else {
            return send_error(
                sender,
                "O assistente não está configurado: defina MISTRAL_API_KEY na API.",
            )
            .await;
        };

        let system_prompt = prompt::system_prompt(&turn.draft, &turn.editor_issues, &turn.currency, turn.supplies.gaps);
        let workbench = Arc::new(Mutex::new(Workbench::new(turn.draft, turn.supplies, turn.modules)));
        let tools = Arc::new(DesignTools::new(Arc::clone(&workbench)));
        let history: Vec<Message> =
            serde_json::from_value(Value::Array(conversation.messages.to_vec())).unwrap_or_default();
        let window = SlidingWindowConversationManager::new(SlidingWindowConversationManagerConfig {
            window_size: Some(CONTEXT_WINDOW_MESSAGES),
            ..Default::default()
        })
        .map_err(agent_error)?;

        let mut agent = Agent::builder()
            .model(model)
            .system_prompt(system_prompt)
            .messages(history)
            .tools(tools.tools())
            .conversation_manager(window)
            .retry_strategy(mistral::retry_strategy(self.attempts).map_err(agent_error)?)
            .printer(false)
            .build()
            .map_err(agent_error)?;

        let outcome = stream_turn(&mut agent, &turn.message, &workbench, sender).await?;
        if let Err(message) = outcome {
            let _ = agent.shutdown().await;
            return send_error(sender, &message).await;
        }

        let messages = serde_json::to_value(agent.messages())
            .ok()
            .and_then(|value| value.as_array().cloned())
            .unwrap_or_default();
        let _ = agent.shutdown().await;
        update!(conversation {
            messages: laravel::db::Json(messages)
        })
        .await?;

        sender.send(Event::new("done", Json(json!({ "ok": true })))).await
    }
}

/// Relays the agent's stream. The outer error is the client leaving; the inner one, the agent failing.
async fn stream_turn(
    agent: &mut Agent,
    message: &str,
    workbench: &Mutex<Workbench>,
    sender: &Sender,
) -> laravel::Result<Result<(), String>> {
    let mut sent_revision = 0;
    let mut stream = agent.stream(message);

    while let Some(event) = stream.next().await {
        let event = match event {
            Ok(event) => event,
            Err(error) => return Ok(Err(mistral::describe_failure(&error))),
        };

        match event {
            AgentStreamEvent::ModelStreamUpdate(update) => {
                if let Some(delta) = update.text_delta() {
                    sender.send(Event::new("text", Json(json!({ "delta": delta })))).await?;
                }
            }
            AgentStreamEvent::BeforeToolCall(call) => {
                let label = transcript::describe_action(&call.tool_use.name, &call.tool_use.input);
                let action = json!({ "id": call.tool_use.tool_use_id, "name": call.tool_use.name, "label": label });
                sender.send(Event::new("action", Json(action))).await?;
            }
            AgentStreamEvent::AfterToolCall(call) => {
                let ok = matches!(call.result.status, strands::types::ToolResultStatus::Success);
                let done = json!({ "id": call.tool_use.tool_use_id, "ok": ok });
                sender.send(Event::new("action_done", Json(done))).await?;

                let changed = {
                    let bench = workbench.lock().map_err(|_| laravel::abort(500))?;
                    (bench.revision() != sent_revision).then(|| (bench.revision(), json!(bench.draft())))
                };
                if let Some((revision, furniture)) = changed {
                    sent_revision = revision;
                    sender
                        .send(Event::new("draft", Json(json!({ "furniture": furniture }))))
                        .await?;
                }
            }
            _ => {}
        }
    }

    Ok(Ok(()))
}

async fn send_error(sender: &Sender, message: &str) -> laravel::Result<()> {
    sender
        .send(Event::new("error", Json(json!({ "message": message }))))
        .await
}

fn agent_error(error: strands::Error) -> laravel::Error {
    laravel::abort_with(500, format!("Assistente: {error}"))
}

/// The chat entries of a saved conversation.
pub fn transcript(conversation: &AssistantConversation) -> Vec<ChatMessage> {
    transcript::entries(&conversation.messages)
}
