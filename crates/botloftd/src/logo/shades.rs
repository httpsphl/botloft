//! Shades of a logo's colors (spec 44.5). A logo of one or two colors would
//! paint its crew in one or two colors, and two agents of the same work
//! would look alike. So such a palette also gets shades of its colors, the
//! nearest the brand first: the same hue lighter or darker inside the band,
//! then the hue turned a little each way. A shade too near one already in
//! the palette is left out, and the palette never passes five.

use super::{MOST, distance, from_hsl, hsl};

/// A palette of fewer colors than this gets shades.
const SHADES_UNDER: usize = 3;
/// The lightness (HSL) steps a shade can have, inside the band.
const STEPS: [f64; 3] = [0.52, 0.63, 0.74];
/// How far a shade's hue turns from its color's, each way (a fraction of the circle).
const TURN: f64 = 22.0 / 360.0;
/// Shades at least this far apart in OKLab: nearer than two colors of a
/// logo (`CLOSE`), on purpose, but still told apart at a glance.
const APART: f64 = 0.06;

/// `palette` with shades of its colors when it has few, taken from each
/// color in turn.
pub(super) fn with_shades(palette: Vec<[f64; 3]>) -> Vec<[f64; 3]> {
    if palette.is_empty() || palette.len() >= SHADES_UNDER {
        return palette;
    }
    let candidates: Vec<Vec<[f64; 3]>> = palette.iter().map(|color| shades_of(*color)).collect();
    let longest = candidates.iter().map(Vec::len).max().unwrap_or(0);
    let mut out = palette;
    for at in 0..longest {
        for shades in &candidates {
            if out.len() == MOST {
                return out;
            }
            let Some(shade) = shades.get(at) else {
                continue;
            };
            if out.iter().all(|kept| distance(*kept, *shade) >= APART) {
                out.push(*shade);
            }
        }
    }
    out
}

/// A color's shades, nearest it first: its hue at the other lightness
/// steps, then turned each way at its own lightness, then turned at the
/// other steps.
fn shades_of(color: [f64; 3]) -> Vec<[f64; 3]> {
    let (hue, saturation, lightness) = hsl(color);
    let mut steps = STEPS.to_vec();
    steps.sort_by(|a, b| (a - lightness).abs().total_cmp(&(b - lightness).abs()));
    let turned = |by: f64| (hue + by).rem_euclid(1.0);
    let mut out: Vec<[f64; 3]> = steps
        .iter()
        .map(|step| from_hsl(hue, saturation, *step))
        .collect();
    for by in [TURN, -TURN] {
        out.push(from_hsl(turned(by), saturation, lightness));
    }
    for step in &steps {
        for by in [TURN, -TURN] {
            out.push(from_hsl(turned(by), saturation, *step));
        }
    }
    out
}
