use crate::raw::Decoder;
use anyhow::{Context, Result};
use image::{codecs::jpeg::JpegEncoder, RgbImage};
use std::io::Read;
use std::{fs, path::Path};

// The full-resolution path here means the largest embedded camera JPEG.
// A RAW without an embedded preview gets a half-size LibRaw fallback.
pub fn read(path: &Path, op: &str, edge: u32) -> Result<Vec<u8>> {
    if op == "file" {
        return Ok(fs::read(path)?);
    }
    if op == "header" {
        let mut bytes = Vec::new();
        fs::File::open(path)?
            .take(256 * 1024)
            .read_to_end(&mut bytes)?;
        return Ok(bytes);
    }
    let decoder = Decoder::open(path).map_err(anyhow::Error::msg)?;
    match op {
        "meta" => Ok(serde_json::to_vec(&decoder.meta())?),
        "thumb" => Ok(decoder.thumb(edge.min(16384) as i32).unwrap_or_default()),
        "fallback" => {
            let (w, h, mut rgb) = decoder.linear(true).map_err(anyhow::Error::msg)?;
            let peak = rgb
                .iter()
                .step_by(47)
                .copied()
                .max()
                .unwrap_or(0)
                .max(16384);
            let gamma: Vec<_> = (0..=65535)
                .map(|v| {
                    let x = (v as f32 / peak as f32).min(1.);
                    (255.
                        * if x <= 0.0031308 {
                            12.92 * x
                        } else {
                            1.055 * x.powf(1. / 2.4) - 0.055
                        })
                    .round() as u8
                })
                .collect();
            let pixels = rgb.drain(..).map(|v| gamma[v as usize]).collect();
            let image = RgbImage::from_raw(w, h, pixels).context("Invalid RAW preview")?;
            let resized = if edge > 0 && edge < w.max(h) {
                image::DynamicImage::ImageRgb8(image)
                    .thumbnail(edge, edge)
                    .to_rgb8()
            } else {
                image
            };
            let mut bytes = vec![];
            JpegEncoder::new_with_quality(&mut bytes, 93).encode_image(&resized)?;
            Ok(bytes)
        }
        _ => anyhow::bail!("Unknown preview operation"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invalid_raw_is_rejected() {
        let file = tempfile::NamedTempFile::new().unwrap();
        assert!(read(file.path(), "thumb", 384).is_err());
    }

    #[test]
    #[ignore = "Set BOF_TEST_RAW to a local RAW file with a camera JPEG"]
    fn camera_preview() -> Result<()> {
        let path = std::env::var_os("BOF_TEST_RAW").unwrap();
        let path = Path::new(&path);
        let meta: serde_json::Value = serde_json::from_slice(&read(path, "meta", 0)?)?;
        assert!(meta["width"].as_u64().unwrap() > 0);
        for edge in [384, 1440, 0] {
            let jpeg = read(path, "thumb", edge)?;
            assert!(image::load_from_memory(&jpeg)?.width() > 0);
        }
        Ok(())
    }
}
