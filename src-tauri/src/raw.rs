use serde::Serialize;
#[derive(Serialize)]
pub struct Meta {
    pub taken: String,
    pub model: String,
    pub iso: f64,
    pub focal: f64,
    pub shutter: f64,
    pub aperture: f64,
    pub width: u32,
    pub height: u32,
    pub orientation: u32,
}

use std::{
    ffi::{c_char, c_void, CStr, CString},
    path::Path,
};
type Ptr = *mut c_void;
extern "C" {
    fn bof_open(path: *const c_char) -> Ptr;
    fn bof_close(p: Ptr);
    fn bof_text(p: Ptr, key: i32) -> *const c_char;
    fn bof_num(p: Ptr, key: i32) -> f64;
    fn bof_linear(p: Ptr, half: i32) -> *const u16;
    fn bof_thumb(p: Ptr, target: i32) -> *const u8;
}
pub struct Decoder(Ptr);
impl Drop for Decoder {
    fn drop(&mut self) {
        unsafe { bof_close(self.0) }
    }
}
impl Decoder {
    pub fn open(path: &Path) -> Result<Self, String> {
        let c =
            CString::new(path.to_str().ok_or("Invalid file name")?).map_err(|e| e.to_string())?;
        let p = unsafe { bof_open(c.as_ptr()) };
        if p.is_null() {
            return Err(format!("Unsupported or damaged RAW: {}", path.display()));
        }
        Ok(Self(p))
    }
    fn n(&self, i: i32) -> f64 {
        unsafe { bof_num(self.0, i) }
    }
    pub fn meta(&self) -> Meta {
        let text = |i| unsafe {
            CStr::from_ptr(bof_text(self.0, i))
                .to_string_lossy()
                .into_owned()
        };
        Meta {
            taken: text(0),
            model: text(1),
            width: self.n(0) as u32,
            height: self.n(1) as u32,
            iso: self.n(2),
            focal: self.n(3),
            aperture: self.n(4),
            shutter: self.n(5),
            orientation: self.n(6) as u32,
        }
    }
    pub fn thumb(self, edge: i32) -> Option<Vec<u8>> {
        let data = unsafe { bof_thumb(self.0, edge) };
        if data.is_null() {
            return None;
        }
        Some(unsafe { std::slice::from_raw_parts(data, self.n(7) as usize).to_vec() })
    }
    pub fn linear(self, half: bool) -> Result<(u32, u32, Vec<u16>), String> {
        let data = unsafe { bof_linear(self.0, half as i32) };
        if data.is_null() {
            return Err("LibRaw could not develop this file".into());
        }
        let (w, h) = (self.n(8) as u32, self.n(9) as u32);
        Ok((w, h, unsafe {
            std::slice::from_raw_parts(data, w as usize * h as usize * 3).to_vec()
        }))
    }
}
