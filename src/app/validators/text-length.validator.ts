import {ValidatorFn} from '@angular/forms';

// Match PostgreSQL char_length and the API's Unicode character count.
export const unicodeTextLength = (value: unknown): number => Array.from(String(value ?? '')).length;

export const unicodeMaxLength = (maximum: number): ValidatorFn => control => {
  const actualLength = unicodeTextLength(control.value);
  return actualLength > maximum ? {maxlength: {requiredLength: maximum, actualLength}} : null;
};
