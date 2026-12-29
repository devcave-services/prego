//! Boxes in millimetres: X to the right, Y up and Z from the wall to the front.

use crate::models::{Part, PartCut, PartRotation};

pub const AXES: [usize; 3] = [0, 1, 2];

/// An axis-aligned box in mm.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bounds {
    pub min: [f64; 3],
    pub max: [f64; 3],
}

impl Bounds {
    /// The box around the part, as it stands in the furniture.
    pub fn of(part: &Part) -> Self {
        if !part.rotation.turns() {
            return Self::unturned(part);
        }
        let corners = corners(part);
        Self {
            min: AXES.map(|axis| corners.iter().map(|corner| corner[axis]).fold(f64::INFINITY, f64::min)),
            max: AXES.map(|axis| {
                corners
                    .iter()
                    .map(|corner| corner[axis])
                    .fold(f64::NEG_INFINITY, f64::max)
            }),
        }
    }

    /// The part's own box, before it's turned: what its sizes, cuts and edges refer to.
    pub fn unturned(part: &Part) -> Self {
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

impl PartRotation {
    pub fn turns(self) -> bool {
        [self.x_deg, self.y_deg, self.z_deg].iter().any(|angle| *angle != 0.0)
    }

    /// The vector turned about X, then Y, then Z.
    fn turn(self, [x, y, z]: [f64; 3]) -> [f64; 3] {
        let spin = |angle: f64, a: f64, b: f64| {
            let (sin, cos) = angle.to_radians().sin_cos();
            (a * cos - b * sin, a * sin + b * cos)
        };
        let (y, z) = spin(self.x_deg, y, z);
        let (z, x) = spin(self.y_deg, z, x);
        let (x, y) = spin(self.z_deg, x, y);
        [x, y, z]
    }
}

/// Whether the parts share space deeper than `tolerance`, going by their real shapes: turned, and with the angled cuts
/// taken off.
pub fn collide(a: &Part, b: &Part, tolerance: f64) -> bool {
    Bounds::of(a).penetrates(&Bounds::of(b), tolerance) && (are_plain(a, b) || gap(a, b) < -tolerance)
}

/// Whether the parts touch, or are at most `tolerance` apart.
pub fn meet(a: &Part, b: &Part, tolerance: f64) -> bool {
    if a.rotation.turns() || b.rotation.turns() {
        gap(a, b) <= tolerance
    } else {
        Bounds::of(a).touches(&Bounds::of(b), tolerance)
    }
}

/// Both are just boxes along the axes, which their bounds describe exactly.
fn are_plain(a: &Part, b: &Part) -> bool {
    [a, b].iter().all(|part| part.cuts.is_empty() && !part.rotation.turns())
}

/// The widest gap between the parts, looking along every direction that can tell two such shapes apart; negative when
/// they overlap whichever way one looks.
fn gap(a: &Part, b: &Part) -> f64 {
    let ((faces_a, edges_a), (faces_b, edges_b)) = (directions(a), directions(b));
    let across = edges_a
        .iter()
        .flat_map(|u| edges_b.iter().map(|v| cross(*u, *v)))
        .filter(|direction| dot(*direction, *direction) > 1e-6);
    let (corners_a, corners_b) = (corners(a), corners(b));

    faces_a
        .iter()
        .chain(&faces_b)
        .copied()
        .chain(across)
        .map(|direction| {
            let length = dot(direction, direction).sqrt();
            let span = |corners: &[[f64; 3]]| {
                corners
                    .iter()
                    .map(|corner| dot(direction, *corner) / length)
                    .fold((f64::INFINITY, f64::NEG_INFINITY), |(min, max), at| {
                        (min.min(at), max.max(at))
                    })
            };
            let ((min_a, max_a), (min_b, max_b)) = (span(&corners_a), span(&corners_b));
            (min_b - max_a).max(min_a - max_b)
        })
        .fold(f64::NEG_INFINITY, f64::max)
}

/// The ways the part's faces look and its edges run.
fn directions(part: &Part) -> (Vec<[f64; 3]>, Vec<[f64; 3]>) {
    let axes = AXES.map(|axis| {
        let mut direction = [0.0; 3];
        direction[axis] = 1.0;
        direction
    });
    let size = Bounds::unturned(part).size();
    let (mut faces, mut edges) = (axes.to_vec(), axes.to_vec());
    for cut in &part.cuts {
        let ((end, end_side), (across, long_side)) = (cut.end.facing(), cut.long_side.facing());
        let depth = cut_depth(size, cut);
        let (mut face, mut edge) = ([0.0; 3], [0.0; 3]);
        face[end] = end_side * size[across];
        face[across] = -long_side * depth;
        edge[end] = long_side * depth;
        edge[across] = end_side * size[across];
        faces.push(face);
        edges.push(edge);
    }
    let turned = |directions: Vec<[f64; 3]>| directions.into_iter().map(|way| part.rotation.turn(way)).collect();
    (turned(faces), turned(edges))
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    AXES.map(|axis| a[axis] * b[axis]).iter().sum()
}

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

/// How far each cut goes into the part, along the axis of the side it cuts.
fn cut_depth(size: [f64; 3], cut: &PartCut) -> f64 {
    let (end, across) = (cut.end.facing().0, cut.long_side.facing().0);
    (cut.angle_deg.to_radians().tan() * size[across]).min(size[end])
}

/// The part's eight corners where they stand, with those on the short side of each cut pulled back to where the saw
/// leaves them.
fn corners(part: &Part) -> Vec<[f64; 3]> {
    let bounds = Bounds::unturned(part);
    let size = bounds.size();
    let centre = AXES.map(|axis| (bounds.min[axis] + bounds.max[axis]) / 2.0);
    (0..8_usize)
        .map(|corner| {
            let on_max = AXES.map(|axis| corner >> axis & 1 == 1);
            let mut at = AXES.map(|axis| {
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
            let turned = part.rotation.turn(AXES.map(|axis| at[axis] - centre[axis]));
            AXES.map(|axis| centre[axis] + turned[axis])
        })
        .collect()
}

/// Rounds to 0.1 mm, as fine as anyone cuts.
pub fn round(value: f64) -> f64 {
    (value * 10.0).round() / 10.0
}
