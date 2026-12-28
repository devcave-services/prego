use laravel::http::Created;

use crate::http::middleware::Current;
use crate::models::Member;
use crate::seeders::{self, Workshop};

/// Adds the example workshop to the tenant's records, next to whatever it already has.
pub async fn store(Current(member): Current<Member>) -> laravel::Result<Created<Workshop>> {
    Ok(Created(seeders::workshop(&member.tenant).await?))
}
