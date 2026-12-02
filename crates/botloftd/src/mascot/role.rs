//! What an agent does, read from its name and role, for the shape of its
//! toy (spec 44.2): one shape per kind of work, so the shape says the role
//! in any crew and only the color tells two agents apart. A role from the
//! catalog is known by its sheet; any other is read for words of each kind
//! of work, in English, Portuguese and Spanish. An agent whose role says
//! none is the flame.

use botloft_core::protocol::{BotShape, BotTemplateCategory};

/// The shape of each kind of work. The star is not here: it is the chief's,
/// whatever its work (the app draws it while the agent leads its crew).
pub fn shape_of(category: BotTemplateCategory) -> BotShape {
    use BotTemplateCategory as Work;
    match category {
        Work::Code => BotShape::Square,
        Work::Design => BotShape::Flower,
        Work::Content => BotShape::Drop,
        Work::Research => BotShape::Circle,
        Work::Business => BotShape::Triangle,
        Work::Product => BotShape::Pill,
        Work::Marketing => BotShape::Cloud,
        Work::Learning => BotShape::Clover,
        Work::Finance => BotShape::Hexagon,
        Work::People => BotShape::Blob,
        Work::Security => BotShape::Ghost,
        Work::Health => BotShape::Puddle,
        Work::Games => BotShape::Cat,
        Work::Legal => BotShape::Pebble,
    }
}

/// Words of each kind of work, the first kind that matches winning, so the
/// more particular kinds come first. A word of three letters or fewer must
/// be a whole word; a longer one starts a word ("desenvolv" finds
/// "desenvolvedora").
#[rustfmt::skip]
const WORDS: &[(BotTemplateCategory, &[&str])] = {
    use BotTemplateCategory as Work;
    &[
        (Work::Security, &[
            "security", "seguranca", "seguridad", "privacy", "privacidad", "privacidade",
            "compliance", "conformidade", "cumplimiento", "threat", "ameaca", "amenaza",
            "incident", "incidente", "pentest", "vulnerab",
        ]),
        (Work::Games, &[
            "game", "games", "jogo", "jogos", "juego", "juegos", "gamer", "rpg", "playtest",
            "tabletop",
        ]),
        (Work::Health, &[
            "health", "saude", "salud", "medic", "clinic", "patient", "paciente", "nurse",
            "enfermei", "enfermer", "habit", "habito", "fitness", "nutri", "wellness",
        ]),
        (Work::Legal, &[
            "legal", "juridic", "lawyer", "advogad", "abogad", "law", "contract", "contrato",
            "terms", "termos", "terminos", "lgpd", "gdpr",
        ]),
        (Work::Code, &[
            "dev", "devops", "develop", "desenvolv", "desarroll", "program", "coder", "code",
            "codigo", "software", "engineer", "engenheir", "ingenier", "frontend", "backend",
            "fullstack", "qa", "tester", "teste", "testing", "api", "bug", "bugs", "refactor",
        ]),
        (Work::Design, &[
            "design", "designer", "disen", "ui", "ux", "illustr", "ilustr", "visual", "logo",
            "figma", "layout", "grafic", "graphic",
        ]),
        (Work::Finance, &[
            "financ", "finanz", "bookkeep", "contab", "contador", "invoice", "fatur", "factur",
            "tax", "taxes", "imposto", "impuesto", "budget", "orcament", "presupuest", "cash",
            "caixa", "tesour", "billing", "cobranca", "pagament", "pago",
        ]),
        (Work::People, &[
            "hr", "rh", "people", "pessoas", "personas", "career", "carreira", "carrera",
            "resume", "curriculo", "recruit", "recrut", "reclut", "talent", "talento", "hiring",
            "contrataca",
        ]),
        (Work::Learning, &[
            "teacher", "professor", "profesor", "tutor", "teach", "ensin", "ensen", "lesson",
            "aula", "clase", "language", "idioma", "idiomas", "school", "escola", "escuela",
            "student", "aluno", "estudiante",
        ]),
        (Work::Research, &[
            "research", "pesquis", "investig", "analyst", "analista", "analys", "analis",
            "data", "dados", "datos", "fact", "fatos", "hechos", "study", "estudo", "estudio",
            "scientist", "cientista", "cientific",
        ]),
        (Work::Marketing, &[
            "marketing", "mercadeo", "seo", "ads", "ad", "anuncio", "anuncios", "campaign",
            "campanha", "campana", "copy", "copywriter", "social", "instagram", "tiktok",
            "newsletter", "growth", "crescimento", "brand", "marca", "community", "comunidade",
            "comunidad", "launch", "lancamento", "lanzamiento", "influenc", "outreach",
        ]),
        (Work::Content, &[
            "writer", "write", "escrit", "redat", "redact", "editor", "content", "conteudo",
            "contenido", "text", "texto", "textos", "article", "artigo", "articulo", "blog",
            "translat", "tradu", "script", "roteir", "guion", "ghostwriter", "post", "posts",
        ]),
        (Work::Product, &[
            "product", "produto", "producto", "project", "projeto", "proyecto", "scrum",
            "agile", "agil", "operation", "operac", "process", "processo", "proceso", "meeting",
            "reuniao", "reunion", "event", "evento", "travel", "viagem", "viaje", "planner",
            "planejad", "planific", "roadmap",
        ]),
        (Work::Business, &[
            "sales", "vendas", "ventas", "vendedor", "comercial", "support", "suporte",
            "soporte", "atendimento", "atencion", "customer", "cliente", "clientes", "assistant",
            "assistente", "asistente", "secretar", "strategy", "estrateg", "business", "negocio",
            "negocios", "restaurant", "restaurante", "estate", "imobil", "inmobil", "supply",
            "logistic", "logistica",
        ]),
    ]
};

/// A text's words, lowercase and without accents.
fn words(text: &str) -> Vec<String> {
    let folded: String = text
        .to_lowercase()
        .chars()
        .map(|ch| match ch {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            'ñ' => 'n',
            other => other,
        })
        .collect();
    folded
        .split(|ch: char| !ch.is_ascii_alphanumeric())
        .filter(|word| !word.is_empty())
        .map(str::to_owned)
        .collect()
}

fn matches(word: &str, key: &str) -> bool {
    if key.len() <= 3 {
        word == key
    } else {
        word.starts_with(key)
    }
}

/// The kind of work of an agent named `name` doing `role`: the catalog's,
/// when it is one of its roles, else the first kind its words say.
pub fn category_of(name: &str, role: &str) -> Option<BotTemplateCategory> {
    let same = |a: &str, b: &str| a.trim().eq_ignore_ascii_case(b.trim());
    if let Some(sheet) = crate::catalog::list(None)
        .into_iter()
        .find(|sheet| same(&sheet.name, name) || same(&sheet.role, role))
    {
        return Some(sheet.category);
    }
    // The role says what it does better than the name, so it is read first.
    for text in [role, name] {
        let said = words(text);
        for (category, keys) in WORDS {
            if said
                .iter()
                .any(|word| keys.iter().any(|key| matches(word, key)))
            {
                return Some(*category);
            }
        }
    }
    None
}

/// The shape of an agent named `name` doing `role`, or the flame.
pub fn shape_for_role(name: &str, role: &str) -> BotShape {
    category_of(name, role).map_or(BotShape::Flame, shape_of)
}

#[cfg(test)]
mod tests;
