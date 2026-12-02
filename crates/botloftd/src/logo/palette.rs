//! The colors of a crew's logo for its agents (spec 44.5): at most five,
//! the largest area first. Only the pixels that show count, and not the
//! near whites, near blacks and grays: a logo of only those gives none, and
//! its agents keep the default palette. Colors close to each other are one,
//! so the shades and soft edges of a mark do not make colors of their own,
//! and a color on too little of the logo is a speck, left out. Each color
//! comes out at a lightness the toys read at on the light and the dark
//! theme, the band the default palette keeps to. A logo of one or two
//! colors gets shades of them as well (shades.rs), so a one-color brand
//! still tells its agents apart.

use image::RgbaImage;

#[path = "shades.rs"]
mod shades;

/// At most this many colors.
const MOST: usize = 5;
/// A pixel this solid or more counts.
const SOLID: u8 = 128;
/// Below this saturation (HSL) a color is a gray.
const GRAY_BELOW: f64 = 0.15;
/// Darker than this lightness (HSL) is near black, lighter than that near white.
const BLACK_BELOW: f64 = 0.1;
const WHITE_ABOVE: f64 = 0.92;
/// Colored pixels under this share of the counted ones are stray tints
/// (soft edges, compression), not colors of the logo.
const COLORED_AT_LEAST: f64 = 0.005;
/// A color under this share of the colored pixels is a speck.
const SPECK_BELOW: f64 = 0.03;
/// Colors closer than this in OKLab are one.
const CLOSE: f64 = 0.1;
/// The lightness band (HSL) of the default palette (`avatar::PALETTE`).
const DARKEST: f64 = 0.5;
const LIGHTEST: f64 = 0.78;

/// Colors of the same few shades, summed.
#[derive(Clone, Copy, Default)]
struct Group {
    count: u64,
    rgb: [f64; 3],
}

impl Group {
    fn mean(&self) -> [f64; 3] {
        let count = self.count.max(1) as f64;
        self.rgb.map(|channel| channel / count)
    }

    fn add(&mut self, other: &Group) {
        self.count += other.count;
        for (sum, more) in self.rgb.iter_mut().zip(other.rgb) {
            *sum += more;
        }
    }
}

/// The logo's colors for its crew's agents, `#RRGGBB`, with shades of them
/// when it has few.
pub fn palette_of(picture: &RgbaImage) -> Vec<String> {
    shades::with_shades(logo_colors(picture))
        .into_iter()
        .map(hex)
        .collect()
}

/// The colors the logo itself has, largest area first, in the band.
fn logo_colors(picture: &RgbaImage) -> Vec<[f64; 3]> {
    // Shades 16 apart share a bucket; the bucket keeps their mean.
    let mut buckets = vec![Group::default(); 4096];
    let (mut counted, mut colored) = (0u64, 0u64);
    for pixel in picture.pixels().filter(|pixel| pixel[3] >= SOLID) {
        counted += 1;
        let rgb = [pixel[0], pixel[1], pixel[2]].map(f64::from);
        let (_, saturation, lightness) = hsl(rgb);
        if saturation < GRAY_BELOW || !(BLACK_BELOW..=WHITE_ABOVE).contains(&lightness) {
            continue;
        }
        colored += 1;
        let key = (usize::from(pixel[0] >> 4) << 8)
            | (usize::from(pixel[1] >> 4) << 4)
            | usize::from(pixel[2] >> 4);
        buckets[key].add(&Group { count: 1, rgb });
    }
    if colored == 0 || (colored as f64) < counted as f64 * COLORED_AT_LEAST {
        return Vec::new();
    }
    buckets.retain(|bucket| bucket.count > 0);
    buckets.sort_by_key(|one| std::cmp::Reverse(one.count));
    let groups = merged(buckets);
    let mut palette: Vec<[f64; 3]> = Vec::new();
    for group in groups {
        if (group.count as f64) < colored as f64 * SPECK_BELOW {
            break;
        }
        let color = in_band(group.mean());
        // Two dark shades lifted into the band can meet: they are one.
        if palette.iter().all(|kept| distance(*kept, color) >= CLOSE) {
            palette.push(color);
        }
        if palette.len() == MOST {
            break;
        }
    }
    palette
}

/// The palette of a PNG kept in the store; none when it cannot be read.
pub fn palette_of_png(bytes: &[u8]) -> Vec<String> {
    image::load_from_memory_with_format(bytes, image::ImageFormat::Png)
        .map(|picture| palette_of(&picture.to_rgba8()))
        .unwrap_or_default()
}

