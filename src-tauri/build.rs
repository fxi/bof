use std::{fs, path::Path};
fn main() {
    tauri_build::build();
    let source = Path::new("../.build/deps/LibRaw-0.22.3");
    let mk =
        fs::read_to_string(source.join("Makefile.am")).expect("Run node scripts/libraw.mjs first");
    let sources = mk
        .split_once("lib_libraw_a_SOURCES =")
        .unwrap()
        .1
        .replace("\\\r\n", " ")
        .replace("\\\n", " ");
    let mut cc = cc::Build::new();
    cc.cpp(true)
        .std("c++17")
        .warnings(false)
        .include(source)
        .define("LIBRAW_NODLL", None)
        .define("NOMINMAX", None);
    if std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc") {
        cc.flag("/EHsc");
    }
    for file in sources.lines().next().unwrap().split_whitespace() {
        if file.ends_with(".cpp") {
            cc.file(source.join(file));
        }
    }
    cc.file("native/bof.cpp").compile("bofraw");
    println!("cargo:rerun-if-changed=native/bof.cpp");
    println!("cargo:rerun-if-changed={}", source.display());
}
