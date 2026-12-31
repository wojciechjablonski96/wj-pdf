import { toDate, toValue, type ReadDate } from './file-properties';

/** A digital signature, as the file tells it. **Nothing of it is checked.** */
export interface WjPdfFileSignature {
  readonly id: string;
  /** What the file writes, which is not the name in the certificate: anybody can write it. */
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

/** What pdf.js says of a signature, where any value can be missing. */
interface RawSignature {
  readonly id?: unknown;
  readonly signerName?: unknown;
  readonly signingTime?: unknown;
  readonly reason?: unknown;
  readonly location?: unknown;
  /** Only what comes after it is looked at: not whether it left out something before. */
  readonly coversWholeDocument?: unknown;
}

/** In the order of pdf.js, which starts from the one that covers the most. */
export function toFileSignatures(
  signatures: readonly object[] | null,
  readDate: ReadDate,
): readonly WjPdfFileSignature[] {
  return (signatures ?? []).map((signature: RawSignature) => ({
    id: String(signature.id),
    name: toValue(signature.signerName),
    date: toDate(signature.signingTime, readDate),
    reason: toValue(signature.reason),
    location: toValue(signature.location),
    changedAfter: signature.coversWholeDocument === false,
  }));
}
