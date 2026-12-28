use laravel::console::{Console, command};

use crate::http::contract;

/// Write the types, rules and test data the front-end takes from the API, after changing any of them
#[command("front:contract")]
async fn front_contract(console: &mut Console) -> laravel::Result<()> {
    for file in contract::files()? {
        std::fs::write(file.path, &file.contents)?;
        console.success(format!("Wrote {}.", file.path));
    }

    Ok(())
}
