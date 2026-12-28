use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("materials", |table| {
            table.jsonb("texture").nullable();
        })
        .await
}
