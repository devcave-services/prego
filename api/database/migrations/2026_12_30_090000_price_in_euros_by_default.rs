use laravel::db::Transaction;

/// New tenants price in euros. The others keep their currency: changing it wouldn't convert the prices they typed.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("settings", |table| {
            table.string("currency").length(3).default("EUR").change();
        })
        .await
}
