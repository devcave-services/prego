//! Tries recipes out before they're saved.

use laravel::validation::InvalidInput;

use crate::models::Tenant;
use crate::services::carpentry::{CarpentryError, Order, Recipe, Supplies};

/// About the space inside a lower cabinet, where most pieces go.
const USUAL_SPACE_MM: [f64; 3] = [600.0, 640.0, 420.0];

/// A module has to be buildable at the size it's saved with.
pub(super) fn check_module(recipe: &Recipe, size: [f64; 3], supplies: &Supplies) -> laravel::Result<()> {
    supplies
        .sketch(recipe, &Order::sized(size))
        .map(drop)
        .map_err(|error| refusal(&error))
}

/// Whether a piece fits depends on the furniture, so only its formulas have to work.
pub(super) async fn check_piece(recipe: Option<&Recipe>, tenant: &Tenant) -> laravel::Result<()> {
    let Some(recipe) = recipe else { return Ok(()) };
    let order = Order {
        host_uid: Some("host".to_owned()),
        ..Order::sized(USUAL_SPACE_MM)
    };

    match Supplies::of(tenant).await?.sketch(recipe, &order) {
        Err(error @ CarpentryError::Formula(_)) => Err(refusal(&error)),
        _ => Ok(()),
    }
}

fn refusal(error: &CarpentryError) -> laravel::Error {
    let mut errors = InvalidInput::new();
    errors.add("recipe", error.to_string());

    errors.into()
}
