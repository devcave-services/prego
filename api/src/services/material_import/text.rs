//! Turns web pages and spreadsheets into plain text the model reads well.

use std::io::Cursor;

use calamine::{Data, Reader, open_workbook_auto_from_rs};
use scraper::{ElementRef, Html, Node, Selector};
use url::Url;

use super::pages::same_host;

const MAX_STRUCTURED_CHARS: usize = 20_000;
const MAX_LINKS: usize = 60;
/// Rows a chunk of a spreadsheet holds: few enough for the model to answer them all within its output limit.
const ROWS_PER_CHUNK: usize = 40;
/// The first rows are repeated in later chunks, since the header may not be the very first one.
const HEADER_ROWS: usize = 4;
pub const MAX_ROWS: usize = 1000;

/// What a page says: title, prices in its metadata, structured product data, visible text and links to its own site.
pub fn page_text(html: &str, url: &Url) -> String {
    let document = Html::parse_document(html);
    let mut out = String::new();

    for element in select(&document, "title") {
        push_line(
            &mut out,
            &format!("Título: {}", squash(&element.text().collect::<String>())),
        );
    }
    for element in select(&document, "meta[content]") {
        let name = element
            .attr("property")
            .or_else(|| element.attr("name"))
            .unwrap_or_default();
        let wanted = ["og:title", "og:description", "description"].contains(&name)
            || name.contains("price")
            || name.contains("availability");
        if wanted {
            push_line(
                &mut out,
                &format!("{name}: {}", squash(element.attr("content").unwrap_or_default())),
            );
        }
    }

    let mut structured = String::new();
    for element in select(&document, r#"script[type="application/ld+json"]"#) {
        push_line(&mut structured, &squash(&element.text().collect::<String>()));
    }
    if !structured.is_empty() {
        push_line(&mut out, "Dados estruturados (JSON-LD):");
        push_line(&mut out, truncate(&structured, MAX_STRUCTURED_CHARS));
    }

    push_line(&mut out, "Texto da página:");
    if let Some(body) = select(&document, "body").next() {
        let mut text = String::new();
        visible_text(body, &mut text);
        for line in text.lines() {
            push_line(&mut out, &squash(line));
        }
    }

    let mut links: Vec<String> = Vec::new();
    for element in select(&document, "a[href]") {
        let label = squash(&element.text().collect::<String>());
        let Some(target) = element.attr("href").and_then(|href| url.join(href).ok()) else {
            continue;
        };
        if label.chars().count() < 12 || !same_host(&target, url) || links.len() >= MAX_LINKS {
            continue;
        }
        let link = format!("- {}: {target}", truncate(&label, 120));
        if !links.contains(&link) {
            links.push(link);
        }
    }
    if !links.is_empty() {
        push_line(&mut out, "Links do mesmo site:");
        push_line(&mut out, &links.join("\n"));
    }

    out
}

fn select<'a>(document: &'a Html, selector: &str) -> impl Iterator<Item = ElementRef<'a>> {
    Selector::parse(selector)
        .ok()
        .map(|selector| document.select(&selector).collect::<Vec<_>>())
        .unwrap_or_default()
        .into_iter()
}

fn visible_text(element: ElementRef<'_>, out: &mut String) {
    for child in element.children() {
        match child.value() {
            Node::Text(text) => out.push_str(text),
            Node::Element(tag) => {
                let name = tag.name();
                if ["script", "style", "noscript", "svg", "template", "iframe"].contains(&name) {
                    continue;
                }
                let block = !["span", "a", "b", "strong", "i", "em", "small", "sup", "sub"].contains(&name);
                out.push(if block { '\n' } else { ' ' });
                if let Some(child) = ElementRef::wrap(child) {
                    visible_text(child, out);
                }
                if block {
                    out.push('\n');
                }
            }
            _ => {}
        }
    }
}

fn push_line(out: &mut String, line: &str) {
    if !line.is_empty() {
        out.push_str(line);
        out.push('\n');
    }
}

