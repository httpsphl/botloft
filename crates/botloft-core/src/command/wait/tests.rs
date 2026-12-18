use serde_json::json;

use super::*;

fn bash(command: &str) -> Option<u64> {
    wait_ms(
        "Bash",
        &json!({ "command": command, "run_in_background": true }),
    )
}

fn powershell(command: &str) -> Option<u64> {
    wait_ms("PowerShell", &json!({ "command": command }))
}

#[test]
fn bash_commands_that_only_wait_say_how_long() {
    let cases: &[(&str, u64)] = &[
        // Seen from Claude Code 2.1.331.
        ("sleep 12", 12_000),
        ("sleep 15; date", 15_000),
        ("sleep 1.5", 1_500),
        ("sleep .5", 500),
        ("sleep 2m", 120_000),
        ("sleep 1h", 3_600_000),
        ("sleep 30s", 30_000),
        ("sleep 1m 30s", 90_000),
        ("sleep 5 && echo done", 5_000),
        ("sleep 5 &&\necho done", 5_000),
        ("sleep 5;", 5_000),
        ("echo 'waiting'; sleep 5; echo \"done; really\"", 5_000),
        ("echo 'página carregando'; sleep 2", 2_000),
        ("sleep 5\n\nsleep 5\n", 10_000),
        ("sleep 30  # let the server start", 30_000),
        ("date +%T; sleep 3; date -u", 3_000),
        ("date -Iseconds; sleep 2; date --rfc-3339=seconds", 2_000),
        ("date '+%H:%M [%Z]'; sleep 2", 2_000),
        ("true; :; sleep 1", 1_000),
        ("sleep 86400", 86_400_000),
        ("'sleep' 5; echo '$(x) ${y} [z] *?' a#b a,b", 5_000),
        ("echo \"it took $SECONDS s, $?\"; sleep 4", 4_000),
    ];
    for (command, expected) in cases {
        assert_eq!(bash(command), Some(*expected), "{command}");
    }
}

#[test]
fn powershell_commands_that_only_wait_say_how_long() {
    let cases: &[(&str, u64)] = &[
        // Seen from Claude Code 2.1.331.
        (
            "Start-Sleep -Seconds 10; Get-Date -Format 'HH:mm:ss'",
            10_000,
        ),
        ("Start-Sleep 7", 7_000),
        ("start-sleep -s 2", 2_000),
        ("Start-Sleep -Sec 4", 4_000),
        ("Start-Sleep -Seconds:3", 3_000),
        ("Start-Sleep -Milliseconds 500", 500),
        ("Start-Sleep -Milli 250", 250),
        ("Start-Sleep -m 100", 100),
        ("Start-Sleep -ms 700", 700),
        ("sleep 5", 5_000),
        ("sleep -s 6", 6_000),
        ("sleep 15; date", 15_000),
        ("Start-Sleep -Seconds 5\nGet-Date", 5_000),
        (
            "Write-Host 'Waiting...'; Start-Sleep -Seconds 20; Write-Output ok",
            20_000,
        ),
        ("echo \"it's loading\"; Start-Sleep 3", 3_000),
        ("Write-Host 'Done?'; Start-Sleep 2 # a moment", 2_000),
    ];
    for (command, expected) in cases {
        assert_eq!(powershell(command), Some(*expected), "{command}");
    }
}

/// Refused whichever shell runs them.
const NEVER: &[&str] = &[
    "sleep 5 | cat",
    "sleep 5 || echo failed",
    "sleep 5 & echo now",
    "(sleep 5)",
    "{ sleep 5; }",
    "sleep $(cat delay)",
    "echo \"$(rm -rf x)\"; sleep 1",
    "sleep `cat delay`",
    "echo \"a\\\"; rm x; \"; sleep 1",
    "for i in 1 2; do sleep 1; done",
    "while true; do sleep 1; done",
    "sleep 5; npm run build",
    "sleep 5; curl http://localhost:3000",
    "echo sleep 5",
    "echo hi > file.txt; sleep 1",
    "sleep 5 > /dev/null",
    "sleep 5 < input",
    "sleeper 3",
    "sleep",
    "sleep abc",
    "sleep -5",
    "sleep 5x",
    "sleep 1e3",
    "x=1 sleep 5",
    "echo 'unclosed; sleep 1",
    "",
    "echo hi",
    "sleep 0",
    "sleep 86401",
    // Neither shell waits with these as its bots run them: `timeout.exe`
    // wants a console, and GNU `timeout` runs a command.
    "timeout /t 5",
    "timeout /t 5 /nobreak >nul",
    "timeout 5 npm test",
    // `printf -v 'a[$(cmd)]'` runs `cmd` in Bash.
    "printf 'a %s' b; sleep 1",
    "printf -v 'a[$(rm x)]' x; sleep 1",
    // `$'\''` is one string for Bash, with the `rm` outside it.
    "echo $'\\''; rm -rf x; echo \\'; sleep 5",
    "echo 'a\\b'; sleep 1",
    // Curly quotes close a string for PowerShell alone.
    "echo 'a\u{2019}; Remove-Item x; \u{2018}b'; sleep 5",
    "echo \"a\u{201d}; Remove-Item x; \u{201c}b\"; sleep 5",
    // A carriage return ends the line for PowerShell alone.
    "echo a\rRemove-Item x\nsleep 5",
    "sleep 5\r\n",
    // A space PowerShell alone reads as one, so the rest is its comment.
    "echo x\u{a0}# ; sleep 5",
    // A PowerShell here-string, where the quote inside closes nothing.
    "echo @'\nit's\n'@; Remove-Item y; echo \"'\"; sleep 1 #\"\nsleep 5",
    // Inside `"${…}"` Bash nests the quotes, and the `$(` runs.
    "echo \"${y:-\"$\"(touch x)}\"; sleep 1",
    "date +\"${y:=a[\"$\"(touch x)]}\"$[y]; sleep 1",
    // Bash stops at these before it gets to the sleep.
    "echo \"${nope?}\"; sleep 1",
    "echo \"$[1/0]\"; sleep 1",
    // The shell refuses these before it runs anything.
    "; sleep 5",
    "&& sleep 5",
    "sleep 5 &&",
    "sleep 5 &&\n",
    "sleep 5 && && echo x",
    "sleep 5;; echo x",
    "sleep 5\n&& echo x",
];

