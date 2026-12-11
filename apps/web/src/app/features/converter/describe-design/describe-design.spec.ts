import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { ConversionsApiService } from '@app/data-access/conversions-api.service';

import type { DesignedImage } from './describe-design';
import { DescribeDesign, designFile } from './describe-design';

const design = {
  title: 'Sleepy fox!',
  width: 16,
  height: 12,
  colors: [{ key: 'A', hex: '#FFFFFF', name: 'white' }],
  pngBase64: btoa('\x89PNG-bytes'),
};

describe('DescribeDesign', () => {
  let textDesign: jest.Mock;

  const setup = async () => {
    textDesign = jest.fn(() => of(design));
    await TestBed.configureTestingModule({
      imports: [DescribeDesign],
      providers: [{ provide: ConversionsApiService, useValue: { textDesign } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(DescribeDesign);
    fixture.detectChanges();
    return fixture;
  };

  const type = (el: HTMLTextAreaElement, text: string) => {
    el.value = text;
    el.dispatchEvent(new Event('input'));
  };

  it('sends nothing until the user writes a description and presses the button', async () => {
    const fixture = await setup();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    fixture.detectChanges();
    expect(button.disabled).toBe(true);
    await fixture.componentInstance.submit();
    expect(textDesign).not.toHaveBeenCalled();
  });

  it('asks for the design with the chosen craft, size and colours, and emits it as a PNG file', async () => {
    const fixture = await setup();
    const emitted: DesignedImage[] = [];
    fixture.componentInstance.designed.subscribe((d) => emitted.push(d));
    type(fixture.nativeElement.querySelector('[data-testid="describe-text"]'), '  a sleepy fox ');
    const select = fixture.nativeElement.querySelector(
      '[data-testid="describe-craft"]',
    ) as HTMLSelectElement;
    select.value = 'fuse_bead';
    select.dispatchEvent(new Event('change'));
    const [width, height, colours] = Array.from(
      fixture.nativeElement.querySelectorAll(
        'input[type="number"]',
      ) as NodeListOf<HTMLInputElement>,
    );
    width.value = '100'; // clamped to 64
    width.dispatchEvent(new Event('change'));
    height.value = '12';
    height.dispatchEvent(new Event('change'));
    colours.value = '6';
    colours.dispatchEvent(new Event('change'));

    await fixture.componentInstance.submit();
    expect(textDesign).toHaveBeenCalledWith({
      description: 'a sleepy fox',
      targetType: 'fuse_bead',
      width: 64,
      height: 12,
      colorCount: 6,
    });
    expect(emitted).toHaveLength(1);
    expect(emitted[0].targetType).toBe('fuse_bead');
    expect(emitted[0].file.type).toBe('image/png');
    expect(emitted[0].file.name).toBe('Sleepy-fox.png');
  });

  it("shows the server's message when the design can't be made", async () => {
    const fixture = await setup();
    textDesign.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 422,
            error: { message: 'The AI declined to draw that.' },
          }),
      ),
    );
    type(fixture.nativeElement.querySelector('[data-testid="describe-text"]'), 'something');
    await fixture.componentInstance.submit();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'The AI declined to draw that.',
    );
  });
});

describe('designFile', () => {
  it('decodes the base64 PNG into a file named after the design', async () => {
    const file = designFile(design);
    expect(file.name).toBe('Sleepy-fox.png');
    expect(file.size).toBe('\x89PNG-bytes'.length);
  });
});
