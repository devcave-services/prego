use super::assembly::{Assembly, Cut};
use super::cabinet::SHELF_SETBACK_MM;
use super::carpenter::{Carpenter, CarpentryError, Order};
use super::drawer::Drawer;
use super::kit::{Bar, Kit, KitChoice, KitError, Panel};
use super::recipe::MaterialSlot;
use super::supplies::Supplies;
use crate::models::{HingeEdge, Material, MechanismKind, PartRole, PartTemplate, TemplateBehavior, TemplatePlacement};
use crate::support::rules::RULES;

/// The least width, height and depth a drawer is worth making in.
const SMALLEST_DRAWER_SPACE_MM: [f64; 3] = [150.0, 80.0, 200.0];
const USUAL_DRAWER_MM: f64 = 220.0;
const LOWEST_FRONT_MM: f64 = 100.0;
const SHALLOWEST_SHELF_MM: f64 = 50.0;

/// How a board stands, by the axis it's thin along.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Stance {
    /// Like the side of a cabinet.
    Upright,
    /// Like a shelf.
    Flat,
    /// Like a door.
    Facing,
}

impl From<TemplatePlacement> for Stance {
    fn from(placement: TemplatePlacement) -> Self {
        match placement {
            TemplatePlacement::Side | TemplatePlacement::Divider => Self::Upright,
            TemplatePlacement::Back | TemplatePlacement::Front | TemplatePlacement::Bay | TemplatePlacement::Facing => {
                Self::Facing
            }
            TemplatePlacement::Horizontal
            | TemplatePlacement::Shelf
            | TemplatePlacement::Bottom
            | TemplatePlacement::Gap
            | TemplatePlacement::Under
            | TemplatePlacement::Counter
            | TemplatePlacement::Frame
            | TemplatePlacement::Free => Self::Flat,
        }
    }
}

impl Stance {
    fn thin_axis(self) -> usize {
        match self {
            Self::Upright => 0,
            Self::Flat => 1,
            Self::Facing => 2,
        }
    }
}

/// Pieces of the designer's palette. The designer finds the space for one in the furniture it's drawing (`order.size`),
/// and the measures typed in the piece go before the ones of that space.
impl PartTemplate {
    pub fn assemble(&self, supplies: &Supplies, order: &Order, choice: KitChoice) -> Result<Assembly, CarpentryError> {
        let material = supplies
            .materials
            .iter()
            .find(|material| Some(material.id) == self.material_id);
        let mut kit = supplies.kit(choice).or_else(|error| {
            // Who only works with metal can still have what is made of tubes...
            if self.slot(material) == MaterialSlot::Tube {
                Ok(supplies.metal_kit(choice))
            } else {
                Err(error)
            }
        })?;
        if let Some(material) = material {
            self.put_in(&mut kit, material)?;
        }

        self.make(&kit, self.slot(material), order, self.own_size())
    }

    /// The piece on made-up furniture, for its icon: in boards thick enough to be seen, and never bigger than the space.
    pub fn sketch(&self, supplies: &Supplies, order: &Order) -> Result<Assembly, CarpentryError> {
        let [w, h, d] = self.own_size();
        let fitting = |own: Option<f64>, space: f64| own.filter(|own| *own <= space);
        let own_size = [
            fitting(w, order.size[0]),
            fitting(h, order.size[1]),
            fitting(d, order.size[2]),
        ];

        self.make(&supplies.icon_kit(), self.material_slot, order, own_size)
    }

    fn own_size(&self) -> [Option<f64>; 3] {
        [self.width_mm, self.height_mm, self.depth_mm]
    }

    /// Where its material goes: a tube never takes the place of a sheet, nor the other way around.
    fn slot(&self, material: Option<&Material>) -> MaterialSlot {
        match material {
            Some(material) if material.is_bar() => MaterialSlot::Tube,
            Some(_) if self.material_slot == MaterialSlot::Tube => MaterialSlot::Main,
            _ => self.material_slot,
        }
    }

    fn put_in(&self, kit: &mut Kit, material: &Material) -> Result<(), KitError> {
        let panel = Panel::of(material, kit.main.thickness);
        match self.slot(Some(material)) {
            MaterialSlot::Main => kit.main = panel,
            MaterialSlot::Back => kit.back = panel,
            MaterialSlot::Wood => kit.wood = panel,
            MaterialSlot::Glass => kit.glass = Some(panel),
            MaterialSlot::Tube => kit.tube = Some(Bar::of(material).ok_or(KitError::NoTube)?),
        }

        Ok(())
    }

