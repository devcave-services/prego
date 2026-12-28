//! Boxes in millimetres: X to the right, Y up and Z from the wall to the front.

use crate::models::{Part, PartCut};

pub const AXES: [usize; 3] = [0, 1, 2];

/// An axis-aligned box in mm: parts are boxes placed by their minimum corner.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bounds {
    pub min: [f64; 3],
    pub max: [f64; 3],
}

impl Bounds {
    pub fn of(part: &Part) -> Self {
        let min = [part.x_mm, part.y_mm, part.z_mm];
        let size = [part.width_mm, part.height_mm, part.depth_mm];
        Self {
            min,
            max: [min[0] + size[0], min[1] + size[1], min[2] + size[2]],
        }
    }

    pub fn size(&self) -> [f64; 3] {
        [0, 1, 2].map(|axis| self.max[axis] - self.min[axis])
    }

    pub fn union(&self, other: &Self) -> Self {
        Self {
            min: [0, 1, 2].map(|axis| self.min[axis].min(other.min[axis])),
            max: [0, 1, 2].map(|axis| self.max[axis].max(other.max[axis])),
        }
    }

    /// How much the boxes overlap along each axis; a negative value is the gap between them.
    pub fn overlap(&self, other: &Self) -> [f64; 3] {
        [0, 1, 2].map(|axis| self.max[axis].min(other.max[axis]) - self.min[axis].max(other.min[axis]))
    }

    /// The axis the box is thinnest along: the way a panel faces.
    pub fn thin_axis(&self) -> usize {
        let size = self.size();

        AXES.into_iter()
            .reduce(|best, axis| if size[axis] < size[best] { axis } else { best })
            .unwrap_or_default()
    }

    /// Whether the boxes share volume deeper than `tolerance` on every axis.
    pub fn penetrates(&self, other: &Self, tolerance: f64) -> bool {
        self.overlap(other).iter().all(|&overlap| overlap > tolerance)
    }

    /// Whether the boxes touch over an area: no gap wider than `tolerance`, and overlapping on two axes.
    pub fn touches(&self, other: &Self, tolerance: f64) -> bool {
        let overlap = self.overlap(other);
        overlap.iter().all(|&value| value >= -tolerance)
            && overlap.iter().filter(|&&value| value > tolerance).count() >= 2
    }
}

/// Whether two parts whose boxes overlap still don't share space, because one of them is cut away there (a mitred corner).
pub fn kept_apart_by_cuts(a: &Part, b: &Part, tolerance: f64) -> bool {
    let beyond_a_cut = |part: &Part, other: &Part| {
        let corners = corners_after_cuts(other);
        cut_planes(part).iter().any(|(normal, offset)| {
            corners
                .iter()
                .all(|corner| (0..3).map(|axis| normal[axis] * corner[axis]).sum::<f64>() >= offset - tolerance)
        })
    };
    beyond_a_cut(a, b) || beyond_a_cut(b, a)
}

/// How far each cut goes into the part, along the axis of the side it cuts.
fn cut_depth(size: [f64; 3], cut: &PartCut) -> f64 {
    let (end, across) = (cut.end.facing().0, cut.long_side.facing().0);
    (cut.angle_deg.to_radians().tan() * size[across]).min(size[end])
}

/// The planes the cuts leave behind, as an outward normal and its offset.
fn cut_planes(part: &Part) -> Vec<([f64; 3], f64)> {
    let bounds = Bounds::of(part);
    let size = bounds.size();
    part.cuts
        .iter()
        .map(|cut| {
            let ((end, end_side), (across, long_side)) = (cut.end.facing(), cut.long_side.facing());
            let depth = cut_depth(size, cut);
            let length = size[across].hypot(depth).max(f64::EPSILON);
            let mut normal = [0.0; 3];
            normal[end] = end_side * size[across] / length;
            normal[across] = -long_side * depth / length;
            let at = |axis: usize, side: f64| if side > 0.0 { bounds.max[axis] } else { bounds.min[axis] };
            (
                normal,
                normal[end] * at(end, end_side) + normal[across] * at(across, long_side),
            )
        })
        .collect()
}

/// The part's eight corners, with those on the short side of each cut pulled back to where the saw leaves them.
fn corners_after_cuts(part: &Part) -> Vec<[f64; 3]> {
    let bounds = Bounds::of(part);
    let size = bounds.size();
    (0..8_usize)
        .map(|corner| {
            let on_max = [0, 1, 2].map(|axis| corner >> axis & 1 == 1);
            let mut at = [0, 1, 2].map(|axis| {
                if on_max[axis] {
                    bounds.max[axis]
                } else {
                    bounds.min[axis]
                }
            });
            for cut in &part.cuts {
                let ((end, end_side), (across, long_side)) = (cut.end.facing(), cut.long_side.facing());
                if on_max[end] == (end_side > 0.0) && on_max[across] != (long_side > 0.0) {
                    at[end] -= end_side * cut_depth(size, cut);
                }
            }
            at
        })
        .collect()
}

/// Rounds to 0.1 mm, as fine as anyone cuts.
pub fn round(value: f64) -> f64 {
    (value * 10.0).round() / 10.0
}
