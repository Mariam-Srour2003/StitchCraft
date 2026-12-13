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

  it('labels needlepoint by canvas mesh and shows the canvas with its margin', () => {
    fixture.componentRef.setInput('type', 'needlepoint');
    fixture.componentRef.setInput('width', 130);
    fixture.componentRef.setInput('height', 65);
    fixture.componentRef.setInput('unitSize', 13);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('130 × 65 stitches');
    expect(text).toContain('10.0" × 5.0"');
    expect(text).toContain('13-mesh canvas');
    expect(text).toContain('Canvas with 2" margin: 14.0" × 9.0"');
  });

  it('counts latch hook in knots on rug canvas', () => {
    fixture.componentRef.setInput('type', 'latch_hook');
    fixture.componentRef.setInput('width', 75);
    fixture.componentRef.setInput('height', 30);
    fixture.componentRef.setInput('unitSize', 3.75);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('75 × 30 knots');
    expect(text).toContain('3.75-mesh canvas');
    expect(text).toContain('Canvas with 2" margin: 24.0" × 12.0"');
  });

  it('shows no canvas margin for crafts not worked on canvas', () => {
    fixture.componentRef.setInput('type', 'cross_stitch');
    fixture.componentRef.setInput('width', 140);
    fixture.componentRef.setInput('height', 140);
    fixture.componentRef.setInput('unitSize', 14);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('margin');
  });

  it('sizes mosaics by tile plus grout and counts tile sheets', () => {
    fixture.componentRef.setInput('type', 'mosaic');
    fixture.componentRef.setInput('width', 30);
    fixture.componentRef.setInput('height', 20);
    fixture.componentRef.setInput('unitSize', 20);
    fixture.componentRef.setInput('groutMm', 2);
    fixture.componentRef.setInput('boardPegs', 15);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('30 × 20 tiles');
    expect(text).toContain('66.0 × 44.0 cm');
    expect(text).toContain('20mm tiles + 2mm grout');
    expect(text).toContain('2 × 2 sheets of 15 × 15 tiles');
  });

  it('sizes pixel quilts by the finished square and names the cut size', () => {
    fixture.componentRef.setInput('type', 'pixel_quilt');
    fixture.componentRef.setInput('width', 40);
    fixture.componentRef.setInput('height', 30);
    fixture.componentRef.setInput('unitSize', 2);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('40 × 30 squares');
    expect(text).toContain('80.0" × 60.0"');
    expect(text).toContain('2" finished squares (cut 2½")');
    expect(text).not.toContain('sheet');
  });

  it('shows the plastic canvas sheets and how to cut the piece out, with no margin (#59)', () => {
    fixture.componentRef.setInput('type', 'plastic_canvas');
    fixture.componentRef.setInput('width', 150);
    fixture.componentRef.setInput('height', 100);
    fixture.componentRef.setInput('unitSize', 7);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('4 sheets of 10.5" × 13.5"');
    expect(text).toContain('overcast the edges');
    expect(text).not.toContain('margin');
  });

  it('says a small plastic canvas design fits on one sheet', () => {
    fixture.componentRef.setInput('type', 'plastic_canvas');
    fixture.componentRef.setInput('width', 30);
    fixture.componentRef.setInput('height', 30);
    fixture.componentRef.setInput('unitSize', 7);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Fits on one 10.5" × 13.5" sheet');
  });

  it('reads punch needle as stitches per inch, with the trace-it-mirrored note', () => {
    fixture.componentRef.setInput('type', 'punch_needle');
    fixture.componentRef.setInput('width', 40);
    fixture.componentRef.setInput('height', 40);
    fixture.componentRef.setInput('unitSize', 8);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('8 stitches per inch');
    expect(text).toContain('mirrored');
    expect(text).toContain('5.0" × 5.0"'); // 40 stitches at 8 per inch
  });
});
