use super::assembly::{Assembly, Cut};
use super::carpenter::MAX_PARTS;
use super::drawer::Drawer;
use super::formula::{Formula, FormulaError, Scope};
use super::kit::{Kit, KitError, Panel};
use super::recipe::{CabinetTop, Column, Row, RowFront};
use crate::models::{HingeEdge, PartRole};
use crate::support::geometry::round;
use crate::support::rules::RULES;

/// Shelves on pins stay this far behind the front, so doors close.
pub const SHELF_SETBACK_MM: f64 = 20.0;
const RAIL_DEPTH_MM: f64 = 80.0;
const CLOTHES_RAIL_DROP_MM: f64 = 60.0;

/// How many doors, drawers and shelves there are already, to number the next ones.
#[derive(Debug, Default)]
pub struct Tally {
    pub doors: usize,
    pub drawers: usize,
    pub shelves: usize,
}

/// A column of the front, its formulas already worked out.
pub struct Stack {
    share: f64,
    rows: Vec<Compartment>,
}

/// One row of a column, its formulas already worked out.
#[derive(Clone)]
struct Compartment {
    front: RowFront,
    height: Option<f64>,
    share: f64,
    shelves: usize,
    bottles: Option<[usize; 2]>,
    rail: bool,
    glass: bool,
    hinge: HingeEdge,
}

impl Stack {
    /// The columns a description stands for, with those repeated spelled out.
    pub fn all(columns: &[Column], scope: &Scope) -> Result<Vec<Self>, FormulaError> {
        let mut stacks = Vec::new();
        for column in columns {
            let times = count_or(column.repeat.as_ref(), 1, scope)?;
            for _ in 0..times.min(MAX_PARTS) {
                stacks.push(Self {
                    share: value_or(column.share.as_ref(), 1.0, scope)?,
                    rows: Compartment::all(&column.rows, scope)?,
                });
            }
        }
        stacks.retain(|stack| !stack.rows.is_empty());

        Ok(stacks)
    }

    /// About how many parts it takes, to refuse absurd ones before making them.
    pub fn len(&self) -> usize {
        self.rows
            .iter()
            .map(|row| {
                let [across, up] = row.bottles.unwrap_or_default();
                row.shelves.saturating_add(across.saturating_mul(up)).saturating_add(1)
            })
            .fold(0, usize::saturating_add)
    }
}

impl Compartment {
    fn all(rows: &[Row], scope: &Scope) -> Result<Vec<Self>, FormulaError> {
        let mut compartments = Vec::new();
        for row in rows {
            if let Some(when) = &row.when
                && !when.holds_in(scope)?
            {
                continue;
            }
            let times = count_or(row.repeat.as_ref(), 1, scope)?;
            let compartment = Self::of(row, scope)?;
            compartments.extend(std::iter::repeat_n(compartment, times.min(MAX_PARTS)));
        }

        Ok(compartments)
    }

    fn of(row: &Row, scope: &Scope) -> Result<Self, FormulaError> {
        let bottles = match &row.bottles {
            Some([across, up]) => Some([across.count_in(scope)?.max(1), up.count_in(scope)?.max(1)]),
            None => None,
        };

        Ok(Self {
            front: row.front,
            height: row.height.as_ref().map(|height| height.in_scope(scope)).transpose()?,
            share: value_or(row.share.as_ref(), 1.0, scope)?,
            shelves: count_or(row.shelves.as_ref(), 0, scope)?,
            bottles,
            rail: row.rail,
            glass: row.glass,
            hinge: row.hinge.unwrap_or(HingeEdge::Left),
        })
    }

    fn is_drawer(&self) -> bool {
        self.front == RowFront::Drawer
    }
}

/// Clear space behind one front, and where that front goes on the cabinet's face.
#[derive(Clone, Copy)]
struct Bay {
    at: [f64; 2],
    size: [f64; 2],
    front: Front,
}

#[derive(Clone, Copy)]
struct Front {
    at: [f64; 2],
    size: [f64; 2],
}

