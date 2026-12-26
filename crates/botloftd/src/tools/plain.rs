//! The tools' arguments without "one of these" (spec 30.3), for the engines
//! whose models do not see it: Codex shows such a list as unknown, and
//! Antigravity takes it for text or leaves the whole tool out. The shapes
//! become one object with the fields of all of them, and the tool's
//! description says which go together. What arrives is checked as always.

use serde_json::{Map, Value, json};

/// Rewrites every tool of `tools` whose arguments have a "one of these".
pub(super) fn plain(tools: &mut Value) {
    for tool in tools.as_array_mut().into_iter().flatten() {
        let mut said = Vec::new();
        flatten("arguments", &mut tool["inputSchema"], &mut said);
        if said.is_empty() {
            continue;
        }
        let about = tool["description"].as_str().unwrap_or_default();
        tool["description"] = json!(format!("{about}\n\n{}", said.join("\n")));
    }
}

/// The largest tool Antigravity is told to put before its model at once, in
/// bytes of its JSON. It drops one of 8.6 KB from what the model gets, with
/// no word of it; one it is not told about, the model reads when it needs it.
const AT_ONCE_MAX: usize = 6000;

/// Marks the tools Antigravity puts before its model from the start. The
/// others it lists by name, for the model to look up.
pub(super) fn load_at_once(tools: &mut Value) {
    for tool in tools.as_array_mut().into_iter().flatten() {
        if tool.to_string().len() <= AT_ONCE_MAX {
            tool["_meta"] = json!({ "antigravity/alwaysLoad": true });
        }
    }
}

/// Rewrites `schema`, the argument `name`, and what is inside it, and says
/// in `said` what each shape takes.
fn flatten(name: &str, schema: &mut Value, said: &mut Vec<String>) {
    if let Some(shapes) = schema["oneOf"].as_array().cloned()
        && let Some(tag) = tag_of(&shapes)
    {
        let line = guide(name, &tag, &shapes);
        if !said.contains(&line) {
            said.push(line);
        }
        let about = schema.get("description").cloned();
        *schema = merged(&tag, &shapes);
        if let Some(about) = about {
            schema["description"] = about;
        }
    }
    if let Some(fields) = schema.get_mut("properties").and_then(Value::as_object_mut) {
        for (field, inside) in fields {
            flatten(field, inside, said);
        }
    }
    if let Some(items) = schema.get_mut("items") {
        flatten(name, items, said);
    }
}

/// The field that says which of `shapes` a value is: each has its own word
/// for it.
fn tag_of(shapes: &[Value]) -> Option<String> {
    let fields = shapes.first()?["properties"].as_object()?;
    fields
        .keys()
        .find(|field| {
            shapes
                .iter()
                .all(|shape| shape["properties"][field.as_str()]["const"].is_string())
        })
        .cloned()
}

fn word<'a>(shape: &'a Value, tag: &str) -> &'a str {
    shape["properties"][tag]["const"]
        .as_str()
        .unwrap_or_default()
}

fn needs(shape: &Value, field: &str) -> bool {
    shape["required"]
        .as_array()
        .is_some_and(|required| required.iter().any(|each| each == field))
}

/// "Each of `steps` is one of these, by its `op`:", and a line for each.
fn guide(name: &str, tag: &str, shapes: &[Value]) -> String {
    let mut text = format!("`{name}`, by `{tag}`, takes only these fields:");
    for shape in shapes {
        let fields = shape["properties"].as_object().into_iter().flatten();
        let (must, may): (Vec<&String>, Vec<&String>) = fields
            .map(|(field, _)| field)
            .filter(|field| *field != tag)
            .partition(|field| needs(shape, field));
        let list = |fields: Vec<&String>| {
            fields
                .into_iter()
                .map(String::as_str)
                .collect::<Vec<_>>()
                .join(", ")
        };
        text.push_str(&format!("\n- {}: {}", word(shape, tag), list(must)));
        if !may.is_empty() {
            text.push_str(&format!("; optional: {}", list(may)));
        }
    }
    text
}

