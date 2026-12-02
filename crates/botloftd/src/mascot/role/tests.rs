use std::collections::HashSet;

use botloft_core::protocol::{BotShape, BotTemplateCategory as Work};

use super::*;

const EVERY: [Work; 14] = [
    Work::Code,
    Work::Design,
    Work::Content,
    Work::Research,
    Work::Business,
    Work::Product,
    Work::Marketing,
    Work::Learning,
    Work::Finance,
    Work::People,
    Work::Security,
    Work::Health,
    Work::Games,
    Work::Legal,
];

#[test]
fn each_kind_of_work_has_a_shape_of_its_own_and_none_takes_the_chief_s_or_the_flame() {
    let shapes: HashSet<BotShape> = EVERY.into_iter().map(shape_of).collect();
    assert_eq!(shapes.len(), EVERY.len());
    assert!(!shapes.contains(&BotShape::Star));
    assert!(!shapes.contains(&BotShape::Flame));
}

#[test]
fn every_catalog_role_gets_its_own_kind_by_its_name_or_its_role() {
    for sheet in crate::catalog::list(None) {
        assert_eq!(
            category_of(&sheet.name, "my own words"),
            Some(sheet.category),
            "{}",
            sheet.name
        );
        assert_eq!(
            category_of("Ana", &sheet.role),
            Some(sheet.category),
            "{}",
            sheet.role
        );
    }
}

#[test]
fn reads_the_words_of_a_role_of_the_owner_s_own_in_three_languages() {
    let cases = [
        ("Ana", "Desenvolvedora de aplicativos", Work::Code),
        ("Leo", "Programador backend", Work::Code),
        ("Bia", "Diseñadora de interfaces", Work::Design),
        ("Rui", "Redator de blog", Work::Content),
        ("Gil", "Analista de dados", Work::Research),
        ("Eva", "Gestão de redes sociais e anúncios", Work::Marketing),
        ("Teo", "Atendimento ao cliente", Work::Business),
        ("Lia", "Contadora: impostos e faturas", Work::Finance),
        ("Max", "Recrutamento e RH", Work::People),
        ("Ivo", "Professor de inglês", Work::Learning),
        ("Noa", "Revisa contratos", Work::Legal),
        (
            "Mia",
            "Acompanha consultas médicas da família",
            Work::Health,
        ),
        ("Zoe", "Mestre de RPG", Work::Games),
        ("Ian", "Auditoria de segurança", Work::Security),
        ("Ada", "Gerente de projetos", Work::Product),
    ];
    for (name, role, kind) in cases {
        assert_eq!(category_of(name, role), Some(kind), "{role}");
    }
}

#[test]
fn the_name_counts_when_the_role_says_nothing() {
    assert_eq!(category_of("Designer", "helps out"), Some(Work::Design));
    assert_eq!(shape_for_role("Designer", ""), BotShape::Flower);
}

#[test]
fn an_agent_whose_role_says_no_kind_of_work_is_the_flame() {
    assert_eq!(category_of("Bob", "helps with whatever comes"), None);
    assert_eq!(
        shape_for_role("Bob", "helps with whatever comes"),
        BotShape::Flame
    );
}

#[test]
fn short_words_must_be_whole() {
    // "ad" is a word of marketing, not the start of "adventure" or "address".
    assert_eq!(category_of("Bob", "adventure address book"), None);
    assert_eq!(category_of("Bob", "picks each ad"), Some(Work::Marketing));
}
