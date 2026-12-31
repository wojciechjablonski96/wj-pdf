# The toolbar

Status: approved on 2026-12-30. Issue #49, between step 10 and step 11 of [the plan](../wj-pdf-plan.md), so that release 0.1 has it. The owner
has approved the look and the commands on a working mock, and the six choices at the end. T11 was added after, at their
request. Reviewed with egm, T11 too, and corrected. D1 to D18 are decisions of the plan, T1 to T11 those of this document.

## Problem

Every app that shows a PDF needs the same commands: change page, zoom, turn, download. Today each app writes them, and the plan has a
non-goal, "No built-in toolbar". The owner wants one that is ready to use, with the functions that readers know from their browser.

## Goals and non-goals

- One line in the template gives a finished toolbar, light and dark, also with Material 3.
- An app that does not use it does not download it, and can still build its own with the public API.
- Every command that the viewer supports today. A command that does not exist yet is not shown.
- Not here: search, outline and thumbnails, whose buttons come with steps 12 to 14; printing and forms, which come in 0.4; notes, which come in 0.3.
- Not here: buttons of the app inside the toolbar. It can put them beside it. A slot can be added later and breaks nothing.
- Not here: keys for the whole page, such as `Ctrl` and `+`. They belong to the browser and to the app.

## The approved mock

The pictures are from a small app with the packed library. The texts are in Italian there; the default is English (T7).

| Picture                                 | What it shows                                                                         |
| :-------------------------------------- | :------------------------------------------------------------------------------------ |
| [light](49-toolbar/light.png)           | The toolbar of this issue                                                             |
| [dark](49-toolbar/dark-menu.png)        | Dark, with the menu open                                                              |
| [Material](49-toolbar/material.png)     | With the Material 3 file                                                              |
| [narrow](49-toolbar/narrow.png)         | 420 px wide                                                                           |
| [later](49-toolbar/later.png)           | Where search, outline and thumbnails will go. The dark strip at the top is of the mock |

| Zone   | Commands                                                                                                             |
| :----- | :------------------------------------------------------------------------------------------------------------------- |
| Left   | previous page, next page, page field, "of 120"                                                                       |
| Centre | smaller, larger, list: page width, whole page, 50, 75, 100, 125, 150, 200, 300, 400 %, and the number in use if other |
| Right  | full screen, download, menu                                                                                          |
| Menu   | open a file, download, full screen; first page, last page; turn clockwise, turn counterclockwise                     |
| Below  | a line of 3 px while the document loads                                                                              |

Three things of the mock must not be copied:

- "Smaller" stops at 25 %, but the reader can go down to 10 % with the wheel. From there "smaller" made the page larger.
- The place of the menu was a fixed number.
- In a narrow toolbar "Page width" is cut in the list.

## Decisions

### T1. A separate component of the same package

`WjPdfToolbar`, selector `wj-pdf-toolbar`, exported by `public-api.ts`. As D12 for outline and thumbnails, it takes the viewer as input,
and uses only its public members:

```html
<div #frame class="frame">
  <wj-pdf-toolbar [viewer]="viewer" [fullscreenElement]="frame" />
  <wj-pdf-viewer #viewer [src]="src()" />
</div>
```

The package has `sideEffects: false`, so an app that does not import the component does not carry it. A test proves it. A second entry
point would give the same result with one more thing to know.

The app gives the layout: the frame is a column, and the viewer takes the height that is left. The README has the four lines of CSS. As the
viewer, the component has `ViewEncapsulation.None` and styles only its own class names.

### T2. `rotation` can be bound both ways

`rotation` of the viewer becomes a model, as `page` and `zoom`: the toolbar writes `viewer.rotation`. Nothing changes for the apps that bind
`[rotation]`. As for `page`, a value of the app is a request only when it changes, so an app that does not update it does not undo the
turn of the reader. The viewer itself never writes it. The engine compares `zoom` with the last value it was given, because it also changes the zoom
by itself. It does not need to for `rotation`: it never changes it, so the same value again gives the same turn. In React and Vue the
component keeps the turn of the toolbar, as the model does in Angular.

