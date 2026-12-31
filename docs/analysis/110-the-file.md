# The file: properties, names of the pages, signatures, attachments, layers

Status: built. Issue #110, the second group of [the analysis of 0.4](51-print-forms-layouts.md), whose rules R1 to R3, R8 to R12 and R21 are approved. This document says how they are built, adds when each thing is read (F1), and changes two details (F2, F9).
D numbers are decisions of [the plan](../wj-pdf-plan.md), F1 to F15 those of this document. A **file layer** is a layer that the author of the file made. The layers of the notes are always **note layers**.

## Goals and non-goals

- The reader sees what the file says of itself, goes to a page by the name printed on it, takes the attachments, and shows or hides the file layers.
- The app does the same without our toolbar and panel, with public members only.
- What nobody asks for costs nothing that can be noticed, and never delays the first page.
- Not here:
  - checking a signature (R12), and any word or mark that looks like a check;
  - opening or showing an attachment, and the files attached to a point of a page (R10);
  - the custom properties that a program adds, and the raw XMP;
  - hiding the text of a hidden layer from the search, the selection and screen readers (R11);
  - what the file asks for: a layout, a panel, a zoom (R3).

## What was measured

pdf.js 6.5.438 on the development machine, with small files written by hand. The layers were drawn in Chromium, the rest was read in Node.

| What | Result |
| :--- | :----- |
| The six questions (`getMetadata`, `getMarkInfo`, `getPageLabels`, `getSignatures`, `getAttachments`, `getOptionalContentConfig`) on five fixtures, one of 500 pages | At most 0.5 ms each |
| Dates | Raw texts such as `D:20240131`. The parser of pdf.js gives `null` for "yesterday", and bends an impossible date to one near it |
| An author of one space | Comes as it is |
| XMP with a title in two languages | The two titles come glued together, without a space |
| `getMarkInfo()` | Gives a `Map`, although its type says an object. `null` when the file has none |
| Size of the file | `contentLength` is `null` for bytes. `getDownloadInfo().length` is right, when all the file has arrived |
| Names of the pages | One for each page. They can be equal to the numbers, empty, or all the same |
| `getAttachments()` | Name, description, and **no size**. Of two with the same key only the last remains. A name can have letters that change the order of the others |
| An attachment of 194 KB, compressed | Became 200 MB in 358 ms: pdf.js has no limit |
| An encrypted attachment in a file that opens without a password | pdf.js asks for the password with the same function as the opening, **after** the document is ready |
| File layers under another layer (a list without a title in `Order`) | pdf.js drops the list and puts them in a last group without a name, together with those that the file keeps out of the order on purpose. The two cannot be told apart |
| Layers that the file locks | pdf.js does not say it |
| Two drawings of a page at once, each with its own layers | Each is right |
| Drawing for print with the visibilities of the screen | Right, but the object must be asked for with `intent: 'print'`, or pdf.js throws |
| The text of a hidden layer | Is in `getTextContent()`, with nothing that says it is hidden |
| Names of the pages in letters, that start from 268,435,456 | 20 pages: texts of 10 million letters in 169 ms. 200 pages: the question fails after 0.8 s, and the page is still drawn |
| Signatures | `signerName` is what the file writes, not the name in the certificate, and can be missing. With a wrong range pdf.js gives no list, although `IsSignaturesPresent` is `true` |

**Not tried:** the layers in Firefox and Safari. The contract tests do it.

## Public API

