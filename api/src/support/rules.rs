//! The rules of thumb the builder, the assistant and the editor's analysis all follow.

use schemars::JsonSchema;
use serde::Serialize;

use crate::models::Setting;

/// How close, how far and how wide things may be. `laravel front:contract` gives the front-end its copy.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, JsonSchema)]
pub struct Rules {
    /// Parts up to this far apart still touch.
    pub contact_tolerance_mm: f64,
    /// Gaps this much under the minimum are only rounding.
    pub gap_tolerance_mm: f64,
    /// How much wider than the usual gap a hinge can still bridge.
    pub hinge_reach_mm: f64,
    /// Room a telescopic slide needs on each side of the drawer box, unless the mechanism says otherwise.
    pub slide_clearance_mm: f64,
    /// The widest gap a slide can still bridge.
    pub max_slide_clearance_mm: f64,
    /// Hinges open this far unless something says otherwise.
    pub hinge_limit_deg: f64,
    /// Flaps, which open upwards, stop at this.
    pub flap_limit_deg: f64,
    /// Sheets up to this thick are only good for backs and drawer bottoms.
    pub thin_sheet_mm: f64,
}

pub const RULES: Rules = Rules {
    contact_tolerance_mm: 1.0,
    gap_tolerance_mm: 0.2,
    hinge_reach_mm: 3.0,
    slide_clearance_mm: 12.7,
    max_slide_clearance_mm: 40.0,
    hinge_limit_deg: 110.0,
    flap_limit_deg: 100.0,
    thin_sheet_mm: 8.0,
};

/// How much of something the API accepts, for the forms of the front-end to stop at the same place.
// The validation attributes only take literals, so they repeat these; `tests/feature/limits.rs` compares them...
#[derive(Clone, Copy, Debug, PartialEq, Serialize, JsonSchema)]
pub struct Limits {
    /// The least width and height of a door, window or passage.
    pub opening_min_mm: f64,
    pub opening_max_width_mm: f64,
    pub opening_max_height_mm: f64,
    pub opening_max_sill_mm: f64,
    pub light_max_height_mm: f64,
    pub light_min_length_mm: f64,
    pub light_max_length_mm: f64,
    pub light_min_lumens: f64,
    pub light_max_lumens: f64,
    pub light_min_kelvin: f64,
    pub light_max_kelvin: f64,
    /// How far off the floor furniture may hang in a house.
    pub furniture_max_elevation_mm: f64,
    /// How far off the floor an imported 3D model may be.
    pub object_max_elevation_mm: f64,
    /// Degrees away from a square cut.
    pub cut_min_deg: f64,
    pub cut_max_deg: f64,
}

pub const LIMITS: Limits = Limits {
    opening_min_mm: 200.0,
    opening_max_width_mm: 6000.0,
    opening_max_height_mm: 3500.0,
    opening_max_sill_mm: 3000.0,
    light_max_height_mm: 6000.0,
    light_min_length_mm: 100.0,
    light_max_length_mm: 10_000.0,
    light_min_lumens: 10.0,
    light_max_lumens: 20_000.0,
    light_min_kelvin: 1800.0,
    light_max_kelvin: 8000.0,
    furniture_max_elevation_mm: 3000.0,
    object_max_elevation_mm: 10_000.0,
    cut_min_deg: 1.0,
    cut_max_deg: 80.0,
};

/// The most parts and mechanisms a piece of furniture or a module may have, as their inputs also say.
pub const MAX_PARTS: usize = 500;
pub const MAX_MECHANISMS: usize = 200;

/// The gaps the tenant wants around doors and drawer fronts, from their settings.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Gaps {
    /// Between a front and whatever is beside it.
    pub door_mm: f64,
    /// From a front to the outline of the furniture.
    pub edge_mm: f64,
}

impl From<&Setting> for Gaps {
    fn from(setting: &Setting) -> Self {
        Self {
            door_mm: setting.door_gap_mm,
            edge_mm: setting.edge_gap_mm,
        }
    }
}
