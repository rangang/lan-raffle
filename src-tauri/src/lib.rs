use rand::{distributions::Alphanumeric, Rng};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::{
    AppHandle, Manager, RunEvent, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

/// 与 build.rs 约定的开发期占位边车文件头；命中时忽略该文件并回退至项目 .venv 启动
const DEV_PLACEHOLDER_PREFIX: &[u8] = b"# DEV_PLACEHOLDER_SIDECAR";

/// 边车子进程运行态快照（供就绪探活循环检测提前崩溃）
#[cfg(not(debug_assertions))]
enum SidecarChildStatus {
    Running,
    Exited(String),
    NotSpawned,
}

/// 守护 Python FastAPI 边车子进程并保存本次启动随机生成的握手密钥
struct SidecarGuard {
    bootstrap_token: String,
    child_proc: Mutex<Option<Child>>,
}

impl SidecarGuard {
    /// 写入已启动的边车子进程句柄
    fn set_child(&self, child: Option<Child>) {
        if let Ok(mut proc_opt) = self.child_proc.lock() {
            *proc_opt = child;
        }
    }

    /// 非阻塞检查边车子进程是否仍在运行，避免进程已崩溃时继续空等端口
    #[cfg(not(debug_assertions))]
    fn check_child_status(&self) -> SidecarChildStatus {
        let Ok(mut proc_opt) = self.child_proc.lock() else {
            return SidecarChildStatus::Exited("sidecar mutex poisoned".to_string());
        };
        let Some(child) = proc_opt.as_mut() else {
            return SidecarChildStatus::NotSpawned;
        };

        match child.try_wait() {
            Ok(Some(status)) => {
                // 子进程已退出，立即清空句柄避免后续重复操作
                *proc_opt = None;
                SidecarChildStatus::Exited(format!("{status}"))
            }
            Ok(None) => SidecarChildStatus::Running,
            Err(err) => SidecarChildStatus::Exited(format!("try_wait error: {err}")),
        }
    }

    /// 幂等优雅终止并回收边车子进程，避免残留僵尸进程占用 8765 端口
    fn shutdown(&self) {
        if let Ok(mut proc_opt) = self.child_proc.lock() {
            if let Some(mut child) = proc_opt.take() {
                terminate_child_gracefully(&mut child);
            }
        }
    }
}

impl Drop for SidecarGuard {
    fn drop(&mut self) {
        self.shutdown();
    }
}

/// Unix 平台下先向独立子进程组发送 SIGTERM 等待优雅退出，超时后再 SIGKILL 强制回收
/// NOTE: PyInstaller --onefile 模式会由 bootloader 派生实际 Python/uvicorn 子进程；
/// 若直接 SIGKILL bootloader 会导致 uvicorn 成为占住 8765 端口的孤儿进程并残留 _MEIPASS 临时目录
#[cfg(unix)]
fn terminate_child_gracefully(child: &mut Child) {
    use std::time::Duration;

    const SIGTERM: i32 = 15;
    const SIGKILL: i32 = 9;

    extern "C" {
        fn kill(pid: i32, sig: i32) -> i32;
    }

    // 先快速检查是否已经退出
    if let Ok(Some(_)) = child.try_wait() {
        return;
    }

    let pid = child.id() as i32;
    if pid > 0 {
        // 优先向整个进程组（-pid）发送 SIGTERM，覆盖 bootloader 与 uvicorn 子进程
        let pg_res = unsafe { kill(-pid, SIGTERM) };
        if pg_res != 0 {
            let _ = unsafe { kill(pid, SIGTERM) };
        }

        // 最长等待 3 秒让 FastAPI lifespan 释放 SQLite WAL 连接与监听端口
        for _ in 0..60 {
            match child.try_wait() {
                Ok(Some(_)) => return,
                Ok(None) => std::thread::sleep(Duration::from_millis(50)),
                Err(_) => break,
            }
        }

        // 超时仍未退出时，强制终止整个子进程组
        let _ = unsafe { kill(-pid, SIGKILL) };
    }

    let _ = child.kill();
    let _ = child.wait();
}

/// Windows 平台下直接终止并等待回收边车子进程
#[cfg(not(unix))]
fn terminate_child_gracefully(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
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

/// 判断候选边车文件是否为真实的二进制可执行文件（排除开发期自动生成的占位文件）
fn is_real_sidecar_binary(path: &Path) -> bool {
    if !path.is_file() {
        return false;
    }
    let Ok(mut file) = fs::File::open(path) else {
        return false;
    };
    let mut header = [0u8; 32];
    let Ok(bytes_read) = file.read(&mut header) else {
        return false;
    };
    if bytes_read == 0 {
        return false;
    }
    !header[..bytes_read].starts_with(DEV_PLACEHOLDER_PREFIX)
}

/// 优先定位已通过 PyInstaller 打包好的独立单文件边车二进制（生产模式）
fn resolve_bundled_sidecar_binary(manifest_dir: &Path) -> Option<PathBuf> {
    let sidecar_name = if cfg!(target_os = "windows") {
        "lan-raffle-backend.exe"
    } else {
        "lan-raffle-backend"
    };

    // 1. 优先检查当前桌面端可执行文件同目录（Tauri externalBin 打包后会去除 target triple 后缀）
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let sibling_bin = exe_dir.join(sidecar_name);
            if is_real_sidecar_binary(&sibling_bin) {
                return Some(sibling_bin);
            }
        }
    }

    // 2. 其次检查仓库内 src-tauri/binaries/ 目录（本地预打包调试场景）
    let binaries_bin = manifest_dir.join("binaries").join(sidecar_name);
    if is_real_sidecar_binary(&binaries_bin) {
        return Some(binaries_bin);
    }

    None
}

