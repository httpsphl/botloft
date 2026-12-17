//! The question's words. They live here, and not with the app's others
//! (`src/i18n`), because the page that reads those is what died; the owner's
//! choice of language died with it, so Windows' own is the guess.

use windows::Win32::Globalization::GetUserDefaultUILanguage;

pub struct Words {
    pub body: &'static str,
    pub again: &'static str,
    pub close: &'static str,
}

const ENGLISH: Words = Words {
    body: "Botloft's window closed on its own several times in a row.\n\n\
           Another program that draws over the others usually causes this, such as an FPS \
           counter (RivaTuner, MSI Afterburner). Close it and try again.\n\n\
           Your agents were not affected.",
    again: "Try again",
    close: "Close Botloft",
};
const PORTUGUESE: Words = Words {
    body: "A janela do Botloft fechou sozinha várias vezes seguidas.\n\n\
           Quem costuma causar isso é outro programa que desenha por cima dos outros, como um \
           contador de FPS (RivaTuner, MSI Afterburner). Feche esse programa e tente de novo.\n\n\
           Seus agentes não foram afetados.",
    again: "Tentar de novo",
    close: "Fechar o Botloft",
};
const SPANISH: Words = Words {
    body: "La ventana de Botloft se cerró sola varias veces seguidas.\n\n\
           Suele causarlo otro programa que dibuja encima de los demás, como un contador de FPS \
           (RivaTuner, MSI Afterburner). Cierra ese programa e inténtalo de nuevo.\n\n\
           Tus agentes no se vieron afectados.",
    again: "Intentar de nuevo",
    close: "Cerrar Botloft",
};

impl Words {
    pub fn of_the_system() -> Self {
        // SAFETY: no arguments.
        Self::of(unsafe { GetUserDefaultUILanguage() })
    }

    /// The low ten bits of a Windows language id are the language; the rest
    /// is the country.
    fn of(language: u16) -> Self {
        match language & 0x3ff {
            0x16 => PORTUGUESE,
            0x0a => SPANISH,
            _ => ENGLISH,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_question_speaks_the_systems_language() {
        // pt-BR, pt-PT, es-ES, es-MX, en-US, de-DE.
        for (language, again) in [
            (0x0416, PORTUGUESE.again),
            (0x0816, PORTUGUESE.again),
            (0x0c0a, SPANISH.again),
            (0x080a, SPANISH.again),
            (0x0409, ENGLISH.again),
            (0x0407, ENGLISH.again),
        ] {
            assert_eq!(Words::of(language).again, again, "{language:#x}");
        }
    }
}