```ts
/** What the file says of itself. Nobody checks it: whoever writes the file writes this too. */
interface WjPdfFileProperties {
  readonly title: string | null;
  readonly author: string | null;
  readonly subject: string | null;
  readonly keywords: string | null;
  /** The program the document was written with. */
  readonly program: string | null;
  /** The one that made the PDF of it. */
  readonly producer: string | null;
  readonly created: Date | null;
  readonly modified: Date | null;
  /** The version of the format, such as `1.7`. */
  readonly version: string | null;
  /** In bytes. `null` while it is unknown. */
  readonly size: number | null;
  /** Any form, also one that is made only with XFA. */
  readonly hasForm: boolean;
  /** A signature, or a place for one: `fileSignatures` has those that are there. */
  readonly hasSignatures: boolean;
  /** Whether it has tags, which tell screen readers what is a title, a list or a table. */
  readonly isTagged: boolean;
}

/** A digital signature, as the file tells it. **Nothing of it is checked.** */
interface WjPdfFileSignature {
  readonly id: string;
  readonly name: string | null;
  readonly date: Date | null;
  readonly reason: string | null;
  readonly location: string | null;
  /**
   * Whether something was added to the file after it, a second signature included. `false` does not
   * mean that the file is as it was signed: that takes a real check.
   */
  readonly changedAfter: boolean;
}

interface WjPdfAttachment {
  readonly id: string;
  /** The name that `downloadAttachment()` saves it with. */
  readonly name: string;
  readonly description: string | null;
}

interface WjPdfFileLayer {
  readonly kind: 'layer';
  readonly id: string;
  /** `null` when the file gives none. */
  readonly name: string | null;
  readonly visible: boolean;
  /** Showing it hides the others of its group. */
  readonly isOneOfMany: boolean;
  /** Always empty today: pdf.js does not tell which layers are under another one. */
  readonly children: readonly WjPdfFileLayerEntry[];
}

/** A title over some layers, which cannot be shown or hidden itself. */
interface WjPdfFileLayerGroup {
  readonly kind: 'group';
  /** `null` for the layers that the file does not put in an order. */
  readonly name: string | null;
  readonly children: readonly WjPdfFileLayerEntry[];
}

type WjPdfFileLayerEntry = WjPdfFileLayer | WjPdfFileLayerGroup;

// WjPdfViewer. All of them are null without a document, and until they are read. A list is empty when the file
// has none, or when what it has cannot be read.
readonly properties: Signal<WjPdfFileProperties | null>;
/** One for each page, an empty text where there is none. Empty when the names say nothing. */
readonly pageLabels: Signal<readonly string[] | null>;
readonly fileSignatures: Signal<readonly WjPdfFileSignature[] | null>;
readonly attachments: Signal<readonly WjPdfAttachment[] | null>;
readonly fileLayers: Signal<readonly WjPdfFileLayerEntry[] | null>;

getAttachment(id: string): Promise<Uint8Array | null>;
downloadAttachment(id: string, fileName?: string): Promise<boolean>;
setFileLayer(id: string, visible: boolean): void;
/** Back to what the file says. */
resetFileLayers(): void;

// WjPdfToolbar
readonly propertiesOpen = model(false);
// WjPdfErrorKind: 'password', for an attachment that needs one
// WjPdfCommands: properties?: boolean, on by default
// WjPdfSidePanelTab: 'attachments' | 'fileLayers', not in the default
// Components: WjPdfProperties, WjPdfAttachments, WjPdfFileLayers, each with the input `viewer`
```

What R21 asks:

| | Properties, signatures | Names of the pages | Attachments | File layers |
| :-- | :-- | :-- | :-- | :-- |
| Taken away | `commands.properties` | A toolbar of the app | No tab, as by default | No tab, as by default |
| Done | `[(propertiesOpen)]` | `goTo(number)` | `getAttachment()`, `downloadAttachment()` | `setFileLayer()`, `resetFileLayers()` |
| Read | `properties`, `fileSignatures` | `pageLabels` | `attachments` | `fileLayers` |
| Kept | Nothing to keep | Nothing to keep | Nothing to keep | `visible` of each layer, given back with `setFileLayer()` in any order (F11) |
| Replaced | `<wj-pdf-properties>` in the page of the app, or its own | Its own field | `<wj-pdf-attachments>`, or its own | `<wj-pdf-file-layers>`, or its own |
| Set once | `commands` of `provideWjPdf()` | Not needed | Not needed | Not needed: ids belong to one file |

## Decisions

**F1. Everything is read once, by itself, after the first page.** The outline waits for `load()`, because following its links costs. Here the questions together took 3 ms at most on our files, and a signal that must be asked for is one more
thing for the app to know. "After the first page" means when the first drawing of a page has ended, well or badly, or two seconds after the document is ready, for a viewer that nobody sees. The file arrives whole in any case, so the questions add no download.
Each question is caught alone: a file with broken signatures still has its title. A failure is told to the developer, and the signal gets what an empty file gives. The file layers are the exception: they are read as soon as the document is ready (F11), and a drawing asks pdf.js for them anyway.

`isTagged` comes from `getMetadata()`, which tells whether the tags are there: `getMarkInfo()` is not asked. Each value is put on one line, and cut at 10,000 letters.

**F2. The number and the size of the pages are not in `properties`.** `pageCount` and `pageSize(page)` have them already, and pages differ. The window shows the size of the page in use, as the reader sees it. `pageSize()` is in CSS pixels, 96 to the inch, so millimetres are `value * 25.4 / 96`, without decimals. The name of the paper is added when both sides are
within one millimetre of A3, A4, A5, Letter or Legal, standing or lying. *(Changes R8.)*

**F3. `Info` first, then the XMP.** Where `Info` is silent, or has only spaces, the XMP is read:

