import { HttpErrorResponse } from '@angular/common/http';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import type { ColorSet } from '@hobbygrid/types';

import { downloadText } from '@app/core/browser/download';
import { ConfirmService } from '@app/core/dialog/confirm.service';
import { ColorSetsApiService } from '@app/data-access/color-sets-api.service';

import { draftProblems, MyColoursComponent } from './my-colours.component';

jest.mock('@app/core/browser/download', () => ({ downloadText: jest.fn() }));

const shelf: ColorSet = {
  id: 'set-1',
  userId: 'user-1',
  name: 'Shelf yarn',
  craftHint: 'cross_stitch',
  colors: [
    { code: 'Y1', name: 'Poppy', hex: '#D02020' },
    { name: 'Cream', hex: '#F4EEDC' },
  ],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('MyColoursComponent', () => {
  let fixture: ComponentFixture<MyColoursComponent>;
  let component: MyColoursComponent;
  let api: {
    list: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
    importText: jest.Mock;
  };
  let confirm: { confirm: jest.Mock };

  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const type = (input: Element | null, value: string) => {
    const field = input as HTMLInputElement | HTMLTextAreaElement;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const submit = async () => {
    el().querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
  };
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.trim() === label)!;

  async function create(sets: ColorSet[]): Promise<void> {
    api.list.mockReturnValue(of(sets));
    fixture = TestBed.createComponent(MyColoursComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await settle();
  }

  beforeEach(async () => {
    api = {
      list: jest.fn(() => of([])),
      create: jest.fn((dto) => of({ ...shelf, ...dto, id: 'set-new' })),
      update: jest.fn((id, dto) => of({ ...shelf, ...dto, id })),
      remove: jest.fn(() => of(undefined)),
      importText: jest.fn(),
    };
    confirm = { confirm: jest.fn(() => true) };
    (downloadText as jest.Mock).mockReset();
    await TestBed.configureTestingModule({
      imports: [MyColoursComponent],
      providers: [
        { provide: ColorSetsApiService, useValue: api },
        { provide: ConfirmService, useValue: confirm },
      ],
    }).compileComponents();
  });

  it('explains what sets are for when there are none', async () => {
    await create([]);
    expect(text()).toContain('No colour sets yet');
    expect(text()).toContain('the 24 yarn colours on your shelf');
  });

  it('lists sets with their colours, craft and actions', async () => {
    await create([shelf]);
    expect(text()).toContain('Shelf yarn');
    expect(text()).toContain('2 colours');
    expect(text()).toContain('for Cross-stitch');
    expect(el().querySelectorAll('.my-colours-page__swatch')).toHaveLength(2);
    expect(text()).toContain('Y1 Poppy (#D02020)');
  });

  it('shows an error if sets cannot be loaded', async () => {
    api.list.mockReturnValue(throwError(() => new Error('down')));
    fixture = TestBed.createComponent(MyColoursComponent);
    fixture.detectChanges();
    await settle();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('could not be loaded');
  });

  it('creates a set: name, colours with a colour input, add and remove rows', async () => {
    await create([]);
    button('New colour set').click();
    fixture.detectChanges();

    type(el().querySelector('input[name="setName"]'), '  Bead drawer ');
    type(el().querySelector('input[type="color"]'), '#ff0000');
    type(el().querySelector('input[placeholder="Name"]'), 'Red');
    type(el().querySelector('input[placeholder="Code"]'), ' P05 ');

    button('Add colour').click();
    fixture.detectChanges();
    const names = el().querySelectorAll('input[placeholder="Name"]');
    expect(names).toHaveLength(2);
    type(names[1], 'To be removed');
    (
      el().querySelector(
        'button[aria-label="Remove colour 2 (To be removed)"]',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();
    expect(el().querySelectorAll('input[placeholder="Name"]')).toHaveLength(1);

    await submit();
    expect(api.create).toHaveBeenCalledWith({
      name: 'Bead drawer',
      colors: [{ code: 'P05', name: 'Red', hex: '#FF0000' }],
    });
    expect(text()).toContain('Saved "Bead drawer".');
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('says what is missing instead of saving an incomplete set', async () => {
    await create([]);
    button('New colour set').click();
    fixture.detectChanges();
    await submit();
    expect(api.create).not.toHaveBeenCalled();
    const alert = el().querySelector('[role="alert"]')?.textContent ?? '';
    expect(alert).toContain('Give the set a name.');
    expect(alert).toContain('Colour 1 needs a name.');
  });

  it('edits a set: rename a colour, change the craft, save', async () => {
    await create([shelf]);
    button('Edit').click();
    fixture.detectChanges();
    const names = el().querySelectorAll('input[placeholder="Name"]');
    expect((names[0] as HTMLInputElement).value).toBe('Poppy');
    type(names[1], 'Ivory');
    const craft = el().querySelector('select[name="craftHint"]') as HTMLSelectElement;
    craft.value = '';
    craft.dispatchEvent(new Event('change'));
    await submit();
    expect(api.update).toHaveBeenCalledWith('set-1', {
      name: 'Shelf yarn',
      craftHint: null,
      colors: [
        { code: 'Y1', name: 'Poppy', hex: '#D02020' },
        { name: 'Ivory', hex: '#F4EEDC' },
      ],
    });
  });

  it('shows the server’s message when saving fails', async () => {
    await create([shelf]);
    api.update.mockReturnValue(
      throwError(
        () => new HttpErrorResponse({ status: 400, error: { message: ['hex must be a colour'] } }),
      ),
    );
    button('Edit').click();
    fixture.detectChanges();
    await submit();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('hex must be a colour');
  });

  it('deletes a set after confirming, and not without', async () => {
    await create([shelf]);
    confirm.confirm.mockReturnValueOnce(false);
    button('Delete').click();
    await settle();
    expect(api.remove).not.toHaveBeenCalled();

    button('Delete').click();
    await settle();
    expect(api.remove).toHaveBeenCalledWith('set-1');
    expect(text()).toContain('Deleted "Shelf yarn".');
  });

  it('exports a set as CSV', async () => {
    await create([shelf]);
    button('Export CSV').click();
    expect(downloadText).toHaveBeenCalledWith(
      'Shelf yarn.csv',
      'code,name,hex\r\nY1,Poppy,#D02020\r\n,Cream,#F4EEDC\r\n',
    );
  });

  describe('import', () => {
    beforeEach(async () => {
      await create([]);
      button('Import colours').click();
      fixture.detectChanges();
    });

    it('previews pasted text, lists bad lines by number, and imports the rest', async () => {
      api.importText.mockReturnValue(
        of({
          colorSet: { ...shelf, name: 'Pasted', colors: [shelf.colors[0]] },
          skipped: [{ line: 2, text: 'oops', message: 'x' }],
        }),
      );
      type(el().querySelector('input[name="importName"]'), 'Pasted');
      type(el().querySelector('textarea'), 'Poppy,#D02020\noops\n#F4EEDC');
      expect(text()).toContain('2 colours found');
      expect(text()).toContain('Line 2:');
      expect(button('Import 2 colours')).toBeTruthy();

      await submit();
      expect(api.importText).toHaveBeenCalledWith({
        name: 'Pasted',
        text: 'Poppy,#D02020\noops\n#F4EEDC',
        skipInvalidLines: true,
      });
      expect(text()).toContain('1 line was left out');
    });

    it('reads a chosen CSV file and names the set after it', async () => {
      api.importText.mockReturnValue(of({ colorSet: shelf, skipped: [] }));
      // jsdom's File has no text(); a stand-in with the same shape.
      const csv = { name: 'bead-drawer.csv', text: async () => 'code,name,hex\n1,Red,#FF0000\n' };
      await component.onImportFile([csv] as unknown as FileList);
      fixture.detectChanges();
      expect((el().querySelector('input[name="importName"]') as HTMLInputElement).value).toBe(
        'bead-drawer',
      );
      expect(text()).toContain('Read from bead-drawer.csv');
      expect(text()).toContain('1 colours found');
      await submit();
      expect(api.importText).toHaveBeenCalledWith({
        name: 'bead-drawer',
        text: 'code,name,hex\n1,Red,#FF0000\n',
      });
    });

    it('shows the line errors the server reports', async () => {
      api.importText.mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: {
                message: '1 line could not be read',
                errors: [{ line: 7, text: 'x', message: 'Bad hex' }],
              },
            }),
        ),
      );
      type(el().querySelector('input[name="importName"]'), 'X');
      type(el().querySelector('textarea'), 'Red,#FF0000');
      await submit();
      expect(text()).toContain('Line 7: Bad hex');
      expect(el().querySelector('[role="alert"]')?.textContent).toContain(
        '1 line could not be read',
      );
    });

    it('needs a name and at least one colour', async () => {
      type(el().querySelector('textarea'), 'Red,#FF0000');
      await submit();
      expect(api.importText).not.toHaveBeenCalled();
      expect(text()).toContain('Give the set a name.');
    });
  });
});

describe('draftProblems', () => {
  const color = (over = {}) => ({ key: 1, code: '', name: 'Red', hex: '#FF0000', ...over });

  it('accepts a complete draft', () => {
    expect(draftProblems({ name: 'x', craftHint: '', colors: [color()] })).toEqual([]);
  });

  it('flags repeated codes, missing names, bad colours and empty sets', () => {
    expect(
      draftProblems({
        name: 'x',
        craftHint: '',
        colors: [color({ code: 'A' }), color({ key: 2, code: 'a', name: ' ', hex: 'nope' })],
      }),
    ).toEqual([
      'Colour 2 needs a name.',
      'Colour 2 has no valid colour value.',
      'Colour 2 uses the same code as colour 1.',
    ]);
    expect(draftProblems({ name: 'x', craftHint: '', colors: [] })).toEqual([
      'Add at least one colour.',
    ]);
  });
});
