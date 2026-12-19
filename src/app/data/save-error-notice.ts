import { Component, inject } from '@angular/core';
import { TPipe } from '../i18n/t.pipe';
import { Store } from './store';
import { Notice } from '../ui/notice';

/** Tells the user that the latest save failed, so they do not assume the data is on disk. */
@Component({
  imports: [Notice, TPipe],
  selector: 'app-save-error-notice',
  styleUrl: './save-error-notice.css',
  templateUrl: './save-error-notice.html',
})
export class SaveErrorNotice {
  protected readonly store = inject(Store);
}
