use rand::{distributions::Alphanumeric, Rng};
use std::path::PathBuf;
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

/// 启动本地 FastAPI 边车服务并将高强度随机密钥通过环境变量注入子进程
fn spawn_fastapi_backend(token: &str) -> Option<Child> {
    // NOTE: Phase 3 正式打包发布时将切换至 Tauri bundled sidecar 二进制，替代当前 MVP 期的本地 Python 启动方式
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let project_root = manifest_dir.parent()?.to_path_buf();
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

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        // CREATE_NO_WINDOW (0x08000000): 防止 Windows 桌面端启动 Python 边车时弹出黑色控制台窗口
        cmd.creation_flags(0x08000000);
    }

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
