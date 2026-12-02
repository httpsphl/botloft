//! Turns a picture into a crew logo (spec 43.2): whatever comes in, from the
//! owner, a website or an agent, Botloft keeps a PNG at most 256 px on its
//! longer side, a small copy for the phone, how the picture sits on a
//! background, and its colors for the crew's agents (palette.rs, spec 44.5).
//! SVG is never decoded here: the app draws it first.

use std::io::Cursor;

use botloft_core::protocol::LogoTone;
use botloft_store::LogoPictures;
use image::imageops::FilterType;
use image::{DynamicImage, ImageFormat, ImageReader, Limits, RgbaImage};

/// The largest picture taken.
pub const INPUT_MAX_BYTES: usize = 5 * 1024 * 1024;
/// The longer side of the logo Botloft keeps.
const SIDE: u32 = 256;
/// The phone's copy travels sealed in a message of at most 16 KiB (spec
/// 28.3): the first of these sides whose PNG fits.
const THUMB_SIDES: [u32; 3] = [64, 48, 32];
pub const THUMB_MAX_BYTES: usize = 10 * 1024;
const FORMATS: &[ImageFormat] = &[
    ImageFormat::Png,
    ImageFormat::Jpeg,
    ImageFormat::WebP,
    ImageFormat::Gif,
    ImageFormat::Bmp,
    ImageFormat::Ico,
];
/// A pixel this see-through or more counts as empty.
const SEE_THROUGH: u8 = 16;
/// Marks darker than this (relative luminance) read better on a light
/// background than on the app's dark one; lighter ones the other way.
const DARK_BELOW: f64 = 0.2;

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum LogoError {
    #[error("the picture is larger than 5 MiB")]
    TooBig,
    #[error("SVG pictures are not taken here: save the logo as a PNG")]
    Svg,
    #[error("not a picture Botloft reads: use PNG, JPEG, WebP, GIF, BMP or ICO")]
    NotAPicture,
    #[error("the picture has nothing to show: every pixel is see-through")]
    Empty,
}

/// The logo Botloft keeps for `bytes`.
pub fn normalize(bytes: &[u8]) -> Result<LogoPictures, LogoError> {
    if bytes.len() > INPUT_MAX_BYTES {
        return Err(LogoError::TooBig);
    }
    if looks_like_svg(bytes) {
        return Err(LogoError::Svg);
    }
    let mut reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|_| LogoError::NotAPicture)?;
    if !reader
        .format()
        .is_some_and(|format| FORMATS.contains(&format))
    {
        return Err(LogoError::NotAPicture);
    }
    let mut limits = Limits::default();
    limits.max_image_width = Some(8192);
    limits.max_image_height = Some(8192);
    limits.max_alloc = Some(256 << 20);
    reader.limits(limits);
    let picture = reader
        .decode()
        .map_err(|_| LogoError::NotAPicture)?
        .to_rgba8();
    // A picture with a background of its own fills its square as it is;
    // marks on a see-through one lose the empty margin around them.
    let opaque = opaque_edges(&picture);
    let picture = if opaque {
        picture
    } else {
        trimmed(&picture).ok_or(LogoError::Empty)?
    };
    let image = fit(&picture, SIDE);
    let tone = if opaque {
        LogoTone::Opaque
    } else {
        tone_of(&image)
    };
    let mut thumb = Vec::new();
    for side in THUMB_SIDES {
        thumb = png(&fit(&picture, side));
        if thumb.len() <= THUMB_MAX_BYTES {
            break;
        }
    }
    Ok(LogoPictures {
        palette: palette::palette_of(&image),
        image: png(&image),
        thumb,
        tone,
    })
}

fn looks_like_svg(bytes: &[u8]) -> bool {
    let head = &bytes[..bytes.len().min(1024)];
    let text = String::from_utf8_lossy(head);
    let text = text.trim_start_matches('\u{feff}').trim_start();
    text.starts_with('<') && text.to_ascii_lowercase().contains("<svg")
}

/// Whether nearly all of the picture's edge is solid.
fn opaque_edges(picture: &RgbaImage) -> bool {
    let (width, height) = picture.dimensions();
    let edge = picture
        .enumerate_pixels()
        .filter(|(x, y, _)| *x == 0 || *y == 0 || *x + 1 == width || *y + 1 == height);
    let (mut solid, mut all) = (0u64, 0u64);
    for (_, _, pixel) in edge {
        all += 1;
        if pixel[3] >= 250 {
            solid += 1;
        }
    }
    all > 0 && solid * 10 >= all * 9
}

/// The picture without the see-through margin around its marks; `None`
/// when nothing is left.
fn trimmed(picture: &RgbaImage) -> Option<RgbaImage> {
    let mut bounds: Option<(u32, u32, u32, u32)> = None;
    for (x, y, pixel) in picture.enumerate_pixels() {
        if pixel[3] > SEE_THROUGH {
            let (left, top, right, bottom) = bounds.unwrap_or((x, y, x, y));
            bounds = Some((left.min(x), top.min(y), right.max(x), bottom.max(y)));
        }
    }
    let (left, top, right, bottom) = bounds?;
    let crop = image::imageops::crop_imm(picture, left, top, right - left + 1, bottom - top + 1);
    Some(crop.to_image())
}

/// The picture with its longer side at most `side`, never enlarged.
fn fit(picture: &RgbaImage, side: u32) -> RgbaImage {
    let (width, height) = picture.dimensions();
    let longer = width.max(height);
    if longer <= side {
        return picture.clone();
    }
    let scale = f64::from(side) / f64::from(longer);
    let size = |length: u32| ((f64::from(length) * scale).round() as u32).max(1);
    image::imageops::resize(picture, size(width), size(height), FilterType::Lanczos3)
}

/// Whether the marks are dark or light, from their luminance weighted by
/// how solid each pixel is.
fn tone_of(picture: &RgbaImage) -> LogoTone {
    let (mut sum, mut weight) = (0.0, 0.0);
    for pixel in picture.pixels() {
        if pixel[3] > SEE_THROUGH {
            let alpha = f64::from(pixel[3]) / 255.0;
            sum += luminance(pixel[0], pixel[1], pixel[2]) * alpha;
            weight += alpha;
        }
    }
    if weight > 0.0 && sum / weight < DARK_BELOW {
        LogoTone::Dark
    } else {
        LogoTone::Light
    }
}

/// Relative luminance of an sRGB color (WCAG).
fn luminance(red: u8, green: u8, blue: u8) -> f64 {
    let linear = |channel: u8| {
        let value = f64::from(channel) / 255.0;
        if value <= 0.040_45 {
            value / 12.92
        } else {
            ((value + 0.055) / 1.055).powf(2.4)
        }
    };
    0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
}

/// PNG bytes; a picture with no see-through pixel goes without its alpha.
fn png(picture: &RgbaImage) -> Vec<u8> {
    let solid = picture.pixels().all(|pixel| pixel[3] == 255);
    let picture = DynamicImage::ImageRgba8(picture.clone());
    let picture = if solid {
        DynamicImage::ImageRgb8(picture.to_rgb8())
    } else {
        picture
    };
    let mut out = Vec::new();
    picture
        .write_to(&mut Cursor::new(&mut out), ImageFormat::Png)
        .expect("PNG encoding into memory does not fail");
    out
}

pub mod find;
pub mod palette;

#[cfg(test)]
mod tests;
