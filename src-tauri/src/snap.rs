use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{Manager, PhysicalPosition, WebviewWindow};
use tauri_plugin_window_state::{AppHandleExt, StateFlags, WindowExt};

/// How close (logical px) to an edge the widget has to be dropped to snap.
const THRESHOLD: f64 = 48.0;
/// Gap (logical px) between the snapped widget and the screen edge.
const MARGIN: f64 = 12.0;
/// The OS sends a stream of move events while dragging; snap once they stop.
const SETTLE: Duration = Duration::from_millis(400);
/// A move counts as the user's only if it starts this soon after they grabbed the header.
const GRAB_WINDOW: Duration = Duration::from_secs(2);

#[derive(Default)]
pub struct SnapState {
    generation: AtomicU64,
    pub locked: AtomicBool,
    /// When the user last pressed on the header to drag.
    grabbed_at: Mutex<Option<Instant>>,
    /// True from the first move of a user drag until it has settled.
    user_moving: AtomicBool,
    /// Where the user put the widget; moves Windows makes on its own are undone back to it.
    home: Mutex<Option<PhysicalPosition<i32>>>,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

/// Returns where the window should go: pulled to any edge it is near or past, otherwise unchanged.
pub fn snapped(window: Rect, area: Rect, threshold: i32, margin: i32) -> (i32, i32) {
    let axis = |pos: i32, len: i32, start: i32, area_len: i32| {
        let end = start + area_len;
        if pos - start < threshold {
            start + margin
        } else if end - (pos + len) < threshold {
            end - len - margin
        } else {
            pos
        }
    };
    (axis(window.x, window.w, area.x, area.w), axis(window.y, window.h, area.y, area.h))
}

pub fn overlaps(a: Rect, b: Rect) -> bool {
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

fn snap_now(window: &WebviewWindow) -> tauri::Result<()> {
    let Some(monitor) = window.current_monitor()? else {
        return move_to_primary(window);
    };
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let pos = window.outer_position()?;
    let size = window.outer_size()?;

    let (x, y) = snapped(
        Rect { x: pos.x, y: pos.y, w: size.width as i32, h: size.height as i32 },
        Rect { x: area.position.x, y: area.position.y, w: area.size.width as i32, h: area.size.height as i32 },
        (THRESHOLD * scale) as i32,
        (MARGIN * scale) as i32,
    );
    // Setting the position fires another Moved event; skipping no-ops ends that loop.
    if (x, y) != (pos.x, pos.y) {
        window.set_position(PhysicalPosition::new(x, y))?;
    }
    Ok(())
}

/// Used when the saved position is on a monitor that is no longer connected.
fn move_to_primary(window: &WebviewWindow) -> tauri::Result<()> {
    let Some(monitor) = window.primary_monitor()? else {
        return Ok(());
    };
    let area = monitor.work_area();
    let margin = (MARGIN * monitor.scale_factor()) as i32;
    let size = window.outer_size()?;
    let x = area.position.x + area.size.width as i32 - size.width as i32 - margin;
    window.set_position(PhysicalPosition::new(x, area.position.y + margin))
}

/// Starts an OS drag of the window and marks the moves that follow as the user's.
pub fn begin_user_drag(window: &WebviewWindow) -> tauri::Result<()> {
    let state = window.state::<SnapState>();
    if state.locked.load(Ordering::Relaxed) {
        return Ok(());
    }
    *state.grabbed_at.lock().unwrap() = Some(Instant::now());
    window.start_dragging()
}

/// Called on every Moved event. A user drag is snapped and saved once it settles; any other
/// move (a monitor going to sleep, shutdown, DPI change) is undone so the widget stays put.
pub fn on_moved(window: &WebviewWindow) {
    let state = window.state::<SnapState>();
    let grabbed_recently = state.grabbed_at.lock().unwrap().is_some_and(|t| t.elapsed() < GRAB_WINDOW);
    if grabbed_recently && !state.locked.load(Ordering::Relaxed) {
        state.user_moving.store(true, Ordering::Relaxed);
    }
    let generation = state.generation.fetch_add(1, Ordering::Relaxed) + 1;
    let window = window.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(SETTLE).await;
        if window.state::<SnapState>().generation.load(Ordering::Relaxed) != generation {
            return;
        }
        // On the main thread: saving locks the plugin's cache and queries the window, and from
        // a background thread that deadlocks with the plugin's own window event handler.
        let app = window.app_handle().clone();
        let _ = app.run_on_main_thread(move || {
            let state = window.state::<SnapState>();
            let result = if state.user_moving.swap(false, Ordering::Relaxed) {
                *state.grabbed_at.lock().unwrap() = None;
                finish_user_drag(&window)
            } else {
                return_home(&window)
            };
            if let Err(e) = result {
                eprintln!("snap: {e}");
            }
        });
    });
}

