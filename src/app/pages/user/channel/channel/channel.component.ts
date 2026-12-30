import {ChangeDetectorRef, Component, DestroyRef, inject} from '@angular/core';
import {ActivatedRoute, Router} from '@angular/router';
import {Channel, ChannelContentService, ChannelService, DeviceManagementComponent, LocalStoreService, RecordedVideo, RecordedVideoPreview, StreamPreview, SessionService, UserService} from '@shigde/core';
import {catchError, debounceTime, filter, Observable, of, Subject, take, tap} from 'rxjs';
import {map} from 'rxjs/operators';
import {AlertKind} from '../../../../entities/alert';
import {AlertService} from '../../../../providers/alert.service';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {NgbNavModule} from '@ng-bootstrap/ng-bootstrap';
import {DatePipe, NgOptimizedImage, NgTemplateOutlet} from '@angular/common';
import {FederativeService} from '../../../../providers/federative.service';
import {AvatarComponent} from '../../../../component/avatar/avatar.component';
import {StreamPreviewCardComponent} from '../../../../component/stream-preview-card/stream-preview-card.component';
import {ReplayActionsComponent} from '../../../../component/replay-actions/replay-actions.component';
import {ReplayStatusComponent} from '../../../../component/replay-status/replay-status.component';
import {ChannelPage} from './channel-content-page';

export interface CompChannel extends Channel {
  domain: string;
  title: string;
  banner: string;
}

type DashboardSection = 'settings' | 'streams';

@Component({
  selector: 'app-channel',
  imports: [
    NgOptimizedImage, DatePipe, NgTemplateOutlet, NgbNavModule, AvatarComponent,
    StreamPreviewCardComponent, ReplayActionsComponent, ReplayStatusComponent, DeviceManagementComponent
  ],
  templateUrl: './channel.component.html',
  styleUrl: './channel.component.scss'
})
export class ChannelComponent {
  private readonly userService = inject(UserService, {optional: true});
  private readonly content = inject(ChannelContentService);

  readonly dashboardSections = [
    {id: 'streams', label: 'Manage streams', icon: 'bi-broadcast'},
    {id: 'settings', label: 'Streaming settings', icon: 'bi-sliders'},
  ] as const;
  dashboardSection: DashboardSection = 'streams';
  streamingPolicyPending = true;

  selectDashboardSection(value: string): void {
    if (!this.isOwner) return;
    const section = this.dashboardSections.find(item => item.id === value);
    if (!section || section.id === this.dashboardSection) return;
    if (this.dashboardSection === 'streams') {
      this.managedStreamPage.cancel();
      this.pastStreamPage.cancel();
    }
    this.dashboardSection = section.id;
    if (section.id === 'streams') this.loadDashboardStreams();
  }

  dashboardQuery = '';
  pastStreamsExpanded = false;
  private readonly dashboardSearch = new Subject<string>();
  private readonly streamSearch = new Subject<string>();
  private readonly replaySearch = new Subject<string>();
  streamQuery = '';
  replayQuery = '';

  readonly livePage = new ChannelPage<StreamPreview>(cursor => this.content.getStreams(this.channelUuid, {limit: 3, filter: 'live', cursor}), () => this.cdr.markForCheck());
  readonly upcomingPage = new ChannelPage<StreamPreview>(cursor => this.content.getStreams(this.channelUuid, {limit: 3, filter: 'upcoming', cursor}), () => this.cdr.markForCheck());
  readonly latestReplayPage = new ChannelPage<RecordedVideoPreview>(cursor => this.content.getReplays(this.channelUuid, {limit: 3, cursor}), () => this.cdr.markForCheck());
  readonly streamPage = new ChannelPage<StreamPreview>(cursor => this.content.getStreams(this.channelUuid, {limit: 12, q: this.streamQuery, cursor}), () => this.cdr.markForCheck());
  readonly publicReplayPage = new ChannelPage<RecordedVideoPreview>(cursor => this.content.getReplays(this.channelUuid, {limit: 12, q: this.replayQuery, cursor}), () => this.cdr.markForCheck());
  readonly ownedReplayPage = new ChannelPage<RecordedVideo>(cursor => this.content.getOwnedReplays(this.channelUuid, {limit: 12, q: this.replayQuery, cursor}), () => this.cdr.markForCheck());

