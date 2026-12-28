use std::collections::HashSet;

use laravel::http::{Created, NoContent};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::validation::{InvalidInput, Rule, Rules};
use schemars::JsonSchema;

use crate::http::middleware::Current;
use crate::models::{FreeWall, Furniture, House, Light, Member, Placement, Room, SceneModel, SceneObject};

/// Shorter than this a wall is a slip of the mouse...
const MIN_WALL_MM: f64 = 100.0;
/// Sums of decimal millimetres pick up float noise, so an opening that ends exactly at a wall's end still fits...
const TOLERANCE_MM: f64 = 0.001;

#[laravel::input(fills = House)]
#[derive(JsonSchema)]
#[validate(authenticated, rules = Self::rules)]
pub struct HouseInput {
    #[validate(required, max_length(120))]
    pub name: String,
    #[validate(max_length(2000))]
    pub description: Option<String>,
    #[serde(default)]
    #[validate(max_items(100))]
    pub rooms: Vec<Room>,
    /// Loose walls inside or outside the rooms. Rooms already have their four walls.
    #[serde(default)]
    #[validate(max_items(300))]
    pub walls: Vec<FreeWall>,
    #[serde(default)]
    #[validate(max_items(500))]
    pub lights: Vec<Light>,
    #[serde(default)]
    #[validate(max_items(1000))]
    pub placements: Vec<Placement>,
    /// Imported 3D models that decorate the house: plants, appliances, a car outside.
    #[serde(default)]
    #[validate(max_items(500))]
    pub objects: Vec<SceneObject>,
}

impl HouseInput {
    /// Placements and objects may only use the tenant's own furniture and models.
    async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
        let member = Current::of(request)?;

        let rules = (0..self.objects.len()).fold(rules, |rules, index| {
            rules.field(
                format!("objects.{index}.model_id"),
                [Rule::exists(SceneModel::id).filter(SceneModel::owned_by(&member.tenant))],
            )
        });

        Ok((0..self.placements.len()).fold(rules, |rules, index| {
            rules.field(
                format!("placements.{index}.furniture_id"),
                [Rule::exists(Furniture::id).filter(Furniture::owned_by(&member.tenant))],
            )
        }))
    }
}

/// Lists the user's houses with their rooms and furniture placements, latest first.
#[mcp::tool(name = "list_houses")]
pub async fn index(Current(member): Current<Member>) -> laravel::Result<Json<Vec<House>>> {
    let houses = House::query()
        .filter(House::owned_by(&member.tenant))
        .latest(House::updated_at)
        .order_by(House::id)
        .get()
        .await?;

    Ok(Json(houses))
}

/// Creates a house: its rooms, their doors and windows, and where furniture stands in them.
#[mcp::tool(name = "create_house")]
pub async fn store(
    Current(member): Current<Member>,
    Valid(input): Valid<HouseInput>,
) -> laravel::Result<Created<House>> {
    check_walls(&input)?;

    let house = create!(House {
        tenant_id: member.tenant.id,
        ..input
    })
    .await?;

    Ok(Created(house))
}

/// Shows one house with its rooms, openings and furniture placements.
#[mcp::tool(name = "get_house")]
pub async fn show(Current(member): Current<Member>, house: House) -> laravel::Result<Json<House>> {
    member.ensure_owns(&house)?;

    Ok(Json(house))
}

/// Replaces a house. Send every field, starting from `get_house`: rooms, walls, lights, placements or objects left out are removed.
#[mcp::tool(name = "update_house")]
pub async fn update(
    Current(member): Current<Member>,
    mut house: House,
    Valid(input): Valid<HouseInput>,
) -> laravel::Result<Json<House>> {
    member.ensure_owns(&house)?;
    check_walls(&input)?;

    update!(house { ..input }).await?;

    Ok(Json(house))
}

pub async fn destroy(Current(member): Current<Member>, house: House) -> laravel::Result<NoContent> {
    member.ensure_owns(&house)?;

    house.delete().await?;

    Ok(NoContent)
}

/// Each opening must fit in its wall and under the ceiling, with a uid unique within the room; loose walls need a length.
fn check_walls(input: &HouseInput) -> laravel::Result<()> {
    let mut errors = InvalidInput::new();

    for (room_index, room) in input.rooms.iter().enumerate() {
        let mut uids = HashSet::new();

        for (index, opening) in room.openings.iter().enumerate() {
            let field = |name: &str| format!("rooms.{room_index}.openings.{index}.{name}");
            let wall_length = room.wall_length(opening.wall);

            if !uids.insert(opening.uid.as_str()) {
                errors.add(
                    field("uid"),
                    format!("O cômodo já tem uma abertura \"{}\".", opening.uid),
                );
            }

            if opening.offset_mm + opening.width_mm > wall_length + TOLERANCE_MM {
                errors.add(
                    field("width_mm"),
                    format!("A abertura passa do fim da parede, que tem {wall_length} mm."),
                );
            }

            if opening.sill_mm + opening.height_mm > room.height_mm + TOLERANCE_MM {
                errors.add(
                    field("height_mm"),
                    format!("A abertura passa do teto, que fica a {} mm.", room.height_mm),
                );
            }
        }
    }

    for (index, wall) in input.walls.iter().enumerate() {
        if wall.length() < MIN_WALL_MM - TOLERANCE_MM {
            errors.add(
                format!("walls.{index}.x2_mm"),
                format!("A parede precisa ter pelo menos {MIN_WALL_MM} mm."),
            );
        }
    }

    if errors.is_empty() { Ok(()) } else { Err(errors.into()) }
}
