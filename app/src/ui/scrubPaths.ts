// A problem's text can name a folder on this computer, and with it the
// person's user name ("There is no file at C:\Users\..."). Before a problem
// is kept, such paths become the word <path> (spec 52.2). Web addresses stay
// whole: a stack line's URL is how whoever fixes it finds the code.

/**
 * Where a path starts: a `file://` address, a drive (`C:\`, `C:/`) not right
 * after a letter or a digit (so `http://` and `tauri://` are left alone), a
 * UNC share (`\\server\share\`), or an absolute Unix path of two parts or more
 * (`/Users/...`, `/var/lib/...`) that is not inside an address or a closing
 * tag. A path then runs to the end of the line or to a double quote: folder
 * names have spaces and apostrophes ("Ana's notes", "D'Avila"), so stopping
 * sooner would leave half of a name behind. It rather takes too much (the rest
 * of the sentence, a route such as `/v1/x`) than too little.
 */
const PATH =
  /(?:file:\/\/|(?<![A-Za-z0-9])[A-Za-z]:[\\/]|\\\\[^\\\s"`]+\\|(?<![\w.~:/<-])\/[^\s/"`]+\/)[^"`\u201C\u201D\r\n]*/g;

/** The text with every absolute file-system path replaced by `<path>`. */
export function scrubPaths(text: string): string {
  return text.replace(PATH, "<path>");
}