/// Buckets joined into groups of close colors, the largest first: each
/// bucket, from the largest, joins the first group near its mean.
fn merged(buckets: Vec<Group>) -> Vec<Group> {
    let mut groups: Vec<Group> = Vec::new();
    for bucket in buckets {
        let color = bucket.mean();
        match groups
            .iter_mut()
            .find(|group| distance(group.mean(), color) < CLOSE)
        {
            Some(group) => group.add(&bucket),
            None => groups.push(bucket),
        }
    }
    groups.sort_by_key(|one| std::cmp::Reverse(one.count));
    groups
}

/// The color with its lightness moved into the default palette's band.
fn in_band(rgb: [f64; 3]) -> [f64; 3] {
    let (hue, saturation, lightness) = hsl(rgb);
    from_hsl(hue, saturation, lightness.clamp(DARKEST, LIGHTEST))
}

/// Hue (0 to 1), saturation and lightness of an sRGB color (0 to 255).
fn hsl(rgb: [f64; 3]) -> (f64, f64, f64) {
    let [red, green, blue] = rgb.map(|channel| channel / 255.0);
    let high = red.max(green).max(blue);
    let low = red.min(green).min(blue);
    let lightness = (high + low) / 2.0;
    let span = high - low;
    if span <= f64::EPSILON {
        return (0.0, 0.0, lightness);
    }
    let saturation = span / (1.0 - (2.0 * lightness - 1.0).abs());
    let hue = if high == red {
        ((green - blue) / span).rem_euclid(6.0)
    } else if high == green {
        (blue - red) / span + 2.0
    } else {
        (red - green) / span + 4.0
    };
    (hue / 6.0, saturation.min(1.0), lightness)
}

/// The sRGB color (0 to 255) of a hue (0 to 1), saturation and lightness.
fn from_hsl(hue: f64, saturation: f64, lightness: f64) -> [f64; 3] {
    let chroma = (1.0 - (2.0 * lightness - 1.0).abs()) * saturation;
    let sixth = hue * 6.0;
    let second = chroma * (1.0 - (sixth.rem_euclid(2.0) - 1.0).abs());
    let [red, green, blue] = match sixth as u32 {
        0 => [chroma, second, 0.0],
        1 => [second, chroma, 0.0],
        2 => [0.0, chroma, second],
        3 => [0.0, second, chroma],
        4 => [second, 0.0, chroma],
        _ => [chroma, 0.0, second],
    };
    let lift = lightness - chroma / 2.0;
    [red, green, blue].map(|channel| ((channel + lift) * 255.0).clamp(0.0, 255.0))
}

/// How far apart two sRGB colors look: the distance in OKLab.
fn distance(a: [f64; 3], b: [f64; 3]) -> f64 {
    let (a, b) = (oklab(a), oklab(b));
    ((a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)).sqrt()
}

/// An sRGB color (0 to 255) in OKLab, Björn Ottosson's perceptual space.
fn oklab(rgb: [f64; 3]) -> [f64; 3] {
    let [red, green, blue] = rgb.map(|channel| {
        let value = channel / 255.0;
        if value <= 0.040_45 {
            value / 12.92
        } else {
            ((value + 0.055) / 1.055).powf(2.4)
        }
    });
    let long = (0.412_221_470_8 * red + 0.536_332_536_3 * green + 0.051_445_992_9 * blue).cbrt();
    let medium = (0.211_903_498_2 * red + 0.680_699_545_1 * green + 0.107_396_956_6 * blue).cbrt();
    let short = (0.088_302_461_9 * red + 0.281_718_837_6 * green + 0.629_978_700_5 * blue).cbrt();
    [
        0.210_454_255_3 * long + 0.793_617_785 * medium - 0.004_072_046_8 * short,
        1.977_998_495_1 * long - 2.428_592_205 * medium + 0.450_593_709_9 * short,
        0.025_904_037_1 * long + 0.782_771_766_2 * medium - 0.808_675_766 * short,
    ]
}

fn hex(rgb: [f64; 3]) -> String {
    let [red, green, blue] = rgb.map(|channel| channel.round() as u8);
    format!("#{red:02X}{green:02X}{blue:02X}")
}

#[cfg(test)]
#[path = "palette_tests.rs"]
mod tests;
