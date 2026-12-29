use rand::{distributions::Alphanumeric, Rng};
use serde::Serialize;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Child, Command};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};
use std::time::Duration;
use tauri::{
    AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};
use tauri_plugin_updater::UpdaterExt;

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

    /// 供自动更新重启前显式调用，优雅释放 Python 边车进程与 8765 端口
    fn stop(&self) {
        self.shutdown();
    }
}

/// 应用更新检查结果（用于前端展示版本变更信息与缓存状态）
#[derive(Debug, Clone, Serialize)]
struct UpdateCheckResult {
    current_version: String,
    available: bool,
    version: Option<String>,
    notes: Option<String>,
    pub_date: Option<String>,
}

/// 自动更新下载与安装进度事件载荷
#[derive(Debug, Clone, Serialize)]
struct UpdateProgressEvent {
    stage: String,
    downloaded: u64,
    total: Option<u64>,
    percent: Option<f64>,
}

/// 缓存最近一次更新检查结果，供前端页面挂载后即时读取
#[derive(Default)]
struct UpdaterState {
    cached: Mutex<Option<UpdateCheckResult>>,
}

impl UpdaterState {
    /// 读取缓存的最近一次更新检查结果
    fn get(&self) -> Option<UpdateCheckResult> {
        self.cached.lock().ok().and_then(|guard| guard.clone())
    }

    /// 写入最新的更新检查结果
    fn set(&self, result: UpdateCheckResult) {
        if let Ok(mut guard) = self.cached.lock() {
            *guard = Some(result);
        }
    }
}

/// 将 updater 插件原始错误转换为面向年会现场用户的友好中文提示（保留原始简要原因）
fn format_updater_error(err: &impl std::fmt::Display) -> String {
    let raw = err.to_string();
    let lower = raw.to_ascii_lowercase();
    let is_network_error = lower.contains("dns")
        || lower.contains("connect")
        || lower.contains("network")
        || lower.contains("timed out")
        || lower.contains("timeout")
        || lower.contains("error sending request")
        || lower.contains("offline")
        || lower.contains("unreachable");

    if is_network_error {
        format!("无法连接更新服务器，当前可能处于纯离线局域网环境（原因：{raw}）")
    } else {
        format!("检查更新失败，请稍后重试（原因：{raw}）")
    }
}

/// 获取当前桌面端应用版本号
#[tauri::command]
fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

/// 获取启动静默检查或上次手动检查缓存的更新结果
#[tauri::command]
fn get_cached_update(state: State<'_, UpdaterState>) -> Option<UpdateCheckResult> {
    state.get()
}

/// 手动触发一次原生更新检查，并将结果写入缓存
#[tauri::command]
async fn check_app_update(
    app: AppHandle,
    state: State<'_, UpdaterState>,
) -> Result<UpdateCheckResult, String> {
    let current_version = app.package_info().version.to_string();
    let updater = app
        .updater()
        .map_err(|err| format!("初始化更新器失败（原因：{err}）"))?;

    let check_outcome = updater
        .check()
        .await
        .map_err(|err| format_updater_error(&err))?;

    let result = match check_outcome {
        Some(update) => UpdateCheckResult {
            current_version,
            available: true,
            version: Some(update.version.clone()),
            notes: update.body.clone(),
            pub_date: update.date.map(|d| d.to_string()),
        },
        None => UpdateCheckResult {
            current_version,
            available: false,
            version: None,
            notes: None,
            pub_date: None,
        },
    };

    state.set(result.clone());
    Ok(result)
}

/// 下载并安装新版本，安装完成后优雅释放 Python 边车并自动重启客户端
#[tauri::command]
async fn install_app_update(
    app: AppHandle,
    sidecar: State<'_, SidecarGuard>,
) -> Result<(), String> {
    let updater = app
        .updater()
        .map_err(|err| format!("初始化更新器失败（原因：{err}）"))?;

    let update = updater
        .check()
        .await
        .map_err(|err| format_updater_error(&err))?
        .ok_or_else(|| "当前已是最新版本，无需更新".to_string())?;

    let downloaded = Arc::new(AtomicU64::new(0));
    let total_size = Arc::new(AtomicU64::new(0));

    let chunk_downloaded = Arc::clone(&downloaded);
    let chunk_total = Arc::clone(&total_size);
    let progress_app = app.clone();

    let finish_downloaded = Arc::clone(&downloaded);
    let finish_total = Arc::clone(&total_size);
    let finished_app = app.clone();

    update
        .download_and_install(
            move |chunk_length, content_length| {
                let current = chunk_downloaded
                    .fetch_add(chunk_length as u64, Ordering::Relaxed)
                    .saturating_add(chunk_length as u64);
                if let Some(total) = content_length {
                    chunk_total.store(total, Ordering::Relaxed);
                }
                let percent = content_length.filter(|&total| total > 0).map(|total| {
                    ((current as f64 / total as f64) * 100.0).min(100.0)
                });
                let _ = progress_app.emit(
                    "app-update-progress",
                    UpdateProgressEvent {
                        stage: "downloading".to_string(),
                        downloaded: current,
                        total: content_length,
                        percent,
                    },
                );
            },
            move || {
                let current = finish_downloaded.load(Ordering::Relaxed);
                let stored_total = finish_total.load(Ordering::Relaxed);
                let resolved_total = if stored_total > 0 {
                    Some(stored_total)
                } else {
                    Some(current)
                };
                let _ = finished_app.emit(
                    "app-update-progress",
                    UpdateProgressEvent {
                        stage: "installing".to_string(),
                        downloaded: current,
                        total: resolved_total,
                        percent: Some(100.0),
                    },
                );
            },
        )
        .await
        .map_err(|err| format!("下载或安装更新失败（原因：{err}）"))?;

    // NOTE: 重启前必须先停止 Python 边车释放 8765 端口，避免新进程启动时端口冲突
    sidecar.stop();

    let final_downloaded = downloaded.load(Ordering::Relaxed);
    let final_total = total_size.load(Ordering::Relaxed);
    let _ = app.emit(
        "app-update-progress",
        UpdateProgressEvent {
            stage: "restarting".to_string(),
            downloaded: final_downloaded,
            total: Some(if final_total > 0 {
                final_total
            } else {
                final_downloaded
            }),
            percent: Some(100.0),
        },
    );

    app.restart();
}