    fn make(
        &self,
        kit: &Kit,
        slot: MaterialSlot,
        order: &Order,
        own_size: [Option<f64>; 3],
    ) -> Result<Assembly, CarpentryError> {
        let order = Order {
            own_size,
            clearance: self.clearance_mm.or(order.clearance),
            ..order.clone()
        };
        let mut assembly = match &self.recipe {
            Some(recipe) => Carpenter::new(kit).build(recipe, &order)?,
            None if self.is_drawer() => self.drawer(kit, &order)?,
            None => self.board(kit, slot, &order)?,
        };
        if let Some(limit) = self.limit {
            for mechanism in &mut assembly.mechanisms {
                // A slide never comes out further than its length...
                if mechanism.kind == MechanismKind::Slide {
                    mechanism.limit = mechanism.limit.min(limit);
                }
            }
        }

        assembly.ensure_it_fits()
    }

    /// The front of a drawer comes with the rest of it.
    fn is_drawer(&self) -> bool {
        self.behavior == TemplateBehavior::Slide && self.role == PartRole::DrawerFront
    }

    fn drawer(&self, kit: &Kit, order: &Order) -> Result<Assembly, CarpentryError> {
        let [w, h, d] = order.size;
        if order
            .size
            .iter()
            .zip(SMALLEST_DRAWER_SPACE_MM)
            .any(|(space, least)| *space < least)
        {
            return Err(CarpentryError::Refused(
                "Não há um vão livre de pelo menos 80 mm de altura entre as laterais para a gaveta.".to_owned(),
            ));
        }

        let gap = kit.gaps.door_mm;
        let [own_width, own_height, _] = order.own_size;
        let height = own_height.unwrap_or(USUAL_DRAWER_MM - gap).min(h - gap);
        let width = own_width.unwrap_or(w - gap);
        let mut assembly = Assembly::default();
        Drawer {
            number: 1,
            at: [0.0; 3],
            size: [w, height + gap, d],
            front_at: [(w - width) / 2.0, gap / 2.0],
            front_size: [width, height],
            clearance: order.clearance,
        }
        .build(kit, &mut assembly);

        Ok(assembly)
    }

    /// A single part: a board that fills the space, or a bar across it.
    fn board(&self, kit: &Kit, slot: MaterialSlot, order: &Order) -> Result<Assembly, CarpentryError> {
        let panel = kit.panel(slot)?;
        let stance = Stance::from(self.placement);
        let (at, space) = self.free_space(kit, order);
        let mut size = space;
        match (slot, kit.tube) {
            (MaterialSlot::Tube, Some(bar)) if stance == Stance::Upright => size = [bar.width, space[1], bar.width],
            (MaterialSlot::Tube, Some(bar)) => size = [space[0], bar.height, bar.width],
            _ => size[stance.thin_axis()] = panel.thickness,
        }
        for (measure, own) in size.iter_mut().zip(order.own_size) {
            *measure = own.unwrap_or(*measure);
        }

        let name = self.part_name.as_ref().unwrap_or(&self.name);
        let mut assembly = Assembly::default();
        let uid = assembly.cut(Cut::new(name, panel, at, size).role(self.role));
        match self.behavior {
            TemplateBehavior::None => {}
            TemplateBehavior::Hinge => {
                let edge = self.opening_edge(stance, order);
                assembly.hang(uid, edge, self.limit.unwrap_or(RULES.hinge_limit_deg));
            }
            TemplateBehavior::Slide => {
                let travel = kit.slide_for(size[2]).unwrap_or(size[2]);
                assembly.slide(vec![uid], travel, order.clearance);
            }
        }

        Ok(assembly)
    }

    /// The part of the space it takes: fronts leave the usual gaps around them, and shelves on pins let doors close.
    fn free_space(&self, kit: &Kit, order: &Order) -> ([f64; 3], [f64; 3]) {
        let [w, h, d] = order.size;
        let (gap, edge) = (kit.gaps.door_mm, kit.gaps.edge_mm);

        match self.placement {
            TemplatePlacement::Front => {
                let beside = |side: &str| if order.is_on(side) { gap / 2.0 } else { edge };
                let (left, right) = (beside("beside_left"), beside("beside_right"));
                // A full gap at the top, where a countertop may go...
                let height = (h - edge - edge.max(gap)).max(LOWEST_FRONT_MM);

                ([left, edge, 0.0], [w - left - right, height, d])
            }
            TemplatePlacement::Shelf | TemplatePlacement::Gap if self.role == PartRole::AdjustableShelf => {
                ([0.0; 3], [w, h, (d - SHELF_SETBACK_MM).max(SHALLOWEST_SHELF_MM)])
            }
            _ => ([0.0; 3], order.size),
        }
    }

    /// The edge chosen for its hinges; without one, a door opens away from the one beside it and a lid towards the back.
    fn opening_edge(&self, stance: Stance, order: &Order) -> HingeEdge {
        let usual = match stance {
            Stance::Facing if order.is_on("beside_left") => HingeEdge::Right,
            Stance::Facing => HingeEdge::Left,
            Stance::Upright | Stance::Flat => HingeEdge::Back,
        };

        self.hinge_edge
            .filter(|edge| edge.facing().0 != stance.thin_axis())
            .unwrap_or(usual)
    }
}
