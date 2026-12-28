use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("furniture", |table| {
            table.string("mounting").default("floor");
            table.string("load_profile").default("medium");
        })
        .await
}