/// 启动后延迟 4 秒在后台静默检查更新；离线或任何网络错误均完全忽略，避免干扰现场使用
fn spawn_silent_startup_update_check(app_handle: AppHandle) {
    tauri::async_runtime::spawn(async move {
        // 使用 spawn_blocking 执行延迟等待，避免阻塞异步运行时工作线程
        let _ = tauri::async_runtime::spawn_blocking(|| {
            std::thread::sleep(Duration::from_secs(4));
        })
        .await;

        let Ok(updater) = app_handle.updater() else {
            return;
        };

        let Ok(Some(update)) = updater.check().await else {
            return;
        };

        let result = UpdateCheckResult {
            current_version: app_handle.package_info().version.to_string(),
            available: true,
            version: Some(update.version.clone()),
            notes: update.body.clone(),
            pub_date: update.date.map(|d| d.to_string()),
        };

        app_handle.state::<UpdaterState>().set(result.clone());
        let _ = app_handle.emit("app-update-available", result);
    });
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

/// Windows 平台下按进程树强制终止边车（/T 同时回收 PyInstaller --onefile 派生的内层 Python/uvicorn 子进程），
/// 防止退出后残留孤儿进程继续占用 8765 端口导致下次启动密钥不匹配
#[cfg(not(unix))]
fn terminate_child_gracefully(child: &mut Child) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let pid = child.id();
    if pid > 0 {
        let mut kill_cmd = Command::new("taskkill");
        kill_cmd
            .args(["/F", "/T", "/PID", &pid.to_string()])
            .creation_flags(CREATE_NO_WINDOW);
        let _ = kill_cmd.status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

/// 启动新边车前清理历史异常残留的同名边车孤儿进程，避免 8765 端口被旧进程占住导致握手密钥不一致
fn cleanup_stale_sidecar_processes() {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let mut cmd = Command::new("taskkill");
        cmd.args(["/F", "/IM", "lan-raffle-backend.exe", "/T"])
            .creation_flags(CREATE_NO_WINDOW);
        let _ = cmd.status();
        std::thread::sleep(Duration::from_millis(200));
    }
    #[cfg(unix)]
    {
        let _ = Command::new("pkill")
            .args(["-f", "lan-raffle-backend"])
            .status();
        std::thread::sleep(Duration::from_millis(150));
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
/// NOTE: 必须声明为 async fn，避免 Windows WebView2 在同步 IPC 回调中调用 WebviewWindowBuilder::build() 引发主线程死锁白屏
#[tauri::command]
async fn open_stage_on_secondary_monitor(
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
        .title("星河抽奖 · 大屏舞台");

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
        cleanup_stale_sidecar_processes();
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
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(SidecarGuard {
            bootstrap_token: random_token,
            child_proc: Mutex::new(None),
        })
        .manage(UpdaterState::default())
        .setup(move |app| {
            // 在 setup 阶段通过 AppHandle 解析 app_data_dir 与 resource_dir 后启动边车
            let child = spawn_fastapi_backend(app.handle(), &setup_token);
            app.state::<SidecarGuard>().set_child(child);

            #[cfg(not(debug_assertions))]
            navigate_console_to_local_backend(app.handle().clone());

            // 启动后台低优先级静默更新检查（离线场景自动静默跳过）
            spawn_silent_startup_update_check(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_bootstrap_token,
            open_stage_on_secondary_monitor,
            get_app_version,
            get_cached_update,
            check_app_update,
            install_app_update
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            app_handle.state::<SidecarGuard>().shutdown();
        }
    });
}
