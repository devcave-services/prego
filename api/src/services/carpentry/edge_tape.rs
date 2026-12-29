use crate::models::{HingeEdge, Part, PartRole};
use crate::support::geometry::Bounds;

/// Where tape usually goes: all around doors and drawer fronts, on top of drawer boxes, along the front of the rest.
pub fn usual_edges(part: &Part) -> Vec<HingeEdge> {
    let wanted: &[HingeEdge] = match part.role {
        PartRole::Back => &[],
        PartRole::Door | PartRole::DrawerFront => &HingeEdge::ALL,
        PartRole::Drawer => &[HingeEdge::Top],
        PartRole::Structure | PartRole::Shelf | PartRole::AdjustableShelf => &[HingeEdge::Front],
    };
    // A panel has no edge on the sides it faces...
    let faces = Bounds::unturned(part).thin_axis();

    wanted.iter().copied().filter(|edge| edge.facing().0 != faces).collect()
}
