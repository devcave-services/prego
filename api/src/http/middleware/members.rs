use laravel::axum::extract::FromRequestParts;
use laravel::axum::http::request::Parts;
use laravel::http::{Next, middleware};
use laravel::prelude::*;
use laravel::routing::{Bound, RouteModel};

use crate::models::{ApiToken, Member, TenantRecord, User};

/// Names the tenant a request is for; without it, the user's first tenant is.
pub const TENANT_HEADER: &str = "x-tenant";

/// Finds out for which of their tenants the signed-in user is acting, for handlers to take as [`Current<Member>`].
#[middleware]
pub async fn identify_member(
    Authenticated(user): Authenticated<User>,
    mut request: Request,
    next: Next,
) -> laravel::Result<Response> {
    let tenant_id = tenant_asked_for(&request)?;
    let Some(member) = Member::acting_for(&user, tenant_id).await? else {
        laravel::abort!(403, "Você não participa desta empresa.");
    };

    laravel::context::add("tenant", member.tenant.id);
    request.extensions_mut().insert(member);

    Ok(next.run(request).await)
}

/// A connection given to another program only ever works for the tenant it was made in.
fn tenant_asked_for(request: &Request) -> laravel::Result<Option<i64>> {
    if let Some(tenant_id) = request.extension::<ApiToken>().and_then(|token| token.tenant_id) {
        return Ok(Some(tenant_id));
    }

    match request.header(TENANT_HEADER).map(str::parse) {
        None => Ok(None),
        Some(Ok(id)) => Ok(Some(id)),
        Some(Err(_)) => laravel::abort!(400, "O cabeçalho X-Tenant deve ter o número da empresa."),
    }
}

/// Something [`identify_member`] found out about the request.
pub struct Current<T>(pub T);

impl Current<Member> {
    /// For validation rules, which only see the request.
    pub fn of(request: &Request) -> laravel::Result<&Member> {
        request.extension::<Member>().or_abort(403)
    }
}

impl<T, S> FromRequestParts<S> for Current<T>
where
    T: Clone + Send + Sync + 'static,
    S: Send + Sync,
{
    type Rejection = laravel::Error;

    async fn from_request_parts(parts: &mut Parts, _: &S) -> Result<Self, Self::Rejection> {
        let value = parts.extensions.get::<T>().cloned().or_abort(403)?;

        Ok(Self(value))
    }
}

/// The record the route names, if the tenant may see it: its own or, in the catalog, a shared one. Another tenant's is a
/// `404` before anything else is checked, so nobody learns it exists. Handlers take it instead of the plain model.
pub struct Visible<T>(pub T);

impl<T, S> FromRequestParts<S> for Visible<T>
where
    T: RouteModel + TenantRecord,
    S: Send + Sync,
{
    type Rejection = laravel::Error;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let Current(member) = Current::<Member>::from_request_parts(parts, state).await?;
        let Bound(record) = Bound::<T>::from_request_parts(parts, state).await?;
        if !member.sees(&record) {
            laravel::abort!(404);
        }

        Ok(Self(record))
    }
}
