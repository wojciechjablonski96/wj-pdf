# What the viewer of Mozilla offers, and where we have it

Status: survey of 2026-12-30, asked by the owner: "we must implement everything", with the app in control (D18). Read from the sources of pdf.js
6.5.438, `web/viewer.html` and the names in its translations. It is a list of functions, not a design: each group gets its own analysis.
D1 to D18, the steps and "Risks" are in [the plan](../wj-pdf-plan.md), T1 to T11 in [the analysis of the toolbar](49-toolbar.md).

## The functions

| Function in Mozilla's viewer                                                                 | With us                                        |
| :------------------------------------------------------------------------------------------- | :--------------------------------------------- |
| Pages, zoom, page width, whole page, turn                                                     | done, buttons in the toolbar (#49)             |
| Links, text that can be selected                                                              | done                                           |
| Password, errors, loading line                                                                | the viewer reports passwords and errors, and the app shows them (T6); the line is in the toolbar (#49) |
| Full screen, download, open a file                                                            | the toolbar (#49)                              |
| Find: next, previous, highlight all, match case, whole words, accents, number of results       | step 12, which now has a switch for accents and one for "highlight all" |
| Side panel: outline, thumbnails                                                               | steps 13 and 14                                |
| Screen readers, tagged files                                                                  | step 15                                        |
| Highlighter, text, drawing by hand, pictures, drawn signature, comments, undo                  | 0.3, notes                                     |
| Save the file with the notes                                                                  | 0.3, notes                                     |
| Print                                                                                         | 0.4                                            |
| Forms that can be filled in, and saved                                                        | 0.4                                            |
| Scrolling: vertical, horizontal, wrapped, one page at a time; two pages side by side; presentation; hand tool | 0.4                            |
| Properties of the file, names of the pages (such as "iv"), attachments, layers of the file     | 0.4                                            |
| Details of the digital signatures that a file already has                                      | 0.4. The core gives who signed, when, why, and whether the file changed after. It does not check the signature |
| Pages copied, cut, deleted and exported from the thumbnails                                    | 0.4, `extractPages()` of the core              |
| Address of the current view, place found again at the next visit                               | the app does it with `page`, `zoom` and `rotation`, an example in step 11. The place inside the page needs a readable position: 0.4 |
| Automatic zoom, the default there: page width, but never more than 125 % | 0.4, a new value of `WjPdfZoom` |
| Back to where the reader was, after a link inside the document | 0.4 |
| Web addresses written as plain text, made into links | 0.4 |
| Colours of the page chosen by the reader | 0.4 |
| The permissions of the file, such as "no copy" | 0.4, an option of the app |
| Signatures that are typed or taken from a picture; descriptions of pictures written by hand | 0.3, with pictures and signatures |
| Pages moved and pasted, another file added | 0.4, with the other changes of pages |

Not planned, and why:

- **Links that give a command to the viewer**, such as "print" or "next page". D15 leaves them out.
- **Scripts inside a file.** They run code of a stranger; the plan excludes them (Risks).
- **Descriptions of pictures written by a model.** Firefox does it with a model of the browser, which a web page does not have.

Two layers must not be confused: the **layers of the file**, which its author made and which can be shown or hidden, and the **layers of
notes** of our reader, which Mozilla's viewer does not have.

## Notes: what was tried

The tools of pdf.js for notes (`AnnotationEditorUIManager`) are exported by the core, but they ask for the event bus and other parts of its
viewer. So the question was whether the core alone is enough (D1). In Node, plain objects were put in `document.annotationStorage`, then
`saveDocument()` was called and the result was opened again:

| Try                                                    | Result                                                                                     |
| :----------------------------------------------------- | :----------------------------------------------------------------------------------------- |
| A highlight, a text with an accent, a line drawn by hand | Read again as standard `Highlight`, `FreeText` and `Ink`, with place, text, and the colours of the first and the last |
| The same in a file with a password                     | Works, and the file stays protected by the same password                                   |
| Size, on 387 KB and 120 pages                          | 2.4 KB more. The original bytes are all there, unchanged, before the new ones               |
| Layers                                                 | Not in the saved file: nothing says to which layer a note belonged                          |

So our own notes, with our own tools, can go into a PDF. pdf.js reads them again as standard annotations; other programs were not tried. The layers need a form of ours, which the app saves where it
wants and gives back later. Not tried: pictures, signatures, comments, pages turned in the file, and saving twice. The shape of these
objects is not documented by pdf.js and can change with a release: the weekly job of step 11 must cover it.

The analysis of 0.3 must answer:

1. The form of the saved notes: a version number, places in units of the page, and how to know that they belong to this document.
2. What a layer is: name, order, shown or not, locked, colour, author; and whether the app or the reader creates it.
3. What the export to PDF does with hidden layers, and whether the reader can choose the layers.
4. What happens to notes that the file already has.
5. Which tools come first.

## Order

0.1 stays as it is, with the toolbar. 0.2 gets two more switches in the search. Then 0.3 with the notes, then 0.4 with the rest, then 1.0, which fixes the API and so comes
last. The server-side rendering and the right-to-left documents of 1.0 do not depend on these. React and Vue start after 0.2, as before.
