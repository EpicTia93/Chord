on run argv
    if application id "com.google.Chrome" is not running then return false
    tell application id "com.google.Chrome"
        if not frontmost or (count of windows) is 0 then return false
        set currentTab to active tab of front window
        set address to URL of currentTab
        if address does not start with "https://www.youtube.com/" and address does not start with "https://youtube.com/" then return false
        if (count of argv) is 0 then return true
        set speed to item 1 of argv
        if speed is not in {"1", "1.25", "1.5", "1.75", "2"} then return false
        set jsCode to "((speed) => {
            if (document.hidden || ![\"https://www.youtube.com\", \"https://youtube.com\"].includes(location.origin)) return false;
            const video = document.querySelector(\"ytd-reel-video-renderer[is-active] video\") || document.querySelector(\"video.html5-main-video\");
            if (!video) return false;
            video.playbackRate = speed;
            return video.playbackRate === speed;
        })(" & speed & ")"
        return execute currentTab javascript jsCode
    end tell
end run
