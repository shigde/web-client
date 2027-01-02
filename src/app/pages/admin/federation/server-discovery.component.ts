import {Component, DestroyRef, ElementRef, inject, TemplateRef, viewChild} from '@angular/core';
import {HttpClient, HttpErrorResponse} from '@angular/common/http';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FederatedServer, FederationService, FollowingPage, FollowingServer, ParameterService, PollingService} from '@shigde/core';
import {catchError, EMPTY, map, startWith, Subject, switchMap} from 'rxjs';

import type {Options} from '@popperjs/core';
import {NgbDropdownModule, NgbModal} from '@ng-bootstrap/ng-bootstrap';

type RelationshipAction = 'unfollow' | 'block' | 'unblock';

interface InstanceRelationship {
  name: string;
  domain: string;
  follower: boolean;
  following: boolean;
  blocked: boolean;
}

interface RelationshipPage {
  instances: InstanceRelationship[];
  offset: number;
  next_offset: number | null;
}

@Component({
  selector: 'app-admin-server-discovery',
  imports: [RouterLink, NgbDropdownModule],
  templateUrl: './server-discovery.component.html',
})
export class ServerDiscoveryComponent {
  private readonly route = inject(ActivatedRoute);
  readonly view: 'discovery' | 'instances' | 'outgoing' =
    this.route.snapshot.data['federationView'] ?? 'discovery';
  readonly embedded = this.view === 'instances' || this.route.snapshot.data['embedded'] === true;
  readonly menuPopperOptions = (options: Partial<Options>): Partial<Options> => ({
    ...options,
    strategy: 'fixed',
    modifiers: [
      ...(options.modifiers ?? []),
      {name: 'preventOverflow', options: {rootBoundary: 'viewport', padding: 8, altAxis: true, tether: false}},
    ],
  });
  private readonly modal = this.view === 'instances' ? inject(NgbModal) : null;
  private readonly polling = this.view === 'instances' ? inject(PollingService) : null;
  private readonly http = this.view === 'instances' ? inject(HttpClient) : null;
  private readonly params = this.view === 'instances' ? inject(ParameterService) : null;
  private readonly decision = viewChild<TemplateRef<unknown>>('relationshipDecision');
  relationshipActionError = '';
  relationshipActionBusy = false;
  relationships: RelationshipPage | null = null;
  relationshipsLoading = false;
  relationshipsError = '';
  private readonly reloadRelationships = new Subject<number>();
  private readonly domainInput = viewChild<ElementRef<HTMLInputElement>>('domain');
  foundServer: FederatedServer | null = null;
  serverSearchError = '';
  serverSearchLoading = false;
  following: FollowingPage | null = null;
  followingLoading = true;
  followingError = '';
  followBusy = false;
  followError = '';
  private lastFollow: FollowingServer | null = null;
  readonly followStatus: Record<FollowingServer['status'], string> = {
    pending: 'Pending', accepted: 'Confirmed', rejected: 'Rejected', delivery_failed: 'Delivery failed',
  };
  private readonly service = inject(FederationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reloadFollowing = new Subject<number>();

  constructor() {
    const {http, params} = this;
    if (http && params) {
      this.reloadRelationships.pipe(startWith(0), switchMap(offset => {
        this.relationshipsLoading = true;
        this.relationshipsError = '';
        return http.get<{data: RelationshipPage}>(`${params.API_PREFIX}/admin/federation/instance-follows`, {
          params: {offset},
        }).pipe(map(response => response.data), catchError(error => {
          this.relationshipsLoading = false;
          this.relationshipsError = this.errorMessage(error, 'Instances could not be loaded.');
          return EMPTY;
        }));
      }), takeUntilDestroyed()).subscribe(page => {
        this.relationships = page;
        this.relationshipsLoading = false;
        if (!page.instances.length && page.offset > 0) this.pageRelationships(Math.max(0, page.offset - 50));
      });
    }
    this.reloadFollowing.pipe(startWith(0), switchMap(offset => {
      this.followingLoading = true;
      return this.service.watchFollowing(offset);
    }), takeUntilDestroyed()).subscribe(state => {
      this.following = state.data;
      this.followingLoading = state.loading && !state.data;
      this.followingError = state.error ? this.errorMessage(state.error, 'This list could not be loaded.') : '';
      const current = state.data?.following.find(server => server.domain === this.lastFollow?.domain);
      if (current) this.lastFollow = current;
      if (state.data && state.data.offset > 0 && !state.data.following.length) {
        this.reloadFollowing.next(Math.max(0, state.data.offset - 50));
      }
    });
  }

  askRelationshipAction(instance: InstanceRelationship, action: RelationshipAction): void {
    const template = this.decision();
    if (!template || !this.modal || this.relationshipActionBusy) return;
    this.relationshipActionError = '';
    this.pendingRelationshipAction = {instance, action};
    const confirmation = this.modal.open(template, {ariaLabelledBy: 'instance-action-heading'});
    confirmation.result.then(
      () => { this.pendingRelationshipAction = null; this.applyRelationshipAction(instance, action); },
      () => { this.pendingRelationshipAction = null; },
    );
  }

  pendingRelationshipAction: {instance: InstanceRelationship; action: RelationshipAction} | null = null;

  private applyRelationshipAction(instance: InstanceRelationship, action: RelationshipAction): void {
    if (!this.http || !this.params || this.relationshipActionBusy) return;
    this.relationshipActionBusy = true;
    this.http.post(`${this.params.API_PREFIX}/admin/federation/instance-follows/actions`, {
      domain: instance.domain,
      action,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.relationshipActionBusy = false;
        if (this.lastFollow?.domain === instance.domain) this.lastFollow = null;
        if (this.foundServer?.domain === instance.domain) this.foundServer = null;
        this.reloadRelationships.next(this.relationships?.offset ?? 0);
        this.polling?.refresh('admin-federation-following:0');
        this.polling?.refresh('admin-federation-instance-follow-counts');
      },
      error: error => {
        this.relationshipActionBusy = false;
        this.relationshipActionError = this.errorMessage(error, 'The instance relationship could not be updated.');
      },
    });
  }

