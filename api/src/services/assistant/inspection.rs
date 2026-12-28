//! Quick geometric checks the assistant runs on its own draft, so it can fix what it built before answering.
//! The editor's full analysis (joints, fasteners, structure, tipping) still runs in the front-end.

use std::collections::{HashMap, HashSet, VecDeque};

use serde::Serialize;

use super::draft::FurnitureDraft;
use crate::models::{Material, MaterialKind, Mechanism, MechanismKind, Mounting, Part, PartRole};
use crate::support::geometry::{Bounds, kept_apart_by_cuts};
use crate::support::rules::{Gaps, RULES};

const DIMENSION_TOLERANCE_MM: f64 = 0.5;
/// Past this many, overlaps are summed up in one finding instead of listed.
const MAX_LISTED_OVERLAPS: usize = 12;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Error,
    Warning,
    Info,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Finding {
    pub severity: Severity,
    pub message: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub part_uids: Vec<String>,
}

impl Finding {
    fn new(severity: Severity, message: impl Into<String>, parts: &[&Part]) -> Self {
        Self {
            severity,
            message: message.into(),
            part_uids: parts.iter().map(|part| part.uid.clone()).collect(),
        }
    }
}

/// Everything the checks found, most severe first.
pub fn inspect(draft: &FurnitureDraft, materials: &[Material], gaps: Gaps) -> Vec<Finding> {
    let materials: HashMap<i64, &Material> = materials.iter().map(|material| (material.id, material)).collect();
    let mut findings = Vec::new();

    if draft.parts.is_empty() {
        findings.push(Finding::new(Severity::Info, "O móvel ainda não tem peças.", &[]));
        return findings;
    }

    for part in &draft.parts {
        match materials.get(&part.material_id) {
            Some(material) => check_stock(part, material, &mut findings),
            None => findings.push(Finding::new(
                Severity::Error,
                format!("\"{}\" usa um material que não existe.", part.name),
                &[part],
            )),
        }
        check_placement(part, draft.mounting, &mut findings);
    }
    check_overlaps(draft, &mut findings);
    check_support(draft, gaps, &mut findings);
    check_moving_parts(draft, &mut findings);
    check_front_gaps(draft, gaps, &mut findings);
    check_slide_clearance(draft, &mut findings);

    findings.sort_by_key(|finding| finding.severity);
    findings
}

/// Sheets must fit the sheet and match its thickness; bars must fit the bar length and match its section.
fn check_stock(part: &Part, material: &Material, findings: &mut Vec<Finding>) {
    let mut dims = [part.width_mm, part.height_mm, part.depth_mm];
    dims.sort_by(|a, b| b.total_cmp(a));
    let [longest, middle, shortest] = dims;
    let name = &part.name;

    match material.kind {
        MaterialKind::Sheet | MaterialKind::Lumber => {
            if let (Some(length), Some(width)) = (material.length_mm, material.width_mm) {
                let (sheet_long, sheet_short) = (length.max(width), length.min(width));
                if longest > sheet_long + DIMENSION_TOLERANCE_MM || middle > sheet_short + DIMENSION_TOLERANCE_MM {
                    findings.push(Finding::new(
                        Severity::Warning,
                        format!(
                            "\"{name}\" ({longest:.0} × {middle:.0} mm) não cabe em \"{}\" ({sheet_long:.0} × {sheet_short:.0} mm): divida a peça ou use outro material.",
                            material.name
                        ),
                        &[part],
                    ));
                }
            }
            if let Some(thickness) = material.thickness_mm
                && (shortest - thickness).abs() > DIMENSION_TOLERANCE_MM
            {
                findings.push(Finding::new(
                    Severity::Warning,
                    format!(
                        "\"{name}\" tem {shortest:.1} mm de espessura, mas \"{}\" tem {thickness:.1} mm: a menor medida da peça deve ser a espessura do material.",
                        material.name
                    ),
                    &[part],
                ));
            }
        }
        MaterialKind::Tube | MaterialKind::Profile => {
            if let Some(length) = material.length_mm
                && longest > length + DIMENSION_TOLERANCE_MM
            {
                findings.push(Finding::new(
                    Severity::Warning,
                    format!(
                        "\"{name}\" mede {longest:.0} mm, mais que a barra de \"{}\" ({length:.0} mm): emende ou encurte.",
                        material.name
                    ),
                    &[part],
                ));
            }
            if let Some(width) = material.width_mm {
                let height = material.section_height_mm.unwrap_or(width);
                let mut section = [width, height];
                section.sort_by(|a, b| b.total_cmp(a));
                let fits = (middle - section[0]).abs() <= DIMENSION_TOLERANCE_MM
                    && (shortest - section[1]).abs() <= DIMENSION_TOLERANCE_MM;
                if !fits {
                    findings.push(Finding::new(
                        Severity::Warning,
                        format!(
                            "\"{name}\" tem seção {middle:.0} × {shortest:.0} mm, mas \"{}\" é {:.0} × {:.0} mm: as duas menores medidas da peça devem ser a seção da barra.",
                            material.name, section[0], section[1]
                        ),
                        &[part],
                    ));
                }
            }
        }
        MaterialKind::Hardware | MaterialKind::Finish | MaterialKind::Other => findings.push(Finding::new(
            Severity::Warning,
            format!(
                "\"{name}\" usa \"{}\", que não é chapa, madeira nem barra.",
                material.name
            ),
            &[part],
        )),
    }
}

