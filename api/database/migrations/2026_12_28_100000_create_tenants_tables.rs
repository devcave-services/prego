use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("tenants", |table| {
            table.id();
            table.string("name");
            table.timestamps();
        })
        .await?;
    tx.schema()
        .create("memberships", |table| {
            table.id();
            table.foreign_id("tenant_id").constrained().cascade_on_delete();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.string("role").default("member");
            table.timestamps();

            table.unique(["user_id", "tenant_id"]);
            table.index("tenant_id");
        })
        .await?;
    tx.schema()
        .create("invitations", |table| {
            table.id();
            table.foreign_id("tenant_id").constrained().cascade_on_delete();
            table.string("email");
            table.string("role").default("member");
            table.timestamps();

            table.unique(["tenant_id", "email"]);
            table.index("email");
        })
        .await?;
    tx.schema()
        .alter("users", |table| {
            table.boolean("is_admin").default(false);
        })
        .await?;
    tx.schema()
        .alter("api_tokens", |table| {
            table.string("kind").default("connection");
            table.foreign_id("tenant_id").nullable().constrained().cascade_on_delete();
        })
        .await?;

    // Each user so far worked alone, so each one gets a tenant of their own...
    tx.query(
        "DO $$
        DECLARE
            person record;
            tenant bigint;
        BEGIN
            FOR person IN SELECT id, name FROM users ORDER BY id LOOP
                INSERT INTO tenants (name, created_at, updated_at) VALUES (person.name, now(), now()) RETURNING id INTO tenant;
                INSERT INTO memberships (tenant_id, user_id, role, created_at, updated_at) VALUES (tenant, person.id, 'owner', now(), now());
            END LOOP;
        END $$",
    )
    .statement()
    .await?;

    // Until now the name was the only thing that told the web app's own logins from the connections...
    tx.query("UPDATE api_tokens SET kind = 'web' WHERE name = 'web'")
        .statement()
        .await?;
    tx.query(
        "UPDATE api_tokens SET tenant_id = memberships.tenant_id
        FROM memberships WHERE memberships.user_id = api_tokens.user_id AND api_tokens.kind = 'connection'",
    )
    .statement()
    .await?;

    Ok(())
}