The plan says that only the app changes the rotation: it becomes "the app or the toolbar". It still stays when `src` changes.

### T3. What each command does

| Command         | Action                                                                                                                 |
| :-------------- | :--------------------------------------------------------------------------------------------------------------------- |
| Previous, first | `goTo(page - 1)`, `goTo(1)`. Off at the first page                                                                     |
| Next, last      | `goTo(page + 1)`, `goTo(pageCount)`. Off at the last page                                                              |
| Page field      | `Enter`, or leaving the field, goes to the page, **only if the reader changed the text**. `Esc` puts back the current page |
| Smaller, larger | `effectiveZoom` divided or multiplied by 1.2, rounded to a whole percent, between 10 and 1,000 %. Off at the limits    |
| List            | Writes `zoom`                                                                                                          |
| Turn            | `toRotation(rotation)` plus 90 or 270, within 0, 90, 180, 270                                                          |
| Full screen     | T4                                                                                                                     |
| Download        | T5                                                                                                                     |
| Open a file     | T6                                                                                                                     |

- All but "open a file" and "full screen" are off until `status` is `ready`. "of 120" is empty until then.
- **Page field.** It follows `page` while the reader scrolls, except while a text of the reader is in it. What is not a whole number from 1 to
  `pageCount` puts back the current page. Without a change of the text nothing happens: `goTo` of the current page goes to its start, so
  passing with `Tab` would move the document.
- **List.** The entry in use is `page-width`, `page-fit`, or the entry with the same whole percent as `effectiveZoom`. When there is none, one
  more entry has that percent. So 1.004 does not give a second "100 %".
- **Turn.** It starts from the corrected value, as the engine does. With 45, which counts as 0, the first turn would otherwise do nothing.
- **Loading line.** Shown while `status` is `loading`, and during a download. Its length is `progress`; when that is `null` a short piece runs
  along it, or stays still at full length with reduced motion. It is over the lower edge of the toolbar, so the pages do not move.
  It is a `progressbar` with a name.

### T4. Full screen: the app says of what

`fullscreenElement = input<HTMLElement | null>(null)`: the element that fills the screen, usually the one around toolbar and viewer. The
button is shown only when there is one and `document.fullscreenEnabled` is true. On an iPhone a page cannot do it for elements that are not
videos, so there the button must not be seen: to be tried with #1.

- "On" means that `document.fullscreenElement` is this element. `document` is read only in the browser, for step 16.
- Without the element, the entry of the menu is not there either.
- The toolbar listens to `fullscreenchange`, because the reader can also leave with `Esc`. The name of the button follows the state.
- The engine already keeps the place when the window changes size (D4).
- A refusal of the browser changes nothing, and is not an error for the reader.

The parent of the toolbar as a default was considered: it is wrong as soon as the app wraps the toolbar in something, and nobody is told.

### T5. Download: the bytes that the viewer has

The viewer gets two more methods. `getData(): Promise<Uint8Array | null>` gives the file as it was opened, or `null` when no document is open.
`download()` puts the bytes in a `Blob` and clicks a link with `download`.

The way of the mock, a link to the address, fails where it matters. A document opened with headers or with credentials would be asked for
without them, and for an address of another origin the browser ignores `download` and may leave the app.

Tried in Chromium, with pdf.js 6.5.438. The heavy file is 40.8 MB:

| Try                                                                | Result                                                          |
| :----------------------------------------------------------------- | :-------------------------------------------------------------- |
| The heavy file, and the document with a password                   | The same bytes as the file on disk. The second stays protected  |
| Download from a `Blob` under the policy of the plan (CSP)          | Works                                                           |
| `getData()` of pdf.js while a file read in ranges is still arriving | Right, but the server sends **81.1 MB**: the file twice         |
| The same, after waiting for `getDownloadInfo()`                    | 40.9 MB, in the same time. `onProgress` called all along, never more than 20 ms apart, on a server that sends 64 KB every few ms |
| Connection cut, or stopped without closing, before the end         | **pdf.js never answers**, and `onProgress` is not called         |
| A server without ranges                                            | Everything is there when the document opens: 20 ms, also offline |

So the order is:

1. Wait for `getDownloadInfo()` of pdf.js, which answers when the whole file has arrived and asks for nothing itself.
2. Meanwhile 30 seconds **without a call of `onProgress`** end in a rejection with a `WjPdfError` of kind `network`. It is `startTimeLimit`,
   which exists and does not count in a hidden tab, started again at each call. The `progress` signal is not enough: it says nothing when
   the value is the same. A limit on the whole time would stop a large file on a slow line.
3. Then call `getData()` of pdf.js, which has nothing left to ask for.

- `download(fileName?): Promise<boolean>` of the viewer does all this and saves the file, so the app can call it too (T11). It gives `false` when
  there was nothing to save, because `getData()` gave `null`, and rejects with the same error.
- `downloading: Signal<boolean>` of the viewer is `true` from the call to the end. A second call meanwhile gives the same promise, and the name of
  the first counts. The button and the line of the toolbar follow this signal, also when the app started the download.
- When `src` changes or the viewer is destroyed, `getData()` answers `null` at once, without waiting for pdf.js.
- After the limit, pdf.js does not ask again for the part that was lost, so another click fails in the same way: the document must be opened
  again. The README asks the app to listen to `downloadFailed`, and says this.
- Other failures go through `toError`. The comment of `WjPdfErrorKind`, "why a document could not be opened", is made wider.
- While it works the button is off, and the line below the toolbar is shown.
- `downloadFailed = output<WjPdfError>()` tells the app about a download that the toolbar started. The app has the promise of its own. The toolbar shows no message.
- An app that must not offer it sets the command `download` to `false` (T11). This hides the button and the entry of the menu, and protects nothing.
- `fileName = input<string | null>(null)`, which the toolbar gives to `download()`. Without a name, `download()` takes one by a rule in
  `core/document-data.ts`: it is the last part of the path of `src`, decoded, when it ends in `.pdf`, in
  small or capital letters; otherwise `document.pdf`, also for bytes, for `blob:` addresses and when the name cannot be decoded
  (`100%.pdf`). The query of the address is never used, because it may hold a secret.
- The address of the `Blob` is released a minute after the click. In Chromium releasing it at once works, but other browsers were not tried.
- Memory: for a moment there are three copies, in the worker, in the array and in the `Blob`, besides the bytes that the app gave.

### T6. Open a file: on request, and the app opens it

`src` belongs to the app, so the toolbar cannot change it. The command `openFile` (T11) shows it, and `fileOpened = output<File>()`
gives the file that the reader chose. It is off by default, because most apps show their own document. The app reads the bytes and sets
`src`, which starts from page 1, and `fileName` for the download. Both the README and the example of step 11 show it. The choice is limited to
PDF files (`accept="application/pdf,.pdf"`), and is emptied each time, so that the same file can be chosen twice.

The question of the password and the message of an error stay with the app, which has `passwordRequired`, `error` and `failed`. They are over
the document, not in the toolbar, and step 11 has an example of each.

### T7. Texts

`provideWjPdf({ texts })` comes here from step 15, in `core/texts.ts`. Step 15 adds its own keys.

| Key                               | English                              |
| :-------------------------------- | :----------------------------------- |
| `toolbar`                         | PDF toolbar                          |
| `previousPage`, `nextPage`        | Previous page, Next page             |
| `firstPage`, `lastPage`           | First page, Last page                |
| `page`                            | Page                                 |
| `pageCount(count: string)`        | of 120                               |
| `zoomOut`, `zoomIn`, `zoom`       | Zoom out, Zoom in, Zoom              |
| `pageWidth`, `pageFit`            | Page width, Whole page               |
| `rotateClockwise`, `rotateCounterclockwise` | Rotate clockwise, Rotate counterclockwise |
| `enterFullscreen`, `exitFullscreen` | Full screen, Exit full screen      |
| `download`, `openFile`, `menu`    | Download, Open a file, More commands |
| `loading`                         | Loading                              |

- `texts` replaces some or all of them. What is missing stays in English. The English texts are read by the toolbar and not by
  `provideWjPdf()`, so an app without a toolbar does not carry them.
