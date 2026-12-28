//! The chat as the editor shows it, read back from the agent's message history.

use serde::Serialize;
use serde_json::Value;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ChatMessage {
    pub role: &'static str,
    pub text: String,
    pub actions: Vec<String>,
}

/// One entry per user message, and one per assistant reply with the tool calls it made folded into `actions`.
/// Messages that only carry tool results are skipped.
pub fn entries(history: &[Value]) -> Vec<ChatMessage> {
    let mut entries: Vec<ChatMessage> = Vec::new();

    for message in history {
        let role = message.get("role").and_then(Value::as_str).unwrap_or_default();
        let blocks = message
            .get("content")
            .and_then(Value::as_array)
            .map(Vec::as_slice)
            .unwrap_or_default();
        let text = blocks
            .iter()
            .filter_map(|block| block.get("text").and_then(Value::as_str))
            .collect::<Vec<_>>()
            .join("\n");

        match role {
            "user" if !text.trim().is_empty() => entries.push(ChatMessage {
                role: "user",
                text,
                actions: Vec::new(),
            }),
            "assistant" => {
                let actions = blocks.iter().filter_map(|block| block.get("toolUse")).map(|tool_use| {
                    let name = tool_use.get("name").and_then(Value::as_str).unwrap_or_default();
                    describe_action(name, tool_use.get("input").unwrap_or(&Value::Null))
                });
                let entry = match entries.last_mut() {
                    Some(last) if last.role == "assistant" => last,
                    _ => {
                        entries.push(ChatMessage {
                            role: "assistant",
                            text: String::new(),
                            actions: Vec::new(),
                        });
                        entries.last_mut().expect("just pushed")
                    }
                };
                entry.actions.extend(actions);
                if !text.trim().is_empty() {
                    if !entry.text.is_empty() {
                        entry.text.push_str("\n\n");
                    }
                    entry.text.push_str(text.trim());
                }
            }
            _ => {}
        }
    }

    entries
}

/// What a tool call did, in the words the chat shows.
pub fn describe_action(tool: &str, input: &Value) -> String {
    let count = |key: &str| input.get(key).and_then(Value::as_array).map_or(0, Vec::len);
    let plural = |n: usize, one: &str, many: &str| {
        if n == 1 {
            format!("1 {one}")
        } else {
            format!("{n} {many}")
        }
    };

    match tool {
        "list_materials" => "Consultou os materiais".to_owned(),
        "list_modules" => "Consultou os módulos prontos".to_owned(),
        "add_module" => "Montou um módulo".to_owned(),
        "get_furniture" => "Leu o móvel".to_owned(),
        "update_furniture" => "Atualizou os dados do móvel".to_owned(),
        "add_parts" => format!("Adicionou {}", plural(count("parts"), "peça", "peças")),
        "update_parts" => format!("Ajustou {}", plural(count("changes"), "peça", "peças")),
        "remove_parts" if input.get("all").and_then(Value::as_bool) == Some(true) => {
            "Removeu todas as peças".to_owned()
        }
        "remove_parts" => format!("Removeu {}", plural(count("uids"), "peça", "peças")),
        "add_mechanism" if input.get("kind").and_then(Value::as_str) == Some("slide") => {
            "Colocou uma corrediça".to_owned()
        }
        "add_mechanism" => "Colocou uma dobradiça".to_owned(),
        "remove_mechanisms" => format!("Removeu {}", plural(count("uids"), "mecanismo", "mecanismos")),
        "check_furniture" => "Conferiu o móvel".to_owned(),
        other => format!("Usou {other}"),
    }
}
