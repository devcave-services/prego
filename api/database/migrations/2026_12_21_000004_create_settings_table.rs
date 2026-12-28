use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("settings", |table| {
            table.id();
            table.string("currency").length(3).default("BRL");
            table.string("oversize_policy").default("alert");
            table.double("waste_percentage").default(10);
            table.double("saw_kerf_mm").default(3);
            table.timestamps();
        })
        .await
}
