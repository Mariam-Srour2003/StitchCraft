import { TestBed } from '@angular/core/testing';

import { buildAssemblyGuide } from '@hobbygrid/color';

import { AssemblyDiagramComponent } from './assembly-diagram';

describe('AssemblyDiagramComponent', () => {
  it('draws done and new pieces with labels and says which view it is', () => {
    const guide = buildAssemblyGuide({
      templateId: 'box',
      params: { width: 10, depth: 8, height: 6, lid: false },
    });
    const diagram = guide.steps[2].diagram;
    if (!diagram) throw new Error('expected a diagram');
    const fixture = TestBed.createComponent(AssemblyDiagramComponent);
    fixture.componentRef.setInput('diagram', diagram);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('svg')?.getAttribute('viewBox')).toBe('-1.5 -1.5 13 11');
    const roles = Array.from(el.querySelectorAll('polygon')).map((p) =>
      p.getAttribute('data-role'),
    );
    expect(roles.filter((r) => r === 'new')).toHaveLength(2);
    expect(roles.filter((r) => r === 'done')).toHaveLength(3);
    expect(el.querySelector('polygon')?.getAttribute('points')).toBe('0,0 10,0 10,8 0,8');
    const labels = Array.from(el.querySelectorAll('text')).map((t) => t.textContent?.trim());
    expect(labels).toEqual(['Base', 'A', 'A', 'B', 'B']);
    expect(el.textContent).toContain('Seen from above');
  });
});
