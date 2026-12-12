import { TestBed } from '@angular/core/testing';

import { HowToCard } from './how-to-card';

function render(type: 'fuse_bead' | 'cross_stitch' | 'diamond' | 'color_by_number') {
  const fixture = TestBed.createComponent(HowToCard);
  fixture.componentRef.setInput('type', type);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('HowToCard', () => {
  it('shows the fuse-bead steps with the grown-up ironing note', () => {
    const el = render('fuse_bead');
    expect(el.querySelector('[role="heading"]')?.textContent).toContain('fuse beads');
    const steps = Array.from(el.querySelectorAll('li')).map((li) => li.textContent ?? '');
    expect(steps).toHaveLength(4);
    expect(steps[0]).toMatch(/pegboard/);
    expect(steps[1]).toMatch(/ironing paper/);
    expect(steps[2]).toMatch(/Iron gently/);
    expect(steps[3]).toMatch(/cool/);
    expect(el.querySelector('.sc-how-to__safety')?.textContent).toContain(
      'A grown-up should do the ironing',
    );
  });

  it('has 3-4 steps for cross-stitch and diamond painting', () => {
    for (const type of ['cross_stitch', 'diamond'] as const) {
      const count = render(type).querySelectorAll('li').length;
      expect(count).toBeGreaterThanOrEqual(3);
      expect(count).toBeLessThanOrEqual(4);
    }
  });

  it('renders nothing for a craft without beginner steps', () => {
    expect(render('color_by_number').querySelector('section')).toBeNull();
  });

  it('labels the section by its heading', () => {
    const section = render('diamond').querySelector('section')!;
    const heading = section.querySelector('[role="heading"]')!;
    expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(heading.getAttribute('aria-level')).toBe('2');
  });
});
