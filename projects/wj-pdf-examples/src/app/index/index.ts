import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

/** The list of the examples. */
@Component({
  selector: 'example-index',
  imports: [RouterLink],
  templateUrl: './index.html',
  styleUrl: './index.css',
})
export class Index {
  protected readonly examples = inject(Router).config.filter(
    ({ path, loadComponent }) => path && loadComponent,
  );
}
