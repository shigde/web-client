import {ElementRef, NgZone} from '@angular/core';
import {Duration, Wall} from '@moq/clock';
import type MoqWatch from '@moq/watch/element';
import {PlayerDiagnosticsDirective} from './player-diagnostics.directive';

describe('MoQ player diagnostics', () => {
  const signal = <T>(value: T) => ({peek: () => value});

  function fixture() {
    let active = {};
    const video = {
      frames: 30, bytes: 1000, late: 1, errors: 0, stalls: 1,
      stalled: Duration.millis(125),
      arrival: {timestamp: Duration.millis(2000), wall: Wall.unixMillis(1700000000000)},
    };
    const timestamp = signal(Duration.millis(2000));
    const buffered = signal([{start: Duration.millis(1800), end: Duration.millis(2200)}]);
    const watch = {
      getAttribute: () => 'test-stream',
      broadcast: {out: {active: {peek: () => active}, status: signal('live')}},
      controls: {paused: signal(false), audio: {muted: signal(true)}},
      video: {out: {stats: signal(video), stalled: signal(false), timestamp, buffered, display: signal({width: 1280, height: 720})}},
      audio: {out: {
        stats: signal({...video, underruns: 2, skips: 1, trimmed: Duration.millis(50), accelerated: Duration.millis(10)}),
        stalled: signal(false), context: signal({state: 'running'}), timestamp, buffered,
      }},
      renderer: {out: {visible: signal(true), timestamp}},
      sync: {out: {delay: signal(Duration.millis(350)), timestamp, maxDelay: signal(Duration.millis(1000))}},
    };
    const directive = new PlayerDiagnosticsDirective(new ElementRef(watch as unknown as MoqWatch), {} as NgZone);
    const sample = () => Reflect.get(directive, 'sample').call(directive, 'test');
    return {sample, video, restart: () => { active = {}; }};
  }

  it('serializes real MoQ time objects in explicit units through the current player API', () => {
    const log = spyOn(console, 'info');
    const player = fixture();
    expect(() => player.sample()).not.toThrow();
    const value = JSON.parse(log.calls.mostRecent().args[1]);
    expect(value.muted).toBeTrue();
    expect(value.videoStats.stalledMs).toBe(125);
    expect(value.videoStats.arrival).toEqual({timestampMs: 2000, wallUnixMs: 1700000000000});
    expect(value.audioStats.trimmedMs).toBe(50);
    expect(value.videoBuffered).toEqual([{startMs: 1800, endMs: 2200}]);
    expect(value.delayMs).toBe(350);
    expect(value.maxDelayMs).toBe(1000);
  });

  it('does not report negative frame rates when counters reset or the broadcast changes', () => {
    const log = spyOn(console, 'info');
    spyOn(performance, 'now').and.returnValues(1000, 2000, 3000, 4000);
    const player = fixture();
    player.sample();
    player.video.frames = 60;
    player.sample();
    expect(JSON.parse(log.calls.mostRecent().args[1]).decodedFps).toBe(30);
    player.video.frames = 1;
    player.sample();
    expect(JSON.parse(log.calls.mostRecent().args[1]).decodedFps).toBeUndefined();
    player.restart();
    player.sample();
    const value = JSON.parse(log.calls.mostRecent().args[1]);
    expect(value.decodedFps).toBeUndefined();
    expect(value.broadcastGeneration).toBe(2);
  });
});