| Ours | `Info` | XMP |
| :--- | :----- | :-- |
| `title` | `Title` | `dc:title` |
| `author` | `Author` | `dc:creator`, a list: joined with a comma |
| `subject` | `Subject` | `dc:description` |
| `keywords` | `Keywords` | `pdf:keywords` |
| `program` | `Creator` | `xmp:creatortool` |
| `producer` | `Producer` | `pdf:producer` |
| `created` | `CreationDate`, read by pdf.js | `xmp:createdate`, an ISO 8601 date, read by `Date` |
| `modified` | `ModDate`, read by pdf.js | `xmp:modifydate`, the same |

A value of another type counts as missing, and a date that cannot be read is `null`. The XMP comes second because pdf.js glues the languages of a title.

**F4. The size is the one the server says, and then the real one.** With a compressed answer the first can be smaller. Nothing is downloaded to know it.

**F5. `pageLabels` is empty when it says nothing.** That is when the file has no names, when they are the numbers, or when all are empty. An empty name among others stays an empty text in the signal, and the interface shows the number there. Names are cleaned as in F10 and cut at 100 letters.

**F6. The page field shows the name, and the count tells the number.** With names it is "iv" and "(4 of 120)"; without, all stays as today. What is written is looked for among the names, first as it is and then without looking at capitals, and then as a number. Of two equal names the first counts, and a text equal to the one that was shown goes nowhere: with
equal names it would move a reader who changed nothing. The field asks a phone for letters too, only when there are names. The thumbnails show the name under the page, on one line, cut where the room ends; the whole name is in its `title`. A screen reader hears both, "Page iv, 4 of 120", there and on the page. `goTo()`, `page`, the search and the print keep the number.

**F7. Signatures are asked for only when the file says it may have one.** That flag is also there when the place for a signature is still empty. So, with the flag and without a list, the window says "The file has a place for a signature, or a signature that cannot be read". The words "Not verified by this viewer" are over the list, always, and are read before it. The name is
shown as "Name in the file", because anybody can write it. The order is that of pdf.js, which starts from the one that covers the most. A change after a signature is told as a fact, "Something was added after it", because a second signature is one too. When only some signatures can be read pdf.js does not say it, and neither can we.

What a signature covers is not said, which the first draft of the API did: pdf.js looks only at what comes after the signed part, so a hostile file that signs one byte and leaves out the rest would be "the whole file". To know it, the whole file must be read again. Only what is sure is told: that something was added after it.

**F8. The window of the properties is a `<dialog>` that does not stop the rest**, as that of the print, and closes with `Escape`, with its button, and with the model. It is opened from the menu of the toolbar and has no button in the bar. With `commands.properties` off the entry is not there, and the model still opens the window: an option limits the reader, never the app.
`<wj-pdf-properties>` is a list of names and values (`<dl>`) without a window, so that an app can put it anywhere. A value that is missing is not shown. Everything is written as text.

**F9. The size of an attachment is not shown.** pdf.js knows it only after unpacking it. *(R10 says "when known": it never is.)*

**F10. An attachment is given as it is, and nothing is hidden about its name.** The id is the key of pdf.js.

- *The name* is cleaned: no folders, no control letters, none that is not seen or that changes the order of the others (the joiners that some languages need stay), one space where there are many, and "attachment" when nothing is left. It is the name shown and the name saved, never cut on the screen, so that `invoice.pdf.exe` is seen whole. A name given by the app
  is used as it is, as in `download()`. This cleaning is new code: `document-data.ts` only refuses a bad name.
- *The type* is `application/octet-stream`.
- *`getAttachment()`* gives `null` for an id that is not there, for an attachment without content, and when the document is closed meanwhile. It fails with a `WjPdfError` when pdf.js does, of the new kind `password` in the case of F14.
- *Two at once* are two downloads; asking twice for the same one is one. `downloading` is only about the file of the document, and does not follow.
- *There is no limit on the size*, because it would also stop good files. The documentation says that a small file can become very large, and that an app that does not trust its files keeps the tab away, as it is by default.

**F11. The choices of the reader are applied to each drawing.** A choice is a state that differs from the file's.

- *Asking for what already is does nothing.* So an app can save `visible` of all the layers and give it all back in any order, and this alone makes no choice. When everything is again as in the file, there are no choices.
- *In a group where only one can be shown*, showing one hides the others once, when it is asked for. A file may start with two of them visible, and that stays until somebody chooses.
- *When it is asked.* An app gives the choices back in `(loaded)`, before the first drawing: so the layers are read at once, what is asked before they are known is kept in order, and the pages wait for them only if something was asked. Without a document that is ready, `setFileLayer()` and `resetFileLayers()` do nothing, and so does an id that is not
  there. A new document forgets the choices: ids are good only for the same file.
