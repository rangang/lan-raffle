use std::env;
use std::fs;
use std::path::PathBuf;

/// 开发期自动生成的占位边车文件头标记；运行时识别到此标记会自动回退至 .venv 源码启动
const DEV_PLACEHOLDER_HEADER: &str = "# DEV_PLACEHOLDER_SIDECAR\n";

fn main() {
    ensure_sidecar_binary_for_tauri_build();
    // NOTE: 生产模式下导播台窗口会导航至 http://127.0.0.1:8765/#/console（Tauri v2 视为 Remote Origin），
    // 必须通过 AppManifest 显式注册自定义命令权限并在 capabilities 中放行，否则自动握手与双屏投放会被 ACL 拒绝
    let attributes = tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "get_bootstrap_token",
            "open_stage_on_secondary_monitor",
            "get_app_version",
            "get_cached_update",
            "check_app_update",
            "install_app_update",
        ]),
    );
    tauri_build::try_build(attributes).expect("failed to run tauri-build");
}

/// 协调 Tauri v2 编译期对 `bundle.externalBin` 的存在性校验：
/// - 开发模式（debug）：若尚未编译 PyInstaller 边车二进制，自动创建带标记的占位文件以保证 `cargo check` / `tauri dev` 顺利通过；
/// - 发布模式（release）：强制要求真实边车二进制存在且非占位文件，防止误打包空边车。
fn ensure_sidecar_binary_for_tauri_build() {
    let manifest_dir = PathBuf::from(
        env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR is not set"),
    );
    let target = env::var("TARGET").expect("TARGET is not set");
    let profile = env::var("PROFILE").unwrap_or_else(|_| "debug".to_string());

    let bin_name = if target.contains("windows") {
        format!("lan-raffle-backend-{target}.exe")
    } else {
        format!("lan-raffle-backend-{target}")
    };

    let binaries_dir = manifest_dir.join("binaries");
    let expected_bin = binaries_dir.join(&bin_name);
    println!("cargo:rerun-if-changed={}", expected_bin.display());

    let is_placeholder = fs::read(&expected_bin)
        .map(|bytes| bytes.starts_with(DEV_PLACEHOLDER_HEADER.as_bytes()))
        .unwrap_or(false);

    if profile == "release" {
        if !expected_bin.is_file() || is_placeholder {
            panic!(
                "发布构建缺少真实的 PyInstaller Sidecar 二进制文件：{}。\n请先执行 `bash scripts/build-sidecar.sh` 生成当前平台后端二进制后再运行 release 构建。",
                expected_bin.display()
            );
        }
        return;
    }

    // NOTE: 开发期仅在目标文件缺失时写入占位脚本，运行时会被 lib.rs 跳过并回退至项目 .venv
    if !expected_bin.is_file() {
        fs::create_dir_all(&binaries_dir).expect("failed to create src-tauri/binaries directory");
        fs::write(
            &expected_bin,
            format!(
                "{DEV_PLACEHOLDER_HEADER}# 仅供开发期 cargo check 通过 Tauri externalBin 校验，打包发布前请运行 scripts/build-sidecar.sh\n"
            ),
        )
        .expect("failed to write dev placeholder sidecar binary");
    }
}
