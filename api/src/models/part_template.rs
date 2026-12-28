use laravel::db::Json;
use laravel::model::model;
use laravel::prelude::*;
use laravel::time::Timestamp;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::models::{HingeEdge, PartRole, shared_catalog};
use crate::services::carpentry::{MaterialSlot, Recipe};

/// Sections of the designer's palette of pieces.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum PieceCategory {
    #[default]
    Structure,
    Front,
    Inside,
    Finish,
    Support,
}

/// Where the designer puts a new piece, and the box a recipe fills: only it knows the furniture, which isn't saved yet.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TemplatePlacement {
    Side,
    Divider,
    Horizontal,
    Shelf,
    Back,
    Front,
    /// Between the sides or, when that spot is taken, under everything.
    Bottom,
    /// The whole clear space between the outermost sides, from the base to the top.
    Bay,
    /// The tallest free gap between the sides.
    Gap,
    /// Under the furniture, raising it when it stands on the floor.
    Under,
    /// On top of each run of low cabinets.
    Counter,
    /// In front of the largest panel that faces the front.
    Facing,
    /// Under the top, between the legs.
    Frame,
    #[default]
    Free,
}

/// The mechanism a part made from the template gets when it's added.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TemplateBehavior {
    #[default]
    None,
    Hinge,
    Slide,
}

/// A reusable part recipe for the designer's "add part" menu. Empty sizes and material are taken from the furniture.
#[model]
#[derive(JsonSchema)]
pub struct PartTemplate {
    pub id: i64,
    #[default]
    pub tenant_id: Option<i64>,
    pub key: String,
    #[default]
    pub position: i32,
    #[default]
    pub category: PieceCategory,
    pub name: String,
    /// What the new part is called, when it isn't the name of the piece.
    pub part_name: Option<String>,
    pub description: Option<String>,
    #[default]
    pub role: PartRole,
    #[default]
    pub placement: TemplatePlacement,
    /// What it's made of when no material is chosen.
    #[default]
    pub material_slot: MaterialSlot,
    pub material_id: Option<i64>,
    /// Keys of the room types it's for; empty for all.
    #[default]
    #[schemars(with = "Vec<String>")]
    pub rooms: Json<Vec<String>>,
    pub width_mm: Option<f64>,
    pub height_mm: Option<f64>,
    pub depth_mm: Option<f64>,
    #[default]
    pub behavior: TemplateBehavior,
    pub hinge_edge: Option<HingeEdge>,
    pub limit: Option<f64>,
    /// The least room each slide needs beside the drawer box.
    pub clearance_mm: Option<f64>,
    /// How to build it in the box its `placement` finds, for pieces made of several parts.
    #[schemars(with = "Option<Recipe>")]
    pub recipe: Option<Json<Recipe>>,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}

shared_catalog!(PartTemplate);
