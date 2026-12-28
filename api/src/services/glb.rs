//! Checks binary glTF files before they are kept.

use serde_json::Value;
use thiserror::Error;

const HEADER: usize = 12;
const CHUNK_HEADER: usize = 8;
const JSON_CHUNK: &[u8] = b"JSON";

#[derive(Debug, PartialEq, Error)]
pub enum GlbError {
    #[error("O arquivo não é um modelo GLB válido.")]
    Malformed,
    /// The browser would fetch whatever address the file names, whenever someone opens the scene.
    #[error("O modelo depende de arquivos externos: importe-o junto com as texturas dele.")]
    External,
}

/// Accepts only a complete glTF 2.0 binary that carries all of its data.
pub fn check(bytes: &[u8]) -> Result<(), GlbError> {
    let word = |at: usize| {
        bytes
            .get(at..at + 4)
            .and_then(|word| word.try_into().ok())
            .map(u32::from_le_bytes)
            .and_then(|word| usize::try_from(word).ok())
            .ok_or(GlbError::Malformed)
    };

    if !bytes.starts_with(b"glTF") || word(4)? != 2 || word(8)? != bytes.len() {
        return Err(GlbError::Malformed);
    }

    let start = HEADER + CHUNK_HEADER;
    let json = word(HEADER)?
        .checked_add(start)
        .and_then(|end| bytes.get(start..end))
        .ok_or(GlbError::Malformed)?;
    if bytes.get(HEADER + 4..start) != Some(JSON_CHUNK) {
        return Err(GlbError::Malformed);
    }

    let document: Value = serde_json::from_slice(json).map_err(|_| GlbError::Malformed)?;
    let external = ["buffers", "images"]
        .iter()
        .filter_map(|list| document[list].as_array())
        .flatten()
        .filter_map(|item| item["uri"].as_str())
        .any(|uri| !uri.starts_with("data:"));

    if external { Err(GlbError::External) } else { Ok(()) }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn glb(json: &str) -> Vec<u8> {
        let mut json = json.as_bytes().to_vec();
        json.resize(json.len().next_multiple_of(4), b' ');
        let size = |value: usize| u32::try_from(value).expect("small").to_le_bytes();

        let mut bytes = b"glTF".to_vec();
        bytes.extend(size(2));
        bytes.extend(size(HEADER + CHUNK_HEADER + json.len()));
        bytes.extend(size(json.len()));
        bytes.extend(JSON_CHUNK);
        bytes.extend(json);
        bytes
    }

    #[test]
    fn a_self_contained_file_is_accepted() {
        assert_eq!(
            check(&glb(r#"{"asset":{"version":"2.0"},"buffers":[{"byteLength":0}]}"#)),
            Ok(())
        );
        assert_eq!(
            check(&glb(r#"{"images":[{"uri":"data:image/png;base64,AA=="}]}"#)),
            Ok(())
        );
    }

    #[test]
    fn broken_files_and_outside_addresses_are_refused() {
        let good = glb("{}");
        assert_eq!(check(b"<html>"), Err(GlbError::Malformed));
        assert_eq!(check(&good[..good.len() - 1]), Err(GlbError::Malformed));
        assert_eq!(check(&glb("{nope}")), Err(GlbError::Malformed));
        assert_eq!(
            check(&glb(r#"{"images":[{"uri":"https://tracker.test/x.png"}]}"#)),
            Err(GlbError::External)
        );
    }
}
