use image::{Rgba, RgbaImage};

use super::*;

/// A 100 x 100 picture of horizontal stripes: each color over that many rows.
fn striped(stripes: &[([u8; 4], u32)]) -> RgbaImage {
    let mut picture = RgbaImage::from_pixel(100, 100, Rgba([0, 0, 0, 0]));
    let mut y = 0;
    for (color, rows) in stripes {
        for row in y..y + rows {
            for x in 0..100 {
                picture.put_pixel(x, row, Rgba(*color));
            }
        }
        y += rows;
    }
    picture
}

fn rgb(color: &str) -> [f64; 3] {
    let channel = |at: usize| f64::from(u8::from_str_radix(&color[at..at + 2], 16).expect("hex"));
    [channel(1), channel(3), channel(5)]
}

/// The colors the logo itself has, as `#RRGGBB`, without shades.
fn own(stripes: &[([u8; 4], u32)]) -> Vec<String> {
    logo_colors(&striped(stripes))
        .into_iter()
        .map(hex)
        .collect()
}

const WHITE: [u8; 4] = [255, 255, 255, 255];
const BLACK: [u8; 4] = [0, 0, 0, 255];
const BLUE: [u8; 4] = [30, 100, 230, 255];
const ORANGE: [u8; 4] = [250, 130, 30, 255];
const GREEN: [u8; 4] = [40, 190, 70, 255];

#[test]
fn the_colors_come_largest_first_without_the_white_around_them() {
    let palette = palette_of(&striped(&[(WHITE, 20), (BLUE, 50), (ORANGE, 30)]));
    let [blue, orange] = [rgb(&palette[0]), rgb(&palette[1])];
    assert!(blue[2] > blue[0] && blue[2] > blue[1], "{palette:?}");
    assert!(
        orange[0] > orange[1] && orange[1] > orange[2],
        "{palette:?}"
    );
}

#[test]
fn a_logo_of_black_white_and_gray_gives_no_colors() {
    let gray = [120, 120, 125, 255];
    assert!(palette_of(&striped(&[(WHITE, 40), (BLACK, 40), (gray, 20)])).is_empty());
}

#[test]
fn see_through_pixels_do_not_count() {
    let faint = [250, 30, 30, 40];
    assert_eq!(own(&[(faint, 60), (BLUE, 40)]).len(), 1);
}

#[test]
fn a_dark_color_is_lifted_and_a_pale_one_lowered_into_the_band() {
    let navy = [10, 37, 64, 255];
    let cream = [255, 248, 200, 255];
    let palette = palette_of(&striped(&[(navy, 50), (cream, 50)]));
    for color in &palette {
        let (_, _, lightness) = hsl(rgb(color));
        assert!(
            (DARKEST - 0.01..=LIGHTEST + 0.01).contains(&lightness),
            "{color}"
        );
    }
    let navy = rgb(&palette[0]);
    assert!(navy[2] > navy[0], "still blue: {palette:?}");
}

#[test]
fn shades_of_one_color_are_one() {
    let red = [200, 30, 30, 255];
    let redder = [212, 40, 36, 255];
    assert_eq!(own(&[(red, 50), (redder, 50)]).len(), 1);
}

#[test]
fn a_speck_of_color_is_left_out() {
    let red = [220, 40, 40, 255];
    let green = [40, 200, 80, 255];
    assert_eq!(own(&[(red, 99), (green, 1)]).len(), 1);
}

#[test]
fn a_small_accent_on_a_black_logo_is_its_color() {
    let red = [230, 30, 40, 255];
    let colors = own(&[(BLACK, 95), (red, 5)]);
    assert_eq!(colors.len(), 1, "{colors:?}");
    assert!(rgb(&colors[0])[0] > 200.0, "{colors:?}");
}

#[test]
fn never_more_than_five() {
    let hues: [[u8; 4]; 6] = [
        [230, 40, 40, 255],
        [240, 150, 30, 255],
        [230, 220, 40, 255],
        GREEN,
        [40, 110, 230, 255],
        [170, 50, 220, 255],
    ];
    let stripes: Vec<_> = hues.iter().map(|hue| (*hue, 16)).collect();
    let palette = palette_of(&striped(&stripes));
    assert_eq!(palette.len(), MOST, "{palette:?}");
    assert!(
        palette
            .iter()
            .all(|color| color.len() == 7 && color.starts_with('#'))
    );
}

#[test]
fn a_one_color_logo_gets_shades_of_its_color_told_apart() {
    let palette = palette_of(&striped(&[(WHITE, 40), (BLUE, 60)]));
    assert_eq!(palette.len(), MOST, "{palette:?}");
    assert_eq!(
        palette[0],
        own(&[(BLUE, 60)])[0],
        "the brand's own color first"
    );
    for (at, color) in palette.iter().enumerate() {
        let [red, green, blue] = rgb(color);
        assert!(blue > red && blue > green, "still blue: {palette:?}");
        let (_, _, lightness) = hsl(rgb(color));
        assert!(
            (DARKEST - 0.01..=LIGHTEST + 0.01).contains(&lightness),
            "{color}"
        );
        for other in &palette[..at] {
            assert!(
                distance(rgb(other), rgb(color)) >= 0.06,
                "{other} and {color} look alike"
            );
        }
    }
}

#[test]
fn a_two_color_logo_gets_shades_of_both() {
    let palette = palette_of(&striped(&[(BLUE, 60), (ORANGE, 40)]));
    assert_eq!(palette.len(), MOST, "{palette:?}");
    let blues = palette.iter().filter(|color| {
        let [red, _, blue] = rgb(color);
        blue > red
    });
    assert!(blues.count() >= 2, "{palette:?}");
}

#[test]
fn a_logo_of_three_colors_or_more_keeps_its_own() {
    let palette = palette_of(&striped(&[(BLUE, 40), (ORANGE, 30), (GREEN, 30)]));
    assert_eq!(palette, own(&[(BLUE, 40), (ORANGE, 30), (GREEN, 30)]));
    assert_eq!(palette.len(), 3);
}

#[test]
fn a_png_that_cannot_be_read_has_no_palette() {
    assert!(palette_of_png(b"not a picture").is_empty());
}
