use laravel::config::database::{ConnectionConfig, Database};
use laravel::config::{self, Env};

#[config::section]
fn database(env: &Env) -> Database {
    let mut database = Database::from_env(env);

    database
        .add_connection(
            "postgres",
            ConnectionConfig::new("postgres://designeron:designeron@127.0.0.1:5432/designeron"),
        )
        .apply_env(env);

    database
}
