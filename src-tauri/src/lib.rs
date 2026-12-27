use rand::{distributions::Alphanumeric, Rng};
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::{
    AppHandle, Manager, RunEvent, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

/// 守护 Python FastAPI 边车子进程并保存本次启动随机生成的握手密钥
struct SidecarGuard {
    bootstrap_token: String,
    child_proc: Mutex<Option<Child>>,
}

impl SidecarGuard {
    /// 幂等终止并回收边车子进程，避免残留僵尸进程
    fn shutdown(&self) {
        if let Ok(mut proc_opt) = self.child_proc.lock() {
            if let Some(mut child) = proc_opt.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

impl Drop for SidecarGuard {
    fn drop(&mut self) {
        self.shutdown();
    }
}

/// 仅向本机 Tauri `console` 窗口返回当前进程生命周期内的本机握手密钥，用于换取 HttpOnly Cookie
#[tauri::command]
fn get_bootstrap_token(
    window: WebviewWindow,
    state: State<'_, SidecarGuard>,
) -> Result<String, String> {
    if window.label() != "console" {
        return Err("forbidden: only console window can request bootstrap token".to_string());
    }
    Ok(state.bootstrap_token.clone())
}

/// 仅允许主控窗口调用：自动枚举显示器并将大屏展示端无边框全屏投放到 HDMI/LED 扩展屏
#[tauri::command]
fn open_stage_on_secondary_monitor(
    window: WebviewWindow,
    app: AppHandle,
) -> Result<(), String> {
    if window.label() != "console" {
        return Err("forbidden: only console window can open stage window".to_string());
    }

    if let Some(existing) = app.get_webview_window("stage") {
        let _ = existing.set_focus();
        return Ok(());
    }

    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    let secondary = monitors.get(1).cloned();

    // NOTE: 开发期走 Vite 代理（5173），生产打包期直接走本地 FastAPI（8765），保证 HttpOnly Cookie 100% 同源
    let stage_url = if cfg!(debug_assertions) {
        "http://127.0.0.1:5173/#/stage"
    } else {
        "http://127.0.0.1:8765/#/stage"
    };

    let parsed_url: tauri::Url = stage_url.parse().map_err(|e| format!("{e}"))?;
    let mut builder = WebviewWindowBuilder::new(&app, "stage", WebviewUrl::External(parsed_url))
        .title("局域网互动抽奖 · 大屏舞台");

    if let Some(target_monitor) = secondary {
        // 将物理坐标按显示器缩放因子换算为逻辑坐标，避免 macOS Retina 与混合 DPI 双屏坐标偏移
        let logical_pos = target_monitor
            .position()
            .to_logical::<f64>(target_monitor.scale_factor());
        builder = builder
            .position(logical_pos.x, logical_pos.y)
            .decorations(false)
            .fullscreen(true);
    } else {
        // 单屏环境下回退为带标题栏窗口，避免遮挡导播主控台
        builder = builder.inner_size(1280.0, 720.0).decorations(true);
    }

    builder.build().map_err(|e| e.to_string())?;
    Ok(())
}

/// 优先定位已通过 PyInstaller 打包好的独立单文件边车二进制（生产模式）
fn resolve_bundled_sidecar_binary(manifest_dir: &Path) -> Option<PathBuf> {
    let sidecar_name = if cfg!(target_os = "windows") {
        "lan-raffle-backend.exe"
    } else {
        "lan-raffle-backend"
    };

    // 1. 优先检查当前桌面端可执行文件同目录（安装/分发包场景）
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let sibling_bin = exe_dir.join(sidecar_name);
            if sibling_bin.is_file() {
                return Some(sibling_bin);
            }
        }
    }

    // 2. 其次检查仓库内 src-tauri/binaries/ 目录（本地预打包调试场景）
    let binaries_bin = manifest_dir.join("binaries").join(sidecar_name);
    if binaries_bin.is_file() {
        return Some(binaries_bin);
    }

    None
}

/// 解析离线前端构建产物目录，供 FastAPI 单端口托管 H5 静态资源
fn resolve_frontend_dist_dir(project_root: Option<&Path>) -> Option<PathBuf> {
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let sibling_dist = exe_dir.join("frontend_dist");
            if sibling_dist.is_dir() {
                return Some(sibling_dist);
            }
            // macOS .app bundle 内通常位于 Contents/Resources/frontend_dist
            if let Some(contents_dir) = exe_dir.parent() {
                let resources_dist = contents_dir.join("Resources").join("frontend_dist");
                if resources_dist.is_dir() {
                    return Some(resources_dist);
                }
            }
        }
    }

    project_root.map(|root| root.join("frontend").join("dist"))
}

