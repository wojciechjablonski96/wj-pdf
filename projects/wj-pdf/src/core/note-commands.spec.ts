import { NoteCommands, type NotesViewer } from './note-commands';
import { NOTE_STYLE } from './note-style';
import type { WjPdfNoteButton, WjPdfNoteColors, WjPdfNoteStyle, WjPdfNoteTool } from './note-types';
import { computed, signal } from './signals';
import { resolveViewerTexts } from './texts';

const TEXTS = resolveViewerTexts();

/** A viewer with a document, and `steps` things to undo. */
function rules(wanted: readonly WjPdfNoteButton[] | null = null) {
  const status = signal<ReturnType<NotesViewer['status']>>('ready');
  const tool = signal<WjPdfNoteTool | null>(null);
  const style = signal<WjPdfNoteStyle>(NOTE_STYLE);
  const colors = signal<WjPdfNoteColors>({});
  const steps = signal(1);
  const undone = signal(0);
  const move = (from: typeof steps, to: typeof steps) => {
    const canMove = from() > 0;
    if (canMove) {
      from.update((count) => count - 1);
      to.update((count) => count + 1);
    }
    return canMove;
  };
  const addPicture = vi.fn<NotesViewer['notes']['addPicture']>(async () => 'new');
  const goTo = vi.fn<NotesViewer['notes']['goTo']>(() => true);
  const viewer: NotesViewer = {
    status,
    notes: {
      tool,
      style,
      colors,
      canUndo: computed(() => steps() > 0),
      canRedo: computed(() => undone() > 0),
      undo: () => move(steps, undone),
      redo: () => move(undone, steps),
      addPicture,
      goTo,
    },
  };
  const tools = signal(wanted);
  const commands = new NoteCommands(signal(viewer), tools);
  return { commands, status, tool, style, colors, steps, tools, addPicture, goTo };
}

function key(init: KeyboardEventInit, on: HTMLElement = document.body): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  on.dispatchEvent(event);
  return event;
}

const undoKeys = { key: 'z', code: 'KeyZ', ctrlKey: true };

