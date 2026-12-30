import { Service } from '@angular/core';

/** Asks the server for the documents, as an app does with an API of its own. */
@Service()
export class Reports {
  async read(name: string): Promise<Uint8Array> {
    const response = await fetch(name);
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  }
}
