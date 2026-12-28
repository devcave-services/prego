//! Turns a Laravel for Rust application's handlers into MCP tools.
//!
//! Mark a handler with [`#[mcp::tool]`](tool) and register the provider once:
//!
//! ```ignore
//! /// Creates a post.
//! #[mcp::tool(name = "create_post")]
//! pub async fn store(user: Authenticated<User>, Valid(input): Valid<PostInput>) -> laravel::Result<Created<Post>> { .. }
//!
//! // src/app.rs
//! .with_providers(|providers| {
//!     providers.add(McpServiceProvider::<ApiTokens>::new("/api/mcp"));
//! })
//! ```
//!
//! A tool call is sent through the application's router as a request to the handler's own route, so the route's
//! middleware, authentication, validation and policies apply to it as they do to any other client.

mod provider;
mod registry;
mod server;

pub use laravel_mcp_macros::tool;

pub use self::provider::McpServiceProvider;
pub use self::registry::{ToolDefinition, unrouted};

#[doc(hidden)]
pub mod __private {
    pub use inventory;

    pub use crate::registry::{route_param, schema_of};
}