- `texts` can also be a function that returns them. It is read inside a `computed`, with the injector of the toolbar, so it can use
  `inject()`: an app that changes language at runtime reads its own service there, and open toolbars follow.
- `WJ_PDF_IT` is the Italian set, ready to use. An app that does not import it does not carry it.
- Step 15 adds keys. An app types its own set as `Partial<WjPdfTexts>`, or a new key breaks its build. The README says it.
- Numbers use `Intl.NumberFormat` with the `LOCALE_ID` of the app, which Angular does not change at runtime: after a change of language the
  texts follow, and the form of the percentages does not. This is a known limit.

### T8. The look

The rules of [the look](41-look.md): each property is read once, with its default, and `--global--` in our styles. "Once" becomes
"once for each stylesheet", because the toolbar is beside the viewer and does not see its private variables. The new names, public
from release 0.1:

| Property                             | Default, light and dark  | Material 3                  |
| :----------------------------------- | :----------------------- | :-------------------------- |
| `--wj-pdf-toolbar-background`        | `#f9f9fb`, `#2b2a33`     | `surface`                   |
| `--wj-pdf-toolbar-color`             | `#1b1b1f`, `#ececf1`     | `on-surface`                |
| `--wj-pdf-toolbar-border-color`      | `#cfcfd8`, `#4a4a55`     | `outline-variant`           |
| `--wj-pdf-toolbar-hover-background`  | `#0000000f`, `#ffffff17` | `on-surface` at 8 %         |
| `--wj-pdf-toolbar-active-background` | `#dbe3f6`, `#3a4668`     | `secondary-container`       |
| `--wj-pdf-toolbar-field-background`  | `#fff`, `#1f1f26`        | `transparent`               |
| `--wj-pdf-progress-color`            | `#3b5ba9`, `#a9c0f5`     | `primary`                   |

- "Active" is a button that is pressed, or whose menu is open. What is off is the colour of the toolbar at 40 %.
- The focus ring is `--wj-pdf-focus-ring-color`, which exists. Its default is written in both stylesheets, and a test checks that it is equal.
- The menu uses the colours of the toolbar. The letters are those of the app.
- `scripts/look.test.mjs` compares the README and the theme with `viewer.css` only: it must read `toolbar.css` too.
- The Material file sets its values on `.wj-pdf-viewer`. The toolbar is beside the viewer, so the rule is written for both classes. An app
  that sets a property for both puts it on the element around them; with the Material file, on both classes, because there a value on a parent
  does not arrive.
- Buttons are 32 px, the toolbar 44 px. With `forced-colors` the browser gives the colours, and what is off is `GrayText`.
- The icons are ours: paths on a grid of 20, in `core/icons.ts`. No font and no file, so nothing to serve and nothing for the CSP.

### T9. Narrow places

The measure is the width of the toolbar, with a container query, and not that of the window as in the mock: a viewer in a side panel is
narrow in a large window. The container is the element of the component, and the rules act on what is inside. A container does not take its
width from its content: in a centred column it was 0 px wide, so it has `inline-size: 100%`. Under 760 px previous, next, smaller, larger,
full screen and download are not shown. Full screen and download are in the menu, the page field and the list stay, and one scrolls to
change page: the menu does not get previous and next. The list is as wide as its longest text.

