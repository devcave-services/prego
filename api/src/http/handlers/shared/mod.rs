//! The administrators' side of the catalog every tenant sees.

pub mod furniture_modules;
pub mod hardware_specs;
pub mod material_families;
pub mod part_templates;
pub mod room_types;

use crate::models::TenantRecord;

/// Fails with a `404` for a tenant's own version: administrators only touch the shared records.
fn ensure_shared(record: &impl TenantRecord) -> laravel::Result<()> {
    if record.tenant_id().is_some() {
        laravel::abort!(404);
    }

    Ok(())
}
