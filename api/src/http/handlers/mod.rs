pub mod api_tokens;
pub mod assistant;
pub mod builds;
pub mod contact_messages;
pub mod current_user;
pub mod furniture;
pub mod furniture_assistant;
pub mod furniture_modules;
pub mod houses;
pub mod invitations;
pub mod mail;
pub mod material_imports;
pub mod materials;
pub mod memberships;
pub mod model_library;
pub mod module_summaries;
pub mod part_templates;
pub mod password_resets;
pub mod received_invitations;
mod recipes;
mod references;
pub mod registrations;
pub mod room_types;
pub mod sample_data;
pub mod scene_models;
pub mod sessions;
pub mod settings;
pub mod shared;
pub mod standards;
pub mod tenant;
pub mod tenants;
pub mod textures;
mod uploads;

use schemars::JsonSchema;
use serde::Serialize;

/// What comes back when a tenant's version of a shared record goes away; nothing if there was no shared one.
#[derive(Debug, Serialize, JsonSchema)]
pub struct Restored<T> {
    pub restored: Option<T>,
}
