import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

@Component({
  selector: 'sc-button',
  standalone: true,
  templateUrl: './button.html',
  styleUrl: './button.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Button {
  readonly variant = input<ButtonVariant>('primary');
  readonly type = input<'button' | 'submit'>('button');
  readonly disabled = input(false);
  /** For on/off buttons: sets aria-pressed and the pressed look. Leave null for ordinary buttons. */
  readonly toggled = input<boolean | null>(null);
  readonly pressed = output<void>();

  onClick(): void {
    if (!this.disabled()) this.pressed.emit();
  }
}
