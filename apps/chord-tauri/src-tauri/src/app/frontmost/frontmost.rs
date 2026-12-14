use crate::app::AppHandleExt;
use crate::app::state::AppSingleton;
use crate::state::{FrontmostObservable, FrontmostState, Observable};
use anyhow::Result;
use frontmost::{Detector, start_nsrunloop};
use nject::injectable;
use objc2_app_kit::NSWorkspace;
use observable_property::ObservableProperty;
use std::sync::Arc;
use std::thread;
use tauri::AppHandle;

#[derive(Debug)]
pub(super) struct FrontmostTracker {
    pub(super) handle: AppHandle,
}

#[cfg(target_os = "macos")]
impl frontmost::app::FrontmostApp for FrontmostTracker {
    /// Runs on the AppKit main thread from an NSWorkspace notification callback, so it must
    /// never panic: unwinding out of an Objective-C callback is undefined behavior.
    fn set_frontmost(&mut self, new_value: Option<String>) {
        let frontmost = self.handle.app_state().frontmost();
        if let Err(e) = frontmost.set_frontmost(new_value) {
            log::error!("failed to set frontmost app: {e}");
        }
    }

    /// See [`Self::set_frontmost`] — must never panic.
    fn update(&mut self) {
        let frontmost = self.handle.app_state().frontmost();
        match frontmost.frontmost() {
            Ok(app) => log::debug!("Application activated: {app:?}"),
            Err(e) => log::error!("failed to read frontmost app: {e}"),
        }
    }
}

#[injectable]
#[derive(Debug)]
pub struct AppFrontmost {
    /// Needs to be shared with `FrontmostTracker
    observable: FrontmostObservable,
    handle: AppHandle,
}

impl AppFrontmost {
    pub(super) fn init(&self) -> Result<()> {
        let workspace = NSWorkspace::sharedWorkspace();
        if let Some(application) = workspace.frontmostApplication() {
            if let Some(bundle_id) = application.bundleIdentifier() {
                self.observable.set_state(|_| FrontmostState {
                    frontmost_app_bundle_id: Some(bundle_id.to_string()),
                    ..Default::default()
                })?;
            }
        }

        thread::spawn(|| {
            start_nsrunloop!();
        });

        Detector::init(Box::new(FrontmostTracker {
            handle: self.handle.clone(),
        }));

        #[cfg(target_os = "macos")]
        super::file_picker::init(self.handle.clone())?;

        Ok(())
    }

    pub fn frontmost(&self) -> Result<Option<String>> {
        Ok(self.observable.get_state()?.frontmost_app_bundle_id)
    }

    pub(super) fn set_frontmost(&self, app_id: Option<String>) -> Result<()> {
        self.observable.set_state(|previous| FrontmostState {
            file_picker_active: previous.file_picker_active
                && previous.frontmost_app_bundle_id == app_id,
            website_scope: previous
                .website_scope
                .filter(|_| previous.frontmost_app_bundle_id == app_id),
            frontmost_app_bundle_id: app_id,
        })
    }

    pub(crate) fn chord_scopes(&self, app: Option<&str>) -> (bool, Option<String>) {
        let state = self.observable.get_state().unwrap_or_default();
        let site = state.website_scope.filter(|_| {
            !state.file_picker_active
                && app == Some(super::youtube::CHROME)
                && state.frontmost_app_bundle_id.as_deref() == app
        });
        (state.file_picker_active, site)
    }

    fn website_scope(&self) -> Option<String> {
        self.observable.get_state().ok()?.website_scope
    }

    pub(super) fn set_youtube_active(&self, active: bool) -> Result<()> {
        let scope = active.then_some(super::youtube::SCOPE);
        if self.website_scope().as_deref() == scope {
            return Ok(());
        }
        self.observable.set_state(|mut state| {
            state.website_scope = scope
                .filter(|_| {
                    state.frontmost_app_bundle_id.as_deref() == Some(super::youtube::CHROME)
                })
                .map(str::to_owned);
            state
        })
    }

    pub fn file_picker_active(&self) -> bool {
        self.observable
            .get_state()
            .is_ok_and(|state| state.file_picker_active)
    }

    pub(super) fn set_file_picker_active(&self, active: bool) -> Result<()> {
        if self.file_picker_active() == active {
            return Ok(());
        }
        log::debug!("File picker context: {active}");
        self.observable.set_state(|state| FrontmostState {
            file_picker_active: active,
            ..state
        })
    }
}