fn squash(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn truncate(text: &str, max_chars: usize) -> &str {
    text.char_indices()
        .nth(max_chars)
        .map_or(text, |(index, _)| &text[..index])
}

/// Splits long text at line ends into pieces of about `max_chars`.
pub fn chunk_text(text: &str, max_chars: usize) -> Vec<String> {
    let mut chunks = vec![String::new()];
    let mut length = 0;

    for line in text.lines() {
        let line = truncate(line, max_chars);
        let size = line.chars().count() + 1;
        if length + size > max_chars && length > 0 {
            chunks.push(String::new());
            length = 0;
        }
        if let Some(chunk) = chunks.last_mut() {
            chunk.push_str(line);
            chunk.push('\n');
        }
        length += size;
    }
    chunks.retain(|chunk| !chunk.trim().is_empty());

    chunks
}

/// Rows of a table as `cell | cell`, in chunks, and how many rows there were (more than [`MAX_ROWS`] are left out).
#[derive(Debug, Default)]
pub struct Rows {
    pub chunks: Vec<String>,
    pub total: usize,
}

pub fn workbook(bytes: Vec<u8>) -> Result<Rows, String> {
    let mut workbook = open_workbook_auto_from_rs(Cursor::new(bytes)).map_err(|error| error.to_string())?;
    let mut rows = Rows::default();

    for (name, range) in workbook.worksheets() {
        let lines: Vec<String> = range
            .rows()
            .map(|row| {
                let cells: Vec<String> = row.iter().map(cell).collect();
                cells.join(" | ")
            })
            .collect();
        rows.add(&format!("Aba \"{name}\""), lines);
    }

    Ok(rows)
}

fn cell(data: &Data) -> String {
    match data {
        Data::Empty => String::new(),
        other => squash(&other.to_string()),
    }
}

/// CSV files saved by Brazilian Excel come in Windows-1252 and with `;`; the model reads any separator.
pub fn csv(bytes: &[u8]) -> Rows {
    let mut rows = Rows::default();
    rows.add("Tabela", decode(bytes).lines().map(ToOwned::to_owned).collect());

    rows
}

pub fn decode(bytes: &[u8]) -> String {
    let bytes = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes);

    std::str::from_utf8(bytes).map_or_else(
        |_| bytes.iter().map(|byte| char::from(*byte)).collect(),
        ToOwned::to_owned,
    )
}

impl Rows {
    fn add(&mut self, title: &str, lines: Vec<String>) {
        let mut lines: Vec<String> = lines
            .into_iter()
            .filter(|line| line.chars().any(char::is_alphanumeric))
            .collect();
        let room = MAX_ROWS.saturating_sub(self.total);
        self.total += lines.len();
        lines.truncate(room);

        for (index, chunk) in lines.chunks(ROWS_PER_CHUNK).enumerate() {
            let mut text = format!("{title}\n");
            if index > 0 {
                text.push_str("Início da tabela, só para entender as colunas (não importe estas linhas de novo):\n");
                text.push_str(&lines[..HEADER_ROWS.min(lines.len())].join("\n"));
                text.push_str("\nLinhas a importar:\n");
            }
            text.push_str(&chunk.join("\n"));
            self.chunks.push(text);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_page_keeps_its_product_data_and_drops_its_scripts() {
        let url = Url::parse("https://loja.com.br/mdf").expect("url");
        let text = page_text(
            r#"<html><head><title>MDF  Branco</title><meta property="product:price:amount" content="289.90">
            <script type="application/ld+json">{"@type":"Product","name":"MDF Branco 15mm"}</script>
            <script>var secret = 1;</script></head>
            <body><h1>MDF Branco 15mm</h1><div>R$ <b>289</b>,90</div><style>.a{}</style>
            <a href="/mdf-freijo">Chapa de MDF Freijó 18mm</a><a href="https://outro.com/x">Chapa de outro site</a></body></html>"#,
            &url,
        );

        assert!(text.contains("Título: MDF Branco"), "{text}");
        assert!(text.contains("product:price:amount: 289.90"));
        assert!(text.contains(r#""@type":"Product""#));
        assert!(text.contains("https://loja.com.br/mdf-freijo"));
        assert!(!text.contains("secret") && !text.contains("outro.com") && !text.contains(".a{}"));
    }

    #[test]
    fn long_tables_are_chunked_with_their_header() {
        let mut lines = vec!["Nome;Preço".to_owned()];
        lines.extend((1..=1100).map(|n| format!("Chapa {n};{n},90")));
        let rows = csv(lines.join("\n").as_bytes());

        assert_eq!(rows.total, 1101);
        assert_eq!(rows.chunks.len(), MAX_ROWS / ROWS_PER_CHUNK);
        assert!(rows.chunks[1].contains("Nome;Preço"));
        assert!(rows.chunks[1].contains("Chapa 40;"));
    }

    #[test]
    fn windows_1252_text_is_decoded() {
        assert_eq!(decode(b"Pre\xe7o"), "Preço");
        assert_eq!(decode("\u{feff}Preço".as_bytes()), "Preço");
    }
}