The menu is a native `popover`, so it is over everything, also in full screen, and closes with `Esc` or with a click outside. Every command
closes it too, and the focus goes back to its button; only the two turns leave it open, because one often turns twice. It hangs from its
button with `position-area: block-end span-inline-start`, and opens above when there is no room below (`position-try-fallbacks:
flip-block`). When there is no room on either side it scrolls. In Chromium the place was right in a container, in full screen, from right to
left and at the bottom of the window, while `anchor()`, without a name for the button, put it in the corner of the window.
[caniuse](https://caniuse.com/css-anchor-positioning) gives partial support for Firefox from 147 and Safari 26: the contract tests check its
place in the three browsers. Where it is not supported the menu opens in the middle of the window, as every popover, and works.

### T10. Keyboard and screen reader

- Native `button`, `input` and `select`, each with a name, and a `title` for those that are only an icon. `Tab` goes through them.
- Not `role="toolbar"`: it promises the arrow keys between the commands, which the field and the list need for themselves. The element is a
  `group` with a name. The menu is a list of buttons and not `role="menu"`, for the same reason.
- A button that is off has `aria-disabled`, does nothing, and keeps the focus. With `disabled`, tried in Chromium, "next" at the last page
  loses the focus while the reader is pressing it, and the keyboard starts again from elsewhere.
- The field and the list have `disabled` instead: `aria-disabled` does not stop them, and they are off only without a document.
- `Esc` closes the menu and gives the focus back to its button: tried, the browser does it. The key goes no further than the toolbar when
  it closes the menu or puts back the page: the dialogs of Angular Material, from what we remember of them, close at any `Esc` that
  arrives. Not tried with them, because Angular Material is not in this workspace.
- Axe and the screen readers come with step 15, for the whole library.

### T11. The app drives everything from outside

Asked by the owner after the review: every function, the look and the options must be controlled by the app (D18).

**Which commands are shown.** `commands` is a plain object, `WjPdfCommands`, with one optional boolean for each group of commands:

| Name         | What it shows                                      | Default |
| :----------- | :------------------------------------------------- | :------ |
| `page`       | previous, next, page field, first page, last page  | on      |
| `zoom`       | smaller, larger, list                              | on      |
| `rotation`   | the two turns                                      | on      |
| `fullscreen` | full screen, also needs `fullscreenElement` (T4) | on      |
| `download`   | download                                           | on      |
| `openFile`   | open a file                                        | off     |

```ts
provideWjPdf({ assets: '/pdfjs/', commands: { download: false } }); // for the whole app

// or a function, when it depends on something that changes, such as who is signed in
provideWjPdf({ assets: '/pdfjs/', commands: () => ({ download: inject(Session).canDownload() }) });
```

```html
<wj-pdf-toolbar [viewer]="viewer" [commands]="{ rotation: false, openFile: true }" />
```

- The input is `commands = input<WjPdfCommands | null>(null)`. Each name is decided alone: `toolbar?.[name] ?? app?.[name] ?? DEFAULTS[name]`. So
  `undefined` and `null` are as if they were not there, and `false` is a value. The type, the defaults and this function are in `core/commands.ts`.
- Both can change while the toolbar is open: the input with a new object, the function of the app because it is read in a `computed`, with the
  injector of the toolbar, as `texts` is (T7). A plain object in `provideWjPdf` is fixed.
- The toolbar asks for the configuration as optional. The viewer already says what to do when `provideWjPdf()` is missing.
- The three zones of the toolbar, left, centre and right, keep their place. Inside a zone what is hidden has no box and no gap, and a separator is only between
  two things that are shown. The number of pages goes with `page`.
- The button of the menu is not there when the menu is empty, and a menu that becomes empty closes. When every command is off the bar stays: an app
  that wants none does not write the toolbar.
- The width hides what T9 says, among what `commands` shows.
- Until 1.0 each step chooses whether its new name is on. From 1.0 a new name is off, so that an update adds no button to an app.
- Hiding a command protects nothing: the bytes are in the browser. `Ctrl` and the wheel, and the pinch of a touchpad, still zoom the document: a new input of the
  viewer, `wheelZoom = input(true)`, turns this off. The browser then does with them what it does everywhere, and zooms the app.
- Search, outline, thumbnails, print and notes will each add a name, and what their buttons need. An input for each command would make the component grow for ever.

**The same functions without the toolbar.**

| Command     | From the app                                                                        |
| :---------- | :---------------------------------------------------------------------------------- |
| Page        | `goTo()`, `[(page)]`, `pageCount`                                                 |
| Zoom        | `[(zoom)]`, `effectiveZoom`                                                           |
| Turn        | `[(rotation)]`                                                                      |
| Download    | `viewer.download(fileName?)`, or `viewer.getData()` to do something else with the bytes |
| Full screen | `requestFullscreen()` of the browser on the same element: the toolbar follows           |
| Open a file | `[src]`                                                                             |

The toolbar has no function that only it can do. The look is in T8 and the texts in T7. Two things are fixed: the paper is white, and
percentages are always written as `125%`. The limits of the zoom, 10 and 1,000 %, are fixed too.

## Shared with React and Vue

`core/toolbar.ts` has the rules without a framework: what is on and off, the next zoom, the page from a text, the turn and full
screen. `core/commands.ts` says which commands are shown. It reads the viewer through a small interface with the public members it needs, and uses `core/signals.ts`
(D3). `core/toolbar.css`, `core/icons.ts` and `core/texts.ts` are shared too. The Angular component is a template and a few lines. Steps 20
and 21 write the same for React and Vue.

## Public API

| Kind                | Members                                                                                                                                                            |
| :------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WjPdfToolbar`      | inputs `viewer` (required), `commands`, `fullscreenElement`, `fileName`; outputs `fileOpened: File`, `downloadFailed: WjPdfError`                        |
| `WjPdfViewer`       | `rotation` becomes a model; `getData(): Promise<Uint8Array \| null>`; `download(fileName?: string): Promise<boolean>`; `downloading: Signal<boolean>`; input `wheelZoom: boolean`                                                                                                |
| `provideWjPdf`      | `texts?: Partial<WjPdfTexts> \| (() => Partial<WjPdfTexts>)`; `commands?: WjPdfCommands \| (() => WjPdfCommands)`                                                                                                        |
| New names           | `WjPdfToolbar`, `WjPdfTexts`, `WjPdfCommands`, `WJ_PDF_IT`                                                                                                                           |

Steps 12 to 14 add names to `WjPdfCommands` and what their buttons need, and change none of these.

## Files

New: `core/toolbar.ts`, `core/toolbar.css`, `core/icons.ts`, `core/texts.ts`, `core/texts-it.ts`, `core/commands.ts`, `core/document-data.ts` (`getData`, its
limit, and the name of the file), `ng/toolbar.ts`, `ng/toolbar.html`, `ng/icon.ts`, `e2e/contract/toolbar.spec.ts`.
Changed: `core/config.ts`, `core/engine.ts`, `core/loader.ts`, `core/errors.ts`, `ng/viewer.ts`, `ng/provide.ts`, `public-api.ts`,
`theme/material.scss`, the API report, the README, `scripts/look.test.mjs`, the Angular host, `e2e/contract/host-api.ts`, and
`e2e/serve.mjs`: ranges that can be held, and a file that is given only with a header. Today no contract test can have a document that is
ready and only partly read.

The host: `HostInputs` gets `toolbar?: boolean`, off when absent so that the present tests keep their sizes, `commands?` and `wheelZoom?`. `HostState` gets
`rotation`, bound both ways. The `commands` and `texts` of the whole app come from the address, as `renderWorker` does.

The host without the toolbar: a second configuration of `host-angular` in `angular.json`, with its own entry file `main-viewer.ts`, built by
`npm run build:host` in `dist/host-angular-viewer`. `e2e/contract/bundle.spec.ts` looks for the selector and an English text in both builds: they must be in the
first and not in the second.

Two pull requests:

1. `rotation` both ways, `wheelZoom`, the texts, `commands`, and the toolbar with page, zoom, turn, loading line, look and menu.
2. `getData()`, `download()`, `downloading`, full screen and "open a file".

The first publishes only what works: `WjPdfCommands` has `page`, `zoom` and `rotation`, the texts have no key for the others, and the toolbar has the
inputs `viewer` and `commands`, and no output. The second adds the rest.

## Tests

| Where    | What                                                                                                                                                                           |
| :------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit     | On and off at the first and last page, and at 10 and 1,000 %; "smaller" from 15 %; pages `0`, `999`, `2.5`, empty and letters; a turn from 45; the list at 1.004; the name of the file from an address with query, without `.pdf`, with `.PDF`, `%20` and `100%.pdf`, from `blob:` and from bytes |
| Unit     | `getData()`: no document, a document changed meanwhile, destroyed meanwhile, no new data for 30 s, slow but continuous data                                                                          |
| Unit     | Texts: some replaced, a function that uses `inject()` and follows a signal                                                                                                                         |
| Unit     | Commands: the toolbar over the app over the default, one by one; `undefined`, `null` and `false`; a function that follows a signal; an empty menu has no button, and one that becomes empty closes; `wheelZoom` off |
| Contract | A command turned off while the toolbar is open leaves no space and no entry; `download()` called by the app gives the same file, turns the button off, and a second call gives no second file |
| Contract | Every command with the pointer, and with the keyboard alone; the focus stays on "next" at the last page; `Tab` through the toolbar does not move the document                                                                        |
| Contract | A downloaded file is equal to the original, by address, with a header that the server requires, from bytes, with a password, and while it is still arriving in ranges, when the server sends it once                                                                           |
| Contract | The menu is under its button, in a panel of 420 px and in full screen; nothing goes out of the toolbar at 320 px                                                                |
| Contract | Each property changed from the app, with and without a namespace, as in `look.spec.ts`; no console errors under the CSP                                                         |
| Build    | A small second build of the host, without the toolbar, does not contain `wj-pdf-toolbar` nor its texts                                                                                                                 |

By hand: full screen on a real iPhone and iPad, with #1.

## Alternatives considered

| Alternative                                         | Why not                                                                                                              |
| :-------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- |
| The toolbar inside `<wj-pdf-viewer>`, with an input | Every app would download it, and the app could not put it elsewhere. The viewer would need an input for each command. |
| Only an example in the documentation                | What the plan says today. Each app would copy the code, and its defects would stay there.                             |
| The toolbar of pdf.js                               | D1 excludes it. It is bound to the state and to the CSS of its viewer.                                                |
| Buttons of Angular Material                         | The library does not depend on it.                                                                                   |
| Download made by the app, with an output            | Each app would write it again, and the case with headers is the one that is easy to get wrong.                       |

## Risks

| Risk                                               | Mitigation                                                                                                   |
| :------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| More public API to keep from 0.1                   | Six inputs and outputs, three changes to the viewer. Before 1.0 a name can still change, with a minor release. |
| The toolbar grows into an application              | A command enters only when the engine supports it. Buttons of the app stay outside.                          |
| A download of a large file uses the memory three times | Said in the README. An app can turn the command off and offer the address of its server.                |
| The edge of the page field is light                | The number inside tells what it is. Step 15 measures contrasts, and the app can change the colour.           |
| Release 0.1 comes later                            | Two pull requests more. The toolbar is what a new user sees first in the documentation.                      |

## Changes to the plan

- Goals: 0.1 has an optional toolbar. The non-goal becomes "No toolbar inside the viewer: it is a separate, optional component, and an app can
  build its own."
- D12 names the toolbar too. New D17: the toolbar shows only what works, uses the public API of the viewer, and leaves `src`, password
  and errors to the app. New D18: the app can drive everything from outside (T11).
- "After step 10: the toolbar (issue #49)", which step 11 depends on. The examples of step 11: basic, with the toolbar, own toolbar,
  password, bytes from an API.
- Public API: the table above. `rotation` is a model, and "Only the app changes it" becomes "the app or the toolbar changes it".
- Steps 12 to 14 add their buttons to the toolbar. Step 15 adds keys to the texts instead of creating them. Steps 20 and 21 have a toolbar.

## Decisions of the owner

All six approved as recommended on 2026-12-30.

1. **Download by the library, through `getData()` of the viewer (T5).** Recommended: it also works with headers and passwords. The
   alternative is an output, and each app writes it.
2. **"Open a file" off by default (T6).** Recommended: most apps show their own document. It was always visible in the mock.
3. **Password and errors stay with the app (T6)**, with an example in the documentation. Recommended for 0.1. The alternative is a third
   component with the card of the mock, which can also come later.
4. **English by default, with an Italian set ready, and texts that can follow a change of language (T7).** Recommended, as in wj-grid. Both
   the Italian set and the change at runtime could wait for step 15 without breaking anything.
5. **Under 760 px previous and next are not shown (T9)**, as in the mock. Recommended: there one scrolls, and the page field stays.
6. **Two pull requests before step 11.** Recommended: the first can be tried alone.
