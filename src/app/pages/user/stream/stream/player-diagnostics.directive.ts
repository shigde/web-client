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
    const p = watch;
    const now = performance.now();
    const video = p.video.out.stats.peek();
    const active = p.broadcast.out.active.peek();
    if (active !== this.lastBroadcast) {
      this.lastBroadcast = active;
      this.broadcastGeneration++;
      this.previousFrames = undefined;
      this.previousTime = undefined;
      reason ??= 'broadcast-changed';
    }
    const state = {
      status: p.broadcast.out.status.peek(),
      videoStalled: p.video.out.stalled.peek(),
      audioStalled: p.audio.out.stalled.peek(),
      paused: watch.controls.paused.peek(),
      muted: watch.controls.audio.muted.peek(),
      visible: p.renderer.out.visible.peek(),
      tab: document.visibilityState,
      audioContext: p.audio.out.context.peek()?.state,
    };
    const stateKey = JSON.stringify(state);
    const elapsed = this.previousTime === undefined ? undefined : now - this.previousTime;
    const decodedFps = video && this.previousFrames !== undefined && elapsed && video.frames >= this.previousFrames
      ? (video.frames - this.previousFrames) * 1000 / elapsed : undefined;
    this.previousTime = now;
    this.previousFrames = video?.frames;
    const changed = this.previousState !== stateKey;
    this.previousState = stateKey;
    if (!reason && !changed && ++this.samples % 5 !== 0) return;
    // Serialize immediately: DevTools must show the values at the event, not live objects.
    // Deliberately omit the relay URL, which contains the authentication token.
    const audio = p.audio.out.stats.peek();
    const arrival = (value: typeof video) => value?.arrival ? {
      timestampMs: value.arrival.timestamp.asMillis(),
      wallUnixMs: value.arrival.wall.asUnixMillis(),
    } : undefined;
    console.info('[Player diagnostics]', JSON.stringify({
      at: new Date().toISOString(), playerId: this.id, stream: watch.getAttribute('name'),
      event: reason ?? (changed ? 'state-changed' : 'sample'),
      broadcastGeneration: this.broadcastGeneration, subscribed: !!active, ...state,
      sampleIntervalMs: elapsed, decodedFps,
      videoStats: video ? {
        frames: video.frames, bytes: video.bytes, late: video.late,
        errors: video.errors, stalls: video.stalls,
        stalledMs: video.stalled.asMillis(), arrival: arrival(video),
      } : undefined,
      audioStats: audio ? {
        frames: audio.frames, bytes: audio.bytes, late: audio.late,
        errors: audio.errors, stalls: audio.stalls, underruns: audio.underruns, skips: audio.skips,
        stalledMs: audio.stalled.asMillis(), trimmedMs: audio.trimmed.asMillis(),
        acceleratedMs: audio.accelerated.asMillis(), arrival: arrival(audio),
      } : undefined,
      videoTimestampMs: p.video.out.timestamp.peek()?.asMillis(),
      renderedTimestampMs: p.renderer.out.timestamp.peek()?.asMillis(),
      audioTimestampMs: p.audio.out.timestamp.peek()?.asMillis(),
      videoBuffered: p.video.out.buffered.peek().map(range => ({startMs: range.start.asMillis(), endMs: range.end.asMillis()})),
      audioBuffered: p.audio.out.buffered.peek().map(range => ({startMs: range.start.asMillis(), endMs: range.end.asMillis()})),
      delayMs: p.sync.out.delay.peek().asMillis(),
      syncTimestampMs: p.sync.out.timestamp.peek()?.asMillis(), maxDelayMs: p.sync.out.maxDelay.peek().asMillis(),
      display: p.video.out.display.peek(),
    }));
  }
}
