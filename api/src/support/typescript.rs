//! Writes the types of the JSON the API speaks, and constants, as TypeScript, from the schemas `schemars` derives.

use std::fmt::Write;

use schemars::JsonSchema;
use schemars::generate::{SchemaGenerator, SchemaSettings};
use serde::Serialize;
use serde_json::{Map, Value};

const WIDTH: usize = 110;

/// Collects types, along with every other type they mention.
pub struct Declarations {
    generator: SchemaGenerator,
}

/// Knows the types that have a name, to call them by it even where a schema spells them out.
struct Writer {
    named: Vec<(String, Value)>,
}

impl Declarations {
    pub fn new() -> Self {
        Self {
            generator: SchemaSettings::draft2020_12().for_serialize().into_generator(),
        }
    }

    #[must_use]
    pub fn with<T: JsonSchema>(mut self) -> Self {
        self.generator.subschema_for::<T>();

        self
    }

    /// The declarations, in alphabetical order.
    pub fn write(mut self) -> String {
        let mut named: Vec<(String, Value)> = self.generator.take_definitions(true).into_iter().collect();
        named.sort_by(|(a, _), (b, _)| a.cmp(b));
        let writer = Writer { named };

        writer
            .named
            .iter()
            .map(|(name, schema)| writer.declaration(name, schema))
            .collect::<Vec<_>>()
            .join("\n")
    }
}

impl Default for Declarations {
    fn default() -> Self {
        Self::new()
    }
}

/// A constant with the fields of `value`, described as in its type.
pub fn constant<T: JsonSchema + Serialize>(name: &str, value: &T) -> serde_json::Result<String> {
    let schema = SchemaSettings::draft2020_12()
        .into_generator()
        .into_root_schema_for::<T>();
    let schema = schema.as_value();
    let value = serde_json::to_value(value)?;
    let mut text = format!("{}export const {name} = {{\n", comment(schema, ""));
    for (field, described, _) in fields(schema) {
        let _ = writeln!(
            text,
            "{}  {field}: {},",
            comment(described, "  "),
            literal(&value[field])
        );
    }
    text.push_str("} as const\n");

    Ok(text)
}

impl Writer {
    fn declaration(&self, name: &str, schema: &Value) -> String {
        let comment = comment(schema, "");
        let is_interface = schema["properties"].is_object() && !is_union(schema) && schema["$ref"].is_null();
        if is_interface {
            format!("{comment}export interface {name} {}\n", self.object(schema, ""))
        } else {
            format!(
                "{comment}export type {name} ={}\n",
                after_sign(self.spelled_out(schema, ""))
            )
        }
    }

    /// The type a schema stands for, inside something indented by `indent`.
    fn expression(&self, schema: &Value, indent: &str) -> String {
        match self.named.iter().find(|(_, named)| is_same_type(named, schema)) {
            Some((name, _)) => name.clone(),
            None => self.spelled_out(schema, indent),
        }
    }

    fn spelled_out(&self, schema: &Value, indent: &str) -> String {
        if let Some(reference) = schema["$ref"].as_str() {
            let name = reference.rsplit('/').next().unwrap_or("unknown");
            // A variant with data has its tag next to the reference...
            return if schema["properties"].is_object() {
                format!("{} & {name}", self.inline_object(schema, indent))
            } else {
                name.to_owned()
            };
        }
        if is_union(schema) {
            return union(self.options(schema, indent), indent);
        }
        if let Some([only]) = schema["allOf"].as_array().map(Vec::as_slice) {
            return self.expression(only, indent);
        }
        if let Some(value) = schema.get("const") {
            return literal(value);
        }

        match &schema["type"] {
            Value::Array(kinds) => {
                let options = kinds
                    .iter()
                    .filter_map(Value::as_str)
                    .map(|kind| self.typed(kind, schema, indent))
                    .collect();

                union(options, indent)
            }
            Value::String(kind) => self.typed(kind, schema, indent),
            _ => "unknown".to_owned(),
        }
    }

    /// What a union is made of. The variants with a comment come as a union inside it, which is one with it.
    fn options(&self, schema: &Value, indent: &str) -> Vec<String> {
        if let Some(values) = schema["enum"].as_array() {
            return values.iter().map(literal).collect();
        }

        schema["oneOf"]
            .as_array()
            .or_else(|| schema["anyOf"].as_array())
            .into_iter()
            .flatten()
            .flat_map(|option| {
                if is_union(option) {
                    self.options(option, indent)
                } else {
                    vec![self.expression(option, indent)]
                }
            })
            .collect()
    }

    fn typed(&self, kind: &str, schema: &Value, indent: &str) -> String {
        match kind {
            "string" | "boolean" | "null" => kind.to_owned(),
            "number" | "integer" => "number".to_owned(),
            "array" => self.array(schema, indent),
            "object" if schema["properties"].is_object() => self.inline_object(schema, indent),
            "object" => match schema.get("additionalProperties") {
                Some(values) if values.is_object() => {
                    format!("Record<string, {}>", self.expression(values, indent))
                }
                _ => "Record<string, unknown>".to_owned(),
            },
            _ => "unknown".to_owned(),
        }
    }

