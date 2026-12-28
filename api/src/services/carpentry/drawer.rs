use super::assembly::{Assembly, Cut};
use super::kit::Kit;
use crate::models::PartRole;
use crate::support::geometry::round;
use crate::support::rules::RULES;

/// Room behind the box, so it never pushes against the back.
const BEHIND_BOX_MM: f64 = 10.0;
/// Room under and over the box, for the slides and for getting it in.
const UNDER_BOX_MM: f64 = 15.0;
const AROUND_BOX_MM: f64 = 45.0;
const LOWEST_BOX_MM: f64 = 50.0;
const TALLEST_BOX_MM: f64 = 220.0;

/// A drawer: a front, and a box on slides behind it.
pub struct Drawer {
    /// Its number, for the names of its parts.
    pub number: usize,
    /// The clear space between the sides, up to where the front rests.
    pub at: [f64; 3],
    pub size: [f64; 3],
    pub front_at: [f64; 2],
    pub front_size: [f64; 2],
    /// Room for each slide, when they aren't the usual ones.
    pub clearance: Option<f64>,
}

impl Drawer {
    pub fn build(&self, kit: &Kit, assembly: &mut Assembly) {
        let n = self.number;
        let ([left, bottom, behind], [room_w, room_h, room_d]) = (self.at, self.size);
        let t = kit.main.thickness;
        let face = behind + room_d;
        let clearance = self.clearance.unwrap_or(RULES.slide_clearance_mm);

        let depth = kit
            .slide_for(room_d - BEHIND_BOX_MM)
            .unwrap_or_else(|| (room_d - BEHIND_BOX_MM).round());
        let width = round(room_w - clearance * 2.0);
        let height = (room_h - AROUND_BOX_MM).clamp(LOWEST_BOX_MM, TALLEST_BOX_MM).round();
        let x = round(left + clearance);
        let y = round(bottom + UNDER_BOX_MM);
        let z = face - depth;
        let inside = width - t * 2.0;

        let [front_x, front_y] = self.front_at;
        let [front_w, front_h] = self.front_size;
        let front = Cut::new(
            format!("Frente gaveta {n}"),
            kit.main,
            [front_x, front_y, face],
            [front_w, front_h, t],
        );
        let sides = [("esq.", x), ("dir.", x + width - t)].map(|(side, x)| {
            Cut::new(
                format!("Lateral {side} gaveta {n}"),
                kit.main,
                [x, y, z],
                [t, height, depth],
            )
        });
        let back = Cut::new(
            format!("Traseira gaveta {n}"),
            kit.main,
            [x + t, y, z],
            [inside, height, t],
        );
        let bottom = Cut::new(
            format!("Fundo gaveta {n}"),
            kit.back,
            [x + t, y, z + t],
            [inside, kit.back.thickness, depth - t],
        );

        let mut uids = vec![assembly.cut(front.role(PartRole::DrawerFront))];
        for piece in sides.into_iter().chain([back, bottom]) {
            uids.push(assembly.cut(piece.role(PartRole::Drawer)));
        }
        assembly.slide(uids, depth, self.clearance);
    }
}
