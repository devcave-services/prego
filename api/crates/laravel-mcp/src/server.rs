//! The MCP server: `rmcp` speaks the protocol, and each tool call goes on to the application as a request.

use std::sync::{Arc, OnceLock};

use axum::body::Body;
use axum::extract::OriginalUri;
use http::{HeaderValue, Method, StatusCode, header, request};
use http_body_util::BodyExt;
use laravel::http::{Next, Request, Response};
use rmcp::model::{
    CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, Implementation, ListToolsResult,
    PaginatedRequestParams, ServerCapabilities, ServerConfig,
};
use rmcp::service::RequestContext;
use rmcp::transport::streamable_http_server::session::never::NeverSessionManager;
use rmcp::transport::streamable_http_server::{StreamableHttpServerConfig, StreamableHttpService};
use rmcp::{ErrorData, RoleServer, ServerHandler};
use serde_json::{Map, Value, json};
use tokio::sync::{mpsc, oneshot};

use crate::registry::{Registry, ToolRequest};

pub(crate) struct ServerOptions {
    pub(crate) name: String,
    pub(crate) url: String,
    pub(crate) instructions: Option<&'static str>,
}

pub(crate) struct Server {
    options: Arc<ServerOptions>,
    registry: Arc<OnceLock<Registry>>,
}

impl Server {
    pub(crate) fn new(options: ServerOptions, registry: Arc<OnceLock<Registry>>) -> Self {
        Self {
            options: Arc::new(options),
            registry,
        }
    }

    /// `rmcp` may run the tool outside the request's task, where Laravel's context is missing, so the tool sends its
    /// call back here to be run.
    pub(crate) async fn handle(&self, request: Request, next: Next) -> laravel::Result<Response> {
        let (parts, body) = request.into_http().into_parts();
        let (calls, mut inbox) = mpsc::channel::<ToolCall>(1);

        let session = Session {
            options: Arc::clone(&self.options),
            registry: Arc::clone(&self.registry),
            calls,
        };
        let service = StreamableHttpService::new(
            move || Ok(session.clone()),
            Arc::new(NeverSessionManager::default()),
            self.config(),
        );

        let serve = service.handle(http::Request::from_parts(parts.clone(), body));
        tokio::pin!(serve);

        let response = tokio::select! {
            response = &mut serve => response,
            Some(call) = inbox.recv() => {
                let result = self.run(call.name, call.arguments, parts, next).await;
                let _ = call.reply.send(result);
                serve.await
            }
        };

        Ok(Response::from_http(response.map(Body::new)))
    }

    fn config(&self) -> StreamableHttpServerConfig {
        let hosts = ["localhost", "127.0.0.1", "::1"].map(str::to_owned);
        let app_host = self
            .options
            .url
            .parse::<http::Uri>()
            .ok()
            .and_then(|url| url.host().map(str::to_owned));

        StreamableHttpServerConfig::default()
            .with_legacy_session_mode(false)
            .with_json_response(true)
            .with_allowed_hosts(hosts.into_iter().chain(app_host))
    }

    async fn run(
        &self,
        name: String,
        arguments: Map<String, Value>,
        parts: request::Parts,
        next: Next,
    ) -> CallToolResult {
        let Some(tool) = self.registry.get().and_then(|registry| registry.find(&name)) else {
            return failure(json!({ "message": format!("Unknown tool `{name}`.") }));
        };

        let request = match tool.request(arguments) {
            Ok(request) => request,
            Err(message) => return failure(json!({ "message": message })),
        };

        match to_http(request, parts) {
            Ok(request) => to_result(next.run(Request::from_http(request)).await).await,
            Err(error) => failure(json!({ "message": error.to_string() })),
        }
    }
}

/// The tool's request, from the same client with the same credentials as the MCP request.
fn to_http(tool: ToolRequest, mut parts: request::Parts) -> Result<http::Request<Body>, http::Error> {
    let url: http::Uri = tool.url.parse()?;
    parts.uri = url
        .path_and_query()
        .map_or_else(|| Ok(http::Uri::default()), |path| path.as_str().parse())?;
    // Laravel reads the path and query from the URI the client sent, when Axum kept it...
    parts.extensions.insert(OriginalUri(parts.uri.clone()));
    parts.method = Method::from_bytes(tool.method.as_bytes())?;

    let body = tool.body.map(|body| body.to_string()).unwrap_or_default();
    parts.headers.remove(header::TRANSFER_ENCODING);
    parts
        .headers
        .insert(header::ACCEPT, HeaderValue::from_static("application/json"));
    parts
        .headers
        .insert(header::CONTENT_LENGTH, HeaderValue::from(body.len()));

    Ok(http::Request::from_parts(parts, Body::from(body)))
}

async fn to_result(response: Response) -> CallToolResult {
    let (parts, body) = response.into_http().into_parts();
    let body = match body.collect().await {
        Ok(body) => body.to_bytes(),
        Err(error) => return failure(json!({ "message": error.to_string() })),
    };
    let json = serde_json::from_slice::<Value>(&body).ok();

    if !parts.status.is_success() {
        return failure(problem(parts.status, json));
    }

    match json {
        Some(value) => CallToolResult::structured(value),
        None if body.is_empty() => CallToolResult::success(vec![ContentBlock::text("Done.")]),
        None => CallToolResult::success(vec![ContentBlock::text(String::from_utf8_lossy(&body))]),
    }
}

/// The status, message and validation errors, without the stack trace that debug mode adds.
fn problem(status: StatusCode, body: Option<Value>) -> Value {
    let field = |name: &str| body.as_ref().and_then(|body| body.get(name)).cloned();
    let message = field("message").unwrap_or_else(|| json!(status.canonical_reason().unwrap_or("Request failed")));
    let mut problem = json!({ "status": status.as_u16(), "message": message });

    if let Some(errors) = field("errors") {
        problem["errors"] = errors;
    }

    problem
}

/// Reported as a tool result rather than a protocol error, so the model reads it and can correct its call.
fn failure(problem: Value) -> CallToolResult {
    CallToolResult::structured_error(problem)
}

struct ToolCall {
    name: String,
    arguments: Map<String, Value>,
    reply: oneshot::Sender<CallToolResult>,
}

#[derive(Clone)]
struct Session {
    options: Arc<ServerOptions>,
    registry: Arc<OnceLock<Registry>>,
    calls: mpsc::Sender<ToolCall>,
}

impl ServerHandler for Session {
    fn get_info(&self) -> ServerConfig {
        let mut config = ServerConfig::new(ServerCapabilities::builder().enable_tools().build());
        config.server_info = Implementation::new(self.options.name.clone(), env!("CARGO_PKG_VERSION"));
        config.instructions = self.options.instructions.map(str::to_owned);

        config
    }

    async fn list_tools(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, ErrorData> {
        let tools = self.registry.get().into_iter().flat_map(Registry::tools).cloned();

        Ok(ListToolsResult::with_all_items(tools.collect()))
    }

    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        _context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, ErrorData> {
        let (reply, result) = oneshot::channel();
        let call = ToolCall {
            name: request.name.into_owned(),
            arguments: request.arguments.unwrap_or_default(),
            reply,
        };
        let gone = || ErrorData::internal_error("the request ended before the tool ran", None);

        self.calls.send(call).await.map_err(|_| gone())?;

        result.await.map(Into::into).map_err(|_| gone())
    }
}
