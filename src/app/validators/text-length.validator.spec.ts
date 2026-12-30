import {FormControl} from '@angular/forms';
import {unicodeMaxLength} from './text-length.validator';

describe('Unicode text length limits', () => {
  it('accepts empty optional text and counts emoji as one character', () => {
    const control = new FormControl('', unicodeMaxLength(1000));
    expect(control.valid).toBeTrue();
    control.setValue('🙂'.repeat(1000));
    expect(control.valid).toBeTrue();
    control.setValue('🙂'.repeat(1001));
    expect(control.errors).toEqual({maxlength: {requiredLength: 1000, actualLength: 1001}});
  });
});
