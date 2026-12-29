//! What the front-end takes from the API's source: the types of the JSON they exchange, the rules both follow and the
//! data its tests use. It's written to files there, so both sides always agree.

mod fixtures;

use crate::http::handlers::builds::{Build, BuildInput};
use crate::http::handlers::current_user::Account;
use crate::http::handlers::furniture::FurnitureInput;
use crate::http::handlers::furniture_modules::FurnitureModuleInput;
use crate::http::handlers::houses::HouseInput;
use crate::http::handlers::invitations::InvitationInput;
use crate::http::handlers::materials::MaterialInput;
use crate::http::handlers::memberships::Person;
use crate::http::handlers::part_templates::PartTemplateInput;
use crate::http::handlers::room_types::RoomTypeInput;
use crate::http::handlers::settings::SettingsInput;
use crate::http::handlers::shared::furniture_modules::SharedModuleInput;
use crate::http::handlers::shared::hardware_specs::HardwareSpecInput;
use crate::http::handlers::shared::material_families::MaterialFamilyInput;
use crate::http::handlers::shared::part_templates::SharedPieceInput;
use crate::http::handlers::standards::Standards;
use crate::models::{
    Entry, Fastening, Furniture, House, Invitation, LightKind, Material, MechanismKind, OpeningKind, PartFastenerKind,
    PartTemplate, RoomType, SceneModel, Setting, Tenant, Wall,
};
use crate::seeders::Workshop;
use crate::services::carpentry::BuiltModule;
use crate::services::material_import::MaterialCandidate;
use crate::services::model_library::{LibraryFiles, LibraryModel};
use crate::support::rules::{LIMITS, RULES};
use crate::support::typescript::{Declarations, constant};

const HEADER: &str = "// Written by the API's `laravel front:contract`. Don't edit it by hand.\n";

/// A file of the front-end that comes from here.
pub struct SharedFile {
    /// From the API's folder.
    pub path: &'static str,
    pub contents: String,
}

pub fn files() -> laravel::Result<Vec<SharedFile>> {
    Ok(vec![
        SharedFile {
            path: "../front/src/types/api.ts",
            contents: format!("{HEADER}\n{}", types()),
        },
        SharedFile {
            path: "../front/src/engine/rules.ts",
            contents: rules()?,
        },
        SharedFile {
            path: "../front/src/test/fixtures/standards.json",
            contents: fixtures::standards()?,
        },
        SharedFile {
            path: "../front/src/test/fixtures/catalog.json",
            contents: fixtures::catalog()?,
        },
    ])
}

fn rules() -> laravel::Result<String> {
    let constants = [
        constant("RULES", &RULES)?,
        constant("LIMITS", &LIMITS)?,
        constant("DEFAULT_FASTENING", &Fastening::default())?,
    ];

    Ok(format!("{HEADER}\n{}", constants.join("\n")))
}

fn types() -> String {
    Declarations::new()
        .with::<Account>()
        .with::<Build>()
        .with::<BuildInput>()
        .with::<BuiltModule>()
        .with::<Entry<PartTemplate>>()
        .with::<Entry<RoomType>>()
        .with::<Furniture>()
        .with::<FurnitureInput>()
        .with::<FurnitureModuleInput>()
        .with::<HardwareSpecInput>()
        .with::<House>()
        .with::<HouseInput>()
        .with::<Invitation>()
        .with::<InvitationInput>()
        .with::<LibraryFiles>()
        .with::<LibraryModel>()
        .with::<LightKind>()
        .with::<Material>()
        .with::<MaterialCandidate>()
        .with::<MaterialFamilyInput>()
        .with::<MaterialInput>()
        .with::<MechanismKind>()
        .with::<OpeningKind>()
        .with::<PartFastenerKind>()
        .with::<PartTemplate>()
        .with::<PartTemplateInput>()
        .with::<Person>()
        .with::<RoomType>()
        .with::<RoomTypeInput>()
        .with::<SceneModel>()
        .with::<Setting>()
        .with::<SettingsInput>()
        .with::<SharedModuleInput>()
        .with::<SharedPieceInput>()
        .with::<Standards>()
        .with::<Tenant>()
        .with::<Wall>()
        .with::<Workshop>()
        .write()
}
