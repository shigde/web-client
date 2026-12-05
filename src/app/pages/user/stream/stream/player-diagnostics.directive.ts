import {AfterViewInit, Directive, ElementRef, NgZone, OnDestroy} from '@angular/core';
import type MoqWatch from '@moq/watch/element';

/** Observes the live player without changing its playback or recovery policy. */
@Directive({selector: 'moq-watch[appPlayerDiagnostics]'})
export class PlayerDiagnosticsDirective implements AfterViewInit, OnDestroy {
  private readonly id = Math.random().toString(36).slice(2, 10);
  private timer?: ReturnType<typeof setInterval>;
  private samples = 0;
  private previousFrames?: number;
  private previousTime?: number;
  private previousState?: string;
  private lastBroadcast?: object;
  private broadcastGeneration = 0;
  private readonly pageHide = () => this.sample('pagehide');
  private readonly visibilityChange = () => this.sample('visibilitychange');

  constructor(private readonly element: ElementRef<MoqWatch>, private readonly zone: NgZone) {}

  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      this.sample('attached');
      this.timer = setInterval(() => this.sample(), 1000);
      window.addEventListener('pagehide', this.pageHide);
      document.addEventListener('visibilitychange', this.visibilityChange);
    });
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
    window.removeEventListener('pagehide', this.pageHide);
    document.removeEventListener('visibilitychange', this.visibilityChange);
    this.sample('detached');
  }

  private sample(reason?: string): void {
    const watch = this.element.nativeElement;
    const p = watch.player;
    const now = performance.now();
    const video = p.video.out.stats.peek();
    const active = p.broadcast.out.active.peek();
    if (active !== this.lastBroadcast) {
      this.lastBroadcast = active;
      this.broadcastGeneration++;
      reason ??= 'broadcast-changed';
    }
    const state = {
      status: p.broadcast.out.status.peek(),
      videoStalled: p.video.out.stalled.peek(),
      audioStalled: p.audio.out.stalled.peek(),
      paused: watch.controls.paused.peek(),
      muted: watch.controls.muted.peek(),
      visible: p.renderer.out.visible.peek(),
      tab: document.visibilityState,
      audioContext: p.audio.out.context.peek()?.state,
    };
    const stateKey = JSON.stringify(state);
    const elapsed = this.previousTime === undefined ? undefined : now - this.previousTime;
    const decodedFps = video && this.previousFrames !== undefined && elapsed
      ? (video.frameCount - this.previousFrames) * 1000 / elapsed : undefined;
    this.previousTime = now;
    this.previousFrames = video?.frameCount;
    const changed = this.previousState !== stateKey;
    this.previousState = stateKey;
    if (!reason && !changed && ++this.samples % 5 !== 0) return;
    // Serialize immediately: DevTools must show the values at the event, not live objects.
    // Deliberately omit the relay URL, which contains the authentication token.
    console.info('[Player diagnostics]', JSON.stringify({
      at: new Date().toISOString(), playerId: this.id, stream: watch.getAttribute('name'),
      event: reason ?? (changed ? 'state-changed' : 'sample'),
      broadcastGeneration: this.broadcastGeneration, subscribed: !!active, ...state,
      sampleIntervalMs: elapsed, decodedFps, videoStats: video,
      audioStats: p.audio.out.stats.peek(),
      videoTimestampMs: p.video.out.timestamp.peek(),
      renderedTimestampMs: p.renderer.out.timestamp.peek(),
      audioTimestampMs: p.audio.out.timestamp.peek(),
      videoBuffered: p.video.out.buffered.peek(), audioBuffered: p.audio.out.buffered.peek(),
      videoJitterMs: p.video.out.jitter.peek(), delayMs: p.sync.out.delay.peek(),
      syncTimestampMs: p.sync.out.timestamp.peek(), maxAgeMs: p.sync.out.maxAge.peek(),
      display: p.video.out.display.peek(),
    }));
  }
}
