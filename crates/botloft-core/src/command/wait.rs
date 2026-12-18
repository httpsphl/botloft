//! Shell commands that only wait (`sleep 12`, `Start-Sleep -Seconds 10`):
//! how long they take, so the owner sees a countdown while the bot waits.
//! Anything that could do more than the words say gives no answer, and so
//! does anything the shell that runs it would refuse: a wrong "only waits"
//! would hide real work, or count down a wait that is not happening.

use serde_json::Value;

/// The longest wait worth a countdown, in milliseconds.
const MAX_WAIT_MS: f64 = 24.0 * 60.0 * 60.0 * 1000.0;

/// The shell a tool hands its command to. The two read the same words
/// differently, so each has its own short list of what only waits.
#[derive(Clone, Copy, PartialEq)]
enum Shell {
    Bash,
    PowerShell,
}

/// How long a shell tool call waits, in milliseconds, when its command does
/// nothing but wait and say things. `None` for any other command or tool.
pub fn wait_ms(tool: &str, input: &Value) -> Option<u64> {
    let shell = match tool {
        "Bash" => Shell::Bash,
        "PowerShell" => Shell::PowerShell,
        _ => return None,
    };
    let command = input.get("command")?.as_str()?;
    let mut total = 0.0;
    for statement in statements(command, shell)? {
        total += statement_ms(&statement, shell)?;
        if total > MAX_WAIT_MS {
            return None;
        }
    }
    let total = total.round();
    // In range, so the cast keeps the value.
    (1.0..=MAX_WAIT_MS).contains(&total).then_some(total as u64)
}

/// What ended a statement.
#[derive(PartialEq)]
enum End {
    Line,
    Semicolon,
    And,
}

/// A word of a statement, with its quotes removed.
struct Word {
    text: String,
    /// Some of it came in quotes. PowerShell then takes it for a value:
    /// never for the name of a command or of a parameter.
    quoted: bool,
}

/// The statements read so far, and the one being read.
#[derive(Default)]
struct Split {
    all: Vec<Vec<Word>>,
    words: Vec<Word>,
    word: String,
    /// The word has a quoted part: an empty string is still a word.
    quoted: bool,
    /// `&&` came last: a statement has to follow it.
    owed: bool,
}

impl Split {
    fn end_word(&mut self) {
        if self.quoted || !self.word.is_empty() {
            self.words.push(Word {
                text: std::mem::take(&mut self.word),
                quoted: self.quoted,
            });
        }
        self.quoted = false;
    }

    /// `None` for a statement the shell refuses before it runs anything:
    /// nothing before a `;` or a `&&`. An empty line is fine.
    fn end_statement(&mut self, end: End) -> Option<()> {
        self.end_word();
        if self.words.is_empty() {
            if end != End::Line {
                return None;
            }
        } else {
            self.all.push(std::mem::take(&mut self.words));
            self.owed = false;
        }
        if end == End::And {
            self.owed = true;
        }
        Some(())
    }
}

/// Characters that end a string for one shell and not for the other,
/// wherever they are: the escapes (`\` for Bash, `` ` `` for PowerShell), a
/// carriage return (a new line for PowerShell, part of the word for Bash)
/// and the curly quotes PowerShell takes for straight ones.
fn shells_disagree(c: char) -> bool {
    matches!(c, '\\' | '`' | '\r' | '\u{2018}'..='\u{201F}')
}

/// The statements of a command, each a list of words with quotes removed.
/// `None` when the command holds anything that may run something hidden
/// (pipes, subshells, substitutions, redirections, a lone `&`), anything
/// the two shells read differently, anything `shell` reads in a way of its
/// own, or an unclosed quote.
fn statements(command: &str, shell: Shell) -> Option<Vec<Vec<Word>>> {
    if command.chars().any(shells_disagree) {
        return None;
    }
    let mut split = Split::default();
    let mut chars = command.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            // `@'` and `@"` open a PowerShell here-string, where quotes
            // inside do not close anything.
            '\'' | '"' if split.word.ends_with('@') => return None,
            '\'' => {
                split.quoted = true;
                loop {
                    match chars.next()? {
                        '\'' => break,
                        inner => split.word.push(inner),
                    }
                }
            }
            '"' => {
                split.quoted = true;
                loop {
                    match chars.next()? {
                        '"' => break,
                        // What Bash runs or works out inside the quotes:
                        // `$(…)`, `$[…]` and `${…}`, whose own quotes nest
                        // and can hide the first.
                        '$' if matches!(chars.peek(), Some('(' | '{' | '[')) => return None,
                        inner => split.word.push(inner),
                    }
                }
            }
            ' ' | '\t' => split.end_word(),
            '\n' => split.end_statement(End::Line)?,
            ';' => split.end_statement(End::Semicolon)?,
            // Windows PowerShell 5.1 refuses a whole script that has `&&`.
            '&' if shell == Shell::Bash && chars.next_if_eq(&'&').is_some() => {
                split.end_statement(End::And)?;
            }
            // A comment runs to the end of the line.
            '#' if split.word.is_empty() && !split.quoted => {
                while chars.next_if(|next| *next != '\n').is_some() {}
            }
            // For PowerShell a `#` right after a closing quote or a comma
            // is a comment too, and a comma at the end of a line carries
            // the arguments on to the next one.
            '#' | ',' if shell == Shell::PowerShell => return None,
            // After a variable, `[` opens an index that PowerShell works
            // out even in an argument: `$HOME[[IO.StreamWriter]'f']` empties
            // the file. Bash works out `$[…]`.
            '[' => return None,
            // Bash leaves a pattern that matches no file as it is where zsh
            // stops the whole line; zsh also looks up a leading `~name` and
            // `=name`.
            '*' | '?' if shell == Shell::Bash => return None,
            '~' | '=' if shell == Shell::Bash && split.word.is_empty() && !split.quoted => {
                return None;
            }
            '&' | '|' | '(' | ')' | '{' | '}' | '<' | '>' => return None,
            // PowerShell takes any Unicode space for a space; Bash does not.
            other if other.is_whitespace() || other.is_control() => return None,
            other => split.word.push(other),
        }
    }
    split.end_word();
    if !split.words.is_empty() {
        split.all.push(split.words);
        split.owed = false;
    }
    (!split.owed).then_some(split.all)
}

