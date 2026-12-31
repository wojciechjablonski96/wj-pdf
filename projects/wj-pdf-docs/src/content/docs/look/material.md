---
title: Angular Material
description: Give the viewer, its toolbar and its side panel the colours of an app with Angular Material 3.
---

Load the theme file once, in the global styles, not in those of a component. The viewer, the toolbar and the side panel then have the colours of the app, and follow them from light to dark:

```scss
@use '@wojciechjablonski/pdf-viewer-angular/theme/material';
```

![A document in the viewer, with the first colours of Material 3: on the left light, on the right dark](../../../assets/material.png)

The file reads the colours that Angular Material 3 puts in `--mat-sys-*`. An app that writes those properties by itself can use it too.

- The theme sets the [properties](../colours/) on the viewer, on the toolbar and on the side panel, or on the thumbnails, the outline and the panel of the notes when they are not in it. So with the theme, set yours there too: a value on a parent does not arrive, for those that the theme sets.
- The theme is in `@layer wj-pdf`, and what is outside a layer wins over it. If your styles are in a layer, put it after: `@layer wj-pdf, app;`.
