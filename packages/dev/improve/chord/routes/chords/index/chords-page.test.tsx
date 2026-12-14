import { afterAll, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { ChordLayout, type ChordPackage } from "@chord/dev.improve.chord.lib.typeshare";

// The passive overlay only uses the viewport during server rendering. Effects
// that talk to Tauri do not run, and TauRPC needs the browser's Proxy constructor.
const previousWindow = globalThis.window;
globalThis.window = { innerHeight: 720, Proxy } as unknown as Window & typeof globalThis;
const { ChordsPageContent } = await import("#chords-page");
afterAll(() => {
  globalThis.window = previousWindow;
});

for (const layout of [ChordLayout.SidebarLeft, ChordLayout.FloatingBottom]) {
  test(`${layout} excludes inactive vendored menu hints`, () => {
    const path = "chords/@keychord/chords-menu/chords/macos.toml";
    const html = renderToString(<ChordsPageContent
      chordInputData={{ input: [], quotes: [], inserting: false }}
      chordPanelData={{ isVisible: true, layout }}
      keyboardData={{ isCapsPressed: false, isShiftPressed: false }}
      frontmostData={{ filePickerActive: false }}
      chordPackageManagerData={{ packages: [{
        name: "@keychord/chords-com.apple",
        rawChordsFiles: {}, globalChords: [],
        compiledChordsFiles: {
          [path]: {
            name: "macOS Menu Bar", pathslug: path, meta: {}, handlers: [], chords: [],
            chordHints: [{ rawPattern: "-", pattern: { keys: ["Minus"] }, description: "Menu Bar" }],
          },
        },
      }] }}
      chordExecutionData={{ loops: [], metaCommands: [], haltLoopTemplate: "0h{id}" }}
      chordMacrosData={{ entries: [] }}
    />);
    expect(html).not.toContain("Menu Bar");
    expect(html).not.toContain("Loop chord");
  });

  test(`${layout} displays macros before arrow escapes when backslash is typed`, () => {
    const props: Parameters<typeof ChordsPageContent>[0] = {
      chordInputData: { input: ["Backslash"], quotes: [], inserting: false },
      chordPanelData: { isVisible: true, layout },
      keyboardData: { isCapsPressed: false, isShiftPressed: false },
      frontmostData: { filePickerActive: false },
      chordPackageManagerData: { packages: [] },
      chordExecutionData: { loops: [], metaCommands: [], haltLoopTemplate: "0h{id}" },
      chordMacrosData: {
        entries: [
          {
            target: { type: "named", value: "window-size" },
            sequence: "1720x864",
            persistent: true,
          },
          { target: { type: "buffer", value: 1 }, sequence: "800x600", persistent: false },
        ],
      },
    };
    const html = renderToString(<ChordsPageContent {...props} />);
    expect(html).toContain("Escape suggestions");
    expect(html).toContain("1720x864");
    expect(html).toContain("800x600");
    expect(html.indexOf("\\1")).toBeLessThan(html.indexOf("\\window-size="));
    expect(html.indexOf("\\window-size=")).toBeLessThan(html.indexOf("\\up"));
  });

  test(`${layout} keeps failed input on screen in red with its error`, () => {
    const props: Parameters<typeof ChordsPageContent>[0] = {
      chordInputData: {
        input: [],
        quotes: [],
        inserting: false,
        selectedInputEvent: { input: ["KeyX", "KeyQ"], quotes: [] },
        error: "repeat count must fit in an unsigned 32-bit integer",
      },
      chordPanelData: { isVisible: true, layout },
      keyboardData: { isCapsPressed: false, isShiftPressed: false },
      frontmostData: { filePickerActive: false },
      chordPackageManagerData: { packages: [] },
      chordExecutionData: { loops: [], metaCommands: [], haltLoopTemplate: "0h{id}" },
      chordMacrosData: { entries: [] },
    };
    const failed = renderToString(<ChordsPageContent {...props} />);
    expect(failed).toContain('role="alert"');
    expect(failed).toContain("Repeat count must fit in an unsigned 32-bit integer");
    expect(failed).toContain("border-red-400/90");
    expect(failed).not.toContain("border-emerald-400/90");
    for (const token of ["X", "Q"]) expect(failed).toContain(`>${token}</kbd>`);

    const executed = renderToString(<ChordsPageContent {...props} chordInputData={{ input: [], quotes: [], inserting: false, selectedInputEvent: { input: ["KeyX", "KeyQ"], quotes: [] } }} />);
    expect(executed).not.toContain('role="alert"');
    expect(executed).not.toContain("border-red-400/90");
  });

  test(`${layout} scopes playback speed to the active Chrome YouTube tab`, () => {
    const path = "chords/com/google/Chrome/youtube/macos.toml";
    const websiteScope = "com.google.Chrome.youtube";
    const keys: string[] = ["KeyS", "KeyP", "KeyS", "Digit2"];
    for (const [app, site, picker, shown] of [
      ["com.google.Chrome", websiteScope, false, true],
      ["com.google.Chrome", undefined, false, false],
      ["com.google.Chrome", websiteScope, true, false],
      ["com.brave.Browser", websiteScope, false, false],
    ] as const) {
      const html = renderToString(<ChordsPageContent
        chordInputData={{ input: keys, quotes: [], inserting: false }}
        chordPanelData={{ isVisible: true, layout }}
        keyboardData={{ isCapsPressed: false, isShiftPressed: false }}
        frontmostData={{ frontmostAppBundleId: app, filePickerActive: picker, websiteScope: site }}
        chordPackageManagerData={{ packages: [{
          name: "@keychord/chords-chord", rawChordsFiles: {}, globalChords: [],
          compiledChordsFiles: {
            [path]: {
              name: "YouTube", pathslug: path, meta: {}, handlers: [],
              chords: [{ rawTrigger: "sps2", trigger: { keys }, name: "Speed 2×", index: 0, actions: [] }],
              chordHints: [
                { rawPattern: "sps", pattern: { keys: keys.slice(0, 3) }, description: "Set speed" },
                { rawPattern: "sps2", pattern: { keys }, description: "Speed 2×" },
              ],
            },
          },
        }] }}
        chordExecutionData={{ loops: [], metaCommands: [], haltLoopTemplate: "0h{id}" }}
        chordMacrosData={{ entries: [] }}
      />);
      expect(html.includes("Speed 2×")).toBe(shown);
    }
  });

  for (const filePickerActive of [false, true]) {
    test(`${layout} follows native file-picker priority when active=${filePickerActive}`, () => {
      function packageFor(app: string, name: string): ChordPackage {
        const path = `chords/${app.replaceAll(".", "/")}/macos.toml`;
        return {
          name,
          rawChordsFiles: {},
          globalChords: [],
          compiledChordsFiles: {
            [path]: {
              name, pathslug: path, meta: {}, handlers: [],
              chords: [{ rawTrigger: "gh", trigger: { keys: ["KeyG", "KeyH"] }, name, index: 0, actions: [] }],
              chordHints: [{ rawPattern: "gh", pattern: { keys: ["KeyG", "KeyH"] }, description: name }],
            },
          },
        };
      }
      const html = renderToString(<ChordsPageContent
        chordInputData={{ input: ["KeyG", "KeyH"], quotes: [], inserting: false }}
        chordPanelData={{ isVisible: true, layout }}
        keyboardData={{ isCapsPressed: false, isShiftPressed: false }}
        frontmostData={{ frontmostAppBundleId: "dev.fixture", filePickerActive }}
        chordPackageManagerData={{ packages: [packageFor("dev.fixture", "Host navigation"), packageFor("com.apple.finder", "Finder navigation")] }}
        chordExecutionData={{ loops: [], metaCommands: [], haltLoopTemplate: "0h{id}" }}
        chordMacrosData={{ entries: [] }}
      />);
      expect(html).toContain(filePickerActive ? "Finder navigation" : "Host navigation");
      expect(html).not.toContain(filePickerActive ? "Host navigation" : "Finder navigation");
    });
  }
  test(`${layout} completes the chord after Enter in a configured sequence`, () => {
    const path = "chords/dev/fixture/macos.toml";
    const html = renderToString(<ChordsPageContent
      // 3`d2,i13`/w]⏎/w
      chordInputData={{ input: ["Digit3", "Backquote", "KeyD", "Digit2", "Comma", "KeyI", "Digit1", "Digit3", "Backquote", "Slash", "KeyW", "BracketRight", "Enter", "Slash", "KeyW"], quotes: [], inserting: false }}
      chordPanelData={{ isVisible: true, layout }}
      keyboardData={{ isCapsPressed: false, isShiftPressed: false }}
      frontmostData={{ frontmostAppBundleId: "dev.fixture", filePickerActive: false }}
      chordPackageManagerData={{ packages: [{
        name: "@fixture/test",
        rawChordsFiles: {},
        globalChords: [],
        compiledChordsFiles: {
          [path]: {
            name: "fixture", pathslug: path, meta: {}, handlers: [],
            chords: [{ rawTrigger: "/w]", trigger: { keys: ["Slash", "KeyW", "BracketRight"] }, name: "Close tab", index: 0, actions: [] }],
            chordHints: [],
          },
        },
      }] }}
      chordExecutionData={{ loops: [], metaCommands: [], haltLoopTemplate: "0h{id}" }}
      chordMacrosData={{ entries: [] }}
    />);
    expect(html).toContain("↩");
    if (layout === ChordLayout.SidebarLeft) {
      expect(html).toContain("Repeat 3 times · `d2,i13` · Step 2");
      // The next column offers the rest of the chord being typed.
      expect(html).toContain("Close tab");
    }
  });

  test(`${layout} shows insert-mode text in place of the open quote`, () => {
    const html = renderToString(<ChordsPageContent
      chordInputData={{ input: ["Digit3", "Quote"], quotes: ["Hello, World"], inserting: true, description: "Insert mode · Caps+Space closes the quote · Esc cancels" }}
      chordPanelData={{ isVisible: true, layout }}
      keyboardData={{ isCapsPressed: false, isShiftPressed: false }}
      frontmostData={{ filePickerActive: false }}
      chordPackageManagerData={{ packages: [] }}
      chordExecutionData={{ loops: [], metaCommands: [], haltLoopTemplate: "0h{id}" }}
      chordMacrosData={{ entries: [] }}
    />);
    expect(html).toContain("Hello, World");
    expect(html).toContain("Caps+Space closes the quote");
  });
}