  readonly managedStreamPage = new ChannelPage<StreamPreview>(cursor => this.content.getOwnedStreams(this.channelUuid, {limit: 12, filter: 'programme', q: this.dashboardQuery, cursor}), () => this.cdr.markForCheck());
  readonly pastStreamPage = new ChannelPage<StreamPreview>(cursor => this.content.getOwnedStreams(this.channelUuid, {limit: 12, filter: 'past', q: this.dashboardQuery, cursor}), () => this.cdr.markForCheck());

  setDashboardQuery(query: string): void {
    this.dashboardQuery = query;
    this.managedStreamPage.invalidate();
    this.pastStreamPage.invalidate();
    this.pastStreamPage.cancel();
    this.dashboardSearch.next(query);
  }

  onPastStreamsToggle(open: boolean): void {
    this.pastStreamsExpanded = open;
    if (!open) this.pastStreamPage.cancel();
    else if (this.isOwner && this.activeTab === 'dashboard' && this.dashboardSection === 'streams' && !this.pastStreamPage.loaded && !this.pastStreamPage.loading) this.pastStreamPage.reset();
  }

  get liveNow(): StreamPreview[] { return this.livePage.items; }
  get comingUp(): StreamPreview[] { return this.upcomingPage.items; }
  get latestReplays(): RecordedVideoPreview[] { return this.latestReplayPage.items; }
  get archivePage(): ChannelPage<RecordedVideo> | ChannelPage<RecordedVideoPreview> { return this.isOwner ? this.ownedReplayPage : this.publicReplayPage; }
  get overviewLoaded(): boolean { return this.livePage.loaded && this.upcomingPage.loaded && this.latestReplayPage.loaded; }
  get overviewFailed(): boolean { return this.livePage.error || this.upcomingPage.error || this.latestReplayPage.error; }

  setStreamQuery(query: string): void {
    this.streamQuery = query;
    this.streamPage.invalidate();
    this.streamSearch.next(query);
  }
  setReplayQuery(query: string): void {
    this.replayQuery = query;
    this.archivePage.invalidate();
    this.replaySearch.next(query);
  }

  onTabChange(tab: string | number): void {
    this.activeTab = String(tab);
    if (tab === 'overview') this.loadOverview();
    if (tab === 'streams') this.streamPage.reset();
    if (tab === 'replays') this.archivePage.reset();
    if (tab === 'dashboard') { this.dashboardSection = 'streams'; this.loadDashboardStreams(); }
  }

  private loadOverview(): void { this.livePage.reset(); this.upcomingPage.reset(); this.latestReplayPage.reset(); }
  private loadDashboardStreams(): void {
    if (!this.isOwner || this.dashboardSection !== 'streams') return;
    this.managedStreamPage.reset();
    if (this.pastStreamsExpanded) this.pastStreamPage.reset();
  }
  public channel!: CompChannel;
  public banner = '';
  isOwner = false;
  activeTab = 'overview';
  recordReplaysByDefault = false;
  streamingPolicy: {mode: 'request' | 'open' | 'locked'; channelStatus: string; canStream: boolean} | null = null;
  streamingRequestPending = false;
  streamingPermissionNotice = false;
  private streamingPolicyWatching = false;

  private readonly channelUuid: string;
  private ownerUuid?: string;

