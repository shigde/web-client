import {Observable, Subscription, take} from 'rxjs';
import {ChannelContentPage} from '@shigde/core';

/** A bounded server page. Replacing a query cancels its previous request. */
export class ChannelPage<T extends {uuid: string}> {
  items: T[] = [];
  nextCursor: string | null = null;
  loading = false;
  loaded = false;
  error = false;
  private request?: Subscription;

  constructor(private load: (cursor: string | null) => Observable<ChannelContentPage<T>>, private changed: () => void) {}

  invalidate(): void {
    this.cancel();
    this.items = [];
    this.nextCursor = null;
    this.loaded = false;
    this.error = false;
    this.loading = true;
    this.changed();
  }

  reset(): void { this.invalidate(); this.fetch(null); }

  more(): void {
    if (!this.loading && this.loaded && this.nextCursor) this.fetch(this.nextCursor);
  }

  cancel(): void { this.request?.unsubscribe(); this.loading = false; }

  private fetch(cursor: string | null): void {
    this.loading = true;
    this.error = false;
    this.changed();
    this.request = this.load(cursor).pipe(take(1)).subscribe({
      next: page => {
        const items = new Map(this.items.map(item => [item.uuid, item]));
        for (const item of page.items) items.set(item.uuid, item);
        this.items = [...items.values()];
        this.nextCursor = page.nextCursor;
        this.loaded = true;
        this.loading = false;
        this.changed();
      },
      error: () => { this.error = true; this.loaded = true; this.loading = false; this.changed(); }
    });
  }
}
