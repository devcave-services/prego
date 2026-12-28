use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("materials", |table| {
            table.id();
            table.string("name");
            table.string("kind").index();
            table.string("unit");
            table.double("length_mm").nullable();
            table.double("width_mm").nullable();
            table.double("thickness_mm").nullable();
            table.decimal("unit_price", 12, 2).default(0);
            table.double("stock_quantity").default(0);
            table.string("color").default("#d6b48a");
            table.text("notes").nullable();
            table.timestamps();
        })
        .await
}
