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

const WHITE: [u8; 4] = [255, 255, 255, 255];
const BLACK: [u8; 4] = [0, 0, 0, 255];
const BLUE: [u8; 4] = [30, 100, 230, 255];
const ORANGE: [u8; 4] = [250, 130, 30, 255];

#[test]
fn the_colors_come_largest_first_without_the_white_around_them() {
    let palette = palette_of(&striped(&[(WHITE, 20), (BLUE, 50), (ORANGE, 30)]));
    assert_eq!(palette.len(), 2, "{palette:?}");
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
    let palette = palette_of(&striped(&[(faint, 60), (BLUE, 40)]));
    assert_eq!(palette.len(), 1, "{palette:?}");
}

#[test]
fn a_dark_color_is_lifted_and_a_pale_one_lowered_into_the_band() {
    let navy = [10, 37, 64, 255];
    let cream = [255, 248, 200, 255];
    let palette = palette_of(&striped(&[(navy, 50), (cream, 50)]));
    assert_eq!(palette.len(), 2, "{palette:?}");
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
    let palette = palette_of(&striped(&[(red, 50), (redder, 50)]));
    assert_eq!(palette.len(), 1, "{palette:?}");
}

#[test]
fn a_speck_of_color_is_left_out() {
    let red = [220, 40, 40, 255];
    let green = [40, 200, 80, 255];
    let palette = palette_of(&striped(&[(red, 99), (green, 1)]));
    assert_eq!(palette.len(), 1, "{palette:?}");
}

#[test]
fn a_small_accent_on_a_black_logo_is_its_color() {
    let red = [230, 30, 40, 255];
    let palette = palette_of(&striped(&[(BLACK, 95), (red, 5)]));
    assert_eq!(palette.len(), 1, "{palette:?}");
    assert!(rgb(&palette[0])[0] > 200.0, "{palette:?}");
}

#[test]
fn never_more_than_five() {
    let hues: [[u8; 4]; 6] = [
        [230, 40, 40, 255],
        [240, 150, 30, 255],
        [230, 220, 40, 255],
        [40, 190, 70, 255],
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
fn a_png_that_cannot_be_read_has_no_palette() {
    assert!(palette_of_png(b"not a picture").is_empty());
}
