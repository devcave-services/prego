use laravel::db::{self, AssertSqlSafe, Transaction};

/// Tables whose rows belong to every tenant when `tenant_id` is empty. A tenant's copy keeps the `key` of the original.
const CATALOG_TABLES: [&str; 3] = ["furniture_modules", "part_templates", "room_types"];

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("room_types", |table| {
            table.id();
            table.foreign_id("tenant_id").nullable().constrained().cascade_on_delete();
            table.string("key");
            table.string("name");
            table.string("icon").default("box");
            table.integer("position").default(0);
            table.timestamps();
        })
        .await?;
    tx.schema()
        .alter("furniture_modules", |table| {
            table.foreign_id("tenant_id").nullable().change();
            table.string("key").default(db::raw!("md5(random()::text)"));
            table.integer("position").default(0);
            table.jsonb("recipe").nullable();
            table.foreign_id("material_id").nullable().constrained().null_on_delete();
            table
                .foreign_id("back_material_id")
                .nullable()
                .references("materials")
                .null_on_delete();
        })
        .await?;
    tx.schema()
        .alter("part_templates", |table| {
            table.foreign_id("tenant_id").nullable().change();
            table.string("key").default(db::raw!("md5(random()::text)"));
            table.integer("position").default(0);
            table.string("category").default("structure");
            table.string("part_name").nullable();
            table.string("material_slot").default("main");
            table.jsonb("rooms").default("[]");
            table.jsonb("recipe").nullable();
        })
        .await?;
    for table in CATALOG_TABLES {
        for sql in [
            format!("CREATE UNIQUE INDEX {table}_shared_key_unique ON {table} (key) WHERE tenant_id IS NULL"),
            format!("CREATE UNIQUE INDEX {table}_tenant_key_unique ON {table} (tenant_id, key)"),
        ] {
            tx.query(AssertSqlSafe(sql)).statement().await?;
        }
    }

    tx.schema()
        .create("material_families", |table| {
            table.id();
            table.string("family").unique();
            table.string("label");
            table.double("density_kg_m3");
            table.double("elasticity_mpa");
            table.double("strength_mpa");
            table.double("creep");
            table.double("screw_holding");
            table.timestamps();
        })
        .await?;
    tx.schema()
        .create("hardware_specs", |table| {
            table.id();
            table.string("kind");
            table.string("use").default("general");
            table.double("diameter_mm").nullable();
            table.double("length_mm").nullable();
            table.double("shear_n").nullable();
            table.double("tension_n").nullable();
            table.double("force_n").nullable();
            table.double("capacity_kg").nullable();
            table.timestamps();

            table.index(["kind", "use"]);
        })
        .await
}