/// A box of panels with a front of doors, drawers and open space.
///
/// Doors and drawer fronts cover the carcass, with the tenant's gaps around them. The back is against the wall.
pub struct Cabinet<'a> {
    kit: &'a Kit,
    assembly: &'a mut Assembly,
    tally: &'a mut Tally,
    at: [f64; 3],
    size: [f64; 3],
    /// Thickness of the back; none without one.
    back: f64,
    /// Where the carcass ends and the fronts begin.
    face: f64,
}

impl<'a> Cabinet<'a> {
    pub fn new(
        kit: &'a Kit,
        assembly: &'a mut Assembly,
        tally: &'a mut Tally,
        at: [f64; 3],
        size: [f64; 3],
        has_back: bool,
    ) -> Self {
        Self {
            kit,
            assembly,
            tally,
            at,
            size,
            back: if has_back { kit.back.thickness } else { 0.0 },
            face: at[2] + size[2],
        }
    }

    pub fn build(mut self, stacks: &[Stack], top: CabinetTop) -> Result<(), KitError> {
        let fronts = stacks
            .iter()
            .flat_map(|stack| &stack.rows)
            .filter(|row| row.front != RowFront::Open);
        for row in fronts {
            let panel = self.door_panel(row)?;
            self.face = self.face.min(self.at[2] + self.size[2] - panel.thickness);
        }

        self.carcass(top);
        self.fill(stacks)
    }

    fn door_panel(&self, row: &Compartment) -> Result<Panel, KitError> {
        if row.glass {
            self.kit.glass.ok_or(KitError::NoGlass)
        } else {
            Ok(self.kit.main)
        }
    }

    fn thickness(&self) -> f64 {
        self.kit.main.thickness
    }

    /// Where the inside begins, in front of the back, and how deep it goes.
    fn inside(&self) -> (f64, f64) {
        let start = self.at[2] + self.back;

        (start, self.face - start)
    }

    fn carcass(&mut self, top: CabinetTop) {
        let ([x, y, _], [w, h, _]) = (self.at, self.size);
        let t = self.thickness();
        let (z, depth) = self.inside();
        let between = w - t * 2.0;

        self.panel("Lateral esquerda", [x, y, z], [t, h, depth]);
        self.panel("Lateral direita", [x + w - t, y, z], [t, h, depth]);
        self.panel("Base", [x + t, y, z], [between, t, depth]);

        let under = y + h - t;
        match top {
            CabinetTop::Panel => self.panel("Tampo", [x + t, under, z], [between, t, depth]),
            CabinetTop::Rails => {
                let rail = [between, t, RAIL_DEPTH_MM.min(depth / 2.0)];
                self.panel("Travessa dianteira", [x + t, under, self.face - rail[2]], rail);
                self.panel("Travessa traseira", [x + t, under, z], rail);
            }
        }

        if self.back > 0.0 {
            let back = Cut::new("Fundo", self.kit.back, self.at, [w, h, self.back]);
            self.assembly.cut(back.role(PartRole::Back));
        }
    }

    fn fill(&mut self, stacks: &[Stack]) -> Result<(), KitError> {
        let ([left, y, _], [w, h, _]) = (self.at, self.size);
        let t = self.thickness();
        let gaps = self.kit.gaps;
        let (z, depth) = self.inside();
        let shares: f64 = stacks.iter().map(|stack| stack.share).sum();
        let clear = w - t * (stacks.len() + 1) as f64;
        let right = left + w;

        let mut x = left + t;
        for (index, stack) in stacks.iter().enumerate() {
            let is_last = index + 1 == stacks.len();
            let width = if is_last {
                right - t - x
            } else {
                round(clear * stack.share / shares)
            };
            if !is_last {
                let name = if stacks.len() > 2 {
                    format!("Divisória {}", index + 1)
                } else {
                    "Divisória".to_owned()
                };
                self.panel(&name, [x + width, y + t, z], [t, h - t * 2.0, depth]);
            }

            // Fronts of neighbouring columns meet in the middle of the divider...
            let from = if index == 0 {
                left + gaps.edge_mm
            } else {
                x - t / 2.0 + gaps.door_mm / 2.0
            };
            let to = if is_last {
                right - gaps.edge_mm
            } else {
                x + width + t / 2.0 - gaps.door_mm / 2.0
            };
            for (bay, row) in self.bays(stack, [x, width], [from, to - from]) {
                self.fill_row(row, bay)?;
            }
            x += width + t;
        }

        Ok(())
    }

