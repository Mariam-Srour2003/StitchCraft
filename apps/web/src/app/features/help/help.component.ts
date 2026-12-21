import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { TranslatePipe } from '@app/core/i18n/translate.pipe';

import { SHORTCUTS } from '@app/domain/editor/shortcuts';

export const GLOSSARY: readonly { term: string; definition: string }[] = [
  {
    term: 'Aida',
    definition:
      'The most common cross-stitch fabric: an even weave with clear holes at each square.',
  },
  {
    term: 'Count',
    definition:
      'Stitches per inch of fabric. 14-count Aida fits 14 stitches in an inch; higher counts make a smaller, finer piece.',
  },
  {
    term: 'Floss / thread',
    definition:
      'Embroidery cotton. A DMC skein is 8 m long and made of 6 strands you separate before stitching.',
  },
  {
    term: 'Strands',
    definition:
      'How many of the 6 floss strands you stitch with at once: usually 2 on 14-count, 3 on 11-count, 1 on very fine fabric.',
  },
  {
    term: 'Skein',
    definition:
      'One bundle of floss. Hobbygrid estimates how many you need per color from the stitch count and fabric.',
  },
  { term: 'Full cross stitch', definition: 'One "X" covering one square of the chart.' },
  {
    term: 'Backstitch',
    definition:
      'Straight outline stitches along the edges of squares, used for detail and lettering.',
  },
  {
    term: 'Half / quarter stitch',
    definition:
      'Part of a cross: a half stitch is one diagonal, a quarter runs from a corner to the centre. Used for curves and fine detail.',
  },
  {
    term: 'Confetti',
    definition:
      'Single stitches of a color scattered on their own - slow to stitch. Photo conversions make lots; Clean up removes them.',
  },
  {
    term: 'Drill',
    definition:
      'A tiny resin "diamond" placed on the sticky canvas in diamond painting. Usually 2.5-2.8 mm.',
  },
  {
    term: 'Square vs round drills',
    definition:
      'Square drills sit edge to edge for a full mosaic look; round drills are easier to place and sparkle more.',
  },
  {
    term: 'Chart',
    definition: 'The printed grid where each symbol tells you which color goes in each square.',
  },
  {
    term: 'Centre lines',
    definition:
      'Marks at the middle of the chart. Most stitchers start from the centre of the fabric so the design ends up centred.',
  },
  {
    term: 'Paint by number',
    definition:
      'A canvas divided into outlined regions, each numbered with the paint color that fills it.',
  },
  {
    term: 'Plastic canvas',
    definition:
      'A stiff plastic mesh stitched with yarn, then cut out along the bars and overcast. 7-count with worsted yarn is the easy start; 14-count takes embroidery floss like Aida, and perforated paper works the same way.',
  },
  {
    term: 'Bead loom',
    definition:
      'A frame holding warp threads one more than the beads across. Each row of beads is picked up left to right, pushed up between the warps and locked by passing back through them on top.',
  },
  {
    term: 'Colour vision preview',
    definition:
      "On a pattern page, Colour vision redraws the chart as someone with red-, green- or blue-blindness would see it, and lists colours that would look alike, so you can rely on the symbols or swap a colour. It's a simulation (Machado et al., 2009), not a diagnosis.",
  },
  {
    term: 'Punch needle',
    definition:
      "Loops of yarn punched through monk's cloth from the back with a hollow needle. The design is traced mirrored, because the loops show on the other side.",
  },
  {
    term: 'Rhinestone template',
    definition:
      'A sheet with a hole for every stone. Brush the stones in, lift them with transfer tape and iron them onto fabric. Sizes go by SS number: SS16 is 3.9 mm, SS20 is 4.7 mm and the easiest to handle.',
  },
  {
    term: 'Fuse beads',
    definition:
      'Small plastic beads (Perler, Hama, Artkal) placed on a pegboard and ironed so they melt together.',
  },
];

const FAQ: readonly { q: string; a: string }[] = [
  {
    q: 'How big will my finished piece be?',
    a: 'Divide the stitch count by the fabric count: an 84 × 70 pattern on 14-count is 6 × 5 inches. Add a few inches of margin on every side for framing. The Calculators page does this for you.',
  },
  {
    q: 'How accurate are the skein estimates?',
    a: 'They assume full cross stitches, the usual strand count for your fabric and 30% waste, which lands around 1,900 stitches per skein on 14-count with 2 strands. Buy one extra skein of your main colors if dye lots matter to you.',
  },
  {
    q: 'Why do converted photos look blocky?',
    a: 'Every square is one stitch, so detail depends on size. Try a larger pattern width, fewer colors for bold graphic images, or more colors for photos.',
  },
  {
    q: 'Where is my stitching progress saved?',
    a: 'With the pattern itself, when you press Save in the editor, so it follows you between devices.',
  },
  {
    q: 'Where are my stash and settings saved?',
    a: 'When you are signed in, your stash and settings (fabric count, strands, drill size, pace and shop region) are saved to your account and follow you to other devices. As a guest they stay in this browser and move to your account when you sign in. The canvas theme, language and beginner mode stay with each browser.',
  },
];

@Component({
  selector: 'sc-help',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  templateUrl: './help.component.html',
  styleUrl: './help.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HelpComponent {
  protected readonly glossary = GLOSSARY;
  protected readonly faq = FAQ;
  protected readonly shortcuts = SHORTCUTS;
}
