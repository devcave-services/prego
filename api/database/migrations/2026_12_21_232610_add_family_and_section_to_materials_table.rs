use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("materials", |table| {
            table.string("family").nullable();
            table.string("section").nullable();
            table.double("section_height_mm").nullable();
        })
        .await
}