fn check_placement(part: &Part, mounting: Mounting, findings: &mut Vec<Finding>) {
    if part.y_mm < -RULES.contact_tolerance_mm {
        findings.push(Finding::new(
            Severity::Error,
            format!("\"{}\" está abaixo do chão (y = {:.0} mm).", part.name, part.y_mm),
            &[part],
        ));
    }
    if mounting != Mounting::Floor && part.z_mm < -RULES.contact_tolerance_mm {
        findings.push(Finding::new(
            Severity::Error,
            format!("\"{}\" entra na parede (z = {:.0} mm).", part.name, part.z_mm),
            &[part],
        ));
    }
}

fn check_overlaps(draft: &FurnitureDraft, findings: &mut Vec<Finding>) {
    let bounds: Vec<Bounds> = draft.parts.iter().map(Bounds::of).collect();
    let mut overlaps = 0;

    for (i, a) in draft.parts.iter().enumerate() {
        for (j, b) in draft.parts.iter().enumerate().skip(i + 1) {
            if !bounds[i].penetrates(&bounds[j], RULES.contact_tolerance_mm)
                || kept_apart_by_cuts(a, b, RULES.contact_tolerance_mm)
            {
                continue;
            }
            overlaps += 1;
            if overlaps <= MAX_LISTED_OVERLAPS {
                findings.push(Finding::new(
                    Severity::Error,
                    format!(
                        "\"{}\" e \"{}\" ocupam o mesmo espaço: afaste ou encurte uma delas.",
                        a.name, b.name
                    ),
                    &[a, b],
                ));
            }
        }
    }

    if overlaps > MAX_LISTED_OVERLAPS {
        findings.push(Finding::new(
            Severity::Error,
            format!(
                "E mais {} pares de peças se atravessando.",
                overlaps - MAX_LISTED_OVERLAPS
            ),
            &[],
        ));
    }
}

/// Every part must reach the floor or the wall (as the mounting says) through parts that touch each other.
fn check_support(draft: &FurnitureDraft, gaps: Gaps, findings: &mut Vec<Finding>) {
    let bounds: Vec<Bounds> = draft.parts.iter().map(Bounds::of).collect();
    let on_floor = |b: &Bounds| b.min[1].abs() <= RULES.contact_tolerance_mm;
    let on_wall = |b: &Bounds| b.min[2].abs() <= RULES.contact_tolerance_mm;
    let is_anchor = |b: &Bounds| match draft.mounting {
        Mounting::Floor => on_floor(b),
        Mounting::Wall => on_wall(b),
        Mounting::FloorWall => on_floor(b) || on_wall(b),
    };

    let mut reached: Vec<bool> = bounds.iter().map(is_anchor).collect();
    if !reached.contains(&true) {
        let message = match draft.mounting {
            Mounting::Floor => "Nenhuma peça toca o chão (y = 0).",
            Mounting::Wall => "Nenhuma peça encosta na parede (z = 0) para fixar o móvel suspenso.",
            Mounting::FloorWall => "Nenhuma peça toca o chão (y = 0) nem a parede (z = 0).",
        };
        findings.push(Finding::new(Severity::Error, message, &[]));
        return;
    }

    let mut queue: VecDeque<usize> = (0..bounds.len()).filter(|&i| reached[i]).collect();
    while let Some(i) = queue.pop_front() {
        for j in 0..bounds.len() {
            if !reached[j]
                && (bounds[i].touches(&bounds[j], RULES.contact_tolerance_mm) || carried(draft, &bounds, gaps, i, j))
            {
                reached[j] = true;
                queue.push_back(j);
            }
        }
    }

    let loose: Vec<&Part> = draft
        .parts
        .iter()
        .zip(&reached)
        .filter(|(_, reached)| !**reached)
        .map(|(part, _)| part)
        .collect();
    if !loose.is_empty() {
        let names = loose
            .iter()
            .map(|part| format!("\"{}\"", part.name))
            .collect::<Vec<_>>()
            .join(", ");
        findings.push(Finding::new(
            Severity::Error,
            format!("Peças soltas, sem contato com nada que chegue ao chão ou à parede: {names}."),
            &loose,
        ));
    }
}

