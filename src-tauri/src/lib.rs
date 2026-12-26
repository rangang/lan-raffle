use rand::{distributions::Alphanumeric, Rng};
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::{
    AppHandle, Manager, PhysicalPosition, RunEvent, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

/// 守护 Python FastAPI 边车子进程并保存本次启动随机生成的握手密钥
struct SidecarGuard {
    bootstrap_token: String,
    child_proc: Mutex<Option<Child>>,
}

/// 仅向本机 Tauri `console` 窗口返回一次性启动握手密钥以换取 HttpOnly Cookie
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

/// 自动枚举显示器并将大屏展示端无边框全屏投放到 HDMI/LED 扩展屏
#[tauri::command]
fn open_stage_on_secondary_monitor(app: AppHandle) -> Result<(), String> {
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
        let pos: PhysicalPosition<i32> = *target_monitor.position();
        builder = builder
            .position(pos.x as f64, pos.y as f64)
            .decorations(false)
            .fullscreen(true);
    } else {
        // 单屏环境下回退为带标题栏窗口，避免遮挡导播主控台
        builder = builder.inner_size(1280.0, 720.0).decorations(true);
    }

    builder.build().map_err(|e| e.to_string())?;
    Ok(())
}

/// 启动本地 FastAPI 边车服务并将高强度随机密钥通过环境变量注入子进程
fn spawn_fastapi_backend(token: &str) -> Option<Child> {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let project_root = manifest_dir.parent()?.to_path_buf();
    let venv_python = if cfg!(target_os = "windows") {
        project_root.join(".venv").join("Scripts").join("python.exe")
    } else {
        project_root.join(".venv").join("bin").join("python")
    };
    let python_bin = if venv_python.exists() {
        venv_python
    } else {
        PathBuf::from("python3")
    };

    Command::new(python_bin)
        .current_dir(project_root.join("backend"))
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
        ])
        .spawn()
        .ok()
}

/// 生产模式下短时探测本地 8765 端口就绪后，将 console 窗口导航至本地 HTTP 同源地址
#[cfg(not(debug_assertions))]
fn navigate_console_to_local_backend(app_handle: AppHandle) {
    use std::net::{SocketAddr, TcpStream};
    use std::time::Duration;

    std::thread::spawn(move || {
        let addr: SocketAddr = ([127, 0, 0, 1], 8765).into();
        for _ in 0..30 {
            if TcpStream::connect_timeout(&addr, Duration::from_millis(100)).is_ok() {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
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
            let guard = app_handle.state::<SidecarGuard>();
            if let Ok(mut proc_opt) = guard.child_proc.lock() {
                if let Some(mut child) = proc_opt.take() {
                    // 优雅结束并回收子进程退出状态，防止产生僵尸进程
                    let _ = child.kill();
                    let _ = child.wait();
                }
            };
        }
    });
}
