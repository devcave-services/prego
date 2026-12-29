//! What every Strands agent here shares: the Mistral model, how its failed calls are retried and what the user is told.

use std::sync::Arc;
use std::time::Duration;

use laravel::http::sse::{Event, Sender};
use laravel::prelude::*;
use serde_json::{Value, json};
use strands::models::Model;
use strands::models::openai::{OpenAIApi, OpenAIClientConfig, OpenAIModel};
use strands::{
    DefaultModelRetryStrategy, DefaultModelRetryStrategyOptions, ExponentialBackoff, ExponentialBackoffOptions,
    RetryStrategy,
};

use crate::config::services::Mistral;

/// Someone is watching: a throttled or dropped call is tried this many times, seconds apart, not minutes.
pub const ATTEMPTS: u32 = 3;
const RETRY_BACKOFF: Duration = Duration::from_secs(2);
const RETRY_BACKOFF_MAX: Duration = Duration::from_secs(8);

/// The key, unless it's missing or blank.
pub fn api_key(config: &Mistral) -> Option<String> {
    config.api_key.clone().filter(|key| !key.trim().is_empty())
}

/// The configured model, or `None` without a key.
pub fn model(config: &Mistral) -> laravel::Result<Option<Arc<dyn Model>>> {
    let Some(api_key) = api_key(config) else {
        return Ok(None);
    };

    // Mistral's Chat Completions takes `max_tokens` and rejects OpenAI's `stream_options`...
    let mut params = json!({ "stream_options": null, "max_tokens": config.max_tokens });
    let effort = config.reasoning_effort.trim();
    if !effort.is_empty() {
        params["reasoning_effort"] = json!(effort);
    }
    let model = OpenAIModel::builder()
        .api(OpenAIApi::Chat)
        .model_id(config.model.clone())
        .api_key(api_key)
        .client_config(OpenAIClientConfig::builder().base_url(config.base_url.clone()).build())
        .params(params)
        .build()
        .map_err(|error| laravel::abort_with(500, format!("Mistral: {error}")))?;

    Ok(Some(Arc::new(model)))
}

pub fn retry_strategy(attempts: u32) -> strands::Result<Vec<RetryStrategy>> {
    let backoff = ExponentialBackoff::new(
        ExponentialBackoffOptions::builder()
            .base(RETRY_BACKOFF)
            .max(RETRY_BACKOFF_MAX)
            .build(),
    );
    let strategy = DefaultModelRetryStrategy::new(
        DefaultModelRetryStrategyOptions::builder()
            .max_attempts(attempts)
            .backoff(Arc::new(backoff))
            .build(),
    )?;

    Ok(vec![RetryStrategy::model(strategy)])
}

/// Tells the client that something happened.
pub async fn send(sender: &Sender, name: &str, data: Value) -> laravel::Result<()> {
    sender.send(Event::new(name, Json(data))).await
}

/// Tells the client, in words for the user, why there won't be an answer.
pub async fn send_error(sender: &Sender, message: &str) -> laravel::Result<()> {
    send(sender, "error", json!({ "message": message })).await
}

/// An agent that couldn't even be set up.
pub fn setup_error(error: strands::Error) -> laravel::Error {
    laravel::abort_with(500, format!("Assistente: {error}"))
}

/// What to say when a model call fails, in the user's words rather than the SDK's.
pub fn describe_failure(error: &strands::Error) -> String {
    match error {
        strands::Error::ModelThrottled(_) => {
            "A Mistral recusou por limite de uso da chave. Espere alguns segundos e tente de novo.".to_owned()
        }
        strands::Error::ModelNetwork(_) => {
            "Não foi possível falar com a Mistral. Verifique a conexão da API e tente de novo.".to_owned()
        }
        strands::Error::ContextWindowOverflow(_) => {
            "O conteúdo ficou longo demais para o modelo. Comece uma nova conversa ou envie menos de uma vez."
                .to_owned()
        }
        strands::Error::MaxTokens(_) => {
            "A resposta passou do limite de tokens, que inclui o raciocínio do modelo. Aumente MISTRAL_MAX_TOKENS \
             (ex.: 32768) ou use MISTRAL_REASONING_EFFORT=low no api/.env, ou peça uma parte por vez."
                .to_owned()
        }
        other => {
            let detail = other.to_string();
            if detail.contains("401") || detail.to_lowercase().contains("unauthorized") {
                "A Mistral recusou a chave: confira MISTRAL_API_KEY no api/.env.".to_owned()
            } else {
                format!("O assistente não conseguiu responder: {detail}")
            }
        }
    }
}
