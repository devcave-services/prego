use super::recipe::{MaterialSlot, Need};
use crate::models::{Material, MaterialKind, SectionShape};
use crate::support::rules::{Gaps, RULES};

/// Boards are ripped to this width at most, so any lumber works.
const BOARD_WIDTH_MM: f64 = 140.0;
const NARROWEST_BOARD_MM: f64 = 60.0;
/// A carcass is made of a sheet at least this thick when there is one.
const STURDY_SHEET_MM: f64 = 12.0;

/// A sheet or board, as the carpenter sees it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Panel {
    pub material_id: i64,
    pub thickness: f64,
    /// Whether its edges get tape.
    pub taped: bool,
}

/// A tube or profile: its section, lying down.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bar {
    pub material_id: i64,
    pub width: f64,
    pub height: f64,
}

/// What a recipe is built with.
#[derive(Clone, Debug, PartialEq)]
pub struct Kit {
    pub main: Panel,
    pub back: Panel,
    pub wood: Panel,
    pub wood_width: f64,
    pub tube: Option<Bar>,
    pub glass: Option<Panel>,
    pub gaps: Gaps,
    /// Lengths slides come in, longest first.
    pub slide_lengths: Vec<f64>,
}

/// Materials asked for instead of the ones picked for the tenant.
#[derive(Clone, Copy, Debug, Default)]
pub struct KitChoice {
    pub main: Option<i64>,
    pub back: Option<i64>,
    pub tube: Option<i64>,
}

/// A material that has to be registered first.
#[derive(Clone, Copy, Debug, PartialEq, Eq, thiserror::Error)]
pub enum KitError {
    #[error("Cadastre uma chapa ou madeira em Materiais para começar a montar.")]
    NoSheet,
    #[error("Cadastre uma chapa de vidro em Materiais para usar portas de vidro.")]
    NoGlass,
    #[error("Cadastre um tubo ou perfil (ex.: metalon 30 × 30) em Materiais para usar peças de metal.")]
    NoTube,
}

impl Kit {
    /// Picks from the tenant's materials, in the order they're listed.
    pub fn pick(
        materials: &[Material],
        choice: KitChoice,
        gaps: Gaps,
        slide_lengths: Vec<f64>,
    ) -> Result<Self, KitError> {
        let boards: Vec<&Material> = materials.iter().filter(|material| material.is_board()).collect();
        let find = |id: Option<i64>| boards.iter().copied().find(|board| Some(board.id) == id);
        let sheets = || boards.iter().copied().filter(|board| board.kind == MaterialKind::Sheet);

        let main = find(choice.main)
            .filter(|board| is_thick(board))
            .or_else(|| sheets().find(|sheet| sheet.thickness_mm.unwrap_or_default() >= STURDY_SHEET_MM))
            .or_else(|| boards.iter().copied().find(|board| is_thick(board)))
            .or_else(|| boards.first().copied())
            .ok_or(KitError::NoSheet)?;
        let back = find(choice.back)
            .or_else(|| {
                sheets().filter(|sheet| !is_thick(sheet)).min_by(|a, b| {
                    a.thickness_mm
                        .unwrap_or_default()
                        .total_cmp(&b.thickness_mm.unwrap_or_default())
                })
            })
            .unwrap_or(main);
        let wood = boards
            .iter()
            .copied()
            .filter(|board| board.kind == MaterialKind::Lumber)
            .filter(|board| board.width_mm.unwrap_or_default() >= NARROWEST_BOARD_MM)
            .min_by(|a, b| {
                b.width_mm
                    .unwrap_or_default()
                    .total_cmp(&a.width_mm.unwrap_or_default())
            })
            .unwrap_or(main);
        let glass = materials.iter().find(|material| material.is_glass_sheet());

        Ok(Self {
            main: Panel::of(main, 15.0),
            back: Panel::of(back, 6.0),
            wood: Panel::of(wood, 25.0),
            wood_width: wood.width_mm.unwrap_or(BOARD_WIDTH_MM).min(BOARD_WIDTH_MM),
            tube: Bar::pick(materials, choice.tube),
            glass: glass.map(|glass| Panel::of(glass, 6.0)),
            gaps,
            slide_lengths,
        })
    }

    /// The sample kit with the tenant's own tube, if there's one: for what is made of nothing else.
    pub fn of_metal(materials: &[Material], choice: KitChoice, gaps: Gaps, slide_lengths: Vec<f64>) -> Self {
        Self {
            tube: Bar::pick(materials, choice.tube),
            ..Self::sample(gaps, slide_lengths)
        }
    }