    /// The clear spaces of a column, from the bottom up, with a panel between any two rows but stacked drawers. The
    /// fronts keep a full door gap at the top, where a countertop goes.
    fn bays<'s>(&mut self, stack: &'s Stack, [x, w]: [f64; 2], front: [f64; 2]) -> Vec<(Bay, &'s Compartment)> {
        let (floor, h) = (self.at[1], self.size[1]);
        let t = self.thickness();
        let gaps = self.kit.gaps;
        let (z, depth) = self.inside();
        let rows: Vec<&Compartment> = stack.rows.iter().rev().collect();
        let is_split = |index: usize| {
            rows.get(index + 1)
                .is_some_and(|above| !(rows[index].is_drawer() && above.is_drawer()))
        };
        let splits = (0..rows.len()).filter(|&index| is_split(index)).count();
        let fixed: f64 = rows.iter().filter_map(|row| row.height).sum();
        let shares: f64 = rows
            .iter()
            .filter(|row| row.height.is_none())
            .map(|row| row.share)
            .sum();
        let free = h - t * (2 + splits) as f64 - fixed;
        let ceiling = floor + h;

        let mut bays = Vec::with_capacity(rows.len());
        let mut y = floor + t;
        let mut front_from = floor + gaps.edge_mm;
        for (index, row) in rows.iter().enumerate() {
            let is_last = index + 1 == rows.len();
            let height = if is_last {
                ceiling - t - y
            } else {
                row.height.unwrap_or_else(|| round(free * row.share / shares))
            };
            let top = y + height;
            let split = is_split(index);
            let border = top + if split { t / 2.0 } else { 0.0 };
            let front_to = if is_last {
                ceiling - gaps.edge_mm.max(gaps.door_mm)
            } else {
                border - gaps.door_mm / 2.0
            };
            bays.push((
                Bay {
                    at: [x, y],
                    size: [w, height],
                    front: Front {
                        at: [front[0], front_from],
                        size: [front[1], front_to - front_from],
                    },
                },
                *row,
            ));

            if split {
                self.panel("Divisória horizontal", [x, top, z], [w, t, depth]);
            }
            y = top + if split { t } else { 0.0 };
            front_from = border + gaps.door_mm / 2.0;
        }

        bays
    }

    fn fill_row(&mut self, row: &Compartment, bay: Bay) -> Result<(), KitError> {
        if row.is_drawer() {
            self.drawer(bay);
            return Ok(());
        }

        if let Some([across, up]) = row.bottles {
            let (z, depth) = self.inside();
            let at = [bay.at[0], bay.at[1], z];
            bottle_cells(
                self.assembly,
                self.kit.main,
                at,
                [bay.size[0], bay.size[1], depth],
                across,
                up,
            );
        }
        if row.shelves > 0 {
            self.shelves(bay, row.shelves, row.front == RowFront::Open);
        }
        if row.rail {
            self.clothes_rail(bay)?;
        }

        let panel = self.door_panel(row)?;
        let Front {
            at: [x, y],
            size: [w, h],
        } = bay.front;
        let half = round((w - self.kit.gaps.door_mm) / 2.0);
        let left = Front {
            at: [x, y],
            size: [half, h],
        };
        let right = Front {
            at: [x + w - half, y],
            size: [half, h],
        };
        match row.front {
            RowFront::Open | RowFront::Drawer => {}
            RowFront::Door => self.door(bay.front, row.hinge, panel),
            RowFront::Flap => self.door(bay.front, HingeEdge::Top, panel),
            RowFront::Doors => {
                self.door(left, HingeEdge::Left, panel);
                self.door(right, HingeEdge::Right, panel);
            }
            RowFront::Corner => {
                self.panel("Painel fixo", [x, y, self.face], [half, h, self.thickness()]);
                self.door(right, HingeEdge::Right, panel);
            }
        }

        Ok(())
    }

    fn door(&mut self, front: Front, edge: HingeEdge, panel: Panel) {
        self.tally.doors += 1;
        let Front {
            at: [x, y],
            size: [w, h],
        } = front;
        let door = Cut::new(
            format!("Porta {}", self.tally.doors),
            panel,
            [x, y, self.face],
            [w, h, panel.thickness],
        );
        let limit = if edge == HingeEdge::Top {
            RULES.flap_limit_deg
        } else {
            RULES.hinge_limit_deg
        };

        let uid = self.assembly.cut(door.role(PartRole::Door));
        self.assembly.hang(uid, edge, limit);
    }

    fn drawer(&mut self, bay: Bay) {
        self.tally.drawers += 1;
        let (z, depth) = self.inside();

        Drawer {
            number: self.tally.drawers,
            at: [bay.at[0], bay.at[1], z],
            size: [bay.size[0], bay.size[1], depth],
            front_at: bay.front.at,
            front_size: bay.front.size,
            clearance: None,
        }
        .build(self.kit, self.assembly);
    }

    /// Evenly spaced. Behind doors they rest on pins, short of the front so that the doors close.
    fn shelves(&mut self, bay: Bay, count: usize, is_open: bool) {
        let t = self.thickness();
        let (z, depth) = self.inside();
        let ([x, y], [w, h]) = (bay.at, bay.size);
        let gap = (h - count as f64 * t) / (count + 1) as f64;
        let (role, depth) = if is_open {
            (PartRole::Shelf, depth)
        } else {
            (PartRole::AdjustableShelf, depth - SHELF_SETBACK_MM)
        };

        for index in 0..count {
            self.tally.shelves += 1;
            let at = [x, y + gap * (index + 1) as f64 + t * index as f64, z];
            let shelf = Cut::new(
                format!("Prateleira {}", self.tally.shelves),
                self.kit.main,
                at,
                [w, t, depth],
            );
            self.assembly.cut(shelf.role(role));
        }
    }

    fn clothes_rail(&mut self, bay: Bay) -> Result<(), KitError> {
        let bar = self.kit.tube.ok_or(KitError::NoTube)?;
        let (z, depth) = self.inside();
        let at = [
            bay.at[0],
            bay.at[1] + bay.size[1] - CLOTHES_RAIL_DROP_MM - bar.height,
            z + (depth - bar.width) / 2.0,
        ];
        self.assembly.cut(Cut::new(
            "Cabideiro",
            bar.into(),
            at,
            [bay.size[0], bar.height, bar.width],
        ));

        Ok(())
    }

    fn panel(&mut self, name: &str, at: [f64; 3], size: [f64; 3]) {
        self.assembly.cut(Cut::new(name, self.kit.main, at, size));
    }
}

