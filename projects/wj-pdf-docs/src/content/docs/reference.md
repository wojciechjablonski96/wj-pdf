---
title: Reference
description: Everything that is public in the library, name by name.
tableOfContents:
  maxHeadingLevel: 3
---

All these names are exported by `@wojciechjablonski/pdf-viewer-angular`. What is not here is not public, and can change at any time.

## Components

### `WjPdfViewer`

`<wj-pdf-viewer>` shows a document. It needs `provideWjPdf()`, and a height given by the app.

Inputs. Those in `[( )]` are bound both ways:

| Input            | Type                  | Default        | What it is                                                                                 |
| :--------------- | :-------------------- | :------------- | :----------------------------------------------------------------------------------------- |
| `[src]`          | `WjPdfSource \| null` | `null`         | The document. `null` closes it. See [Where a document comes from](../document/source/)     |
| `[password]`     | `string \| null`      | `null`         | The password, when the app knows it                                                        |
| `[(page)]`       | `number`              | `1`            | The page at the top of the window, from 1                                                  |
| `[(zoom)]`       | `WjPdfZoom`           | `'page-width'` | The zoom                                                                                   |
| `[(rotation)]`   | `WjPdfRotation`       | `0`            | Turns every page clockwise, on top of the rotation in the file                             |
| `[wheelZoom]`    | `boolean`             | `true`         | Ctrl and the wheel, or a pinch on a trackpad, zoom the document. `false` leaves them to the browser |
| `[label]`        | `string \| null`      | `null`         | The name of the document for screen readers. Without one it is the text `document`. See [Accessibility](../reading/accessibility/) |

Outputs:

| Output               | Gives                  | When                                                 |
| :------------------- | :--------------------- | :--------------------------------------------------- |
| `(loaded)`           | `WjPdfLoaded`          | The document is open                                 |
| `(failed)`           | `WjPdfError`           | The document could not be opened                     |
| `(passwordRequired)` | `WjPdfPasswordRequest` | A password is needed, or the one given was wrong     |
| `(pageFailed)`       | `WjPdfPageFailed`      | A page could not be drawn. The others go on          |

Signals to read:

| Signal            | Type                 | What it is                                                                        |
| :---------------- | :------------------- | :-------------------------------------------------------------------------------- |
| `status()`        | `WjPdfStatus`        | What the viewer is doing                                                          |
| `error()`         | `WjPdfError \| null` | Why the document could not be opened                                              |
| `pageCount()`     | `number`             | The number of pages, 0 until the document is open                                 |
| `progress()`      | `number \| null`     | How much of the file has arrived, from 0 to 1, or `null` when it is not known     |
| `effectiveZoom()` | `number`             | The zoom in use, where 1 is 100 %, also when `zoom` is a word                     |
| `downloading()`   | `boolean`            | A download is on its way                                                          |

What is not a signal:

| Member   | Type          | What it is                                                     |
| :------- | :------------ | :------------------------------------------------------------- |
| `search` | `WjPdfSearch` | Looks for a text in the document. See [Search](../reading/search/) |
| `outline` | `WjPdfDocumentOutline` | The table of contents that is in the document. See [Outline](../reading/outline/) |

Methods:

| Method                  | Gives                         | What it does                                                                                         |
| :---------------------- | :---------------------------- | :--------------------------------------------------------------------------------------------------- |
| `goTo(page, position?)` | Nothing                       | Goes to a page, from 1, and to a part of its height, from 0 to 1                                     |
| `selectAll()`           | Nothing                       | Selects the whole document, as `Ctrl+A` does with the focus in the viewer. See [Selecting and copying](../reading/links-and-text/#selecting-and-copying) |
| `download(fileName?)`   | `Promise<boolean>`            | Gives the file to the reader, and says whether it did. See [Download](../document/download/)         |
| `getData()`             | `Promise<Uint8Array \| null>` | The bytes of the file, as it was opened. `null` without a document, or when it is closed meanwhile   |
| `pageSize(page)`        | `WjPdfPageSize \| null`      | The size of a page, from 1. That of page 1 until it has arrived; `null` when there is no such page    |
| `drawThumbnail(page, host)` | `() => void`             | Keeps a small drawing of a page in an element of yours. Call what it gives to take it away. See [Thumbnails](../reading/thumbnails/) |

`download()` and `getData()` wait for the whole file, and fail with a `WjPdfError` when nothing more arrives.

### `WjPdfToolbar`

`<wj-pdf-toolbar>` has the commands of a viewer. See [The toolbar](../toolbar/ready/).

| Input                 | Type                    | Default  | What it is                                                                                            |
| :-------------------- | :---------------------- | :------- | :---------------------------------------------------------------------------------------------------- |
| `[viewer]`            | `WjPdfViewer`           | Required | The viewer that it commands                                                                           |
| `[commands]`          | `WjPdfCommands \| null` | `null`   | Which commands it shows. `provideWjPdf()` decides those that are not named                            |
| `[fullscreenElement]` | `HTMLElement \| null`   | `null`   | What to show on the whole screen: the element with the toolbar and the viewer. Without it there is no such command |
| `[fileName]`          | `string \| null`        | `null`   | The name of the downloaded file. Without it, the one in the address when it ends in `.pdf`, or `document.pdf` |
| `[(searchOpen)]`    | `boolean`               | `false`  | Whether the search bar is open. Without the command `search` it is always `false`                     |
| `[(sidePanelOpen)]` | `boolean`               | `false`  | Whether the panel of the app is open. The button shows it and changes it; the app shows the panel     |

| Output             | Gives        | When                                                                   |
| :----------------- | :----------- | :--------------------------------------------------------------------- |
| `(fileOpened)`     | `File`       | The reader chose a file. The app opens it, by giving it to the viewer  |
| `(downloadFailed)` | `WjPdfError` | The file that the reader asked for here could not be given             |

| Method         | What it does                                                                                              |
| :------------- | :-------------------------------------------------------------------------------------------------------- |
| `openSearch()` | Opens the search bar, puts the cursor in its field and selects the text, also when it is already open     |

### `WjPdfSidePanel`

`<wj-pdf-side-panel>` has the thumbnails and the outline in tabs. See [The side panel](../toolbar/ready/#the-side-panel).

| Input             | Type                                     | Default                     | What it is                                                         |
| :---------------- | :--------------------------------------- | :-------------------------- | :----------------------------------------------------------------- |
| `[viewer]`        | `WjPdfViewer`                            | Required                    | The viewer of the document                                         |
| `[tabs]`          | `readonly WjPdfSidePanelTab[]`           | `['thumbnails', 'outline']` | The tabs there are, in this order. With one, there are no buttons  |
| `[(tab)]`         | `WjPdfSidePanelTab`                      | `'thumbnails'`              | The tab that is shown. The first one, when it is not among `tabs`  |
| `[(openEntries)]` | `ReadonlySet<WjPdfOutlineEntry> \| null` | `null`                      | As in `WjPdfOutline`                                               |

### `WjPdfSidePanelTab`

| Value          | Shows                       |
| :------------- | :-------------------------- |
| `'thumbnails'` | the pages, small, in a list |
| `'outline'`    | the outline of the document |

### `WjPdfThumbnails`

`<wj-pdf-thumbnails>` shows a small drawing of each page. See [Thumbnails](../reading/thumbnails/).

| Input      | Type          | Default  | What it is                 |
| :--------- | :------------ | :------- | :------------------------- |
| `[viewer]` | `WjPdfViewer` | Required | The viewer of the document |

### `WjPdfOutline`

`<wj-pdf-outline>` shows the outline of the document as a tree. See [Outline](../reading/outline/).

| Input             | Type                                     | Default  | What it is                                                                        |
| :---------------- | :--------------------------------------- | :------- | :-------------------------------------------------------------------------------- |
| `[viewer]`        | `WjPdfViewer`                            | Required | The viewer of the document                                                        |
| `[(openEntries)]` | `ReadonlySet<WjPdfOutlineEntry> \| null` | `null`   | The entries whose children are shown. `null` is what the file asks for, and what it goes back to with another document |

## Configuration

### `provideWjPdf()`

`provideWjPdf(config: WjPdfConfig)` goes in the `providers` of the app. The viewer does not start without it.

### `WjPdfConfig`

| Property       | Type                                                   | Default  | What it is                                                                      |
| :------------- | :----------------------------------------------------- | :------- | :------------------------------------------------------------------------------ |
| `assets`       | `string`                                               | Required | The folder with the files of pdf.js. See [Install](../start/install/)           |
| `renderWorker` | `'auto' \| boolean`                                    | `'auto'` | Whether the pages are drawn in a worker, where the browser can. `false` never does |
| `commands`     | `WjPdfCommands`, or a function that gives them         | All but `openFile` and `sidePanel` | Which commands the toolbars show                                      |
| `texts`        | `Partial<WjPdfTexts>`, or a function that gives them   | English  | The texts of the toolbars and of the side panels                                                      |

The functions run where `inject()` works, and the components follow the signals that they read.

### `WjPdfCommands`

All are `boolean`, and can be missing.

| Name         | What it shows                                        | When nobody says                   |
| :----------- | :--------------------------------------------------- | :--------------------------------- |
| `sidePanel`  | The button of the side panel                         | Hidden                          |
| `search`     | The search bar and its button                        | Shown                              |
| `page`       | The page field, and the buttons to change page       | Shown                              |
| `zoom`       | The zoom list and its buttons                        | Shown                              |
| `rotation`   | The two turns, in the menu                           | Shown                              |
| `fullscreen` | The full screen                                      | Shown, with a `fullscreenElement`  |
| `download`   | The download                                         | Shown                              |
| `openFile`   | The choice of a file of the reader                   | Hidden                             |

### `WjPdfTexts`

| Name                     | In English                                    |
| :----------------------- | :-------------------------------------------- |
| `toolbar`                | `PDF toolbar`, for screen readers             |
| `previousPage`           | `Previous page`                               |
| `nextPage`               | `Next page`                                   |
| `firstPage`              | `First page`                                  |
| `lastPage`               | `Last page`                                   |
| `page`                   | `Page`, the name of the field                 |
| `pageCount`              | `of 120`: a function of the number, already written for the reader |
| `zoomOut`                | `Zoom out`                                    |
| `zoomIn`                 | `Zoom in`                                     |
| `zoom`                   | `Zoom`, the name of the list                  |
| `pageWidth`              | `Page width`                                  |
| `pageFit`                | `Whole page`                                  |
| `rotateClockwise`        | `Rotate clockwise`                            |
| `rotateCounterclockwise` | `Rotate counterclockwise`                     |
| `enterFullscreen`        | `Full screen`                                 |
| `exitFullscreen`         | `Exit full screen`                            |
| `download`               | `Download`                                    |
| `openFile`               | `Open a file`                                 |
| `menu`                   | `More commands`                               |
| `loading`                | `Loading`, the name of the line that shows how much has arrived |
| `search`                 | `Find`, the button of the search bar, and the name of the bar |
| `searchField`            | `Find in the document`                        |
| `searchCount`            | `3 of 12`: a function of the two numbers, already written for the reader |
| `searchPage`             | `page 45`, after the count, for screen readers: a function of the number |
| `noResults`              | `No results`                                  |
| `searching`              | `Searching`, while nothing is found yet       |
| `searchMissing`          | `pages not searched: 4`, after the count: a function of the number |
| `previousResult`         | `Previous result`                             |
| `nextResult`             | `Next result`                                 |
| `highlightAll`           | `Highlight all`                               |
| `matchCase`              | `Match case`                                  |
| `matchAccents`           | `Match accents`                               |
| `wholeWord`              | `Whole words`                                 |
| `closeSearch`            | `Close the search`                            |
| `sidePanel`              | `Side panel`, the button of the panel, and the name of its tabs |
| `thumbnails`             | `Pages`, the thumbnails and their tab         |
| `thumbnail`              | `Page 4`, for screen readers: a function of the number, already written as in the language |
| `outline`                | `Outline`, the outline and its tab            |
| `noOutline`              | `This document has no outline`                |
| `outlineFailed`          | `The outline cannot be read`                  |
| `document`               | `PDF document`, for screen readers, when the app gives no `label` |
| `documentPage`           | `Page 3 of 120`, for screen readers: a function of the two numbers |
| `linkToPage`             | `Page 12`, for a link that has no name: a function of the number |
| `pageNotShown`           | `This page cannot be shown`, in the place of a page that failed. With an empty text there is nothing |
| `copying`                | `Copying`, for screen readers, while the text of the whole document is read for a copy |
| `copied`                 | `Copied`, for screen readers, after it        |
| `copiedPart`             | `Copied. Pages without their text: 3`, the same when some have none: a function of the number |

### `WJ_PDF_IT`

The Italian texts: a whole `WjPdfTexts`.

## The document

### `WjPdfSource`

`string | URL | Uint8Array | WjPdfRequest`: an address, the bytes of a file, or a request.

### `WjPdfRequest`

| Property          | Type                               | What it is                                                 |
| :---------------- | :--------------------------------- | :--------------------------------------------------------- |
| `url`             | `string \| URL`                    | The address of the document                                |
| `headers`         | `Readonly<Record<string, string>>` | The headers to send. Optional                              |
| `withCredentials` | `boolean`                          | Sends the cookies to another origin too. Optional          |

### `WjPdfStatus`

| Value        | What the viewer is doing                               |
| :----------- | :----------------------------------------------------- |
| `'idle'`     | There is no document                                   |
| `'loading'`  | The document is on its way                             |
| `'password'` | It waits for the password                              |
| `'ready'`    | The document is open                                   |
| `'failed'`   | The document could not be opened: `error()` says why   |

### `WjPdfLoaded`

| Property    | Type     | What it is          |
| :---------- | :------- | :------------------ |
| `pageCount` | `number` | The number of pages |

### `WjPdfPasswordRequest`

| Member             | Type                  | What it is                                                         |
| :----------------- | :-------------------- | :----------------------------------------------------------------- |
| `reason`           | `'needed' \| 'wrong'` | Whether a password was already given                               |
| `submit(password)` | Nothing               | Answers. Only the first answer to a request counts                 |

## Page and zoom

### `WjPdfPageSize`

In CSS pixels at 100 %, as the reader sees the page: turned, when it is.

| Property | Type     | What it is |
| :------- | :------- | :--------- |
| `width`  | `number` | The width  |
| `height` | `number` | The height |

### `WjPdfZoom`

A number, where 1 is 100 %, or one of these:

| Value          | What the reader sees            |
| :------------- | :------------------------------ |
| `'page-width'` | Page 1 fills the width          |
| `'page-fit'`   | The whole current page          |

### `WjPdfRotation`

`0 | 90 | 180 | 270`: degrees, clockwise.

## Search

### `WjPdfSearch`

Signals to write, which are not inputs of the viewer:

| Signal         | Type      | At the start | What it is                                              |
| :------------- | :-------- | :----------- | :------------------------------------------------------ |
| `query`        | `string`  | `''`         | What to look for, up to 200 characters                  |
| `matchCase`    | `boolean` | `false`      | Whether `a` and `A` are different                       |
| `matchAccents` | `boolean` | `false`      | Whether `e` and `é` are different                       |
| `wholeWord`    | `boolean` | `false`      | Whether a hit inside a longer word does not count       |
| `highlightAll` | `boolean` | `true`       | Marks every hit, and not only the current one           |

Signals to read:

| Signal      | Type                  | What it is                                                                             |
| :---------- | :-------------------- | :------------------------------------------------------------------------------------- |
| `hits()`    | `readonly WjPdfHit[]` | In the order of the document. While the search goes on, those found until now          |
| `current()` | `number \| null`      | The place in `hits()` of the current one, from 0                                       |
| `status()`  | `WjPdfSearchStatus`   | Whether the search goes on                                                             |
| `missing()` | `number`              | How many pages could not be searched, or not whole: they may have more hits            |

| Method       | What it does                                                                              |
| :----------- | :---------------------------------------------------------------------------------------- |
| `next()`     | Goes to the next hit, or from the last one to the first. The first time, from the current page |
| `previous()` | Goes to the hit before, or from the first one to the last                                 |

### `WjPdfHit`

| Property | Type     | What it is                                                                                             |
| :------- | :------- | :----------------------------------------------------------------------------------------------------- |
| `page`   | `number` | From 1                                                                                                 |
| `start`  | `number` | Where it begins, in characters of the text of the page as pdf.js reads it: another version may count differently |
| `end`    | `number` | After the last character                                                                               |

### `WjPdfSearchStatus`

| Value         | What it is                                        |
| :------------ | :------------------------------------------------ |
| `'idle'`      | There is no query, or no open document            |
| `'searching'` | Not all pages are searched yet                    |
| `'done'`      | All pages are searched, but for those `missing()`. Also of a query that is too long, with no hits |

## Outline

### `WjPdfDocumentOutline`

| Signal      | Type                           | What it is                                                                          |
| :---------- | :----------------------------- | :---------------------------------------------------------------------------------- |
| `status()`  | `WjPdfOutlineStatus`           | Whether it is read                                                                  |
| `entries()` | `readonly WjPdfOutlineEntry[]` | Those of the first level. Empty until it is `'ready'`, and without an outline       |
| `current()` | `WjPdfOutlineEntry \| null`    | The entry of the current page. `null` when there is none, or it is not known yet    |

| Method          | Gives                         | What it does                                                                                |
| :-------------- | :---------------------------- | :------------------------------------------------------------------------------------------ |
| `load()`        | Nothing                       | Reads the outline of this document, and of those that come after it. After a failure, tries again |
| `pageOf(entry)` | `number \| null \| undefined` | The page of an entry, from 1. `null` when it goes to none, `undefined` when it is not known yet |
| `goTo(entry)`   | Nothing                       | Goes to the place of an entry in the document, if it has one                                |

### `WjPdfOutlineEntry`

The same object for as long as the document is open.

| Property   | Type                           | What it is                                                                                  |
| :--------- | :----------------------------- | :------------------------------------------------------------------------------------------ |
| `title`    | `string`                       | On one line, and never longer than 500 characters. It may be empty                          |
| `bold`     | `boolean`                      | Whether the file wants it bold                                                              |
| `italic`   | `boolean`                      | Whether the file wants it italic                                                            |
| `url`      | `string \| null`               | An address outside the document, already checked. Open it in a new tab, with `noopener`     |
| `open`     | `boolean`                      | Whether the file asks to show its children from the start                                   |
| `children` | `readonly WjPdfOutlineEntry[]` | The entries under it                                                                        |

### `WjPdfOutlineStatus`

| Value       | What it is                                              |
| :---------- | :------------------------------------------------------ |
| `'idle'`    | There is no document, or nobody asked with `load()`     |
| `'loading'` | It is on its way                                        |
| `'ready'`   | It is read, also when the document has none             |
| `'failed'`  | It cannot be read                                       |

## Errors

### `WjPdfError`

An `Error`. Its message and its `cause` have the addresses without query, fragment, user name and password.

| Property     | Type                  | What it is                                         |
| :----------- | :-------------------- | :------------------------------------------------- |
| `kind`       | `WjPdfErrorKind`      | What happened                                      |
| `httpStatus` | `number \| undefined` | The answer of the server, when there was one       |

### `WjPdfErrorKind`

| Value       | What happened                                                          |
| :---------- | :--------------------------------------------------------------------- |
| `'network'` | The file did not arrive, or not all of it                              |
| `'invalid'` | The file is not a PDF, or it is damaged                                |
| `'version'` | The files of pdf.js that the app serves are of another version         |
| `'unknown'` | Something else: `cause` has the error of pdf.js                        |

### `WjPdfPageFailed`

| Property | Type      | What it is                               |
| :------- | :-------- | :--------------------------------------- |
| `page`   | `number`  | The page that was not drawn, from 1      |
| `cause`  | `unknown` | The error                                |