/// Doors and drawers move only through a hinge or a slide; the editor guesses one when it's missing.
fn check_moving_parts(draft: &FurnitureDraft, findings: &mut Vec<Finding>) {
    let moving: HashSet<&str> = draft
        .mechanisms
        .iter()
        .flat_map(|mechanism| mechanism.part_uids.iter().map(String::as_str))
        .collect();
    let without: Vec<&Part> = draft
        .parts
        .iter()
        .filter(|part| matches!(part.role, PartRole::Door) && !moving.contains(part.uid.as_str()))
        .collect();

    if !without.is_empty() {
        let names = without
            .iter()
            .map(|part| format!("\"{}\"", part.name))
            .collect::<Vec<_>>()
            .join(", ");
        findings.push(Finding::new(
            Severity::Info,
            format!("Portas sem dobradiça definida: {names}. Use add_mechanism (kind hinge)."),
            &without,
        ));
    }
}

fn mechanism_of<'a>(draft: &'a FurnitureDraft, part: &Part) -> Option<&'a Mechanism> {
    draft
        .mechanisms
        .iter()
        .find(|mechanism| mechanism.part_uids.contains(&part.uid))
}

/// Whether a hinge or slide holds one of the two parts to the other across the gap it needs.
fn carried(draft: &FurnitureDraft, bounds: &[Bounds], gaps: Gaps, a: usize, b: usize) -> bool {
    let holds = |moving: usize, fixed: usize| {
        let Some(mechanism) = mechanism_of(draft, &draft.parts[moving]) else {
            return false;
        };
        let anchor = &draft.parts[fixed].uid;
        if mechanism.part_uids.contains(anchor) || mechanism.anchor_uid.as_ref().is_some_and(|uid| uid != anchor) {
            return false;
        }
        let reach = match mechanism.kind {
            MechanismKind::Hinge => gaps.door_mm + RULES.hinge_reach_mm,
            MechanismKind::Slide => RULES.max_slide_clearance_mm,
        };
        bounds[moving].touches(&bounds[fixed], reach)
    };
    holds(a, b) || holds(b, a)
}

fn is_door(draft: &FurnitureDraft, part: &Part) -> bool {
    match mechanism_of(draft, part) {
        Some(mechanism) => mechanism.kind == MechanismKind::Hinge,
        None => part.role == PartRole::Door,
    }
}

/// Upright doors, and the front panel of each drawer.
fn is_front(draft: &FurnitureDraft, part: &Part) -> bool {
    if part.depth_mm > part.width_mm.min(part.height_mm) {
        return false;
    }
    if is_door(draft, part) {
        return true;
    }
    mechanism_of(draft, part).is_some_and(|mechanism| {
        let end = |part: &Part| part.z_mm + part.depth_mm;
        let members = draft
            .parts
            .iter()
            .filter(|other| mechanism.part_uids.contains(&other.uid));
        mechanism.part_uids.len() > 1
            && members.map(end).fold(f64::MIN, f64::max) <= end(part) + RULES.contact_tolerance_mm
    })
}