    /// `T[]`, or a tuple when there's always the same number of them.
    fn array(&self, schema: &Value, indent: &str) -> String {
        let item = self.expression(&schema["items"], indent);
        let length = schema["minItems"]
            .as_u64()
            .filter(|least| schema["maxItems"].as_u64() == Some(*least))
            .and_then(|length| usize::try_from(length).ok());

        match length {
            Some(length) => format!("[{}]", vec![item; length].join(", ")),
            None if item.contains([' ', '&']) => format!("Array<{item}>"),
            None => format!("{item}[]"),
        }
    }

    fn inline_object(&self, schema: &Value, indent: &str) -> String {
        let fields: Vec<String> = fields(schema)
            .map(|(name, field, mark)| format!("{name}{mark}: {}", self.expression(field, indent)))
            .collect();

        format!("{{ {} }}", fields.join(", "))
    }

    fn object(&self, schema: &Value, indent: &str) -> String {
        let inner = format!("{indent}  ");
        let mut text = "{\n".to_owned();
        for (name, field, mark) in fields(schema) {
            let _ = writeln!(
                text,
                "{}{inner}{name}{mark}:{}",
                self.field_comment(field, &inner),
                after_sign(self.expression(field, &inner))
            );
        }
        text.push_str(indent);
        text.push('}');

        text
    }

    /// What is said of a field, unless it's only what its type already says.
    fn field_comment(&self, field: &Value, indent: &str) -> String {
        let repeats_its_type = self
            .named
            .iter()
            .any(|(_, named)| is_same_type(named, field) && named["description"] == field["description"]);

        if repeats_its_type {
            String::new()
        } else {
            comment(field, indent)
        }
    }
}

fn is_union(schema: &Value) -> bool {
    ["oneOf", "anyOf", "enum"].iter().any(|key| schema[key].is_array())
}

/// Whether two schemas are the same but for how they are described. Only what has parts is worth a name.
fn is_same_type(named: &Value, schema: &Value) -> bool {
    let undescribed = |schema: &Value| {
        let mut schema = schema.clone();
        if let Some(schema) = schema.as_object_mut() {
            schema.retain(|key, _| !["title", "description", "$ref"].contains(&key.as_str()));
        }

        schema
    };

    schema["$ref"].is_null()
        && (is_union(schema) || schema["properties"].is_object())
        && undescribed(named) == undescribed(schema)
}

fn union(mut options: Vec<String>, indent: &str) -> String {
    // `null` reads better at the end...
    options.sort_by_key(|option| option == "null");
    options.dedup();
    let line = options.join(" | ");
    if line.len() + indent.len() <= WIDTH {
        return line;
    }

    options.into_iter().fold(String::new(), |mut text, option| {
        let _ = write!(text, "\n{indent}  | {option}");
        text
    })
}

/// What goes after a `:` or `=`: on the same line, unless it starts on the next one.
fn after_sign(expression: String) -> String {
    if expression.starts_with('\n') {
        expression
    } else {
        format!(" {expression}")
    }
}

/// Each property with its schema, and a `?` when it may be missing.
fn fields(schema: &Value) -> impl Iterator<Item = (&String, &Value, &'static str)> {
    let required: Vec<&str> = schema["required"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();

    schema["properties"]
        .as_object()
        .into_iter()
        .flat_map(Map::iter)
        .map(move |(name, field)| (name, field, if required.contains(&name.as_str()) { "" } else { "?" }))
}

fn comment(schema: &Value, indent: &str) -> String {
    let Some(description) = schema["description"].as_str() else {
        return String::new();
    };
    let lines: Vec<&str> = description.lines().map(str::trim).collect();

    match lines.as_slice() {
        [line] => format!("{indent}/** {line} */\n"),
        lines => {
            let body: String = lines
                .iter()
                .map(|line| format!("{indent} * {line}").trim_end().to_owned() + "\n")
                .collect();

            format!("{indent}/**\n{body}{indent} */\n")
        }
    }
}

fn literal(value: &Value) -> String {
    match value {
        Value::String(text) => format!("'{text}'"),
        // `12.0` is just `12` there...
        Value::Number(number) => number
            .as_f64()
            .filter(|value| value.fract() == 0.0)
            .map_or_else(|| number.to_string(), |value| format!("{value:.0}")),
        other => other.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use serde::Serialize;

    use super::*;

    #[derive(Serialize, JsonSchema)]
    #[serde(rename_all = "snake_case")]
    #[expect(dead_code, reason = "only its schema matters")]
    enum Colour {
        Red,
        /// The one of the sky.
        Blue,
    }

    #[derive(Serialize, JsonSchema)]
    #[serde(tag = "kind", rename_all = "snake_case")]
    #[expect(dead_code, reason = "only its schema matters")]
    enum Shape {
        Box(Sides),
    }

    /// How long each side is.
    #[derive(Serialize, JsonSchema)]
    struct Sides {
        size: [f64; 3],
        /// Without one it's plain.
        colour: Option<Colour>,
        #[serde(skip_serializing_if = "Vec::is_empty")]
        inside: Vec<Shape>,
    }

    #[test]
    fn schemas_become_typescript() {
        assert_eq!(
            Declarations::new().with::<Shape>().write(),
            "export type Colour = 'red' | 'blue'

export type Shape = { kind: 'box' } & Sides

/** How long each side is. */
export interface Sides {
  size: [number, number, number]
  /** Without one it's plain. */
  colour: Colour | null
  inside?: Shape[]
}
"
        );
    }
}