describe('NoteCommands, the tools', () => {
  it('has all of them, or those that the app wants, in its order', () => {
    const { commands, tools } = rules();
    expect(commands.buttons()).toEqual(['highlight', 'text', 'drawing', 'picture', 'signature']);
    tools.set(['picture', 'drawing', 'highlight', 'drawing']);
    expect(commands.buttons()).toEqual(['picture', 'drawing', 'highlight']);
    tools.set([]);
    expect(commands.buttons()).toEqual([]);
  });

  it('leaves out what is not a tool, and takes what is not a list as nothing said', () => {
    const { commands, tools } = rules(['eraser', 'text'] as unknown as WjPdfNoteButton[]);
    expect(commands.buttons()).toEqual(['text']);
    tools.set('text' as unknown as WjPdfNoteButton[]);
    expect(commands.buttons()).toHaveLength(5);
  });

  it('takes a tool, changes it, and puts it down', () => {
    const { commands, tool } = rules();
    expect(commands.toggle('text')).toBe(true);
    expect(commands.toggle('drawing')).toBe(true);
    expect(tool()).toBe('drawing');
    expect(commands.inUse()).toBe('drawing');
    expect(commands.toggle('drawing')).toBe(false);
    expect(tool()).toBeNull();
  });

  it('takes none without a document', () => {
    const { commands, status, tool } = rules();
    status.set('loading');
    expect(commands.isReady()).toBe(false);
    expect(commands.toggle('text')).toBe(false);
    expect(tool()).toBeNull();
  });

  it('shows no tool that has no button, and Escape puts it down', () => {
    const { commands, tool } = rules(['highlight']);
    tool.set('drawing');
    expect(commands.inUse()).toBeNull();
    commands.press(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(tool()).toBeNull();
  });

  it('leaves Escape to a menu that is open', () => {
    const { commands, tool } = rules();
    const toolbar = document.createElement('div');
    const menu = document.createElement('div');
    menu.popover = 'auto';
    toolbar.append(menu);
    document.body.append(toolbar);
    toolbar.addEventListener('keydown', (event) => commands.press(event));
    const escape = () =>
      toolbar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    tool.set('drawing');
    menu.showPopover();
    expect(escape()).toBe(true);
    expect(tool()).toBe('drawing');
    menu.hidePopover();
    expect(escape()).toBe(false);
    expect(tool()).toBeNull();
    toolbar.remove();
  });

  it('has room for what the app has set', () => {
    const { commands, style, tool } = rules();
    tool.set('drawing');
    style.update((old) => ({ ...old, drawing: { ...old.drawing, thickness: 50, opacity: 0.05 } }));
    expect(commands.ranges()).toEqual([
      expect.objectContaining({ name: 'thickness', min: 1, max: 50 }),
      expect.objectContaining({ name: 'opacity', min: 0.05, max: 1 }),
    ]);
  });

  it('shows no tool when the app writes something else', () => {
    const { commands, tool } = rules();
    tool.set('eraser' as unknown as WjPdfNoteTool);
    expect(commands.inUse()).toBeNull();
    expect(commands.ranges()).toEqual([]);
  });

  it('has an icon and a name for each', () => {
    const { commands } = rules();
    expect(commands.buttons().map((button) => commands.icon(button))).toEqual([
      'highlight',
      'text',
      'drawing',
      'picture',
      'signature',
    ]);
    expect(commands.buttons().map((button) => commands.text(button))).toEqual([
      'highlightTool',
      'textTool',
      'drawingTool',
      'addPicture',
      'addSignature',
    ]);
  });
});

describe('NoteCommands, a picture', () => {
  const file = new Blob(['picture']);

  it('is added without a tool, and gets the focus', async () => {
    const { addPicture, commands, goTo, tool } = rules();
    commands.toggle('drawing');
    const adding = commands.addPicture(file);
    expect(tool()).toBeNull();
    expect(await adding).toBe(true);
    expect(addPicture).toHaveBeenCalledExactlyOnceWith(file);
    expect(goTo).toHaveBeenCalledExactlyOnceWith('new', { focus: true });
    expect(commands.said()).toBeNull();
  });

  it('can be a signature, which says so when it fails', async () => {
    const { addPicture, commands } = rules();
    const options = { alt: 'Ada', width: 150 };
    expect(await commands.addSignature({ file, options })).toBe(true);
    expect(addPicture).toHaveBeenCalledExactlyOnceWith(file, options);
    addPicture.mockResolvedValue(null);
    expect(await commands.addSignature({ file, options })).toBe(false);
    expect(commands.said()).toMatchObject({ text: 'signatureNotAdded' });
  });

  it('does not take the focus from who has taken a tool meanwhile', async () => {
    const { commands, goTo } = rules();
    const adding = commands.addPicture(file);
    commands.toggle('text');
    expect(await adding).toBe(true);
    expect(goTo).not.toHaveBeenCalled();
  });

  it('says that it cannot be added, also twice', async () => {
    const { addPicture, commands, goTo } = rules();
    addPicture.mockResolvedValue(null);
    expect(await commands.addPicture(file)).toBe(false);
    expect(commands.said()).toEqual({ text: 'pictureNotAdded', count: 1 });
    await commands.addPicture(file);
    expect(commands.said()).toEqual({ text: 'pictureNotAdded', count: 2 });
    expect(goTo).not.toHaveBeenCalled();
  });
});

describe('NoteCommands, what a new note begins with', () => {
  it('has the choices of the tool in use', () => {
    const { commands, tool } = rules();
    const names = () => commands.ranges().map(({ name }) => name);
    expect(commands.color()).toBeUndefined();
    expect(commands.colors(TEXTS)).toEqual([]);
    tool.set('highlight');
    expect(commands.color()).toBe('#ffdd57');
    expect(commands.colors(TEXTS)[0]!.name).toBe('Yellow');
    expect(names()).toEqual([]);
    tool.set('text');
    expect(names()).toEqual(['size']);
    expect(commands.amount('size')).toBe(14);
    tool.set('drawing');
    expect(names()).toEqual(['thickness', 'opacity']);
    expect(commands.colors(TEXTS)[0]!.name).toBe('Black');
  });

  it('offers the colours of the app', () => {
    const { commands, tool, colors } = rules();
    const violet = { name: 'Our violet', color: '#7a3cff' };
    tool.set('highlight');
    colors.set({ highlight: [violet] });
    commands.paint(violet.color);
    expect(commands.colors(TEXTS)).toEqual([violet]);
  });

  it('changes only the tool in use', () => {
    const { commands, tool, style } = rules();
    commands.paint('#000000');
    expect(style()).toBe(NOTE_STYLE);
    tool.set('drawing');
    commands.paint('#3558a8');
    commands.setRange('thickness', 7);
    commands.setRange('opacity', 0.5);
    expect(style()).toEqual({
      ...NOTE_STYLE,
      drawing: { color: '#3558a8', thickness: 7, opacity: 0.5 },
    });
    expect(commands.amount('thickness')).toBe(7);
  });

  it('shows a colour of the app, and survives a style that is not one', () => {
    const { commands, tool, style } = rules();
    tool.set('text');
    style.set({ ...NOTE_STYLE, text: { color: '#123456', size: 20 } });
    expect(commands.colors(TEXTS)[0]).toEqual({ name: 'Another colour', color: '#123456' });
    style.set(null as unknown as WjPdfNoteStyle);
    expect(commands.color()).toBe('#000000');
    commands.setRange('size', 30);
    expect(style()).toEqual({ ...NOTE_STYLE, text: { color: '#000000', size: 30 } });
  });
});

describe('NoteCommands, undo and redo', () => {
  it('says what it has done, also twice', () => {
    const { commands, steps } = rules();
    steps.set(2);
    expect(commands.said()).toBeNull();
    commands.undo();
    expect(commands.said()).toEqual({ text: 'undone', count: 1 });
    commands.undo();
    expect(commands.said()).toEqual({ text: 'undone', count: 2 });
    expect(commands.undo()).toBe(false);
    expect(commands.said()).toEqual({ text: 'undone', count: 2 });
    expect(commands.canUndo()).toBe(false);
    expect(commands.canRedo()).toBe(true);
    commands.redo();
    expect(commands.said()).toEqual({ text: 'redone', count: 3 });
  });

  it('has the keys of the pages, and leaves them to the browser when there is nothing to do', () => {
    const { commands } = rules();
    const undo = key(undoKeys);
    commands.press(undo);
    expect(undo.defaultPrevented).toBe(true);
    const again = key(undoKeys);
    commands.press(again);
    expect(again.defaultPrevented).toBe(false);
    commands.press(key({ ...undoKeys, shiftKey: true }));
    expect(commands.said()).toEqual({ text: 'redone', count: 2 });
  });
});

describe('NoteCommands, Escape', () => {
  it('puts down the tool, and only that', () => {
    const { commands, tool } = rules();
    tool.set('drawing');
    const event = key({ key: 'Escape' });
    const stop = vi.spyOn(event, 'stopPropagation');
    commands.press(event);
    expect(tool()).toBeNull();
    expect(event.defaultPrevented).toBe(true);
    expect(stop).toHaveBeenCalledOnce();
    const next = key({ key: 'Escape' });
    commands.press(next);
    expect(next.defaultPrevented).toBe(false);
  });

  it('is not for the tool when something else has used it', () => {
    const { commands, tool } = rules();
    tool.set('drawing');
    const used = key({ key: 'Escape' });
    used.preventDefault();
    commands.press(used);
    commands.press(key({ key: 'Escape', isComposing: true }));
    commands.press(key({ key: 'a' }));
    expect(tool()).toBe('drawing');
  });
});