/// 在 Windows 桌面端为子进程注入 CREATE_NO_WINDOW，防止弹出黑色控制台窗口
#[cfg(target_os = "windows")]
fn apply_no_window_flag(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    // CREATE_NO_WINDOW (0x08000000)
    cmd.creation_flags(0x08000000);
}

#[cfg(not(target_os = "windows"))]
fn apply_no_window_flag(_cmd: &mut Command) {}

/// 启动本地 FastAPI 边车服务（生产打包二进制优先 + 研发源码 .venv 回退双模式）
fn spawn_fastapi_backend(token: &str) -> Option<Child> {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let project_root = manifest_dir.parent().map(Path::to_path_buf);
    let frontend_dist = resolve_frontend_dist_dir(project_root.as_deref());

    // 模式 1（生产优先）：直接启动已打包的 PyInstaller 单文件边车二进制
    if let Some(sidecar_bin) = resolve_bundled_sidecar_binary(&manifest_dir) {
        let mut cmd = Command::new(&sidecar_bin);
        cmd.env("HOST_ADMIN_TOKEN", token)
            .env("LAN_RAFFLE_PORT", "8765");
        if let Some(dist_dir) = &frontend_dist {
            cmd.env("LAN_RAFFLE_FRONTEND_DIST", dist_dir);
        }
        apply_no_window_flag(&mut cmd);

        return match cmd.spawn() {
            Ok(child) => Some(child),
            Err(err) => {
                eprintln!(
                    "[sidecar] failed to spawn bundled sidecar binary ({}): {}",
                    sidecar_bin.display(),
                    err
                );
                None
            }
        };
    }

    // 模式 2（研发回退）：使用项目 .venv Python 启动 uvicorn 源码服务
    let project_root = project_root?;
    let venv_python = if cfg!(target_os = "windows") {
        project_root.join(".venv").join("Scripts").join("python.exe")
    } else {
        project_root.join(".venv").join("bin").join("python")
    };
    let python_bin = if venv_python.exists() {
        venv_python
    } else if cfg!(target_os = "windows") {
        PathBuf::from("python")
    } else {
        PathBuf::from("python3")
    };

    let mut cmd = Command::new(&python_bin);
    cmd.current_dir(project_root.join("backend"))
        .env("HOST_ADMIN_TOKEN", token)
        .env("LAN_RAFFLE_PORT", "8765")
        .args([
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "0.0.0.0",
            "--port",
            "8765",
        ]);
    if let Some(dist_dir) = &frontend_dist {
        cmd.env("LAN_RAFFLE_FRONTEND_DIST", dist_dir);
    }
    apply_no_window_flag(&mut cmd);

    match cmd.spawn() {
        Ok(child) => Some(child),
        Err(err) => {
            eprintln!(
                "[sidecar] failed to spawn FastAPI backend ({}): {}",
                python_bin.display(),
                err
            );
            None
        }
    }
}

/// 生产模式下最长等待 10 秒探测本地 8765 端口就绪后，将 console 窗口导航至本地 HTTP 同源地址
#[cfg(not(debug_assertions))]
fn navigate_console_to_local_backend(app_handle: AppHandle) {
    use std::net::{SocketAddr, TcpStream};
    use std::time::Duration;

    std::thread::spawn(move || {
        let addr: SocketAddr = ([127, 0, 0, 1], 8765).into();
        let mut ready = false;
        for _ in 0..100 {
            if TcpStream::connect_timeout(&addr, Duration::from_millis(100)).is_ok() {
                ready = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }

        if !ready {
            eprintln!(
                "[sidecar] local backend 127.0.0.1:8765 not ready after 10s; skipping console navigation"
            );
            return;
        }

        if let Some(console_window) = app_handle.get_webview_window("console") {
            if let Ok(target_url) = "http://127.0.0.1:8765/#/console".parse() {
                let _ = console_window.navigate(target_url);
            }
        }
    });
}

pub fn run() {
    // 每次应用启动在内存中生成 40 位高强度随机密钥，不落盘
    let random_token: String = rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .take(40)
        .map(char::from)
        .collect();

    let child = spawn_fastapi_backend(&random_token);

    let app = tauri::Builder::default()
        .manage(SidecarGuard {
            bootstrap_token: random_token,
            child_proc: Mutex::new(child),
        })
        .setup(|app| {
            #[cfg(not(debug_assertions))]
            navigate_console_to_local_backend(app.handle().clone());
            let _ = app;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_bootstrap_token,
            open_stage_on_secondary_monitor
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            app_handle.state::<SidecarGuard>().shutdown();
        }
    });
}
