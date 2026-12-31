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
| `[(scroll)]`     | `WjPdfScroll`         | `'vertical'`   | How the pages follow each other. See [Pages side by side, and the grid](../reading/page-and-zoom/#pages-side-by-side-and-the-grid) |
| `[(spread)]`     | `WjPdfSpread`         | `'none'`       | The pages in pairs, when the scroll is `'vertical'` or `'page'`                                   |
| `[(rotation)]`   | `WjPdfRotation`       | `0`            | Turns every page clockwise, on top of the rotation in the file                             |
| `[(pointerTool)]` | `WjPdfPointerTool`   | `'text'`       | What the pointer does on the pages: it selects the text, or it moves the document. See [The hand](../reading/page-and-zoom/#the-hand) |
| `[wheelZoom]`    | `boolean`             | `true`         | Ctrl and the wheel, or a pinch on a trackpad, zoom the document. `false` leaves them to the browser |
| `[textLinks]`    | `boolean \| undefined` | `undefined`  | The addresses that are written in the text are links. When it is `undefined`, `defaults` decide, and without them it is off. See [Addresses in the text](../reading/links-and-text/#addresses-in-the-text) |
| `[pageColors]`   | `WjPdfPageColors \| null \| undefined` | `undefined` | Two colours for the pages on the screen. `null` is for the colours of the file. When it is `undefined`, `defaults` decide, and without them it is `null`. See [The colours of the pages](../look/colours/#the-colours-of-the-pages) |
| `[printOptions]` | `WjPdfPrintOptions \| null` | `null`    | What to print, and how, when `print()` does not say it. See [Print](../document/print/) |
| `[label]`        | `string \| null`      | `null`         | The name of the document for screen readers. Without one it is the text `document`. See [Accessibility](../reading/accessibility/) |

Outputs:

| Output               | Gives                  | When                                                 |
| :------------------- | :--------------------- | :--------------------------------------------------- |
| `(loaded)`           | `WjPdfLoaded`          | The document is open                                 |
| `(failed)`           | `WjPdfError`           | The document could not be opened                     |
| `(passwordRequired)` | `WjPdfPasswordRequest` | A password is needed, or the one given was wrong     |
| `(pageFailed)`       | `WjPdfPageFailed`      | A page could not be drawn. The others go on, but a print stops |
| `(printed)`          | `WjPdfPrinted`         | The print window was asked for                       |

Signals to read:

| Signal            | Type                 | What it is                                                                        |
| :---------------- | :------------------- | :-------------------------------------------------------------------------------- |
| `status()`        | `WjPdfStatus`        | What the viewer is doing                                                          |
| `error()`         | `WjPdfError \| null` | Why the document could not be opened                                              |
| `pageCount()`     | `number`             | The number of pages, 0 until the document is open                                 |
| `progress()`      | `number \| null`     | How much of the file has arrived, from 0 to 1, or `null` when it is not known     |
| `effectiveZoom()` | `number`             | The zoom in use, where 1 is 100 %, also when `zoom` is a word                     |
| `place()`         | `WjPdfPlace \| null` | Where the reader is, for `goTo()`. `null` without an open document. See [The place found again](../reading/place/) |
| `canGoBack()`     | `boolean`            | There is a place that `back()` goes to                                            |
| `hasNext()`       | `boolean`            | There is a page, or a row of pages, that `goToNext()` goes to                     |
| `hasPrevious()`   | `boolean`            | There is a page, or a row of pages, that `goToPrevious()` goes to                 |
| `presenting()`    | `boolean`            | The pages are on the whole screen, one at a time. See [Presentation](../reading/presentation/) |
| `canPresent()`    | `boolean`            | The browser has the whole screen for the viewer: an iPhone does not               |
| `downloading()`   | `boolean`            | A download is on its way                                                          |
| `printing()`      | `WjPdfPrintProgress \| null` | The pages that are being prepared for the print, or `null`                 |
| `focused()`       | `boolean`            | The focus of the keyboard is in the viewer                                        |
| `properties()`    | `WjPdfFileProperties \| null` | What the file says of itself. `null` until it is read, just after the first page, as the next three. See [Properties and signatures](../document/properties/) |
| `pageLabels()`    | `readonly string[] \| null` | The names of the pages, such as `iv`, with an empty text where there is none. Empty when they say no more than the numbers |
| `fileSignatures()` | `readonly WjPdfFileSignature[] \| null` | The digital signatures, as the file tells them. **Nothing of them is checked** |
| `attachments()`   | `readonly WjPdfAttachment[] \| null` | The files that are inside the document. See [Attachments](../document/attachments/) |
| `fileLayers()`    | `readonly WjPdfFileLayerEntry[] \| null` | The parts of the pages that can be hidden, with their titles. See [Layers of the document](../document/layers/) |

What is not a signal:

| Member   | Type          | What it is                                                     |
| :------- | :------------ | :------------------------------------------------------------- |
| `search` | `WjPdfSearch` | Looks for a text in the document. See [Search](../reading/search/) |
| `outline` | `WjPdfDocumentOutline` | The table of contents that is in the document. See [Outline](../reading/outline/) |
| `notes` | `WjPdfNotes` | The notes over the document. See [Notes](../reading/notes/) |

Methods:

| Method                  | Gives                         | What it does                                                                                         |
| :---------------------- | :---------------------------- | :--------------------------------------------------------------------------------------------------- |
| `goTo(page, position?, options?)` | Nothing             | Goes to a page, from 1, and to a part of its height, from 0 to 1. The options are `WjPdfGoToOptions` |
| `goToNext()`            | `boolean`                     | Goes to the next page, or to the next row when the pages are side by side, and says whether there was one |
| `goToPrevious()`        | `boolean`                     | Goes to the page before, or to the row before                                                        |
| `present()`             | `Promise<boolean>`            | Shows the pages on the whole screen, one at a time, and says whether it did. See [Presentation](../reading/presentation/) |
| `stopPresenting()`      | Nothing                       | Ends the presentation                                                                                |
| `back()`                | `boolean`                     | Goes back to where the last jump of the reader began, and says whether there was one. See [The way back](../reading/place/#the-way-back) |
| `selectAll()`           | Nothing                       | Selects the whole document, as `Ctrl+A` does with the focus in the viewer. See [Selecting and copying](../reading/links-and-text/#selecting-and-copying) |
| `download(fileName?, options?)` | `Promise<boolean>`    | Gives the file to the reader, with the notes when `notes` is `true`, and says whether it did. See [Download](../document/download/) |
| `print(options?)`       | `Promise<boolean>`            | Prepares the pages and opens the print window, and says whether it did. See [Print](../document/print/) |
| `cancelPrint()`         | Nothing                       | Stops the pages that are being prepared for the print                                                |
| `pagesToPrint(options?)` | `readonly number[]`         | The pages that `print()` would print with these options, from 1                                      |
| `getData()`             | `Promise<Uint8Array \| null>` | The bytes of the file, as it was opened. `null` without a document, or when it is closed meanwhile   |
| `pageSize(page)`        | `WjPdfPageSize \| null`      | The size of a page, from 1. That of page 1 until it has arrived; `null` when there is no such page    |
| `drawThumbnail(page, host)` | `() => void`             | Keeps a small drawing of a page in an element of yours. Call what it gives to take it away. See [Thumbnails](../reading/thumbnails/) |
| `getAttachment(id)`     | `Promise<Uint8Array \| null>` | The bytes of an attachment. `null` when the document does not have it, or is closed meanwhile        |
| `downloadAttachment(id, fileName?)` | `Promise<boolean>` | Gives an attachment to the reader, with its own name when there is no other one, and says whether it did |
| `setFileLayer(id, visible)` | Nothing                   | Shows a layer of the document or hides it, in the pages, in the thumbnails and in the print          |
| `resetFileLayers()`     | Nothing                       | Shows the layers as the file says                                                                    |

`download()` and `getData()` wait for the whole file, and fail with a `WjPdfError` when nothing more arrives. `print()` fails with one when a page cannot be printed.

### `WjPdfToolbar`

`<wj-pdf-toolbar>` has the commands of a viewer. See [The toolbar](../toolbar/ready/).

| Input                 | Type                    | Default  | What it is                                                                                            |
| :-------------------- | :---------------------- | :------- | :---------------------------------------------------------------------------------------------------- |
| `[viewer]`            | `WjPdfViewer`           | Required | The viewer that it commands                                                                           |
| `[commands]`          | `WjPdfCommands \| null` | `null`   | Which commands it shows. `provideWjPdf()` decides those that are not named                            |
| `[fullscreenElement]` | `HTMLElement \| null`   | `null`   | What to show on the whole screen: the element with the toolbar and the viewer. Without it there is no such command |
| `[fileName]`          | `string \| null`        | `null`   | The name of the downloaded file. Without it, the one in the address when it ends in `.pdf`, or `document.pdf` |
| `[downloadNotes]`     | `boolean`               | `true`   | Whether the downloaded file has the [notes](../reading/notes/#a-pdf-with-the-notes) that are shown      |
| `[noteTools]`         | `readonly WjPdfNoteButton[] \| null` | `null` | Which buttons for the notes it shows with the command `notes`, in this order. Without it, all |
| `[(signatures)]` | `readonly WjPdfSignature[]` | `[]` | The [signatures](../reading/notes/#the-signatures) that the reader has kept. The app saves them |
| `[(searchOpen)]`    | `boolean`               | `false`  | Whether the search bar is open. Without the command `search` it is always `false`                     |
| `[(propertiesOpen)]` | `boolean`              | `false`  | Whether the window with the properties of the document is open, also without the command `properties` |
| `[(sidePanelOpen)]` | `boolean`               | `false`  | Whether the panel of the app is open. The button shows it and changes it; the app shows the panel     |

| Output             | Gives        | When                                                                   |
| :----------------- | :----------- | :--------------------------------------------------------------------- |
| `(fileOpened)`     | `File`       | The reader chose a file. The app opens it, by giving it to the viewer  |
| `(downloadFailed)` | `WjPdfError` | The file that the reader asked for here could not be given             |
| `(printFailed)`    | `WjPdfError` | The document that the reader wanted to print from here could not be prepared |

| Method         | What it does                                                                                              |
| :------------- | :-------------------------------------------------------------------------------------------------------- |
| `openSearch()` | Opens the search bar, puts the cursor in its field and selects the text, also when it is already open     |

### `WjPdfSidePanel`

`<wj-pdf-side-panel>` has the thumbnails, the outline, the notes, the attachments and the layers of the document in tabs. See [The side panel](../toolbar/ready/#the-side-panel).

| Input             | Type                                     | Default                     | What it is                                                         |
| :---------------- | :--------------------------------------- | :-------------------------- | :----------------------------------------------------------------- |
| `[viewer]`        | `WjPdfViewer`                            | Required                    | The viewer of the document                                         |
| `[tabs]`          | `readonly WjPdfSidePanelTab[]`           | `['thumbnails', 'outline']` | The tabs there are, in this order. With one, there are no buttons  |
| `[(tab)]`         | `WjPdfSidePanelTab`                      | `'thumbnails'`              | The tab that is shown. The first one, when it is not among `tabs`  |
| `[(openEntries)]` | `ReadonlySet<WjPdfOutlineEntry> \| null` | `null`                      | As in `WjPdfOutline`                                               |
| `[noteLayers]`    | `boolean`                                | `true`                      | As `layers` in `WjPdfNotesPanel`                                   |

### `WjPdfSidePanelTab`

| Value          | Shows                       |
| :------------- | :-------------------------- |
| `'thumbnails'` | the pages, small, in a list |
| `'outline'`    | the outline of the document |
| `'notes'`      | the layers and the notes    |
| `'attachments'` | the files that are inside the document |
| `'fileLayers'` | the layers of the document  |

### `WjPdfNotesPanel`

`<wj-pdf-notes>` has the layers of the notes, and the notes in them. See [The panel of the notes](../reading/notes/#the-panel-of-the-notes).

| Input      | Type          | Default  | What it is                                                                       |
| :--------- | :------------ | :------- | :------------------------------------------------------------------------------- |
| `[viewer]` | `WjPdfViewer` | Required | The viewer of the document                                                       |
| `[layers]` | `boolean`     | `true`   | Whether the reader sees the layers, and may move a note from one to another      |

### `WjPdfThumbnails`

`<wj-pdf-thumbnails>` shows a small drawing of each page. See [Thumbnails](../reading/thumbnails/).

| Input      | Type          | Default  | What it is                 |
| :--------- | :------------ | :------- | :------------------------- |
| `[viewer]` | `WjPdfViewer` | Required | The viewer of the document |

### `WjPdfProperties`

`<wj-pdf-properties>` lists what the file says of itself, with its signatures. See [Properties and signatures](../document/properties/).

| Input      | Type          | Default  | What it is                 |
| :--------- | :------------ | :------- | :------------------------- |
| `[viewer]` | `WjPdfViewer` | Required | The viewer of the document |

### `WjPdfAttachments`

`<wj-pdf-attachments>` lists the files that are inside the document, and downloads them. See [Attachments](../document/attachments/).

| Input      | Type          | Default  | What it is                 |
| :--------- | :------------ | :------- | :------------------------- |
| `[viewer]` | `WjPdfViewer` | Required | The viewer of the document |

### `WjPdfFileLayers`

`<wj-pdf-file-layers>` shows and hides the layers of the document. See [Layers of the document](../document/layers/).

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
| `commands`     | `WjPdfCommands`, or a function that gives them         | All but `openFile`, `sidePanel` and `notes` | Which commands the toolbars show                                      |
| `texts`        | `Partial<WjPdfTexts>`, or a function that gives them   | English  | The texts of the toolbars and of the side panels                                                      |
| `defaults`     | `WjPdfDefaults`, or a function that gives them         | None     | What each viewer does when its own inputs say nothing |

The functions run where `inject()` works, and the components follow the signals that they read.

### `WjPdfDefaults`

| Property       | Type                | What it is                                                           |
| :------------- | :------------------ | :------------------------------------------------------------------- |
| `printOptions` | `WjPdfPrintOptions` | What to print, and how. Each option counts alone                     |
| `textLinks`    | `boolean`           | The addresses that are written in the text are links                 |
| `pageColors`   | `WjPdfPageColors \| null` | Two colours for the pages on the screen                        |
| `zoom`         | `WjPdfZoom`         | The zoom that a viewer begins with. A later change does not move a reader |
| `scroll`       | `WjPdfScroll`       | How the pages follow each other when a viewer begins. A later change does not move a reader |
| `spread`       | `WjPdfSpread`       | The pages in pairs when a viewer begins. A later change does not move a reader |
| `pointerTool`  | `WjPdfPointerTool`  | What the pointer does when a viewer begins. A later change does not move a reader |

### `WjPdfCommands`

All are `boolean`, and can be missing.

| Name         | What it shows                                        | When nobody says                   |
| :----------- | :--------------------------------------------------- | :--------------------------------- |
| `sidePanel`  | The button of the side panel                         | Hidden                          |
| `back`       | "Go back", in the menu                               | Shown                              |
| `search`     | The search bar and its button                        | Shown                              |
| `page`       | The page field, and the buttons to change page       | Shown                              |
| `zoom`       | The zoom list and its buttons                        | Shown                              |
| `rotation`   | The two turns, in the menu                           | Shown                              |
| `layout`     | The scroll and the pages side by side, two lists in the menu | Shown                      |
| `pointerTool` | "Hand tool", in the menu, where there is a mouse or a trackpad | Shown                  |
| `notes`      | The tools for the notes, the undo and the redo       | Hidden                             |
| `fullscreen` | The full screen                                      | Shown, with a `fullscreenElement`  |
| `present`    | "Present", in the menu, where the browser can        | Shown                              |
| `print`      | The print, with its key `Ctrl+P` or `⌘P`             | Shown                              |
| `download`   | The download                                         | Shown                              |
| `properties` | The window with the properties of the document, in the menu | Shown                       |
| `openFile`   | The choice of a file of the reader                   | Hidden                             |

### `WjPdfTexts`

| Name                     | In English                                    |
| :----------------------- | :-------------------------------------------- |
| `toolbar`                | `PDF toolbar`, for screen readers             |
| `previousPage`           | `Previous page`                               |
| `nextPage`               | `Next page`                                   |
| `goBack`                 | `Go back`, to where the last jump began       |
| `firstPage`              | `First page`                                  |
| `lastPage`               | `Last page`                                   |
| `page`                   | `Page`, the name of the field                 |
| `pageCount`              | `of 120`: a function of the number, already written for the reader |
| `namedPageCount`         | `(4 of 120)`, the same when the pages have names: a function of the two numbers |
| `namedPage`              | `Page iv, 4 of 120`, for screen readers, a page or a thumbnail with a name: a function of the name and the two numbers |
| `zoomOut`                | `Zoom out`                                    |
| `zoomIn`                 | `Zoom in`                                     |
| `zoom`                   | `Zoom`, the name of the list                  |
| `automaticZoom`          | `Automatic`                                   |
| `pageWidth`              | `Page width`                                  |
| `pageFit`                | `Whole page`                                  |
| `rotateClockwise`        | `Rotate clockwise`                            |
| `rotateCounterclockwise` | `Rotate counterclockwise`                     |
| `handTool`               | `Hand tool`                                   |
| `scroll`                 | `Scroll`                                      |
| `verticalScroll`         | `Vertical`                                    |
| `horizontalScroll`       | `Horizontal`                                  |
| `wrappedScroll`          | `Grid`                                        |
| `pageScroll`             | `One page at a time`                          |
| `spread`                 | `Pages side by side`                          |
| `noSpread`               | `None`                                        |
| `oddSpread`              | `Odd on the left`                             |
| `evenSpread`             | `Even on the left`                            |
| `enterFullscreen`        | `Full screen`                                 |
| `exitFullscreen`         | `Exit full screen`                            |
| `present`                | `Present`                                     |
| `endPresentation`        | `End the presentation`, the button of the viewer that ends it |
| `print`                  | `Print`                                       |
| `printing`               | `Preparing page 12 of 99`: a function of the two numbers, already written for the reader |
| `printReady`             | `The pages are ready to print`, for screen readers |
| `printMany`              | `Preparing 1,200 pages takes time and a lot of memory.`, before a print of over 500 pages: a function of the number |
| `printOrDownload`        | `It is better to download the file, and to print that.`, after it, when there is the download |
| `download`               | `Download`                                    |
| `openFile`               | `Open a file`                                 |
| `properties`, `closeProperties` | `Document properties` and `Close`, the window and its button |
| `fileTitle`, `fileAuthor`, `fileSubject`, `fileKeywords` | `Title`, `Author`, `Subject` and `Keywords`, its first rows |
| `fileProgram`, `fileProducer`, `fileCreated`, `fileModified` | `Written with`, `PDF made with`, `Created` and `Changed` |
| `fileVersion`, `fileSize`, `filePages`, `filePageSize` | `PDF version`, `Size of the file`, `Pages` and `Size of this page` |
| `fileForm`, `fileTags`, `yes`, `no` | `Form` and `Tags for screen readers`, with `Yes` or `No` |
| `pageSize`               | `210 × 297 mm (A4)`: a function of the two numbers and of the paper, which can be `null` |
| `fileSignatures`         | `Signatures`, the list of those of the file   |
| `signaturesNotVerified`  | `Not verified by this viewer`, always above them: do not take it away |
| `signatureNotRead`       | `The file has a place for a signature, or a signature that cannot be read.` |
| `signerName`, `signedAt`, `signatureReason`, `signatureLocation` | `Name in the file`, `Date`, `Reason` and `Place`, the rows of a signature |
| `changedAfter`           | `Something was added after it`, with `Yes`: without it there is no row |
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
| `notes` | `Notes`, the button that opens the tools for the notes, where the toolbar is narrow, and the list of the notes with its tab |
| `noteLayers`, `addLayer` | `Layers`, the name of their list, and `Add a layer`, its button |
| `showLayer`, `lockLayer`, `layerMenu` | `Show the layer`, `Lock the layer` and `Options of the layer`, the buttons of each one. For screen readers the name of the layer comes after |
| `fixedLayer` | `This layer cannot be changed`, for one that the app keeps as it is |
| `renameLayer`, `raiseLayer`, `lowerLayer`, `deleteLayer` | `Rename`, `Move up`, `Move down` and `Delete the layer`, in its menu |
| `layerName` | `Name of the layer`, the field with the new name |
| `noNotes` | `There are no notes`, in the place of their list |
| `notesOfPage` | `Page 3`, over the notes of a page: a function of the number, already written as in the language |
| `moreNotes` | `Show more`, after the last of the notes that are shown |
| `noteMenu`, `moveNoteTo` | `Options of the note`, its button, and `Move to`, over the names of the other layers |
| `layerDeleted`, `moved` | `Layer deleted` and `Moved`: what was done, for screen readers |
| `highlightTool`, `textTool`, `drawingTool` | `Highlight`, `Write` and `Draw`, the buttons of the tools |
| `addPicture`, `pictureNotAdded` | `Add a picture`, the button, and what it says of a file that it cannot add |
| `addSignature`, `signatureNotAdded` | `Add a signature`, the button and the title of its window, and what it says when there is no room |
| `signatures`, `deleteSignature` | `Kept signatures`, the name of their list, and `Delete`, before the name of one |
| `signatureWay`, `drawSignature`, `typeSignature`, `loadSignature` | `How to make it`, over `Draw`, `Type` and `Picture` |
| `signaturePad`, `clearSignature` | `Draw here with the mouse, a pen or a finger`, and `Clear`, its button |
| `signatureText`, `choosePicture`, `pictureNotRead` | `Your name`, `Choose a picture`, and what it says of a file that is not one |
| `signatureColor`, `signatureName`, `signature` | `Ink`, `Description` and `Signature`, the usual description |
| `keepSignature`, `placeSignature`, `cancel` | `Keep it in the list`, `Add` and `Cancel` |
| `noteColor`, `noteThickness`, `noteOpacity`, `noteSize` | `Colour`, `Thickness`, `Opacity` and `Size`, what a new note begins with |
| `undo`, `redo` | `Undo` and `Redo`, the buttons for the notes |
| `outline`                | `Outline`, the outline and its tab            |
| `noOutline`              | `This document has no outline`                |
| `outlineFailed`          | `The outline cannot be read`                  |
| `attachments`, `noAttachments` | `Attachments`, the name of their list and of its tab, and `This document has no attachments` |
| `attachmentFailed`, `attachmentLocked` | `It could not be downloaded` and `It needs a password, which this viewer cannot ask for`, under the name of one |
| `fileLayers`, `noFileLayers` | `Layers of the document`, the name of their list and of its tab, and `This document has no layers` |
| `document`               | `PDF document`, for screen readers, when the app gives no `label` |
| `documentPage`           | `Page 3 of 120`, for screen readers: a function of the two numbers |
| `documentPages`          | `Pages 2 and 3 of 120`, for screen readers, when the reader turns the pages: a function of the three numbers |
| `linkToPage`             | `Page 12`, for a link that has no name: a function of the number |
| `pageNotShown`           | `This page cannot be shown`, in the place of a page that failed. With an empty text there is nothing |
| `noteLayer`              | `Notes`, the name of a layer of notes that has none |
| `highlightNote`, `textNote`, `drawingNote`, `pictureNote` | `Highlight`, `Text note`, `Drawing` and `Picture`: what a note is, for screen readers |
| `highlighted`, `noteDeleted`, `undone`, `redone` | `Highlighted`, `Note deleted`, `Undone` and `Redone`: what was done, for screen readers |
| `notHighlighted` | `Not highlighted: select less text`, for screen readers, when some selected pages are not ready |
| `written` | `Written`, for screen readers, when a text of the reader is on the page |
| `notWritten` | `Not written: there is no room for more`, for screen readers, when a text has no room |
| `notDrawn` | `Not drawn: there is no room for more`, for screen readers, when a line has no room |
| `noteTools` | `Selected note`, the name of its bar for screen readers |
| `smallerNote`, `largerNote`, `noteComment`, `deleteNote` | `Smaller`, `Larger`, `Comment` and `Delete the note`, its buttons |
| `yellow`, `green`, `blue`, `pink`, `coral`, `black`, `red` | `Yellow`, `Green`, `Blue`, `Pink`, `Coral`, `Black` and `Red`, the colours of a note |
| `otherColor` | `Another colour`: that of a note, when it is none of these |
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

### `WjPdfAttachment`

A file that is inside the document. **Nothing checks what is in it**: see [Attachments](../document/attachments/).

| Property      | Type             | What it is                                                                   |
| :------------ | :--------------- | :--------------------------------------------------------------------------- |
| `id`          | `string`         | What `getAttachment()` and `downloadAttachment()` want. Good only for this document |
| `name`        | `string`         | The name of the file, without folders and without letters that cannot be seen |
| `description` | `string \| null` | As the author wrote it                                                       |

### `WjPdfFileLayerEntry`

A `WjPdfFileLayer` or a `WjPdfFileLayerGroup`: `kind` says which one. See [Layers of the document](../document/layers/).

### `WjPdfFileLayer`

A part of the pages that can be hidden.

| Property      | Type                             | What it is                                                     |
| :------------ | :------------------------------- | :------------------------------------------------------------- |
| `kind`        | `'layer'`                        |                                                                |
| `id`          | `string`                         | What `setFileLayer()` wants. Good only for this document       |
| `name`        | `string \| null`                 | `null` when the file gives none                                |
| `visible`     | `boolean`                        | Whether it is shown                                            |
| `isOneOfMany` | `boolean`                        | Whether showing it hides the others of its group               |
| `children`    | `readonly WjPdfFileLayerEntry[]` | Always empty today: pdf.js does not tell which layers are under another one |

### `WjPdfFileLayerGroup`

A title over some layers.

| Property   | Type                             | What it is                                                   |
| :--------- | :------------------------------- | :----------------------------------------------------------- |
| `kind`     | `'group'`                        |                                                              |
| `name`     | `string \| null`                 | `null` for the layers that the file does not put in an order |
| `children` | `readonly WjPdfFileLayerEntry[]` | What is under it                                             |

### `WjPdfFileProperties`

What the file says of itself. Nobody checks it. What is not in the file is `null`.

| Property        | Type             | What it is                                                         |
| :-------------- | :--------------- | :----------------------------------------------------------------- |
| `title`, `author`, `subject`, `keywords` | `string \| null` | As the author wrote them                  |
| `program`       | `string \| null` | The program the document was written with                          |
| `producer`      | `string \| null` | The one that made the PDF of it                                    |
| `created`, `modified` | `Date \| null` | When                                                           |
| `version`       | `string \| null` | The version of the format, such as `1.7`                           |
| `size`          | `number \| null` | The size of the file, in bytes                                     |
| `hasForm`       | `boolean`        | Whether it has a form. A place for a signature on a page is one    |
| `hasSignatures` | `boolean`        | Whether it has a signature, or a place for one                     |
| `isTagged`      | `boolean`        | Whether it tells screen readers what is a title, a list or a table |

### `WjPdfFileSignature`

A digital signature, as the file tells it. **Nothing of it is checked**: see [Properties and signatures](../document/properties/#the-signatures).

| Property          | Type              | What it is                                                                 |
| :---------------- | :---------------- | :------------------------------------------------------------------------- |
| `id`              | `string`          | Different for each one, for a `track`                                      |
| `name`            | `string \| null`  | What the file writes, which is not the name in the certificate             |
| `date`            | `Date \| null`    | When, as the file writes it                                                |
| `reason`, `location` | `string \| null` | Why and where, as the file writes them                                   |
| `changedAfter`    | `boolean`         | Whether something was added to the file after it, a second signature included. **`false` does not mean that the file is as it was signed** |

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
| `'page-width'` | Page 1 fills the width, or two pages do when they are side by side |
| `'page-fit'`   | The whole current page, and the one beside it. In the grid, the whole page 1 |
| `'auto'`       | As `'page-width'`, but never over 125 % |

### `WjPdfPlace`

| Property   | Type     | What it is                                                        |
| :--------- | :------- | :---------------------------------------------------------------- |
| `page`     | `number` | From 1                                                            |
| `position` | `number` | The part of the height of the page, from 0 to 1, as it is turned now |

### `WjPdfGoToOptions`

| Property   | Type      | At the start | What it is                                    |
| :--------- | :-------- | :----------- | :-------------------------------------------- |
| `remember` | `boolean` | `false`      | `back()` returns from here, as after a link   |

### `WjPdfRotation`

`0 | 90 | 180 | 270`: degrees, clockwise.

### `WjPdfScroll`

| Value        | What the reader sees                                    |
| :----------- | :------------------------------------------------------ |
| `'vertical'` | The pages one under the other                           |
| `'horizontal'` | All the pages in one row, that scrolls to the side    |
| `'wrapped'`  | A grid: in each row as many pages as there is room for  |
| `'page'`     | One page at a time, or a pair, that the reader turns     |

### `WjPdfSpread`

It counts when the scroll is `'vertical'` or `'page'`.

| Value    | What the reader sees                                 |
| :------- | :--------------------------------------------------- |
| `'none'` | One page in each row                                 |
| `'odd'`  | Pages 1 and 2, then 3 and 4                          |
| `'even'` | Page 1 alone, then 2 and 3, as in a book with a cover |

### `WjPdfPointerTool`

| Value    | What the pointer does on the pages                                  |
| :------- | :------------------------------------------------------------------ |
| `'text'` | It selects the text                                                 |
| `'hand'` | It moves the document. The links and the notes work as before       |

### `WjPdfPageColors`

Any colour of CSS. One that is partly transparent is taken over white.

| Property     | Type     | What it is                                  |
| :----------- | :------- | :------------------------------------------ |
| `background` | `string` | What becomes of white: the paper            |
| `foreground` | `string` | What becomes of black: the letters          |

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

## Notes

See [Notes](../reading/notes/).

### `WjPdfNotes`

`viewer.notes`. Signals to read:

| Signal | Type | What it is |
| :- | :- | :- |
| `layers()` | `readonly WjPdfNoteLayer[]` | From the lowest to the highest |
| `notes()` | `readonly WjPdfNote[]` | Those of all the layers. In a layer, the last one is over the others |
| `currentLayer()` | `string \| null` | The layer where the reader writes. With `null`, the next note without a layer makes one |
| `canUndo()` | `boolean` | There is a step to undo |
| `canRedo()` | `boolean` | There is a step to make again |
| `unsaved()` | `boolean` | There is something to save |
| `incomplete()` | `boolean` | An `apply()` refused its data or left something out: saving now would lose it. Ends when other data takes the place of all the notes, or with `markSaved()` |

Signals to write:

| Signal | Type | What it is |
| :- | :- | :- |
| `tool` | `WjPdfNoteTool \| null` | What the reader is writing with. `null` again with `Escape` and with another document |
| `author` | `string \| null` | Written in each new note of the reader. It stays with another document |
| `style` | `WjPdfNoteStyle` | What a new note begins with. It stays with another document |
| `colors` | `WjPdfNoteColors` | What the reader chooses the colour from. It stays with another document |

| Method | Gives | What it does |
| :- | :- | :- |
| `setCurrentLayer(id)` | `boolean` | Chooses the layer where the reader writes, which must be open. `null` for none |
| `addLayer(layer?)` | `string \| null` | Adds a layer over the others, and gives its `id` |
| `changeLayer(id, change)` | `boolean` | Changes the name, `visible` or `access` |
| `moveLayer(id, index)` | `boolean` | Puts it at this place, from 0, the lowest |
| `removeLayer(id)` | `boolean` | Takes it away with its notes |
| `add(note)` | `string \| null` | Adds a note over the others of its layer, or of the current one, and gives its `id` |
| `addPicture(file, options?)` | `Promise<string \| null>` | Puts the PNG, the JPEG or the WebP in this `Blob` in the middle of what the reader sees, selects it, and gives its `id`. `{ alt }` describes it, and `{ width }` says how wide it is, in points. `null` when it cannot be added |
| `change(id, change)` | `boolean` | Makes all of the change, or nothing. With `layer` the note goes to another one |
| `remove(id)` | `boolean` | Takes a note away |
| `selected()` | `string \| null` | The id of the selected note, the one with the frame |
| `select(id)` | `boolean` | Selects a note, or none with `null`. `false` when there is no such note, or its layer is hidden |
| `goTo(id, options?)` | `boolean` | Brings the reader to a note, and selects it. With `{ focus: true }` the note also has the focus. `false` when there is no such note, or its layer is hidden |
| `placeAt(clientX, clientY)` | `WjPdfNotePlace \| null` | The place in the document under a point of the window, as an event gives it. `null` when the reader sees no page there, or the bar of the selected note |
| `edit(run, options?)` | Nothing | Makes one step of the undo of all that `run` does, or none with `{ undo: false }` |
| `undo()` | `boolean` | Undoes the last step that can be undone |
| `redo()` | `boolean` | Makes again the last step that was undone |
| `export(options?)` | `WjPdfNotesData \| null` | The notes as plain data, to save |
| `toPdf(options?)` | `Promise<Uint8Array \| null>` | The bytes of the file with the notes that are shown, or with those of `layers`. It waits and fails like `getData()` |
| `apply(data, options?)` | `WjPdfNotesApplied` | Puts saved notes over the document |
| `markSaved(data)` | `boolean` | Tells that this data is safe. It must be the object that `export()` gave, with all the layers |

Without a document, or when they cannot do what you ask, they change nothing and give `false` or `null`.

### `WjPdfNote`

`WjPdfHighlight | WjPdfTextNote | WjPdfDrawing | WjPdfPicture`: its `kind` says which. Each has also what every note has, [`WjPdfNoteCommon`](#wjpdfnotecommon). Places are in points, in the page before any turn, from the bottom upwards.

### `WjPdfNotePlace`

What `placeAt()` gives. With a `kind` and its words it is a text to add: `{ kind: 'text', text: 'Here', ...place }`.

| Property | Type | What it is |
| :- | :- | :- |
| `page` | `number` | From 1 |
| `x`, `y` | `number` | In points, as in a note |
| `rotation` | `WjPdfRotation` | How far the page is turned, clockwise, for who looks at it now |

### `WjPdfNoteCommon`

| Property | Type | What it is |
| :- | :- | :- |
| `id` | `string` | From 1 to 100 characters |
| `layer` | `string` | The `id` of its layer |
| `page` | `number` | From 1 |
| `comment` | `string` | Optional |
| `author` | `string` | Optional, up to 200 characters |
| `created` | `string` | A date, as `toISOString()` writes it |
| `changed` | `string` | The date of the last change |

### `WjPdfHighlight`

| Property | Type | What it is |
| :- | :- | :- |
| `kind` | `'highlight'` | |
| `color` | `string` | `#rrggbb` |
| `opacity` | `number` | From 0.05 to 1 |
| `quads` | `readonly (readonly number[])[]` | For each line 8 numbers: `x` and `y` of its top left, top right, bottom left and bottom right corner |
| `text` | `string` | The words under it |

### `WjPdfTextNote`

| Property | Type | What it is |
| :- | :- | :- |
| `kind` | `'text'` | |
| `color` | `string` | `#rrggbb` |
| `x` | `number` | The left of the first line, as the writer saw it |
| `y` | `number` | The top of the first line, as the writer saw it |
| `size` | `number` | Of the letters, from 4 to 200 |
| `rotation` | `WjPdfRotation` | How far the page was turned for who wrote it |
| `text` | `string` | A line ends only where the writer ended it |

### `WjPdfDrawing`

| Property | Type | What it is |
| :- | :- | :- |
| `kind` | `'drawing'` | |
| `color` | `string` | `#rrggbb` |
| `opacity` | `number` | From 0.05 to 1 |
| `thickness` | `number` | Of the pen, from 0.25 to 100 |
| `lines` | `readonly (readonly number[])[]` | For each line `x` and `y` in turn |

### `WjPdfPicture`

| Property | Type | What it is |
| :- | :- | :- |
| `kind` | `'picture'` | |
| `x` | `number` | The left of its box |
| `y` | `number` | The bottom of its box |
| `width` | `number` | The width of its box |
| `height` | `number` | The height of its box |
| `rotation` | `WjPdfRotation` | How far the page was turned for who put it there. The box does not turn |
| `data` | `string` | A PNG, a JPEG or a WebP as a `data:` address, in base64 |
| `alt` | `string` | What it shows, for who does not see it. Optional |

### `WjPdfNewNote`

What `add()` takes: a `WjPdfNote` that may leave out the members of [`WjPdfNoteDefault`](#wjpdfnotedefault). It has no `created` and no `changed`:

| Not in it | Why |
| :- | :- |
| `created` | The library writes it |
| `changed` | The library writes it |

### `WjPdfNoteDefault`

| Value | What it is when it is left out |
| :- | :- |
| `'id'` | A new one |
| `'layer'` | The current one, or a new one |
| `'color'` | That of `style` |
| `'opacity'` | That of `style` |
| `'size'` | That of `style` |
| `'thickness'` | That of `style` |
| `'rotation'` | 0 |

### `WjPdfNoteChange`

What `change()` takes: any member of the note, but for these. `undefined` takes away one that is optional. A member of another kind of note is refused.

| Not in it | Why |
| :- | :- |
| `id` | It never changes |
| `kind` | It never changes |
| `created` | It never changes |
| `changed` | The library writes it |

### `WjPdfNoteLayer`

| Property | Type | What it is |
| :- | :- | :- |
| `id` | `string` | From 1 to 100 characters |
| `name` | `string` | Up to 200 characters |
| `visible` | `boolean` | Whether its notes are shown |
| `access` | `WjPdfNoteAccess` | What the reader may do with its notes |

### `WjPdfNoteAccess`

It never stops the app, and protects no data.

| Value | What it is |
| :- | :- |
| `'open'` | The reader can write in it |
| `'locked'` | The reader must unlock it first |
| `'fixed'` | The reader can only hide it |

### `WjPdfNewNoteLayer`

A `WjPdfNoteLayer` where each member is optional. What is left out: a new `id`, the name `noteLayer` of the texts, visible, open.

### `WjPdfNoteLayerChange`

A `WjPdfNoteLayer` where each member is optional, without its `id`. What is left out, or `undefined`, stays as it is:

| Not in it | Why |
| :- | :- |
| `id` | It never changes |

### `WjPdfNoteColor`

| Property | Type | What it is |
| :- | :- | :- |
| `name` | `string` | What the colour is called, for the tooltip and for screen readers |
| `color` | `string` | `#rrggbb` |

### `WjPdfNoteColors`

Each member is optional. Without a list there are the five colours of the library, and with an empty one, or one with only wrong colours, there is only the colour that the note already has.

| Property | Type | At the start |
| :- | :- | :- |
| `highlight` | `readonly WjPdfNoteColor[]` | Yellow, green, blue, pink, coral: light, to read the words under them |
| `text` | `readonly WjPdfNoteColor[]` | Black, red, pink, green, blue: dark, to be seen on the paper |
| `drawing` | `readonly WjPdfNoteColor[]` | As for the text |

### `WjPdfNoteStyle`

| Property | Type | At the start |
| :- | :- | :- |
| `highlight` | `{ color, opacity }` | `#ffdd57`, 1 |
| `text` | `{ color, size }` | `#000000`, 14 |
| `drawing` | `{ color, opacity, thickness }` | `#e03131`, 1, 2 |

### `WjPdfNoteButton`

What `[noteTools]` of the toolbar takes: each [`WjPdfNoteTool`](#wjpdfnotetool), for the button that takes that tool, and these

| Value | What the button does |
| :- | :- |
| `'picture'` | Adds a picture from a file |
| `'signature'` | Opens the window for a signature |

### `WjPdfSignature`

A [signature](../reading/notes/#the-signatures) that the reader has kept. It is a picture, and proves nothing.

| Property | Type | What it is |
| :- | :- | :- |
| `id` | `string` | A different one for each |
| `name` | `string` | What screen readers say of it, and the `alt` of the notes made from it |
| `data` | `string` | A PNG, a JPEG or a WebP, as an address that begins with `data:` |

### `WjPdfNoteTool`

| Value | What the reader does with it |
| :- | :- |
| `'highlight'` | Selects text, which is highlighted |
| `'text'` | Writes where they click |
| `'drawing'` | Draws on the pages, with a pen, a finger or the mouse |

### `WjPdfNotesData`

What `export()` gives, and `apply()` takes.

| Property | Type | What it is |
| :- | :- | :- |
| `format` | `'wj-pdf-notes'` | |
| `version` | `1` | Of this form of the data |
| `document` | `{ fingerprint, revision, pages }` | Which document they belong to |
| `layers` | `readonly WjPdfNoteLayer[]` | From the lowest to the highest |
| `notes` | `readonly WjPdfNote[]` | Layer by layer |

### `WjPdfNotesExportOptions`

| Property | Type | What it is |
| :- | :- | :- |
| `layers` | `readonly string[]` | The `id` of the layers to give. All of them when it is left out |

### `WjPdfNotesApplyOptions`

| Property | Type | What it is |
| :- | :- | :- |
| `mode` | `'replace' \| 'layers'` | `'replace'`, the default, forgets the notes that are there. With `'layers'` each layer that comes in takes the place of the one with the same `id`, and the others stay |
| `anyDocument` | `boolean` | Applies also the notes of another document. `false` when it is left out |
| `layers` | `readonly string[]` | The `id` of the only layers to take. The others in the data are not looked at |

### `WjPdfNotesApplied`

| Property | Type | What it is |
| :- | :- | :- |
| `status` | `WjPdfNotesStatus` | What happened |
| `document` | `'same' \| 'changed' \| 'other' \| null` | `'changed'`: the same document, with other contents or another number of pages. `null`: there was nothing to compare |
| `layers` | `number` | How many layers were applied |
| `notes` | `number` | How many notes were applied |
| `skipped` | `number` | How many layers and notes were left out, because they are wrong or too many |

### `WjPdfNotesStatus`

With any other than `'applied'`, the layers and the notes have not changed, and `incomplete()` is `true` if a document is open.

| Value | What happened |
| :- | :- |
| `'applied'` | The notes are there. `skipped` says whether all of them |
| `'no-document'` | No document is open |
| `'unknown-format'` | This is not data of `export()` |
| `'newer-version'` | A newer version of the library wrote it |
| `'other-document'` | It belongs to another document |

## Print

[Print](../document/print/) has the examples.

### `WjPdfPrintOptions`

All can be missing.

| Property     | Type                | What it is                                                                       |
| :----------- | :------------------ | :------------------------------------------------------------------------------- |
| `pages`      | `readonly number[]` | From 1, in this order, each of them once. All of them when nobody says           |
| `resolution` | `number`            | In dots for each inch, from 72 to 300. 150 when nobody says                      |
| `notes`      | `boolean`           | Whether the notes of the layers that are shown are printed. They are when nobody says |

### `WjPdfPrintProgress`

| Property | Type     | What it is                       |
| :------- | :------- | :------------------------------- |
| `done`   | `number` | The pages that are ready         |
| `total`  | `number` | The pages that will be printed   |

### `WjPdfPrinted`

| Property | Type                | What it is             |
| :------- | :------------------ | :--------------------- |
| `pages`  | `readonly number[]` | The pages, from 1      |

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
| `'network'` | The file did not arrive, or not all of it, or a part of the library did not |
| `'invalid'` | The file is not a PDF, or it is damaged                                |
| `'version'` | The files of pdf.js that the app serves are of another version         |
| `'password'` | An attachment needs a password. Only `getAttachment()` and `downloadAttachment()` fail with it |
| `'unknown'` | Something else: `cause` has the error of pdf.js or of the browser      |

### `WjPdfPageFailed`

| Property | Type      | What it is                               |
| :------- | :-------- | :--------------------------------------- |
| `page`   | `number`  | The page that was not drawn, from 1      |
| `cause`  | `unknown` | The error                                |
