// Compares the reference of the site, written by hand, with the report of the public API: a section
// for each export, and in it a row for each member. What a description says is for the review.
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const EXPORT = /^export (?:(?:declare|abstract) )*(?:class|interface|type|const|function) (\w+)/;
const EXPORT_END = /^(?:\/\/ @|```)/;
/** With the indentation of the body: what is deeper belongs to a type inside a member. */
const MEMBER = /^ {4}(?:(?:static|abstract|readonly|get|set) )*(\w+)\??[:(<]/gm;
const LITERAL = /'([\w-]+)'/g;
const SECTION = /^### `(\w+)/;
const SECTION_END = /^##/;
/** The first cell of a row, without the head of the table, which has no code. */
const FIRST_CELL = /^\| *(`[^|]*`) *\|/gm;
const CODE = /`([^`]*)`/g;
/** The first name in a piece of code: `page` in `[(page)]`, `goTo` in `goTo(page)`. */
const NAME = /\w[\w-]*/;

const namesIn = (text, pattern) => Array.from(text.matchAll(pattern), ([, name]) => name);

/** The parts of a text by name: each from the line with its name to the next one, or to an end. */
function partsOf(text, start, end) {
  const parts = [];
  let lines = [];
  for (const line of text.split('\n')) {
    const found = start.exec(line);
    if (found) {
      lines = [line.slice(found[0].length)];
      parts.push([found[1], lines]);
    } else if (end.test(line)) {
      lines = [];
    } else {
      lines.push(line);
    }
  }
  return parts.map(([name, body]) => [name, body.join('\n')]);
}

function membersOf([name, body]) {
  // The values of a type are what its reader has to know; those inside a member are in its row.
  const isBlock = /\{\s*$/m.test(body);
  const members = isBlock ? namesIn(body, MEMBER) : namesIn(body, LITERAL);
  // Once each: a property can have a line to read it and one to write it.
  return [name, [...new Set(members)].filter((member) => member !== 'constructor')];
}

function exportsIn(report) {
  const unread = report
    .split('\n')
    .find((line) => line.startsWith('export ') && !EXPORT.test(line));
  if (unread) throw new Error(`This check cannot read "${unread}": teach it how.`);
  return new Map(partsOf(report, EXPORT, EXPORT_END).map(membersOf));
}

const sectionsIn = (page) =>
  new Map(
    partsOf(page, SECTION, SECTION_END).map(([name, body]) => [
      name,
      namesIn(body, FIRST_CELL)
        .flatMap((cell) => namesIn(cell, CODE))
        .flatMap((code) => NAME.exec(code) ?? []),
    ]),
  );

function differences(name, members, written) {
  if (!written) return [`${name} has no section`];
  return [
    ...members
      .filter((member) => !written.includes(member))
      .map((member) => `${name}: ${member} is missing`),
    ...written
      .filter((member) => !members.includes(member))
      .map((member) => `${name}: ${member} is not in the public API`),
  ];
}

/** What the page does not say of the public API, or says and is not there: one line each. */
export function problemsInReference(report, page) {
  const exported = exportsIn(report.replaceAll('\r', ''));
  const sections = sectionsIn(page.replaceAll('\r', ''));
  if (exported.size === 0) throw new Error('The report has no export: did its format change?');
  return [
    ...[...exported].flatMap(([name, members]) => differences(name, members, sections.get(name))),
    ...[...sections.keys()]
      .filter((name) => !exported.has(name))
      .map((name) => `${name} is not in the public API`),
  ];
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const read = (path) => readFileSync(new URL(`../projects/${path}`, import.meta.url), 'utf8');
  const problems = problemsInReference(
    read('wj-pdf/etc/wj-pdf.api.md'),
    read('wj-pdf-docs/src/content/docs/reference.md'),
  );
  console.log(problems.join('\n') || 'The reference has the whole public API.');
  process.exitCode = problems.length > 0 ? 1 : 0;
}