  constructor(
    private readonly router: Router,
    private readonly channelService: ChannelService,
    private readonly localStore: LocalStoreService,
    private readonly alert: AlertService,
    activeRoute: ActivatedRoute,
    private readonly cdr: ChangeDetectorRef,
    session: SessionService,
    private readonly destroyRef: DestroyRef) {
    this.channelUuid = activeRoute.snapshot.params['channelUuid'];
    this.streamingPermissionNotice = activeRoute.snapshot.queryParamMap.get('streamingPermissionRequired') === 'true';
    if (this.streamingPermissionNotice) { this.activeTab = 'dashboard'; this.dashboardSection = 'settings'; }
    session.getUser().pipe(takeUntilDestroyed(destroyRef)).subscribe(user => {
      this.isOwner = !!user && user.channel_uuid === this.channelUuid;
      this.ownerUuid = this.isOwner ? user?.uuid : undefined;
      this.recordReplaysByDefault = !!this.ownerUuid && this.localStore.loadReplayDefault(this.ownerUuid);
      for (const page of [this.streamPage, this.publicReplayPage, this.ownedReplayPage, this.managedStreamPage, this.pastStreamPage]) {
        page.invalidate(); page.cancel();
      }
      if (!this.isOwner) { this.pastStreamsExpanded = false; this.dashboardSection = 'streams'; }
      this.loadOverview();
      if (this.activeTab === 'streams') this.streamPage.reset();
      if (this.activeTab === 'replays') this.archivePage.reset();
      if (this.activeTab === 'dashboard') this.loadDashboardStreams();
      if (!this.isOwner && this.activeTab === 'dashboard') this.activeTab = 'overview';
      if (this.isOwner) this.loadStreamingPolicy();
      this.cdr.markForCheck();
    });

    this.channelService.fetch(this.channelUuid).pipe(
      take(1),
      map((res) => {
        let {domain, name} = FederativeService.splitDomainNameToJson(res.data.name);
        // @ts-ignore
        const banner = res.data.banner_name == ''
          ? 'assets/images/default-banner-2.jpg'
          : `${window.location.origin}/static/${res.data.banner_name}`;
        this.banner = banner;
        return {...res.data, domain, title: res.data.display_name || name, banner};
      }),
      catchError(_ => this.handleError<null>('Could not load channel!', null)),
      filter(c => c !== null),
      tap((c) => { this.channel = c; this.cdr.markForCheck(); }),
    ).subscribe();

    this.streamSearch.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.streamPage.reset());
    this.replaySearch.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.archivePage.reset());
    this.dashboardSearch.pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.isOwner && this.activeTab === 'dashboard' && this.dashboardSection === 'streams') {
        this.managedStreamPage.reset();
        if (this.pastStreamsExpanded && !this.pastStreamPage.loading && !this.pastStreamPage.loaded) this.pastStreamPage.reset();
      }
    });
    this.destroyRef.onDestroy(() => {
      for (const page of [this.livePage, this.upcomingPage, this.latestReplayPage, this.streamPage, this.publicReplayPage, this.ownedReplayPage, this.managedStreamPage, this.pastStreamPage]) page.cancel();
    });
  }

  private loadStreamingPolicy(): void {
    if (!this.userService) { this.streamingPolicyPending = false; return; }
    if (this.streamingPolicyWatching) return;
    this.streamingPolicyWatching = true;
    this.userService.watchMyStreamingPolicy().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(state => {
      if (state.data) { this.streamingPolicy = state.data; this.streamingPolicyPending = false; }
      else if (state.error) { this.streamingPolicy = null; this.streamingPolicyPending = false; }
      this.cdr.markForCheck();
    });
  }

  requestStreaming(): void {
    if (this.streamingRequestPending || !this.userService) return;
    this.streamingRequestPending = true;
    this.userService.requestStreaming().pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.streamingRequestPending = false; this.userService?.refreshMyStreamingPolicy(); },
      error: () => { this.streamingRequestPending = false; this.alert.alert(AlertKind.DANGER, 'Could not submit streaming request'); }
    });
  }

  setReplayDefault(enabled: boolean): void {
    if (!this.ownerUuid) return;
    this.localStore.saveReplayDefault(this.ownerUuid, enabled);
    this.recordReplaysByDefault = enabled;
  }

  replayChanged(): void {
    this.archivePage.reset();
    this.latestReplayPage.reset();
  }

  replayPreview(video: RecordedVideo): StreamPreview {
    return {uuid: video.uuid, type: 'video', title: video.title, thumbnail: video.thumbnail,
      description: video.description, support: video.support, durationMs: video.durationMs,
      date: new Date(video.startedAt || video.createdAt), start_time: null, end_time: null,
      viewer: 0, likes: 0, dislikes: 0, isLive: false,
      ownerName: this.channel?.user || '', ownerUuid: video.ownerUuid, ownerAvatar: '',
      channelUuid: video.channelUuid, channelName: this.channel?.name || '',
      channelDisplayName: this.channel?.title || ''};
  }

  openLobby(stream: StreamPreview): void {
    if (!this.isOwner) return;
    this.router.navigate(['/channel', this.channelUuid, 'stream', stream.uuid, 'lobby']);
  }

  editChannel() {
    this.router.navigate(['/channel/' + this.channelUuid + '/edit']);
  }

  private handleError<T>(msg: string, resp: T): Observable<T> {
    this.alert.alert(AlertKind.DANGER, msg);
    return of(resp);
  }
}
