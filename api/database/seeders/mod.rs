mod workshop;

use laravel::db::seeder;
use laravel::model::create;

use crate::models::{Tenant, User};

pub use workshop::{Workshop, workshop};

#[seeder(default, without_events)]
pub async fn database() -> laravel::Result<()> {
    let demo = create!(User::factory() {
        name: "Marceneiro Demo",
        email: "demo@martellus.test",
    })
    .await?;

    let owner = Tenant::open("Marcenaria Demo", &demo).await?;
    workshop(&owner.tenant).await?;

    Ok(())
}