/// 解析并确保应用持久化数据目录存在，供后端存放 SQLite 数据库、快照与上传媒体
/// NOTE: 必须使用系统应用数据目录，避免 PyInstaller --onefile 写入退出即删的 _MEIPASS 临时目录或只读 App Bundle
fn resolve_persistent_data_dir(app: &AppHandle) -> Option<PathBuf> {
    match app.path().app_data_dir() {
        Ok(data_dir) => {
            if let Err(err) = fs::create_dir_all(&data_dir) {
                eprintln!(
                    "[sidecar] failed to create persistent app_data_dir ({}): {}",
                    data_dir.display(),
                    err
                );
                return None;
            }
            Some(data_dir)
        }
        Err(err) => {
            eprintln!("[sidecar] failed to resolve app_data_dir: {}", err);
            None
        }
    }
}

/// 判断目录是否为有效的前端静态构建产物目录
fn is_valid_frontend_dist(path: &Path) -> bool {
    path.is_dir() && path.join("index.html").is_file()
}

/// 解析离线前端构建产物目录，供 FastAPI 单端口托管 H5 静态资源
fn resolve_frontend_dist_dir(app: &AppHandle, project_root: Option<&Path>) -> Option<PathBuf> {
    // 1. 优先使用 Tauri v2 resource_dir 定位打包后的静态前端目录（对应 tauri.conf.json bundle.resources）
    if let Ok(resource_dir) = app.path().resource_dir() {
        let bundled_dist = resource_dir.join("frontend_dist");
        if is_valid_frontend_dist(&bundled_dist) {
            return Some(bundled_dist);
        }
        // 兼容数组式相对路径资源映射产生的 _up_/frontend/dist 目录结构
        let legacy_up_dist = resource_dir.join("_up_").join("frontend").join("dist");
        if is_valid_frontend_dist(&legacy_up_dist) {
            return Some(legacy_up_dist);
        }
    }

    // 2. 兜底检查可执行文件同目录与 macOS .app/Contents/Resources/frontend_dist
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let sibling_dist = exe_dir.join("frontend_dist");
            if is_valid_frontend_dist(&sibling_dist) {
                return Some(sibling_dist);
            }
            if let Some(contents_dir) = exe_dir.parent() {
                let resources_dist = contents_dir.join("Resources").join("frontend_dist");
                if is_valid_frontend_dist(&resources_dist) {
                    return Some(resources_dist);
                }
            }
        }
    }

    // 3. 仅在开发期回退到仓库源码路径（CARGO_MANIFEST_DIR/../frontend/dist），防止分发包引用构建机路径导致 404
    if cfg!(debug_assertions) {
        if let Some(root) = project_root {
            let dev_dist = root.join("frontend").join("dist");
            if is_valid_frontend_dist(&dev_dist) {
                return Some(dev_dist);
            }
        }
    }

    eprintln!(
        "[sidecar] warning: frontend dist directory not found in resource_dir; root '/' may return 404"
    );
    None
}

/// 在 Windows 桌面端为子进程注入 CREATE_NO_WINDOW，防止弹出黑色控制台窗口；
/// 在 Unix 平台下将子进程置于独立进程组，确保退出时可整体优雅关闭 bootloader 与 uvicorn 子进程
#[cfg(target_os = "windows")]
fn configure_sidecar_process(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    // CREATE_NO_WINDOW (0x08000000)
    cmd.creation_flags(0x08000000);
}

#[cfg(unix)]
fn configure_sidecar_process(cmd: &mut Command) {
    use std::os::unix::process::CommandExt;
    // 将边车置于独立进程组（PGID == child PID），退出时可向整个进程组发送 SIGTERM/SIGKILL
    cmd.process_group(0);
}