/// Doors and drawer fronts need room beside their neighbours, and inside the outline of the furniture.
fn check_front_gaps(draft: &FurnitureDraft, gaps: Gaps, findings: &mut Vec<Finding>) {
    let fronts: Vec<&Part> = draft.parts.iter().filter(|part| is_front(draft, part)).collect();
    let is_moving = |part: &Part| is_door(draft, part) || mechanism_of(draft, part).is_some();
    let carcass = draft
        .parts
        .iter()
        .filter(|part| !is_moving(part))
        .map(Bounds::of)
        .reduce(|a, b| a.union(&b));

    for (index, front) in fronts.iter().enumerate() {
        let bounds = Bounds::of(front);

        for other in &draft.parts {
            let same_unit =
                mechanism_of(draft, front).is_some_and(|mechanism| mechanism.part_uids.contains(&other.uid));
            let seen = fronts[..=index].iter().any(|earlier| earlier.uid == other.uid);
            if same_unit || seen {
                continue;
            }
            let [x, y, z] = bounds.overlap(&Bounds::of(other));
            // Side by side: sharing depth and one direction of the front, apart along the other...
            let gap = if x > y { -y } else { -x };
            if z > RULES.contact_tolerance_mm
                && x.max(y) > RULES.contact_tolerance_mm
                && gap >= -RULES.contact_tolerance_mm
                && gap < gaps.door_mm - RULES.gap_tolerance_mm
            {
                findings.push(Finding::new(
                    Severity::Warning,
                    format!(
                        "\"{}\" está a {:.1} mm de \"{}\": deixe pelo menos {} mm para abrir sem raspar.",
                        front.name,
                        gap.max(0.0),
                        other.name,
                        gaps.door_mm
                    ),
                    &[front, other],
                ));
            }
        }

        let Some(carcass) = carcass.filter(|carcass| carcass.overlap(&bounds)[2] <= RULES.contact_tolerance_mm) else {
            continue;
        };
        let margins = [0, 1].into_iter().flat_map(|axis| {
            [
                bounds.min[axis] - carcass.min[axis],
                carcass.max[axis] - bounds.max[axis],
            ]
        });
        let tightest = margins
            .filter(|margin| *margin >= -RULES.contact_tolerance_mm)
            .fold(f64::MAX, f64::min);
        if tightest < gaps.edge_mm - RULES.gap_tolerance_mm {
            findings.push(Finding::new(
                Severity::Warning,
                format!(
                    "\"{}\" fica a {:.1} mm da borda do móvel: deixe pelo menos {} mm.",
                    front.name,
                    tightest.max(0.0),
                    gaps.edge_mm
                ),
                &[front],
            ));
        }
    }
}

/// The drawer box must leave each slide the room it needs.
fn check_slide_clearance(draft: &FurnitureDraft, findings: &mut Vec<Finding>) {
    for mechanism in draft.mechanisms.iter().filter(|m| m.kind == MechanismKind::Slide) {
        let members: Vec<&Part> = mechanism.part_uids.iter().filter_map(|uid| draft.part(uid)).collect();
        let body = members
            .iter()
            .filter(|part| members.len() == 1 || !is_front(draft, part))
            .map(|part| Bounds::of(part))
            .reduce(|a, b| a.union(&b));
        let (Some(body), Some(first)) = (body, members.first()) else {
            continue;
        };
        let minimum = mechanism.clearance_mm.unwrap_or(RULES.slide_clearance_mm);
        let beside: Vec<Bounds> = draft
            .parts
            .iter()
            .filter(|part| mechanism_of(draft, part).is_none() && part.role != PartRole::Back)
            .map(Bounds::of)
            .filter(|bounds| {
                let [_, y, z] = bounds.overlap(&body);
                y > RULES.contact_tolerance_mm && z > RULES.contact_tolerance_mm
            })
            .collect();
        let nearest = |gap: &dyn Fn(&Bounds) -> f64| {
            beside
                .iter()
                .map(gap)
                .filter(|gap| *gap >= -RULES.contact_tolerance_mm)
                .fold(f64::MAX, f64::min)
        };
        let left = nearest(&|bounds| body.min[0] - bounds.max[0]);
        let right = nearest(&|bounds| bounds.min[0] - body.max[0]);
        let tightest = left.min(right);

        let message = if left.max(right) > RULES.max_slide_clearance_mm {
            format!(
                "A gaveta de \"{}\" precisa de uma lateral de cada lado, a {minimum} mm da caixa, para as corrediças.",
                first.name
            )
        } else if tightest < minimum - RULES.gap_tolerance_mm {
            format!(
                "A caixa da gaveta de \"{}\" deixa só {:.1} mm para a corrediça; ela precisa de {minimum} mm de cada lado.",
                first.name,
                tightest.max(0.0)
            )
        } else {
            continue;
        };
        findings.push(Finding::new(Severity::Warning, message, &members));
    }
}