#[test]
fn commands_that_do_more_than_wait_have_none() {
    for command in NEVER {
        assert_eq!(bash(command), None, "bash: {command}");
        assert_eq!(powershell(command), None, "powershell: {command}");
    }
}

#[test]
fn a_wait_of_the_other_shell_is_no_wait() {
    // Bash has none of these, and `sleep -s` is an option it does not know.
    let not_bash = [
        "Start-Sleep 7",
        "Start-Sleep -Seconds 10; Get-Date -Format 'HH:mm:ss'",
        "sleep -s 6",
        "Write-Host waiting; sleep 5",
        "Get-Date; sleep 5",
        "SLEEP 5",
        "date -s '2020-01-01'; sleep 1",
        "date --set=2020-01-01; sleep 1",
        "date 01011200; sleep 1",
        // `-f` prints a file line by line, as the dates it cannot read.
        "date --file=.env; sleep 1",
        "date -f.env; sleep 1",
        "date --fi=.env; sleep 1",
        "date -r notes.txt; sleep 1",
        "date -d tomorrow; sleep 1",
        // Unquoted, what `$IFS` stands for splits the word: `date + -s @0`.
        "date +$IFS-s$IFS@0; sleep 1",
        "date -u$IFS--file=x; sleep 1",
        "date +$x; sleep 1",
        "sleep 25h",
        "echo $[1/0]; sleep 1",
        // zsh stops the line at a pattern that matches no file, and at a
        // `~name` or `=name` it does not find.
        "echo Ready?; sleep 5",
        "echo *; sleep 5",
        "echo [a]; sleep 5",
        "echo ~nobody; sleep 5",
        "echo =nothing; sleep 5",
    ];
    for command in not_bash {
        assert_eq!(bash(command), None, "{command}");
    }
    // For PowerShell `sleep` is `Start-Sleep`: whole seconds, no units, and
    // Windows PowerShell 5.1 has no `&&`.
    let not_powershell = [
        "sleep 2m",
        "sleep 1m 30s",
        "sleep 1.5",
        "sleep .5",
        "Start-Sleep -Seconds 1.5",
        "sleep 5 && echo done",
        "true; sleep 5",
        ": ; sleep 5",
        "date +%T; sleep 5",
        "Start-Sleep",
        "Start-Sleep -Seconds 1 -Milliseconds 5",
        "Start-Sleep -Duration 00:00:05",
        "Start-Sleep -Seconds 5 | Out-Null",
        "Start-Sleep (5)",
        "& sleep 5",
        "echo --% ; sleep 5",
        "Start-Sleep 90000",
        // After a variable `[` opens an index, worked out even here: this
        // one makes the file, or empties it.
        "Write-Host waiting $HOME[[IO.StreamWriter]'KEEP.txt']; Start-Sleep 1",
        "echo $a['a' -match 'a']; Start-Sleep 1",
        "echo [x]; Start-Sleep 1",
        // A `#` after a closing quote or a comma is a comment: the quote
        // after it opens nothing, and the second line runs.
        "echo 'a'#'\nRemove-Item x\necho 'b'#'\nStart-Sleep 1",
        "echo \"a\"#\"\nRemove-Item x\necho \"b\"#\"\nStart-Sleep 1",
        "echo a,#'\nx\nRemove-Item x\necho a,#'\nStart-Sleep 1",
        // A comma at the end carries the arguments on to the next line.
        "echo a,\nStart-Sleep 1\necho END",
        // A quoted name is a string, and the script does not parse.
        "echo BEFORE; 'Start-Sleep' 1",
        "\"sleep\" 1",
        "''echo x; Start-Sleep 1",
        // A quoted parameter is a value.
        "Start-Sleep '-s' 1",
        "Start-Sleep '-ms' 500",
        "Start-Sleep -'s' 1",
        "Start-Sleep ''-s 1",
    ];
    for command in not_powershell {
        assert_eq!(powershell(command), None, "{command}");
    }
}

#[test]
fn other_tools_and_inputs_have_none() {
    let input = json!({ "command": "sleep 5" });
    assert_eq!(wait_ms("Monitor", &input), None);
    assert_eq!(wait_ms("Agent", &input), None);
    assert_eq!(wait_ms("Bash", &json!({ "command": 5 })), None);
    assert_eq!(wait_ms("Bash", &json!({})), None);
}
