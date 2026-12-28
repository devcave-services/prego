use laravel::db::Json;
use laravel::model::model;
use laravel::prelude::*;
use laravel::time::Timestamp;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::models::{SceneObject, TexturePreset, tenant_owned};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum OpeningKind {
    Door,
    Window,
    Passage,
}

/// A room's wall on the floor plan (X → right, Z → down): `top` is the min-Z wall, `bottom` the max-Z one, `left` the
/// min-X one and `right` the max-X one.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Wall {
    Top,
    Bottom,
    Left,
    Right,
}

/// The end of the opening where a door's hinges go: the wall's start (min X or min Z) or its end.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum OpeningHinge {
    #[default]
    Start,
    End,
}

/// Whether a door swings into the room or out of it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum OpeningSwing {
    #[default]
    Inward,
    Outward,
}

/// What people do in a room. Rooms for work want about twice the light of the others.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum RoomPurpose {
    Kitchen,
    Dining,
    Living,
    Bedroom,
    Bathroom,
    Laundry,
    Office,
    Workshop,
    Circulation,
    Storage,
    Garage,
    Outdoor,
    #[default]
    Other,
}

/// What a light looks like and how it is fixed: `ceiling` (flush panel), `spot` (recessed), `pendant` (hangs from the
/// ceiling), `wall` (sconce), `floor` (standing lamp) or `strip` (LED strip, e.g. under a cabinet).
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum LightKind {
    Ceiling,
    Spot,
    Pendant,
    Wall,
    Floor,
    Strip,
}

#[model]
#[derive(JsonSchema)]
pub struct House {
    pub id: i64,
    pub tenant_id: i64,
    pub name: String,
    pub description: Option<String>,
    #[default]
    #[schemars(with = "Vec<Room>")]
    pub rooms: Json<Vec<Room>>,
    #[default]
    #[schemars(with = "Vec<FreeWall>")]
    pub walls: Json<Vec<FreeWall>>,
    #[default]
    #[schemars(with = "Vec<Light>")]
    pub lights: Json<Vec<Light>>,
    #[default]
    #[schemars(with = "Vec<Placement>")]
    pub placements: Json<Vec<Placement>>,
    #[default]
    #[schemars(with = "Vec<SceneObject>")]
    pub objects: Json<Vec<SceneObject>>,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}

tenant_owned!(House);

/// A rectangular room on the floor plan, positioned by its minimum corner on the XZ plane.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
pub struct Room {
    #[validate(required, max_length(64))]
    pub uid: String,
    #[validate(required, max_length(120))]
    pub name: String,
    #[serde(default)]
    pub purpose: RoomPurpose,
    #[validate(required)]
    pub x_mm: f64,
    #[validate(required)]
    pub z_mm: f64,
    #[validate(required, min_value(1))]
    pub width_mm: f64,
    #[validate(required, min_value(1))]
    pub depth_mm: f64,
    #[validate(required, min_value(1))]
    pub height_mm: f64,
    #[validate(required, hex_color)]
    pub floor_color: String,
    /// Photographed floor, drawn instead of the plain colour.
    #[serde(default)]
    pub floor_texture: Option<TexturePreset>,
    #[serde(default)]
    #[validate(max_items(50))]
    pub openings: Vec<Opening>,
}

impl Room {
    pub fn wall_length(&self, wall: Wall) -> f64 {
        match wall {
            Wall::Top | Wall::Bottom => self.width_mm,
            Wall::Left | Wall::Right => self.depth_mm,
        }
    }
}

/// A door, window or passage in a room's wall. `offset_mm` runs from the wall's start (min X for top/bottom, min Z for
/// left/right) to the opening's near edge, and `sill_mm` is the height of its bottom above the floor.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
pub struct Opening {
    #[validate(required, max_length(64))]
    pub uid: String,
    #[validate(required)]
    pub kind: OpeningKind,
    #[validate(required)]
    pub wall: Wall,
    #[validate(required, min_value(0))]
    pub offset_mm: f64,
    #[validate(required, between(200.0, 6000.0))]
    pub width_mm: f64,
    #[validate(required, between(200.0, 3500.0))]
    pub height_mm: f64,
    #[validate(required, between(0.0, 3000.0))]
    pub sill_mm: f64,
    #[serde(default)]
    pub hinge: OpeningHinge,
    #[serde(default)]
    pub swing: OpeningSwing,
}

/// A wall that isn't a room's side: a divider, a half wall or an angled one. It runs straight between two points of the
/// plan, centred on that line.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
pub struct FreeWall {
    #[validate(required, max_length(64))]
    pub uid: String,
    #[validate(required)]
    pub x1_mm: f64,
    #[validate(required)]
    pub z1_mm: f64,
    #[validate(required)]
    pub x2_mm: f64,
    #[validate(required)]
    pub z2_mm: f64,
    #[validate(required, between(100.0, 6000.0))]
    pub height_mm: f64,
}

impl FreeWall {
    pub fn length(&self) -> f64 {
        (self.x2_mm - self.x1_mm).hypot(self.z2_mm - self.z1_mm)
    }
}

/// A light of the house, at a point of the plan. `height_mm` is where the light comes out, above the floor.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
pub struct Light {
    #[validate(required, max_length(64))]
    pub uid: String,
    #[validate(required)]
    pub kind: LightKind,
    #[validate(required)]
    pub x_mm: f64,
    #[validate(required)]
    pub z_mm: f64,
    #[validate(required, between(0.0, 6000.0))]
    pub height_mm: f64,
    /// Turn about the vertical: where a `wall` light faces (0 = +Z) and how a `strip` runs (0 = along X).
    #[serde(default)]
    #[validate(between(-360.0, 360.0))]
    pub rotation_deg: f64,
    /// Length of a `strip`; other kinds ignore it.
    #[serde(default = "default_strip_length")]
    #[validate(between(100.0, 10000.0))]
    pub length_mm: f64,
    /// Total light given, e.g. 800 for a 9 W LED bulb.
    #[validate(required, between(10.0, 20000.0))]
    pub lumens: f64,
    /// Colour temperature: 2700 warm, 4000 neutral, 6500 cold.
    #[validate(required, between(1800.0, 8000.0))]
    pub kelvin: f64,
    #[serde(default = "lit")]
    pub on: bool,
}

fn default_strip_length() -> f64 {
    1000.0
}

fn lit() -> bool {
    true
}

/// A piece of furniture on the plan: x/z is the centre of its footprint in house coordinates, rotated about Y, and
/// `elevation_mm` lifts wall-hung furniture off the floor. The house input checks that `furniture_id` is the user's.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
pub struct Placement {
    #[validate(required, max_length(64))]
    pub uid: String,
    #[validate(required)]
    pub furniture_id: i64,
    #[validate(max_length(64))]
    pub room_uid: Option<String>,
    #[validate(required)]
    pub x_mm: f64,
    #[validate(required)]
    pub z_mm: f64,
    #[validate(required, between(-360.0, 360.0))]
    pub rotation_deg: f64,
    #[serde(default)]
    #[validate(between(0.0, 3000.0))]
    pub elevation_mm: f64,
}
