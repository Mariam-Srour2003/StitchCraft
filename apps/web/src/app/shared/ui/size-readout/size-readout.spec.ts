import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';

import { SizeReadout } from './size-readout';

describe('SizeReadout', () => {
  let fixture: ComponentFixture<SizeReadout>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SizeReadout] }).compileComponents();
    fixture = TestBed.createComponent(SizeReadout);
  });

  it('shows the grid dimensions in stitches', () => {
    fixture.componentRef.setInput('type', 'cross_stitch');
    fixture.componentRef.setInput('width', 140);
    fixture.componentRef.setInput('height', 100);
    fixture.componentRef.setInput('unitSize', 14);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('140 × 100 stitches');
  });

  it('shows finished physical size and the Aida count label for cross-stitch', () => {
    fixture.componentRef.setInput('type', 'cross_stitch');
    fixture.componentRef.setInput('width', 140);
    fixture.componentRef.setInput('height', 140);
    fixture.componentRef.setInput('unitSize', 14);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('10.0"');
    expect(text).toContain('14-count Aida');
  });

  it('shows the finished size of a knit from its stitch and row gauge', () => {
    fixture.componentRef.setInput('type', 'knit_colorwork');
    fixture.componentRef.setInput('width', 40);
    fixture.componentRef.setInput('height', 56);
    fixture.componentRef.setInput('unitSize', 20);
    fixture.componentRef.setInput('rowGauge', 28);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('40 × 56 stitches');
    expect(text).toContain('20.0 × 20.0 cm');
    expect(text).toContain('20 sts × 28 rows per 10 cm');
  });

  it('sizes a C2C blanket by tiles per 10 cm', () => {
    fixture.componentRef.setInput('type', 'crochet_c2c');
    fixture.componentRef.setInput('width', 55);
    fixture.componentRef.setInput('height', 55);
    fixture.componentRef.setInput('unitSize', 5.5);
    fixture.componentRef.setInput('rowGauge', 5.5);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('55 × 55 tiles');
    expect(text).toContain('100.0 × 100.0 cm');
    expect(text).toContain('5.5 tiles × 5.5 rows per 10 cm');
  });

  it('shows the drill-size label for diamond patterns', () => {
    fixture.componentRef.setInput('type', 'diamond');
    fixture.componentRef.setInput('width', 100);
    fixture.componentRef.setInput('height', 100);
    fixture.componentRef.setInput('unitSize', 2.5);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('2.5mm drills');
  });

  it('sizes fuse beads by bead size and shows how many pegboards they need', () => {
    fixture.componentRef.setInput('type', 'fuse_bead');
    fixture.componentRef.setInput('width', 58);
    fixture.componentRef.setInput('height', 30);
    fixture.componentRef.setInput('unitSize', 5);
    fixture.componentRef.setInput('boardPegs', 29);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('58 × 30 beads');
    expect(text).toContain('29.0 × 15.0 cm');
    expect(text).toContain('5mm beads');
    expect(text).toContain('2 × 2 boards of 29 × 29 pegs');
  });

  it('shows no board count for other crafts', () => {
    fixture.componentRef.setInput('type', 'diamond');
    fixture.componentRef.setInput('width', 58);
    fixture.componentRef.setInput('height', 30);
    fixture.componentRef.setInput('unitSize', 2.5);
    fixture.componentRef.setInput('boardPegs', 29);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('board');
    expect(fixture.nativeElement.textContent).toContain('58 × 30 drills');
  });
});
