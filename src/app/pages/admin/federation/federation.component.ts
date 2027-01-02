import {Component, DestroyRef, inject} from '@angular/core';
import {AlertService} from '../../../providers/alert.service';
import {AlertKind} from '../../../entities/alert';
import {DatePipe} from '@angular/common';
import {HttpErrorResponse} from '@angular/common/http';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FederationService, FollowerPage, FollowRequest} from '@shigde/core';
import {BehaviorSubject, catchError, combineLatest, distinctUntilChanged, EMPTY, map, startWith, Subject, switchMap} from 'rxjs';

type Decision = 'accept' | 'reject';

@Component({
  selector: 'app-admin-federation',
  imports: [DatePipe, RouterLink],
  templateUrl: './federation.component.html',
})
export class FederationComponent {
  private readonly route = inject(ActivatedRoute);
  readonly embedded = this.route.snapshot?.data['embedded'] === true;
  readonly showFollowers = this.route.snapshot?.data['federationView'] === 'followers';
  requests: FollowRequest[] = [];
  total = 0;
  offset = 0;
  limit = 50;
  listLoading = true;
  listRefreshing = false;
  listError = '';
  selected: FollowRequest | null = null;
  selectedId: number | null = null;
  detailLoading = false;
  detailRefreshing = false;
  detailError = '';
  confirmation: Decision | null = null;
  saving = false;
  actionError = '';
  message = '';
  followers: FollowerPage | null = null;
  followersLoading = true;
  followersError = '';
  private readonly alerts = inject(AlertService);
  private readonly service = inject(FederationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reloadList = new Subject<number>();
  private readonly reloadFollowers = new Subject<number>();
  private readonly reloadDetail = new Subject<void>();
  private readonly pauseDetail = new BehaviorSubject(false);

  constructor() {
    if (this.showFollowers) {
      this.reloadFollowers.pipe(startWith(0), switchMap(offset => {
        this.followersLoading = true;
        this.followersError = '';
        return this.service.getFollowers(offset).pipe(catchError(error => {
          this.followers = null;
          this.followersLoading = false;
          this.followersError = this.errorMessage(error, 'Followers could not be loaded.');
          return EMPTY;
        }));
      }), takeUntilDestroyed()).subscribe(page => {
        this.followers = page;
        this.followersLoading = false;
      });
      return;
    }
    this.reloadList.pipe(startWith(0), switchMap(offset => {
      this.offset = offset;
      return this.service.watchPendingFollowRequests(offset);
    }), takeUntilDestroyed()).subscribe(state => {
      this.listLoading = state.data === null && !state.error;
      this.listRefreshing = state.loading;
      this.listError = state.error ? this.errorMessage(state.error, 'Open Follow requests could not be loaded.') : '';
      this.requests = state.data?.requests ?? [];
      this.total = state.data?.total ?? 0;
      this.limit = state.data?.limit ?? 50;
      if (state.data && this.offset > 0 && this.offset >= this.total) {
        this.reloadList.next(this.total ? Math.floor((this.total - 1) / this.limit) * this.limit : 0);
      }
    });
    const id = this.route.paramMap.pipe(map(params => params.get('id')), distinctUntilChanged());
    combineLatest([id, this.reloadDetail.pipe(startWith(undefined)), this.pauseDetail]).pipe(
      switchMap(([raw, , paused]) => {
        const parsed = raw && /^[1-9]\d*$/.test(raw) ? Number(raw) : null;
        const valid = parsed !== null && Number.isSafeInteger(parsed);
        const nextId = valid ? parsed : null;
        if (nextId !== this.selectedId) {
          this.selected = null;
          this.confirmation = null;
          this.actionError = '';
          this.message = '';
        }
        this.selectedId = nextId;
        this.detailError = raw && !valid ? 'Invalid Follow request ID.' : '';
        this.detailLoading = valid && !paused;
        this.detailRefreshing = false;
        if (!valid || paused) return EMPTY;
        return this.service.watchFollowRequest(parsed!);
      }), takeUntilDestroyed(),
    ).subscribe(state => {
      this.selected = state.data;
      this.detailLoading = state.data === null && !state.error;
      this.detailRefreshing = state.loading;
      this.detailError = state.error ? this.errorMessage(state.error, 'This Follow request could not be loaded.') : '';
      if (state.data?.status !== 'pending') this.confirmation = null;
    });
  }

  refresh(): void {
    if (this.saving) return;
    if (this.showFollowers) {
      this.reloadFollowers.next(this.followers?.offset ?? 0);
      return;
    }
    this.reloadList.next(this.offset);
    this.reloadDetail.next();
  }

  pageFollowers(offset: number): void {
    if (!this.followersLoading && offset >= 0) this.reloadFollowers.next(offset);
  }

  page(offset: number): void {
    if (!this.saving && !this.listRefreshing && offset >= 0) this.reloadList.next(offset);
  }

  ask(action: Decision): void {
    if (this.saving || this.selected?.status !== 'pending' || this.detailError) return;
    this.actionError = '';
    this.message = '';
    this.confirmation = action;
  }

  confirm(): void {
    const request = this.selected;
    const action = this.confirmation;
    if (this.saving || !request || request.status !== 'pending' || !action) return;
    this.saving = true;
    this.pauseDetail.next(true); // Cancel any earlier GET before committing a decision.
    this.actionError = '';
    const decision = action === 'accept' ? this.service.acceptFollowRequest(request.id) : this.service.rejectFollowRequest(request.id);
    decision.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: updated => {
        if (this.selectedId === request.id) {
          this.selected = updated;
          this.message = `Request ${updated.status}. The decision is saved; delivery is shown separately below.`;
          this.confirmation = null;
          void this.alerts.alert(AlertKind.SUCCESS, this.message);
        }
        this.saving = false;
        this.reloadList.next(this.offset);
        this.pauseDetail.next(false);
      },
      error: error => {
        if (this.selectedId === request.id) {
          this.actionError = this.decisionError(error);
          void this.alerts.alert(AlertKind.DANGER, this.actionError);
        }
        this.confirmation = null;
        this.saving = false;
        // A timeout may occur after commit; refresh instead of assuming the decision failed.
        this.reloadList.next(this.offset);
        this.pauseDetail.next(false);
      },
    });
  }

  actorLink(value: string): string | null {
    try {
      const url = new URL(value);
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
    } catch { return null; }
  }

  private errorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if ([401, 403].includes(error.status)) return 'Administrator access is required. Please check your login.';
      if (error.status === 404) return 'This resource is unavailable. Check the request link and server version.';
    }
    return `${fallback} Please refresh to try again.`;
  }

  private decisionError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 409) return 'Another administrator has already made a different decision. The request is being refreshed.';
      if (error.status === 503) return 'Federation is disabled on this server. Enable it before deciding on requests.';
      if ([401, 403, 404].includes(error.status)) return this.errorMessage(error, 'The decision could not be confirmed.');
    }
    return 'The decision could not be confirmed. Check the refreshed request status before trying again.';
  }
}
