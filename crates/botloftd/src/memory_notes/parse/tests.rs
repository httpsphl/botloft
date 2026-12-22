use super::*;

#[test]
fn a_note_has_its_day_origin_and_text() {
    let short = note("- 2026-11-13 (owner) Prefers short replies.").expect("a note");
    assert_eq!(short.day, "2026-11-13");
    assert_eq!(short.from, NoteFrom::Owner);
    assert_eq!(short.handle, None);
    assert_eq!(short.until, None);
    assert_eq!(short.text, "Prefers short replies.");
    assert_eq!(short.line, "- 2026-11-13 (owner) Prefers short replies.");

    let holiday = note("* 2026-11-13 (owner, until 2026-12-01) On holiday: send no reports.")
        .expect("with until");
    assert_eq!(holiday.until.as_deref(), Some("2026-12-01"));
    assert_eq!(holiday.text, "On holiday: send no reports.");

    let told = note("  - 2026-11-14 (@writer) The client is Acme (since May).").expect("agent");
    assert_eq!(told.from, NoteFrom::Agent);
    assert_eq!(told.handle.as_deref(), Some("writer"));
    assert_eq!(told.text, "The client is Acme (since May).");

    assert_eq!(
        note("- 2026-11-14 (me) Done.").map(|n| n.from),
        Some(NoteFrom::Me)
    );
    assert_eq!(
        note("- 2026-11-14 (Page) Read.").map(|n| n.from),
        Some(NoteFrom::Page)
    );
    assert_eq!(
        note("- 2026-11-14 (friend) Hi.").map(|n| n.from),
        Some(NoteFrom::Other)
    );
}

#[test]
fn what_is_not_in_the_format_is_not_a_note() {
    for line in [
        "# Memory",
        "Write here what you must still know.",
        "- Prefers short replies.",
        "- 2026-13-40 (owner) A day that does not exist.",
        "- 2026-11-13 owner) No parenthesis.",
        "- 2026-11-13 (owner)",
        "- 2026-11-13 () Empty origin.",
        "-2026-11-13 (owner) No space.",
        "",
    ] {
        assert_eq!(note(line), None, "{line}");
    }
}

#[test]
fn a_file_gives_its_notes_in_order_and_counts_the_other_lines() {
    let text = "# Memory\r\n\r\nKeep it short.\r\n- 2026-11-13 (owner) Short replies.\r\n\
                - 2026-11-14 (me) Uses Gmail.\n";
    let (notes, other) = notes(text);
    let texts: Vec<_> = notes.iter().map(|note| note.text.as_str()).collect();
    assert_eq!(texts, ["Short replies.", "Uses Gmail."]);
    assert_eq!(
        notes[0].line, "- 2026-11-13 (owner) Short replies.",
        "no \\r"
    );
    assert_eq!(other, 2);
    assert_eq!(super::notes(""), (Vec::new(), 0));
}
