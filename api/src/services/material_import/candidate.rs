use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::models::{HardwareKind, MaterialFamily, MaterialKind, MaterialUnit, SectionShape, TexturePreset};

const DEFAULT_COLOR: &str = "#d6c4a8";

/// Um material encontrado, como o modelo o descreve. Nada é salvo: o usuário revisa antes.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct MaterialCandidate {
    /// Nome curto com o que distingue o material: tipo, cor ou padrão e espessura. Ex.: "MDF Branco TX 15mm".
    pub name: String,
    /// sheet (chapa), lumber (tábua, ripa, sarrafo), tube (metalon, tubo), profile (cantoneira, barra chata, perfil U),
    /// hardware (dobradiça, corrediça, puxador, parafuso), finish (fita de borda, tinta, verniz) ou other.
    pub kind: MaterialKind,
    /// Do que é feito. Sempre em sheet, lumber, tube e profile: é de onde saem o peso e a resistência.
    pub family: Option<MaterialFamily>,
    /// Que ferragem é. Sempre em hardware: screw, bolt, nut (porca), nail, rivet, dowel (cavilha), minifix, pin (suporte de
    /// prateleira), hinge (dobradiça), slide (corrediça), bracket (cantoneira de montagem), wall_anchor (bucha), stay
    /// (pistão ou articulador), handle (puxador) ou other.
    pub hardware_kind: Option<HardwareKind>,
    /// Como o preço é cobrado: sheet (por chapa), piece (por peça ou barra), meter, square_meter, liter ou unit.
    pub unit: MaterialUnit,
    /// Só ferragens: diâmetro do parafuso, prego, rebite ou cavilha, em milímetros.
    pub diameter_mm: Option<f64>,
    /// Só ferragens: quantas peças vêm em cada unidade comprada. Ex.: 100 em um cento, 2 em um par de corrediças.
    pub pack_quantity: Option<i32>,
    /// Maior medida em milímetros: comprimento da chapa, da tábua, da barra, do parafuso ou da corrediça.
    pub length_mm: Option<f64>,
    /// Largura em milímetros; em tubos e perfis, a largura da seção (ou o diâmetro).
    pub width_mm: Option<f64>,
    /// Espessura em milímetros; em tubos e perfis, a espessura da parede.
    pub thickness_mm: Option<f64>,
    /// Só tubos (square, rectangular, round) e perfis (angle, flat, channel).
    pub section: Option<SectionShape>,
    /// Só tubos e perfis: a altura da seção, quando diferente da largura.
    pub section_height_mm: Option<f64>,
    /// Preço de uma unidade de compra. Null se não aparece; nunca invente.
    pub unit_price: Option<f64>,
    /// Quantidade em estoque do usuário, só se a origem for uma lista dele. O estoque da loja não conta.
    pub stock_quantity: Option<f64>,
    /// Cor predominante em #RRGGBB, vista na imagem ou deduzida do nome.
    pub color: Option<String>,
    /// A textura pronta mais parecida, só se o material tem um padrão visível (madeirado, pedra, metal escovado).
    pub texture: Option<TexturePreset>,
    /// Marca, código, link ou o que faltou ou ficou em dúvida. Curto.
    pub notes: Option<String>,
}

impl MaterialCandidate {
    /// Fits what the model said to what the materials form accepts; a wrong optional value is dropped, not refused.
    pub fn normalized(mut self) -> Option<Self> {
        self.name = clip(&self.name, 120);
        if self.name.is_empty() {
            return None;
        }
        let bar = matches!(self.kind, MaterialKind::Tube | MaterialKind::Profile);
        let hardware = matches!(self.kind, MaterialKind::Hardware | MaterialKind::Other);

        self.hardware_kind = self.hardware_kind.filter(|_| hardware);
        self.diameter_mm = size(self.diameter_mm, 0.5).filter(|diameter| hardware && *diameter <= 50.0);
        self.pack_quantity = self
            .pack_quantity
            .filter(|quantity| hardware && (1..=100_000).contains(quantity));
        self.length_mm = size(self.length_mm, 1.0);
        self.width_mm = size(self.width_mm, 1.0);
        self.thickness_mm = size(self.thickness_mm, 0.1);
        self.section_height_mm = size(self.section_height_mm, 1.0).filter(|_| bar);
        self.section = bar.then(|| self.section.unwrap_or_else(|| self.likely_section()));
        self.unit_price = self
            .unit_price
            .filter(|price| price.is_finite() && (0.0..1e8).contains(price))
            .map(|price| (price * 100.0).round() / 100.0);
        self.stock_quantity = self
            .stock_quantity
            .filter(|quantity| quantity.is_finite() && *quantity >= 0.0);
        self.color = Some(
            self.color
                .filter(|color| is_hex_color(color))
                .unwrap_or_else(|| DEFAULT_COLOR.to_owned())
                .to_lowercase(),
        );
        self.notes = self
            .notes
            .map(|notes| clip(&notes, 500))
            .filter(|notes| !notes.is_empty());

        Some(self)
    }

    fn likely_section(&self) -> SectionShape {
        let uneven = self
            .section_height_mm
            .zip(self.width_mm)
            .is_some_and(|(height, width)| (height - width).abs() > 0.1);

        match self.kind {
            MaterialKind::Profile => SectionShape::Angle,
            _ if uneven => SectionShape::Rectangular,
            _ => SectionShape::Square,
        }
    }
}

fn clip(text: &str, max: usize) -> String {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");

    text.chars().take(max).collect()
}

fn size(value: Option<f64>, min: f64) -> Option<f64> {
    value.filter(|value| value.is_finite() && *value >= min && *value <= 100_000.0)
}

fn is_hex_color(color: &str) -> bool {
    color
        .strip_prefix('#')
        .is_some_and(|digits| digits.len() == 6 && digits.bytes().all(|byte| byte.is_ascii_hexdigit()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wrong_optional_values_are_dropped() {
        let candidate = MaterialCandidate {
            name: "  Metalon   20x40 ".to_owned(),
            kind: MaterialKind::Tube,
            family: None,
            hardware_kind: Some(HardwareKind::Bracket),
            diameter_mm: None,
            pack_quantity: None,
            unit: MaterialUnit::Piece,
            length_mm: Some(6000.0),
            width_mm: Some(40.0),
            thickness_mm: Some(-1.0),
            section: None,
            section_height_mm: Some(20.0),
            unit_price: Some(94.899),
            stock_quantity: Some(f64::NAN),
            color: Some("cinza".to_owned()),
            texture: None,
            notes: Some(" ".to_owned()),
        }
        .normalized()
        .expect("it has a name");

        assert_eq!(candidate.name, "Metalon 20x40");
        assert_eq!(candidate.section, Some(SectionShape::Rectangular));
        assert_eq!(candidate.unit_price, Some(94.9));
        assert_eq!(candidate.color.as_deref(), Some(DEFAULT_COLOR));
        assert!(candidate.thickness_mm.is_none() && candidate.stock_quantity.is_none() && candidate.notes.is_none());
        assert!(candidate.hardware_kind.is_none(), "a tube isn't hardware");
    }
}
