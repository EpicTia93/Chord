//! Only probe while the panel is open. Never block keyboard handling on Chrome,
//! and never send a browsing URL to the webview or logs.
use crate::app::AppHandleExt;
use crate::process::bounded_output;
use crate::state::{ChordPanelObservable, Observable};
use anyhow::Result;
use std::sync::Arc;
use std::time::Duration;
use tauri::AppHandle;
use tokio::{process::Command, sync::watch, time::sleep};

pub(crate) const CHROME: &str = "com.google.Chrome";
pub(crate) const SCOPE: &str = "com.google.Chrome.youtube";
const SCRIPT: &str = include_str!("youtube.applescript");

pub(crate) fn bindings() -> String {
    use std::fmt::Write;
    let mut file = String::from(
        "name = 'YouTube in Chrome'\n[chords]\n'?sps' = { name = 'Set playback speed' }\n",
    );
    for rate in ["1", "1.25", "1.5", "1.75", "2"] {
        let suffix = rate.replace('.', "");
        let command = format!("/usr/bin/osascript - {rate} <<'APPLESCRIPT'\n{SCRIPT}APPLESCRIPT");
        writeln!(
            file,
            "'?sps{suffix}' = {{ name = 'Set playback speed to {rate}×' }}"
        )
        .unwrap();
        writeln!(
            file,
            "sps{suffix} = {{ name = 'Set playback speed to {rate}×', shell = {command:?} }}"
        )
        .unwrap();
    }
    file
}

async fn active() -> bool {
    let mut command = Command::new("/usr/bin/osascript");
    command.args(["-e", SCRIPT]);
    bounded_output(&mut command, 128, Duration::from_secs(3))
        .await
        .is_ok_and(|output| {
            output.status.success() && output.stdout.to_lossy_text().trim() == "true"
        })
}

pub(crate) fn init(handle: AppHandle, panel: &ChordPanelObservable) -> Result<()> {
    let (sender, mut visible) = watch::channel(panel.get_state()?.is_visible);
    panel.subscribe(Arc::new(move |previous, current| {
        if previous.is_visible != current.is_visible {
            sender.send_replace(current.is_visible);
        }
    }))?;
    tauri::async_runtime::spawn(async move {
        let frontmost = handle.app_state().frontmost();
        loop {
            let open = *visible.borrow_and_update();
            if open {
                tokio::select! {
                    _ = visible.changed() => continue,
                    active = async {
                        frontmost.frontmost().ok().flatten().as_deref() == Some(CHROME) && active().await
                    } => {
                        if let Err(error) = frontmost.set_youtube_active(active) {
                            log::warn!("Failed to update YouTube context: {error}");
                        }
                    }
                }
                tokio::select! {
                    _ = visible.changed() => (),
                    _ = sleep(Duration::from_millis(300)) => (),
                }
            } else {
                let _ = frontmost.set_youtube_active(false);
                if visible.changed().await.is_err() {
                    break;
                }
            }
        }
    });
    Ok(())
}
