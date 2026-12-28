use laravel::foundation::ApplicationBuilder;
use laravel::{Application, model};
use mcp::McpServiceProvider;

use crate::http::guards::ApiTokens;
use crate::models::User;
use crate::routes;

laravel::db::migrations!(fn migrations = "database/migrations");

const MCP_INSTRUCTIONS: &str = include_str!("mcp.md");

pub fn configure() -> ApplicationBuilder {
    Application::configure()
        .with_migrations(migrations())
        .with_schema(laravel::db::schema!("database/schema"))
        .with_providers(|providers| {
            providers.add(McpServiceProvider::<ApiTokens>::new("/api/mcp").instructions(MCP_INSTRUCTIONS));
        })
        .with_middleware(|middleware, _| {
            // The reverse proxies in front of the API are on Docker's private networks. Without them, every visitor
            // would have the proxy's address and share one login limit...
            middleware.trust_proxies(["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"]);
        })
        .with_auth(|auth, _| {
            auth.session::<model::Users<User>>();
        })
        .with_routing(|routing, _| {
            routing
                .web(routes::web::routes)
                .api(routes::api::routes)
                .channels(routes::channels::routes)
                .health("/up");
        })
}

pub fn create() -> Application {
    configure().create()
}
