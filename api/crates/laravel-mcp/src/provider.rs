use std::marker::PhantomData;
use std::sync::{Arc, OnceLock};

use laravel::auth::RequestGuard;
use laravel::container::{Container, Registrar, resolve};
use laravel::foundation::ServiceProvider;
use laravel::http::{Middleware, Next, Request, Response};

use crate::registry::Registry;
use crate::server::{Server, ServerOptions};

/// Serves the application's `#[mcp::tool]` handlers at a path, to clients that the guard `G` recognizes.
pub struct McpServiceProvider<G> {
    path: &'static str,
    instructions: Option<&'static str>,
    registry: Arc<OnceLock<Registry>>,
    guard: PhantomData<fn() -> G>,
}

impl<G: RequestGuard> McpServiceProvider<G> {
    pub fn new(path: &'static str) -> Self {
        Self {
            path,
            instructions: None,
            registry: Arc::default(),
            guard: PhantomData,
        }
    }

    /// What clients tell the model about the application as a whole, beyond each tool's description.
    pub const fn instructions(mut self, instructions: &'static str) -> Self {
        self.instructions = Some(instructions);
        self
    }
}

impl<G: RequestGuard> ServiceProvider for McpServiceProvider<G> {
    fn register(&self, app: &mut Registrar) {
        let options = ServerOptions {
            name: app.config().app.name.clone(),
            url: app.config().app.url.clone(),
            instructions: self.instructions,
        };

        app.middleware().append(ServeMcp::<G> {
            path: self.path,
            server: Server::new(options, Arc::clone(&self.registry)),
            guard: PhantomData,
        });
    }

    async fn boot(&self, _app: &Container) -> laravel::Result<()> {
        let registry = Registry::collect().map_err(std::io::Error::other)?;
        let _ = self.registry.set(registry);

        Ok(())
    }
}

/// Answers MCP requests before routing, so a tool call can go on to the route of the tool's handler as `next`.
struct ServeMcp<G> {
    path: &'static str,
    server: Server,
    guard: PhantomData<fn() -> G>,
}

impl<G: RequestGuard> Middleware for ServeMcp<G> {
    async fn handle(&self, mut request: Request, next: Next) -> laravel::Result<Response> {
        if request.path() != self.path {
            return Ok(next.run(request).await);
        }

        if resolve::<G>().await?.user(&mut request).await?.is_none() {
            return Err(laravel::abort(401));
        }

        self.server.handle(request, next).await
    }
}
