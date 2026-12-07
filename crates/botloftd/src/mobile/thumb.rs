//! A picture made small for a conversation on the phone (spec 28.14): a
//! JPEG at most 320 px on its longer side and 10 KB, as a `data:` address,
//! so it fits inside one sealed message.

use std::io::Cursor;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use image::{DynamicImage, ImageReader, Limits};

/// The longest side, and the most bytes of the JPEG.
pub(crate) const EDGE: u32 = 320;
pub(crate) const MOST: usize = 10 * 1024;
/// A picture bigger than this many pixels a side is not opened.
const SIDE_MAX: u32 = 16_384;

fn decoded(bytes: &[u8]) -> Option<DynamicImage> {
    let mut reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .ok()?;
    let mut limits = Limits::default();
    limits.max_image_width = Some(SIDE_MAX);
    limits.max_image_height = Some(SIDE_MAX);
    limits.max_alloc = Some(512 << 20);
    reader.limits(limits);
    reader.decode().ok()
}

/// `picture` at most `edge` px on its longer side, its see-through parts on
/// white, as a JPEG.
fn jpeg(picture: &DynamicImage, edge: u32, quality: u8) -> Option<Vec<u8>> {
    let small = picture.thumbnail(edge, edge).to_rgba8();
    let (width, height) = small.dimensions();
    let rgb: Vec<u8> = small
        .pixels()
        .flat_map(|pixel| {
            let [r, g, b, a] = pixel.0;
            let over = |channel: u8| {
                ((u32::from(channel) * u32::from(a) + 255 * (255 - u32::from(a))) / 255) as u8
            };
            [over(r), over(g), over(b)]
        })
        .collect();
    let mut out = Vec::new();
    jpeg_encoder::Encoder::new(&mut out, quality)
        .encode(
            &rgb,
            u16::try_from(width).ok()?,
            u16::try_from(height).ok()?,
            jpeg_encoder::ColorType::Rgb,
        )
        .ok()?;
    Some(out)
}

/// The small picture of `bytes`, if they are a picture this computer opens.
pub(crate) fn thumbnail(bytes: &[u8]) -> Option<String> {
    let picture = decoded(bytes)?;
    [(EDGE, 70), (EDGE, 50), (240, 50), (160, 45)]
        .into_iter()
        .filter_map(|(edge, quality)| jpeg(&picture, edge, quality))
        .find(|small| small.len() <= MOST)
        .map(|small| format!("data:image/jpeg;base64,{}", STANDARD.encode(small)))
}

#[cfg(test)]
mod tests {
    use image::{ImageFormat, Rgba, RgbaImage};

    use super::*;

    fn png(width: u32, height: u32) -> Vec<u8> {
        let picture = RgbaImage::from_fn(width, height, |x, y| {
            Rgba([(x % 256) as u8, (y % 256) as u8, ((x * y) % 256) as u8, 255])
        });
        let mut bytes = Cursor::new(Vec::new());
        picture.write_to(&mut bytes, ImageFormat::Png).expect("png");
        bytes.into_inner()
    }

    #[test]
    fn a_picture_becomes_a_small_jpeg_that_fits_a_message() {
        let thumb = thumbnail(&png(1200, 600)).expect("a thumbnail");
        let data = thumb
            .strip_prefix("data:image/jpeg;base64,")
            .expect("a jpeg data address");
        let bytes = STANDARD.decode(data).expect("base64");
        assert!(bytes.len() <= MOST, "{} bytes", bytes.len());
        let small = image::load_from_memory(&bytes).expect("it opens");
        assert_eq!((small.width(), small.height()), (EDGE, EDGE / 2));
    }

    #[test]
    fn what_is_not_a_picture_has_none() {
        assert!(thumbnail(b"%PDF-1.7 not a picture").is_none());
        assert!(thumbnail(b"").is_none());
    }
}
