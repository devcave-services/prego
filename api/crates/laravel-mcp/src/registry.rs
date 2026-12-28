//! The tools that `#[mcp::tool]` registers, and how a call's arguments become a request to the tool's route.

use std::collections::BTreeMap;
use std::sync::Arc;

use laravel::routing::{RouteModel, RouteTable};
use rmcp::model::{Tool, ToolAnnotations};
use schemars::JsonSchema;
use schemars::generate::SchemaSettings;
use serde_json::{Map, Value, json};

type JsonObject = Map<String, Value>;

/// A handler marked with `#[mcp::tool]`.
pub struct ToolDefinition {
    pub name: Option<&'static str>,
    pub description: &'static str,
    pub method: &'static str,
    pub module: &'static str,
    pub function: &'static str,
    pub route_params: &'static [fn() -> RouteParam],
    pub query: Option<fn() -> JsonObject>,
    pub body: Option<fn() -> JsonObject>,
    pub url: fn(Vec<(String, String)>) -> laravel::Result<String>,
}

inventory::collect!(ToolDefinition);

impl ToolDefinition {
    /// The given name, or the handler's module and function, such as `posts_store`.
    fn tool_name(&self) -> String {
        let module = self.module.rsplit("::").next().unwrap_or(self.module);

        self.name
            .map_or_else(|| format!("{module}_{}", self.function), str::to_owned)
    }

    fn handler(&self) -> String {
        format!("{}::{}", self.module, self.function)
    }
}

/// A route parameter bound to a model: `{post}` in the URI is the tool's `post_id` argument.
pub struct RouteParam {
    name: &'static str,
    schema: JsonObject,
}

impl RouteParam {
    fn argument(&self) -> String {
        format!("{}_id", self.name)
    }
}

pub fn route_param<M: RouteModel>() -> RouteParam
where
    M::Key: JsonSchema,
{
    RouteParam {
        name: M::PARAMETER,
        schema: schema_of::<M::Key>(),
    }
}

/// The type's schema with its subschemas inlined, since not every MCP client resolves `$ref`.
pub fn schema_of<T: JsonSchema>() -> JsonObject {
    let settings = SchemaSettings::draft2020_12().with(|settings| settings.inline_subschemas = true);
    let mut schema = settings.into_generator().into_root_schema_for::<T>();
    let schema = schema.ensure_object();
    schema.remove("$schema");
    schema.remove("title");

    std::mem::take(schema)
}

/// Where a tool's argument goes in the request.
#[derive(Clone, Copy)]
enum Destination {
    Route(&'static str),
    Query,
    Body,
}

pub(crate) struct RegisteredTool {
    pub(crate) tool: Tool,
    definition: &'static ToolDefinition,
    arguments: BTreeMap<String, Destination>,
}

/// The request a tool call stands for.
#[derive(Debug)]
pub(crate) struct ToolRequest {
    pub(crate) method: &'static str,
    pub(crate) url: String,
    pub(crate) body: Option<Value>,
}

impl RegisteredTool {
    fn new(definition: &'static ToolDefinition) -> Result<Self, String> {
        let mut schema = ArgumentsSchema::default();

        for param in definition.route_params {
            let param = param();
            let argument = param.argument();
            schema.add(
                argument.clone(),
                Value::Object(param.schema),
                Destination::Route(param.name),
            )?;
            schema.required.push(argument);
        }
        if let Some(query) = definition.query {
            schema.merge(query(), Destination::Query)?;
        }
        if let Some(body) = definition.body {
            schema.merge(body(), Destination::Body)?;
        }

        let is_read = definition.method == "GET";
        let annotations = ToolAnnotations::new()
            .read_only(is_read)
            .destructive(matches!(definition.method, "PUT" | "PATCH" | "DELETE"))
            .idempotent(!matches!(definition.method, "POST" | "PATCH"))
            .open_world(false);

        Ok(Self {
            tool: Tool::new(
                definition.tool_name(),
                definition.description,
                Arc::new(schema.to_json()),
            )
            .with_annotations(annotations),
            definition,
            arguments: schema.destinations,
        })
    }