- *The drawing.* Without choices nothing is given to pdf.js, and the drawing is that of today. With choices, each drawing gets a new object of pdf.js, because that object can change while a drawing uses it, with the state of every layer, also of those over the limit of F15, written without the rule of the groups, which would change it.
- *Drawing again.* The choices are part of what makes a page be drawn again, beside the zoom, and of what a page and a thumbnail remember of their drawing. The old drawing stays until the new one is ready.

**F12. Print follows the reader.** Without choices the file decides, also where paper and screen differ. With choices the state of the screen is given to the drawing for print. They are taken when the print starts, as the pages and the notes, so that one print never has two states.

**F13. The layers without an order are at the end, all of them.** They may be layers that the author did not want in a list, but they may as well be the children of another layer. Hiding them would take away a function that the reader needs. The panel shows them without a title, after a line. A layer that is twice in the order is shown the first time only, and one without a name is "–", as in the outline. pdf.js does
not say which layers the author locked, so the reader can change those too: the documentation says it.

**F14. The password of an attachment is refused.** When the document is ready, `onPassword` throws, and only that attachment fails. Without this the viewer would close the document and ask for a password. Nothing reads attachments yet, so no reader has seen this defect; its test comes first. The panel says that the attachment needs a password, which this viewer cannot ask for.

**F15. Two tabs, two components.** Both are lists of native controls: a button for each attachment, a checkbox for each layer, in nested lists with the title of the group. A layer of a group where only one can be shown is still a checkbox, because such a group can have none. No new keys are needed. A tab with nothing says so, and one that is not read yet says nothing. After 20,000 entries the rest is left out, as in the outline, and the developer
is told. When an attachment cannot be given, the panel says it under its name, and to screen readers.

## Files

| File | What |
| :--- | :--- |
| `core/file-details.ts` | Asks the questions once, after the first page, and holds the four signals |
| `core/file-properties.ts`, `core/file-signatures.ts`, `core/page-labels.ts`, `core/attachments.ts` | From what pdf.js gives to our types, without a document |
| `core/file-layers.ts` | The tree, the choices, and the object for a drawing |
| `core/safe-name.ts` | The cleaning of names (F10) |
| `core/paper.ts` | The size of a page in millimetres, and the name of the paper |
| `core/loader.ts`, `core/errors.ts` | F14 |
| `core/engine.ts`, `core/mounted-page.ts`, `core/page-canvas.ts`, `core/thumbnails.ts`, `core/thumbnail.ts` | The choices make a page and a thumbnail be drawn again |
| `core/print.ts`, `core/print-pages.ts` | F12 |
| `core/download.ts` | `saveFile` is shared, and gets the type. `Download` stays only for the file of the document |
| `core/commands.ts`, `core/side-panel.ts`, `ng/side-panel.*`, `ng/toolbar.*` | The command, the two tabs and when they are empty, the entry of the menu, also when it is the only one |
| `core/toolbar.ts`, `core/thumbnail-list.ts` | F6 |
| `ng/properties.*`, `ng/properties-window.*`, `ng/attachments.*`, `ng/file-layers.*` | The components |
| `ng/viewer.ts`, `core/texts*.ts`, `core/icons.ts`, `public-api.ts`, the report of the API, the reference of the site | The new names |

## Tests

- **Unit:** each function from pdf.js to our types, with the answers of the table above, the wrong ones too; a question that fails, alone; a document closed while it is read; choices before and after the layers are known; groups where one hides the others, and one that starts with two visible; a saved state given back in any order; a choice made while a print is prepared.
- **Contract, without our toolbar and panel:** read the properties, the names, the signatures; go to a page by its name; take the bytes of an attachment and save one, with a bad name (the password is in the unit tests, with the real pdf.js: no tool of this repository writes a file that locks its attachments only); hide a layer and look at the colour of the page, of the thumbnail and of the sheet, with the render worker and without it; give the choices back at the opening, with no frame that shows the hidden layer.
- **Contract, with them:** the window, the field and the two tabs with the keyboard, and axe on each.
- **New fixtures:** `details` (properties, names, one of them twice, a false signature and an empty place for another, attachments) and `layers`.

## Order

1. Properties, names of the pages, signatures: F1 to F8. `Part of #110`.
2. Attachments and file layers: F9 to F15. `Closes #110`.

## Risks

- **A reader may trust a name in a signature.** The words of F7 are always there, there is no colour, and the documentation says it to the app too, which reads the same signal.
- **A hidden layer is not a secret.** Its text is found and copied. The documentation says it where `setFileLayer()` is explained.
- **A small attachment can fill the memory of the tab.** See F10.
- **A hostile file can have names of pages of millions of letters.** It costs memory and at most a failed question, as measured; the document still opens. Accepted: pdf.js makes them before we can look.
- **pdf.js may start to keep the children of a layer.** The type has a place for them already.