/// How long one statement waits: 0 for one that only says something,
/// `None` for one that does anything else, or that this shell does not
/// know: `Start-Sleep` waits nothing in Bash, `sleep 2m` nothing in
/// PowerShell.
fn statement_ms(statement: &[Word], shell: Shell) -> Option<f64> {
    let (name, args) = statement.split_first()?;
    let texts: Vec<&str> = args.iter().map(|arg| arg.text.as_str()).collect();
    match shell {
        Shell::Bash => match name.text.as_str() {
            "sleep" => gnu_sleep(&texts),
            "echo" | "true" | ":" => Some(0.0),
            "date" => texts.iter().all(|arg| only_shows_date(arg)).then_some(0.0),
            _ => None,
        },
        // A quoted name is a string to PowerShell, and what follows it an
        // error; after `--%` it stops reading the line as its own.
        Shell::PowerShell if name.quoted || texts.contains(&"--%") => None,
        Shell::PowerShell => match name.text.to_ascii_lowercase().as_str() {
            // A quoted `'-s'` is a value, not the parameter.
            "sleep" | "start-sleep" if args.iter().any(|arg| arg.quoted) => None,
            // `sleep` is its alias, with the same parameters.
            "sleep" | "start-sleep" => start_sleep(&texts),
            "echo" | "write-output" | "write-host" | "get-date" => Some(0.0),
            // With nothing after it, `date` finds `Get-Date`.
            "date" if args.is_empty() => Some(0.0),
            _ => None,
        },
    }
}

/// What `date` may get and still only show the date: a `+FORMAT` and the
/// few options that choose how it reads. Any other sets the clock (`-s`, a
/// bare `MMDDhhmm`) or prints a file line by line (`-f`). No `$` either:
/// unquoted, Bash splits what it stands for into new words, and
/// `+$IFS-s$IFS@0` is `+ -s @0`.
fn only_shows_date(arg: &str) -> bool {
    let alone = matches!(
        arg,
        "-u" | "-R" | "-uR" | "-Ru" | "-I" | "--utc" | "--universal" | "--rfc-email" | "--iso-8601"
    );
    let unit = |text: &str| ["date", "hours", "minutes", "seconds", "ns"].contains(&text);
    let with_a_unit = ["-I", "--iso-8601=", "--rfc-3339="]
        .iter()
        .any(|option| arg.strip_prefix(option).is_some_and(unit));
    !arg.contains('$') && (arg.starts_with('+') || alone || with_a_unit)
}

/// GNU `sleep 12`, `sleep 1.5m`, `sleep 1m 30s`: durations that add up,
/// in seconds unless they end in `s`, `m`, `h` or `d`.
fn gnu_sleep(args: &[&str]) -> Option<f64> {
    if args.is_empty() {
        return None;
    }
    args.iter()
        .map(|arg| {
            let (number, unit) = match arg.char_indices().last()? {
                (at, 's') => (&arg[..at], 1_000.0),
                (at, 'm') => (&arg[..at], 60_000.0),
                (at, 'h') => (&arg[..at], 3_600_000.0),
                (at, 'd') => (&arg[..at], 86_400_000.0),
                _ => (*arg, 1_000.0),
            };
            Some(decimal(number)? * unit)
        })
        .sum()
}

/// `Start-Sleep 5`, `Start-Sleep -Seconds 5`, `Start-Sleep -Milliseconds
/// 500`. PowerShell takes any unambiguous start of a parameter's name, in
/// any case, and `-ms` is the alias of `-Milliseconds`. Whole numbers only:
/// Windows PowerShell 5.1 rounds `1.5` to 2 and `.5` to 0, and 7 does not.
fn start_sleep(args: &[&str]) -> Option<f64> {
    let mut rest = args.iter();
    let mut found = None;
    while let Some(arg) = rest.next() {
        let (value, unit) = match arg.strip_prefix('-') {
            Some(parameter) => {
                let (name, inline) = match parameter.split_once(':') {
                    Some((name, value)) => (name, Some(value)),
                    None => (parameter, None),
                };
                let name = name.to_ascii_lowercase();
                let unit = if !name.is_empty() && "seconds".starts_with(&name) {
                    1_000.0
                } else if name == "ms" || (!name.is_empty() && "milliseconds".starts_with(&name)) {
                    1.0
                } else {
                    return None;
                };
                (inline.or_else(|| rest.next().copied())?, unit)
            }
            None => (*arg, 1_000.0),
        };
        // One duration only: PowerShell refuses two.
        if found.is_some() || value.contains('.') {
            return None;
        }
        found = Some(decimal(value)? * unit);
    }
    found
}

/// `12`, `1.5`, `.5`: digits with at most one point, no sign or exponent.
fn decimal(text: &str) -> Option<f64> {
    let digits = text.chars().filter(char::is_ascii_digit).count();
    let points = text.chars().filter(|c| *c == '.').count();
    if digits == 0 || points > 1 || digits + points != text.chars().count() {
        return None;
    }
    text.parse().ok()
}

#[cfg(test)]
mod tests;
