fn main() {
    println!("cargo:rerun-if-env-changed=BETTERPROMPT_DISTRIBUTION");
    if cfg!(feature = "personal-key") {
        assert!(
            std::env::var_os("BETTERPROMPT_DISTRIBUTION").is_none(),
            "The public installer must be built without personal-key."
        );
        println!("cargo:rerun-if-changed=../.local/deepgram.dpapi");
    }
    tauri_build::build()
}