    /// The sample kit in boards several times thicker, or they'd be hairlines in an icon.
    pub fn for_icons(gaps: Gaps, slide_lengths: Vec<f64>) -> Self {
        let sample = Self::sample(gaps, slide_lengths);
        let thick = |panel, thickness| Panel { thickness, ..panel };

        Self {
            main: thick(sample.main, 45.0),
            back: thick(sample.back, 8.0),
            wood: thick(sample.wood, 45.0),
            tube: Some(Bar {
                material_id: 0,
                width: 50.0,
                height: 50.0,
            }),
            glass: sample.glass.map(|glass| thick(glass, 20.0)),
            ..sample
        }
    }

    /// Stands in for the tenant's materials when only the shape matters, as in a picture. It has everything.
    pub fn sample(gaps: Gaps, slide_lengths: Vec<f64>) -> Self {
        let sheet = |thickness| Panel {
            material_id: 0,
            thickness,
            taped: false,
        };

        Self {
            main: sheet(18.0),
            back: sheet(6.0),
            wood: sheet(25.0),
            wood_width: BOARD_WIDTH_MM,
            tube: Some(Bar {
                material_id: 0,
                width: 30.0,
                height: 30.0,
            }),
            glass: Some(Panel {
                material_id: -1,
                ..sheet(6.0)
            }),
            gaps,
            slide_lengths,
        }
    }

    pub fn check(&self, needs: &[Need]) -> Result<(), KitError> {
        for need in needs {
            match need {
                Need::Tube if self.tube.is_none() => return Err(KitError::NoTube),
                Need::Glass if self.glass.is_none() => return Err(KitError::NoGlass),
                Need::Tube | Need::Glass => {}
            }
        }

        Ok(())
    }

    /// The material in a slot, as a panel: only whether its edges get tape matters for a tube.
    pub fn panel(&self, slot: MaterialSlot) -> Result<Panel, KitError> {
        match slot {
            MaterialSlot::Main => Ok(self.main),
            MaterialSlot::Back => Ok(self.back),
            MaterialSlot::Wood => Ok(self.wood),
            MaterialSlot::Glass => self.glass.ok_or(KitError::NoGlass),
            MaterialSlot::Tube => self.tube.map(Panel::from).ok_or(KitError::NoTube),
        }
    }

    /// The longest slide that fits a space this deep, or none in a shallow one.
    pub fn slide_for(&self, depth: f64) -> Option<f64> {
        slide_for(&self.slide_lengths, depth)
    }
}

/// The longest of these slides that fits a space this deep.
pub fn slide_for(lengths: &[f64], depth: f64) -> Option<f64> {
    lengths
        .iter()
        .copied()
        .filter(|length| *length <= depth + 1.0)
        .reduce(f64::max)
}

impl Panel {
    pub fn of(material: &Material, usual_thickness: f64) -> Self {
        Self {
            material_id: material.id,
            thickness: material.thickness_mm.unwrap_or(usual_thickness),
            taped: material.takes_edge_tape(),
        }
    }
}

impl From<Bar> for Panel {
    fn from(bar: Bar) -> Self {
        Self {
            material_id: bar.material_id,
            thickness: bar.width.min(bar.height),
            taped: false,
        }
    }
}

impl Bar {
    /// The bar asked for or, without one, a tube: a square or rectangular one when there is.
    fn pick(materials: &[Material], chosen: Option<i64>) -> Option<Self> {
        let bars = || materials.iter().filter(|material| material.is_bar());

        bars()
            .find(|bar| Some(bar.id) == chosen)
            .or_else(|| {
                bars()
                    .filter(|bar| bar.kind == MaterialKind::Tube)
                    .min_by_key(|bar| bar.section == Some(SectionShape::Round))
            })
            .or_else(|| bars().next())
            .and_then(Self::of)
    }

    pub fn of(bar: &Material) -> Option<Self> {
        let width = bar.width_mm?;

        Some(Self {
            material_id: bar.id,
            width,
            height: if bar.section == Some(SectionShape::Round) {
                width
            } else {
                bar.section_height_mm.unwrap_or(width)
            },
        })
    }
}

fn is_thick(board: &Material) -> bool {
    board.thickness_mm.unwrap_or(15.0) > RULES.thin_sheet_mm
}
