import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

export type FilePickerVariant = 'primary' | 'link' | 'chip';

/**
 * A "choose file" control. The native `<input type="file">` stays in the light DOM inside a
 * `<label>` but is visually hidden, so keyboard and screen reader behaviour is the browser's own
 * and specs can still query the input by `testId`. The label text is projected:
 * `<app-file-picker>Choose file</app-file-picker>`.
 */
@Component({
  selector: 'app-file-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './file-picker.html',
  styleUrl: './file-picker.css',
})
export class FilePicker {
  /** Same syntax as the native `accept` attribute, e.g. `.csv,.json`. */
  readonly accept = input('');
  readonly multiple = input(false);
  readonly variant = input<FilePickerVariant>('primary');
  /** Set on the native input, because specs and the e2e hooks look for it there. */
  readonly testId = input<string | null>(null);
  /** Emits the chosen files. Nothing is emitted when the user cancels the dialog. */
  readonly changed = output<File[]>();

  protected onChange(input: HTMLInputElement): void {
    const files = Array.from(input.files ?? []);
    if (files.length > 0) this.changed.emit(files);
    // Allows picking the same file again.
    input.value = '';
  }
}