/// Dividers, and short shelves between them, that split a clear space in cells for bottles.
pub fn bottle_cells(
    assembly: &mut Assembly,
    panel: Panel,
    [x, y, z]: [f64; 3],
    [w, h, d]: [f64; 3],
    across: usize,
    up: usize,
) {
    let t = panel.thickness;
    let cell_w = (w - t * (across - 1) as f64) / across as f64;
    let cell_h = (h - t * (up - 1) as f64) / up as f64;

    for index in 1..across {
        let at = [x + cell_w * index as f64 + t * (index - 1) as f64, y, z];
        assembly.cut(Cut::new(format!("Divisória garrafas {index}"), panel, at, [t, h, d]));
    }
    for index in 0..across * (up - 1) {
        let (column, row) = (index % across, index / across);
        let at = [
            x + (cell_w + t) * column as f64,
            y + cell_h * (row + 1) as f64 + t * row as f64,
            z,
        ];
        let rest = Cut::new(format!("Apoio garrafas {}", index + 1), panel, at, [cell_w, t, d]);
        assembly.cut(rest.role(PartRole::Shelf));
    }
}

fn value_or(formula: Option<&Formula>, usual: f64, scope: &Scope) -> Result<f64, FormulaError> {
    formula.map_or(Ok(usual), |formula| formula.in_scope(scope))
}

fn count_or(formula: Option<&Formula>, usual: usize, scope: &Scope) -> Result<usize, FormulaError> {
    formula.map_or(Ok(usual), |formula| formula.count_in(scope))
}