  lookUpInstance(domain: string): void {
    const input = this.domainInput()?.nativeElement;
    if (input) {
      input.value = domain;
      input.focus();
    }
    this.searchServer(domain);
  }

  searchServer(domain: string): void {
    if (this.serverSearchLoading || this.followBusy || !domain.trim()) return;
    const isHandle = domain.includes('@');
    this.foundServer = null;
    this.serverSearchError = '';
    this.followError = '';
    this.serverSearchLoading = true;
    this.service.searchServer(domain).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: server => {
        this.foundServer = server;
        this.serverSearchLoading = false;
      },
      error: error => {
        this.serverSearchLoading = false;
        if (error instanceof HttpErrorResponse && error.status === 400) {
          this.serverSearchError = 'Enter a domain or a handle such as user@example.org.';
        } else if (error instanceof HttpErrorResponse && error.status === 404) {
          this.serverSearchError = isHandle
            ? 'This handle did not resolve to a verified instance actor.'
            : 'No ActivityPub server with NodeInfo was found for this domain.';
        } else {
          this.serverSearchError = isHandle && error instanceof HttpErrorResponse && error.status === 503
            ? 'The lookup is unavailable. Check that federation is enabled and try again.'
            : this.errorMessage(error, 'The domain could not be reached.');
        }
      },
    });
  }

  isBlocked(domain: string): boolean {
    return this.relationships?.instances.some(instance => instance.domain === domain && instance.blocked) ?? false;
  }

  currentFollow(domain: string): FollowingServer | undefined {
    return this.following?.following.find(server => server.domain === domain)
      ?? (this.lastFollow?.domain === domain ? this.lastFollow : undefined);
  }

  followServer(server: FederatedServer): void {
    if (this.followBusy || !server.actor_id) return;
    this.followBusy = true;
    this.followError = '';
    this.service.followServer(server.domain, server.actor_id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: updated => {
        this.lastFollow = updated;
        this.followBusy = false;
        this.reloadFollowing.next(0);
        this.reloadRelationships.next(this.relationships?.offset ?? 0);
      },
      error: error => {
        this.followBusy = false;
        this.followError = error instanceof HttpErrorResponse && error.status === 404
          ? 'This server did not advertise a compatible instance actor.'
          : error instanceof HttpErrorResponse && error.status === 409
          ? 'The instance actor changed. Search again before following.'
          : this.errorMessage(error, 'The Follow request could not be queued.');
      },
    });
  }

  pageRelationships(offset: number): void {
    if (!this.relationshipsLoading && offset >= 0) this.reloadRelationships.next(offset);
  }

  pageFollowing(offset: number): void {
    if (!this.followingLoading && offset >= 0) this.reloadFollowing.next(offset);
  }

  private errorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if ([401, 403].includes(error.status)) return 'Administrator access is required. Please check your login.';
      if (error.status === 404) return 'This resource is unavailable. Check the request link and server version.';
    }
    return `${fallback} Please refresh to try again.`;
  }
}
