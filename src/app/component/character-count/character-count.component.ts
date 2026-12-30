import {Component, Input} from '@angular/core';
import {DecimalPipe} from '@angular/common';
import {unicodeTextLength} from '../../validators/text-length.validator';

@Component({
  selector: 'app-character-count',
  standalone: true,
  imports: [DecimalPipe],
  template: `<p class="editor-character-count" [class.editor-character-count--exceeded]="count > limit">{{ count | number }} / {{ limit | number }}<span class="visually-hidden"> characters</span></p>`
})
export class CharacterCountComponent {
  @Input() value: unknown = '';
  @Input({required: true}) limit!: number;

  get count(): number { return unicodeTextLength(this.value); }
}
