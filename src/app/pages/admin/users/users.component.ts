import {Component, DestroyRef, inject, TemplateRef, ViewChild} from '@angular/core';
import {AlertService} from '../../../providers/alert.service';
import {AlertKind} from '../../../entities/alert';
import {DatePipe} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {NgbDropdownModule, NgbModal, NgbModalRef} from '@ng-bootstrap/ng-bootstrap';
import type {Options} from '@popperjs/core';
import {RouterLink} from '@angular/router';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {AdminUser, Role, SessionService, UserService} from '@shigde/core';
import {catchError, of, startWith, Subject, switchMap} from 'rxjs';

@Component({
  selector: 'app-admin-users',
  imports: [DatePipe, FormsModule, RouterLink, NgbDropdownModule],
  templateUrl: './users.component.html'
})
export class UsersComponent {
  users: AdminUser[] = [];
  total = 0;
  activeTotal: number | null = null;
  offset = 0;
  search = '';
  appliedSearch = '';
  loading = true;
  saving = false;
  error = '';
  message = '';
  currentUuid = '';
  pending: AdminUser | null = null;
  pendingRole: AdminUser | null = null;
  streamingMode: 'request' | 'open' | 'locked' | null = null;
  streamingPolicyLoaded = false;
  readonly Role = Role;
  readonly pageSize = 50;
  readonly menuPopperOptions = (options: Partial<Options>): Partial<Options> => ({
    ...options,
    strategy: 'fixed',
    modifiers: [
      ...(options.modifiers ?? []),
      {name: 'preventOverflow', options: {rootBoundary: 'viewport', padding: 8, altAxis: true, tether: false}},
    ],
  });
  private readonly alerts = inject(AlertService);
  private readonly service = inject(UserService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload = new Subject<void>();
  private readonly modal = inject(NgbModal);
  private decisionModal?: NgbModalRef;
  @ViewChild('decision', {static: true}) private decision!: TemplateRef<unknown>;

  constructor() {
    this.destroyRef.onDestroy(() => this.decisionModal?.close());
    inject(SessionService).getUser().pipe(takeUntilDestroyed()).subscribe(user => this.currentUuid = user?.uuid ?? '');
    this.service.getStreamingPolicy().pipe(takeUntilDestroyed(), catchError(() => of(null))).subscribe(policy => {
      this.streamingMode = policy?.mode ?? null;
      this.streamingPolicyLoaded = true;
    });
    this.reload.pipe(
      startWith(undefined),
      switchMap(() => {
        this.loading = true;
        this.error = '';
        this.pending = null;
        this.pendingRole = null;
        return this.service.getAdminUsers(this.appliedSearch, this.offset).pipe(catchError(() => of(null)));
      }), takeUntilDestroyed()
    ).subscribe(page => {
      this.loading = false;
      this.users = page?.users ?? [];
      this.total = page?.total ?? 0;
      this.activeTotal = page?.active_total ?? null;
      if (!page) {
        this.error = 'Users could not be loaded. Please try again.';
        void this.alerts.alert(AlertKind.DANGER, this.error);
      }
    });
  }

  find(): void {
    this.appliedSearch = this.search.trim();
    this.offset = 0;
    this.message = '';
    this.reload.next();
  }

  go(offset: number): void {
    this.offset = offset;
    this.reload.next();
  }

  ask(user: AdminUser, kind: 'active' | 'role'): void {
    if (this.saving || this.decisionModal || user.uuid === this.currentUuid) return;
    this.error = '';
    this.message = '';
    this.pending = kind === 'active' ? user : null;
    this.pendingRole = kind === 'role' ? user : null;
    const ref = this.modal.open(this.decision, {
      centered: true, scrollable: true, backdrop: 'static',
      beforeDismiss: () => !this.saving, windowClass: 'admin-modal', ariaLabelledBy: 'admin-decision-title',
    });
    this.decisionModal = ref;
    const reset = () => {
      if (this.decisionModal === ref) {
        this.decisionModal = undefined;
        this.pending = null;
        this.pendingRole = null;
      }
    };
    ref.result.then(reset, reset);
  }

  cancelDecision(): void {
    if (this.saving) return;
    this.decisionModal?.close();
    this.decisionModal = undefined;
    this.pending = null;
    this.pendingRole = null;
  }

  confirm(): void {
    const user = this.pending;
    if (!user || this.saving) return;
    this.saving = true;
    this.error = '';
    this.message = '';
    this.service.setUserActive(user.uuid, !user.active).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: active => {
        if (this.activeTotal !== null && active !== user.active) this.activeTotal += active ? 1 : -1;
        this.users = this.users.map(row => row.uuid === user.uuid ? {...row, active} : row);
        this.message = `${user.name}: user ${active ? 'activated' : 'blocked'}.`;
        this.pending = null;
        this.saving = false;
        this.cancelDecision();
        void this.alerts.alert(AlertKind.SUCCESS, this.message);
      },
      error: () => {
        this.error = 'User status could not be changed. Please try again.';
        void this.alerts.alert(AlertKind.DANGER, this.error);
        this.saving = false;
      }
    });
  }

  roleName(role: Role): string {
    return {0: 'Anonymous', 1: 'Admin', 2: 'User', 3: 'Guest', 4: 'Application', 5: 'Service', 6: 'Organisation'}[role] ?? 'Unknown';
  }

  streamingPermissionLabel(user: AdminUser): string {
    if (!this.streamingPolicyLoaded) return 'Loading…';
    if (!this.streamingMode) return 'Unavailable';
    if (this.streamingMode === 'locked') return 'Server locked';
    if (user.streaming_status === 'blocked') return 'Blocked';
    if (this.streamingMode === 'open') return 'Allowed by default';
    return user.streaming_status === 'requested' ? 'Requested' : user.streaming_status === 'allowed' ? 'Granted' : 'Not granted';
  }

  confirmRole(): void {
    const user = this.pendingRole;
    if (!user || this.saving) return;
    this.saving = true;
    this.error = '';
    this.message = '';
    const role = user.role === Role.ADMIN ? Role.USER : Role.ADMIN;
    this.service.setUserRole(user.uuid, role).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: updatedRole => {
        this.users = this.users.map(row => row.uuid === user.uuid ? {...row, role: updatedRole} : row);
        this.message = `${user.name}: role changed to ${this.roleName(updatedRole)}.`;
        this.pendingRole = null;
        this.saving = false;
        this.cancelDecision();
        void this.alerts.alert(AlertKind.SUCCESS, this.message);
      },
      error: () => {
        this.error = 'Role could not be changed. Refresh the list and check your admin access.';
        void this.alerts.alert(AlertKind.DANGER, this.error);
        this.saving = false;
      }
    });
  }

  setStreaming(user: AdminUser, status: 'inherited' | 'allowed' | 'blocked'): void {
    if (!user.channel_uuid || this.saving || !this.streamingMode || (this.streamingMode === 'locked' && status === 'allowed')) return;
    const warning = status === 'blocked'
      ? `Block ${user.name}'s channel? This stops its live stream and unpublishes all of its public streams and recordings. The account itself remains active.`
      : status === 'inherited' && user.streaming_status
        ? `Remove the individual ${user.streaming_status} setting for ${user.name}? The channel will follow the server's current default policy.`
        : '';
    if (warning && !confirm(warning)) return;
    this.saving = true; this.error = ''; this.message = '';
    this.service.setChannelStreaming(user.channel_uuid, status).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.users = this.users.map(row => row.uuid === user.uuid ? {...row, streaming_status: status === 'inherited' ? null : status} : row);
        this.message = status === 'allowed'
          ? `${user.name}: streaming permission granted.`
          : status === 'blocked'
            ? `${user.name}: channel blocked from streaming.`
            : `${user.name}: individual streaming setting removed; server default applies.`;
        void this.alerts.alert(AlertKind.SUCCESS, this.message);
        this.saving = false;
      },
      error: () => { this.error = 'Channel streaming permission could not be changed.'; void this.alerts.alert(AlertKind.DANGER, this.error); this.saving = false; }
    });
  }
}