/// 启动本地 FastAPI 边车服务（生产打包二进制优先 + 研发源码 .venv 回退双模式）
fn spawn_fastapi_backend(app: &AppHandle, token: &str) -> Option<Child> {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let project_root = manifest_dir.parent().map(Path::to_path_buf);
    let data_dir = resolve_persistent_data_dir(app);
    let frontend_dist = resolve_frontend_dist_dir(app, project_root.as_deref());

    // 模式 1（生产优先）：直接启动已打包的 PyInstaller 单文件边车二进制
    if let Some(sidecar_bin) = resolve_bundled_sidecar_binary(&manifest_dir) {
        let mut cmd = Command::new(&sidecar_bin);
        cmd.env("HOST_ADMIN_TOKEN", token)
            .env("LAN_RAFFLE_PORT", "8765");
        if let Some(dir) = &data_dir {
            cmd.env("LAN_RAFFLE_DATA_DIR", dir);
        }
        if let Some(dist_dir) = &frontend_dist {
            cmd.env("LAN_RAFFLE_FRONTEND_DIST", dist_dir);
        }
        configure_sidecar_process(&mut cmd);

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
    if let Some(dir) = &data_dir {
        cmd.env("LAN_RAFFLE_DATA_DIR", dir);
    }
    if let Some(dist_dir) = &frontend_dist {
        cmd.env("LAN_RAFFLE_FRONTEND_DIST", dist_dir);
    }
    configure_sidecar_process(&mut cmd);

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

/// 向本地 8765 端口发送原始 HTTP GET 探测请求，验证状态码为 200 且响应类型为 JSON，
/// 避免仅靠 TCP 建连误判而连到占用端口的其他进程或僵尸服务
#[cfg(not(debug_assertions))]
fn probe_http_json_200(addr: std::net::SocketAddr, path: &str) -> bool {
    use std::io::Write;
    use std::net::TcpStream;
    use std::time::Duration;

    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(200)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(300)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(200)));

    let request = format!(
        "GET {path} HTTP/1.1\r\nHost: 127.0.0.1:8765\r\nConnection: close\r\nAccept: application/json\r\n\r\n"
    );
    if stream.write_all(request.as_bytes()).is_err() {
        return false;
    }

    let mut response_buf = [0u8; 512];
    let Ok(bytes_read) = stream.read(&mut response_buf) else {
        return false;
    };
    if bytes_read == 0 {
        return false;
    }

    let head = String::from_utf8_lossy(&response_buf[..bytes_read]);
    let mut lines = head.lines();
    let Some(status_line) = lines.next() else {
        return false;
    };
    let is_http_200 =
        status_line.starts_with("HTTP/1.1 200") || status_line.starts_with("HTTP/1.0 200");
    if !is_http_200 {
        return false;
    }

    // 校验 Content-Type 为 JSON，排除端口被其他返回 200 HTML 的服务占用
    head.to_ascii_lowercase().contains("application/json")
}

/// 生产模式下最长等待 10 秒探测本地 8765 后端健康接口就绪后，将 console 窗口导航至本地 HTTP 同源地址
#[cfg(not(debug_assertions))]
fn navigate_console_to_local_backend(app_handle: AppHandle) {
    use std::net::SocketAddr;
    use std::time::Duration;

    std::thread::spawn(move || {
        let addr: SocketAddr = ([127, 0, 0, 1], 8765).into();
        let mut ready = false;

        for _ in 0..100 {
            // 每次探活前先检查边车子进程是否已提前退出，若崩溃则立即中止等待
            match app_handle.state::<SidecarGuard>().check_child_status() {
                SidecarChildStatus::Running => {}
                SidecarChildStatus::Exited(reason) => {
                    eprintln!(
                        "[sidecar] backend process exited prematurely ({}); aborting readiness probe",
                        reason
                    );
                    return;
                }
                SidecarChildStatus::NotSpawned => {
                    eprintln!("[sidecar] backend process was not spawned; aborting readiness probe");
                    return;
                }
            }

            // 优先探测 /api/v1/health，同时兼容当前无鉴权只读初始化接口 /api/v1/stage/init
            if probe_http_json_200(addr, "/api/v1/health")
                || probe_http_json_200(addr, "/api/v1/stage/init")
            {
                ready = true;
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }

        if !ready {
            eprintln!(
                "[sidecar] local backend 127.0.0.1:8765 health check failed after 10s; skipping console navigation"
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
    let setup_token = random_token.clone();

    let app = tauri::Builder::default()
        .manage(SidecarGuard {
            bootstrap_token: random_token,
            child_proc: Mutex::new(None),
        })
        .setup(move |app| {
            // 在 setup 阶段通过 AppHandle 解析 app_data_dir 与 resource_dir 后启动边车
            let child = spawn_fastapi_backend(app.handle(), &setup_token);
            app.state::<SidecarGuard>().set_child(child);

            #[cfg(not(debug_assertions))]
            navigate_console_to_local_backend(app.handle().clone());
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
