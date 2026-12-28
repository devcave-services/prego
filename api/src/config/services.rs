use laravel::config::Section;

#[derive(Debug, Clone, Section)]
pub struct Sentry {
    #[env("SENTRY_DSN")]
    pub dsn: Option<String>,
}

/// The Mistral API, which the furniture design assistant talks to through its OpenAI-compatible Chat Completions
/// endpoint. Without a key the assistant answers that it isn't configured.
#[derive(Debug, Clone, Section)]
pub struct Mistral {
    #[env("MISTRAL_API_KEY")]
    pub api_key: Option<String>,
    #[env("MISTRAL_MODEL", default = "mistral-large-latest")]
    pub model: String,
    /// Reads the PDF and Word files materials are imported from.
    #[env("MISTRAL_OCR_MODEL", default = "mistral-ocr-latest")]
    pub ocr_model: String,
    #[env("MISTRAL_BASE_URL", default = "https://api.mistral.ai/v1")]
    pub base_url: String,
    /// Limit of one reply. Models that reason spend it thinking too, before they write anything.
    #[env("MISTRAL_MAX_TOKENS", default = 32768)]
    pub max_tokens: u32,
    /// `low`, `medium` or `high`; blank sends nothing, for models that don't reason.
    #[env("MISTRAL_REASONING_EFFORT", default = "low")]
    pub reasoning_effort: String,
}

/// Poly Haven, whose free models can be imported.
#[derive(Debug, Clone, Section)]
pub struct PolyHaven {
    #[env("POLYHAVEN_BASE_URL", default = "https://api.polyhaven.com")]
    pub base_url: String,
    /// Its API asks for a name of your own in every request.
    #[env("POLYHAVEN_USER_AGENT", default = "furniture-planner/1.0")]
    pub user_agent: String,
}
