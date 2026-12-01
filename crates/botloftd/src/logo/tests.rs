use image::{ImageFormat, Rgba, RgbaImage};

use super::*;

fn encoded(picture: &RgbaImage, format: ImageFormat) -> Vec<u8> {
    let picture = match format {
        // JPEG has no alpha.
        ImageFormat::Jpeg => {
            DynamicImage::ImageRgb8(DynamicImage::ImageRgba8(picture.clone()).to_rgb8())
        }
        _ => DynamicImage::ImageRgba8(picture.clone()),
    };
    let mut out = Vec::new();
    picture
        .write_to(&mut Cursor::new(&mut out), format)
        .expect("encode");
    out
}

/// A `width` x `height` picture, see-through, with a `mark` colored square
/// of `size` in its middle.
fn marked(width: u32, height: u32, size: u32, mark: [u8; 4]) -> RgbaImage {
    let mut picture = RgbaImage::from_pixel(width, height, Rgba([0, 0, 0, 0]));
    let (left, top) = ((width - size) / 2, (height - size) / 2);
    for y in top..top + size {
        for x in left..left + size {
            picture.put_pixel(x, y, Rgba(mark));
        }
    }
    picture
}

fn decoded(png: &[u8]) -> RgbaImage {
    image::load_from_memory_with_format(png, ImageFormat::Png)
        .expect("png")
        .to_rgba8()
}

#[test]
fn dark_marks_on_a_see_through_background_are_dark_and_lose_the_margin() {
    let picture = marked(100, 100, 20, [10, 10, 10, 255]);
    let logo = normalize(&encoded(&picture, ImageFormat::Png)).expect("logo");
    assert_eq!(logo.tone, LogoTone::Dark);
    assert_eq!(decoded(&logo.image).dimensions(), (20, 20));
}

#[test]
fn light_marks_on_a_see_through_background_are_light() {
    let picture = marked(64, 64, 40, [250, 250, 250, 255]);
    let logo = normalize(&encoded(&picture, ImageFormat::Png)).expect("logo");
    assert_eq!(logo.tone, LogoTone::Light);
}

#[test]
fn a_picture_with_its_own_background_is_opaque_and_kept_whole() {
    let picture = RgbaImage::from_pixel(300, 150, Rgba([200, 30, 30, 255]));
    for format in [ImageFormat::Png, ImageFormat::Jpeg, ImageFormat::Bmp] {
        let logo = normalize(&encoded(&picture, format)).expect("logo");
        assert_eq!(logo.tone, LogoTone::Opaque, "{format:?}");
        // The longer side comes down to 256, the shape stays.
        assert_eq!(decoded(&logo.image).dimensions(), (256, 128), "{format:?}");
        assert_eq!(decoded(&logo.thumb).dimensions(), (64, 32), "{format:?}");
    }
}

#[test]
fn webp_gif_and_ico_are_read() {
    let picture = marked(48, 48, 32, [20, 40, 200, 255]);
    for format in [ImageFormat::WebP, ImageFormat::Gif, ImageFormat::Ico] {
        let logo = normalize(&encoded(&picture, format)).expect("logo");
        assert_eq!(decoded(&logo.image).dimensions(), (32, 32), "{format:?}");
    }
}

#[test]
fn a_small_picture_is_not_enlarged() {
    let picture = RgbaImage::from_pixel(16, 16, Rgba([0, 120, 0, 255]));
    let logo = normalize(&encoded(&picture, ImageFormat::Png)).expect("logo");
    assert_eq!(decoded(&logo.image).dimensions(), (16, 16));
}

#[test]
fn the_phones_copy_stays_small_even_for_noise() {
    let mut seed: u32 = 7;
    let picture = RgbaImage::from_fn(512, 512, |_, _| {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        let [red, green, blue, _] = seed.to_le_bytes();
        Rgba([red, green, blue, 255])
    });
    let logo = normalize(&encoded(&picture, ImageFormat::Png)).expect("logo");
    assert!(logo.thumb.len() <= THUMB_MAX_BYTES, "{}", logo.thumb.len());
}

#[test]
fn what_is_not_a_picture_is_refused() {
    assert_eq!(
        normalize(b"hello, not a picture").map(|_| ()),
        Err(LogoError::NotAPicture)
    );
    let svg = b"\xef\xbb\xbf <?xml version=\"1.0\"?>\n<svg xmlns=\"http://www.w3.org/2000/svg\"/>";
    assert_eq!(normalize(svg).map(|_| ()), Err(LogoError::Svg));
    let big = vec![0u8; INPUT_MAX_BYTES + 1];
    assert_eq!(normalize(&big).map(|_| ()), Err(LogoError::TooBig));
    let empty = RgbaImage::from_pixel(10, 10, Rgba([0, 0, 0, 0]));
    assert_eq!(
        normalize(&encoded(&empty, ImageFormat::Png)).map(|_| ()),
        Err(LogoError::Empty)
    );
}