    /// Must run inside the application's context, which knows the routes.
    pub(crate) fn request(&self, arguments: JsonObject) -> Result<ToolRequest, String> {
        let mut params = Vec::new();
        let mut body = JsonObject::new();

        for (name, value) in arguments {
            match self.arguments.get(&name) {
                Some(Destination::Route(param)) => params.push(((*param).to_owned(), text(value))),
                Some(Destination::Query) if value.is_null() => {}
                Some(Destination::Query) => params.push((name, text(value))),
                Some(Destination::Body) => {
                    body.insert(name, value);
                }
                None => {
                    let known: Vec<&str> = self.arguments.keys().map(String::as_str).collect();
                    return Err(format!(
                        "Unknown argument `{name}`. This tool takes: {}.",
                        known.join(", ")
                    ));
                }
            }
        }

        for (name, destination) in &self.arguments {
            if let Destination::Route(param) = destination
                && !params.iter().any(|(key, value)| key == param && !value.is_empty())
            {
                return Err(format!("Missing argument `{name}`."));
            }
        }

        Ok(ToolRequest {
            method: self.definition.method,
            url: (self.definition.url)(params).map_err(|error| error.to_string())?,
            body: self.definition.body.map(|_| Value::Object(body)),
        })
    }
}

fn text(value: Value) -> String {
    match value {
        Value::Null => String::new(),
        Value::String(text) => text,
        value => value.to_string(),
    }
}

#[derive(Default)]
struct ArgumentsSchema {
    properties: JsonObject,
    required: Vec<String>,
    destinations: BTreeMap<String, Destination>,
}

impl ArgumentsSchema {
    fn add(&mut self, name: String, schema: Value, destination: Destination) -> Result<(), String> {
        if self.destinations.insert(name.clone(), destination).is_some() {
            return Err(format!("takes two arguments named `{name}`"));
        }
        self.properties.insert(name, schema);

        Ok(())
    }

    fn merge(&mut self, mut schema: JsonObject, destination: Destination) -> Result<(), String> {
        if let Some(Value::Object(properties)) = schema.remove("properties") {
            for (name, property) in properties {
                self.add(name, property, destination)?;
            }
        }
        if let Some(Value::Array(required)) = schema.remove("required") {
            self.required.extend(required.into_iter().map(text));
        }

        Ok(())
    }

    fn to_json(&self) -> JsonObject {
        let schema = json!({
            "type": "object",
            "properties": self.properties,
            "required": self.required,
            "additionalProperties": false,
        });

        match schema {
            Value::Object(schema) => schema,
            _ => unreachable!("the schema is an object"),
        }
    }
}

/// The application's tools by name.
pub(crate) struct Registry(BTreeMap<String, RegisteredTool>);

impl Registry {
    pub(crate) fn collect() -> Result<Self, String> {
        let mut tools = BTreeMap::new();

        for definition in inventory::iter::<ToolDefinition> {
            let tool =
                RegisteredTool::new(definition).map_err(|problem| format!("`{}` {problem}", definition.handler()))?;
            let name = tool.tool.name.to_string();

            if let Some(other) = tools.insert(name.clone(), tool) {
                return Err(format!(
                    "`{}` and `{}` are both the MCP tool `{name}`",
                    other.definition.handler(),
                    definition.handler()
                ));
            }
        }

        Ok(Self(tools))
    }

    pub(crate) fn find(&self, name: &str) -> Option<&RegisteredTool> {
        self.0.get(name)
    }

    pub(crate) fn tools(&self) -> impl Iterator<Item = &Tool> {
        self.0.values().map(|registered| &registered.tool)
    }
}

/// The tools whose handler has no route with the tool's verb, so calling them could only fail.
///
/// Assert in a test that it's empty: `assert!(mcp::unrouted(app.routes()).is_empty())`.
pub fn unrouted(routes: &RouteTable) -> Vec<String> {
    inventory::iter::<ToolDefinition>
        .into_iter()
        .filter(|tool| {
            !routes
                .iter()
                .any(|route| route.handler == tool.handler() && route.methods.iter().any(|verb| verb == tool.method))
        })
        .map(|tool| format!("{} {}", tool.method, tool.handler()))
        .collect()
}
