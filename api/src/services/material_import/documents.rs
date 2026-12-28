//! Text of PDF and Word files, through Mistral's OCR (which also reads scanned catalogues).

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use laravel::http::client::Client;
use laravel::prelude::*;
use serde::Deserialize;
use serde_json::json;

use crate::config::services::Mistral;
use crate::services::mistral;

#[derive(Clone)]
pub struct DocumentReader {
    http: Client,
    endpoint: String,
    api_key: Option<String>,
    model: String,
}

#[derive(Deserialize)]
struct OcrResponse {
    pages: Vec<OcrPage>,
}

#[derive(Deserialize)]
struct OcrPage {
    markdown: String,
}

impl DocumentReader {
    pub fn new(config: &Mistral) -> Self {
        Self {
            http: Client::new().timeout(120.seconds()),
            endpoint: format!("{}/ocr", config.base_url.trim_end_matches('/')),
            api_key: mistral::api_key(config),
            model: config.ocr_model.clone(),
        }
    }

    pub async fn read(&self, content_type: &str, bytes: &[u8]) -> Result<String, String> {
        let data = STANDARD.encode(bytes);
        let response = self
            .http
            .post(self.endpoint.as_str())
            .token(self.api_key.as_deref().unwrap_or_default())
            .json(json!({
                "model": self.model,
                "document": { "type": "document_url", "document_url": format!("data:{content_type};base64,{data}") },
            }))
            .ensure_successful()
            .await
            .map_err(|error| format!("a Mistral não conseguiu ler o documento ({error})"))?;
        let read: OcrResponse = response
            .json()
            .map_err(|_| "a Mistral respondeu num formato inesperado".to_owned())?;

        let pages: Vec<String> = read.pages.into_iter().map(|page| page.markdown).collect();

        Ok(pages.join("\n\n"))
    }
}