fn finish_user_drag(window: &WebviewWindow) -> tauri::Result<()> {
    snap_now(window)?;
    remember_home(window)?;
    // Written right away: the plugin only writes on a clean exit, which a Windows shutdown skips.
    if let Err(e) = window.app_handle().save_window_state(StateFlags::POSITION | StateFlags::SIZE) {
        eprintln!("save window state: {e}");
    }
    Ok(())
}

fn remember_home(window: &WebviewWindow) -> tauri::Result<()> {
    *window.state::<SnapState>().home.lock().unwrap() = Some(window.outer_position()?);
    Ok(())
}

/// Moves the window back to where the user put it, if that spot is on a connected monitor.
fn return_home(window: &WebviewWindow) -> tauri::Result<()> {
    let Some(home) = *window.state::<SnapState>().home.lock().unwrap() else {
        return Ok(());
    };
    // A minimized window sits at -32000,-32000; that is not a move to undo.
    if window.is_minimized()? || window.outer_position()? == home {
        return Ok(());
    }
    let size = window.outer_size()?;
    let at_home = Rect { x: home.x, y: home.y, w: size.width as i32, h: size.height as i32 };
    let on_screen = window.available_monitors()?.iter().any(|m| {
        let (pos, size) = (m.position(), m.size());
        overlaps(at_home, Rect { x: pos.x, y: pos.y, w: size.width as i32, h: size.height as i32 })
    });
    if on_screen {
        window.set_position(home)?;
    }
    Ok(())
}

/// Puts the window where the user last left it, and on screen if that monitor is gone.
pub fn restore(window: &WebviewWindow) {
    // The plugin is set up not to restore or save on its own, so Windows' moves never stick.
    if let Err(e) = window.restore_state(StateFlags::POSITION | StateFlags::SIZE) {
        eprintln!("restore window state: {e}");
    }
    if let Err(e) = snap_now(window).and_then(|_| remember_home(window)) {
        eprintln!("snap: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const AREA: Rect = Rect { x: 0, y: 0, w: 1920, h: 1040 };
    const T: i32 = 48;
    const M: i32 = 12;

    fn window_at(x: i32, y: i32) -> Rect {
        Rect { x, y, w: 380, h: 640 }
    }

    #[test]
    fn snapped_near_top_right_snaps_to_corner() {
        assert_eq!(snapped(window_at(1520, 20), AREA, T, M), (1920 - 380 - M, M));
    }

    #[test]
    fn snapped_in_middle_stays_put() {
        assert_eq!(snapped(window_at(700, 200), AREA, T, M), (700, 200));
    }

    #[test]
    fn snapped_partly_off_screen_is_pulled_back() {
        // Off the left edge and hanging below the bottom edge.
        assert_eq!(snapped(window_at(-100, 500), AREA, T, M), (M, 1040 - 640 - M));
    }

    #[test]
    fn overlaps_only_when_rects_share_area() {
        let left_monitor = Rect { x: -1920, y: 6, w: 1920, h: 1080 };
        assert!(overlaps(window_at(-332, 18), left_monitor));
        assert!(!overlaps(window_at(100, 18), left_monitor));
        // Touching edges is not overlapping.
        assert!(!overlaps(window_at(0, 18), left_monitor));
    }

    #[test]
    fn snapped_on_second_monitor_uses_that_monitors_area() {
        let right_monitor = Rect { x: 1920, y: 0, w: 2560, h: 1400 };
        assert_eq!(snapped(window_at(1930, 740), right_monitor, T, M), (1920 + M, 1400 - 640 - M));
    }
}