/// One object with the fields of all `shapes`: it requires the ones they all
/// do, and a field they describe apart keeps what each says.
fn merged(tag: &str, shapes: &[Value]) -> Value {
    let mut fields = Map::new();
    // What each field is described as, with the shapes that say so.
    let mut about: Map<String, Value> = Map::new();
    for shape in shapes {
        for (field, value) in shape["properties"].as_object().into_iter().flatten() {
            if field == tag {
                continue;
            }
            fields.entry(field.clone()).or_insert_with(|| value.clone());
            if let Some(text) = value["description"].as_str() {
                let said = about.entry(field.clone()).or_insert_with(|| json!({}));
                let whose = said[text].as_str().map(str::to_owned);
                said[text] = json!(match whose {
                    Some(whose) => format!("{whose}, {}", word(shape, tag)),
                    None => word(shape, tag).to_owned(),
                });
            }
        }
    }
    for (field, said) in about {
        let said = said.as_object().into_iter().flatten();
        let parts: Vec<(String, String)> = said
            .map(|(text, whose)| (text.clone(), whose.as_str().unwrap_or_default().to_owned()))
            .collect();
        fields[&field]["description"] = json!(match parts.as_slice() {
            [(text, _)] => text.clone(),
            many => many
                .iter()
                .map(|(text, whose)| format!("{whose}: {text}"))
                .collect::<Vec<_>>()
                .join(" "),
        });
    }
    let required: Vec<&String> = fields
        .keys()
        .filter(|field| shapes.iter().all(|shape| needs(shape, field)))
        .collect();
    let mut required = json!(required);
    if let Some(list) = required.as_array_mut() {
        list.insert(0, json!(tag));
    }
    let words: Vec<&str> = shapes.iter().map(|shape| word(shape, tag)).collect();
    fields.insert(tag.to_owned(), json!({ "type": "string", "enum": words }));
    json!({
        "type": "object",
        "properties": fields,
        "required": required,
        "additionalProperties": false,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tools::catalog;

    fn tool<'a>(tools: &'a Value, name: &str) -> &'a Value {
        let list = tools.as_array().expect("tools");
        list.iter()
            .find(|tool| tool["name"] == name)
            .unwrap_or_else(|| panic!("no {name}"))
    }

    fn said(value: &Value) -> &str {
        value.as_str().expect("text")
    }

    #[test]
    fn no_tool_keeps_a_one_of_these() {
        let before = catalog::tools(false);
        let mut tools = before.clone();
        plain(&mut tools);
        assert!(before.to_string().contains("\"oneOf\""));
        for left in ["\"oneOf\"", "\"anyOf\"", "\"const\""] {
            assert!(!tools.to_string().contains(left), "{left}");
        }
        // A tool without one is as it was.
        assert_eq!(tool(&tools, "post_news"), tool(&before, "post_news"));
    }

    #[test]
    fn all_but_the_largest_are_put_before_the_model_at_once() {
        let mut tools = catalog::tools(false);
        plain(&mut tools);
        load_at_once(&mut tools);
        let list = tools.as_array().expect("tools").iter();
        let later = list.filter(|tool| tool["_meta"].is_null());
        let later: Vec<_> = later.map(|tool| said(&tool["name"])).collect();
        assert_eq!(later, ["build"]);
    }

    #[test]
    fn a_schedule_is_one_object_and_the_tool_says_what_goes_together() {
        let mut tools = catalog::tools(false);
        plain(&mut tools);
        let routine = tool(&tools, "schedule_routine");
        let schedule = &routine["inputSchema"]["properties"]["schedule"];
        assert_eq!(schedule["type"], "object");
        assert_eq!(schedule["required"], json!(["kind"]));
        assert_eq!(
            schedule["properties"]["kind"]["enum"],
            json!(["weekly", "interval", "cron", "signal"])
        );
        assert_eq!(schedule["properties"]["days"]["type"], "array");
        assert!(said(&schedule["description"]).starts_with("When it runs"));
        let about = said(&routine["description"]);
        assert!(
            about.contains("`schedule`, by `kind`, takes only these fields:\n- weekly: days, time")
        );
        assert!(about.contains("\n- interval: minutes\n"), "{about}");
    }

    #[test]
    fn a_plan_says_each_step_and_its_schedule_once() {
        let mut tools = catalog::tools(false);
        plain(&mut tools);
        let build = tool(&tools, "build");
        let step = &build["inputSchema"]["properties"]["steps"]["items"];
        assert_eq!(step["type"], "object");
        assert_eq!(step["required"], json!(["op"]));
        assert_eq!(step["properties"]["schedule"]["type"], "object");
        // Two steps describe `name` apart: both are there, by step.
        let name = said(&step["properties"]["name"]["description"]);
        assert!(name.contains("create_crew: The crew's name"), "{name}");
        assert!(name.contains("add_agent: A short name"), "{name}");
        let about = said(&build["description"]);
        assert!(
            about.contains("- create_crew: goal, name, ref; optional: "),
            "{about}"
        );
        assert!(about.contains("- add_routine: agent, crew, name, prompt, schedule; optional: "));
        assert_eq!(about.matches("`schedule`, by `kind`").count(), 1);
    }
}
